-- =====================================================================
-- InvenLote · foto por categoría, vencimientos por lote y retiros de la familia
-- Se corre DESPUÉS de 004_tanda3b.sql, una sola vez, en Supabase › SQL Editor.
-- =====================================================================

-- foto de la categoría (la usan los productos sin foto propia)
alter table public.categorias add column if not exists foto text;
alter table public.categorias drop constraint if exists foto_pequena;
alter table public.categorias add constraint foto_pequena check (foto is null or length(foto) <= 300000);

-- vencimientos: el producto dice si lleva fecha; cada llegada de mercancía es un lote (no se cambia nunca)
alter table public.productos add column if not exists controla_vence int default 0; -- puede venir vacío desde una versión vieja de la app
create table if not exists public.lotes (
  id uuid primary key, tienda_id uuid not null references public.tiendas(id) on delete cascade,
  version bigint not null default 0, borrado int not null default 0, creado text not null, cambiado text not null,
  producto_id uuid not null, cantidad numeric not null, vence text not null, fecha text not null, compra_id uuid, usuario_id uuid
);
create index if not exists lotes_tienda_version on public.lotes (tienda_id, version);
drop trigger if exists poner_version on public.lotes;
create trigger poner_version before insert or update on public.lotes for each row execute function public.poner_version();
alter table public.lotes enable row level security;
revoke all on public.lotes from anon, authenticated;

-- la familia de la dueña: clientes «de la casa» y la plata que sacan de la caja (préstamo o retiro; no se cambia nunca)
alter table public.clientes add column if not exists familia int default 0;
create table if not exists public.retiros (
  id uuid primary key, tienda_id uuid not null references public.tiendas(id) on delete cascade,
  version bigint not null default 0, borrado int not null default 0, creado text not null, cambiado text not null,
  persona_id uuid not null, tipo text not null check (tipo in ('PRESTAMO', 'RETIRO')), valor bigint not null check (valor > 0),
  motivo text not null, turno_id uuid, usuario_id uuid not null, fecha text not null
);
create index if not exists retiros_tienda_version on public.retiros (tienda_id, version);
drop trigger if exists poner_version on public.retiros;
create trigger poner_version before insert or update on public.retiros for each row execute function public.poner_version();
alter table public.retiros enable row level security;
revoke all on public.retiros from anon, authenticated;

-- el retiro de un lote vencido dice de qué lote salió
alter table public.movimientos add column if not exists lote_id uuid;

-- el costo que falta solo se completa en lo que sube la tendera (su celular no tiene costos);
-- lo que la administradora vendió sin costo se queda sin costo (no cuenta como ganancia)
create or replace function public.completar_costo() returns trigger language plpgsql set search_path = public as $$
begin
  if new.costo_unit is null and coalesce((public.mi_miembro()).rol, '') <> 'ADMIN' then
    select p.costo into new.costo_unit from public.productos p where p.id = new.producto_id and p.tienda_id = new.tienda_id;
  end if;
  return new;
end $$;

-- Sube filas del celular. Devuelve cuántas recibió.
--  * ventas, líneas, pagos, anulaciones, movimientos, gastos y pagos de cuentas no se cambian nunca: si ya están, se ignoran.
--  * productos, categorías, turnos y usuarios: gana el cambio más reciente (columna "cambiado").
--  * la tendera no cambia costos, no crea usuarios y de su usuario solo cambia el PIN.
create or replace function public.subir(p_tabla text, p_filas jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare
  m public.miembros := public.mi_miembro();
  f jsonb;
  n int := 0;
  dueno_fila uuid;
  es_admin boolean;
begin
  if m.uid is null then raise exception 'Este celular no está vinculado a ninguna tienda'; end if;
  if p_tabla not in ('usuarios','categorias','productos','clientes','proveedores','turnos','ventas','venta_lineas','venta_pagos','anulaciones','abonos','compras','compra_lineas','movimientos','gasto_categorias','gastos_fijos','presupuestos','gastos','gasto_anulaciones','pagos','negocio','lotes','retiros') then
    raise exception 'Tabla desconocida: %', p_tabla;
  end if;
  if jsonb_typeof(p_filas) <> 'array' or jsonb_array_length(p_filas) > 500 then
    raise exception 'Envíe de a máximo 500 filas';
  end if;
  es_admin := m.rol = 'ADMIN';

  for f in select * from jsonb_array_elements(p_filas) loop
    if (f ->> 'tienda_id')::uuid is distinct from m.tienda_id then
      raise exception 'Ese dato no es de su tienda';
    end if;
    execute format('select tienda_id from public.%I where id = $1', p_tabla) into dueno_fila using (f ->> 'id')::uuid;
    if dueno_fila is not null and dueno_fila <> m.tienda_id then
      raise exception 'Ese dato no es de su tienda';
    end if;

    if not es_admin and p_tabla in ('compras','compra_lineas','proveedores') then
      raise exception 'Registrar compras solo se puede hacer en el celular de la administradora';
    end if;
    if not es_admin and p_tabla in ('gasto_categorias', 'gastos_fijos', 'presupuestos') then
      raise exception 'Las categorías, los gastos fijos y el presupuesto solo se cambian en el celular de la administradora';
    end if;
    if p_tabla = 'gastos' and coalesce((f ->> 'valor')::bigint, 0) <= 0 then
      raise exception 'Un gasto debe tener valor mayor que cero';
    end if;
    if not es_admin and p_tabla = 'negocio' then
      raise exception 'Cambiar los datos del negocio solo se puede hacer en el celular de la administradora';
    end if;
    if not es_admin and p_tabla = 'pagos' then
      raise exception 'Pagar cuentas solo se puede hacer en el celular de la administradora';
    end if;

    if p_tabla in ('ventas','venta_lineas','venta_pagos','anulaciones','abonos','compras','compra_lineas','movimientos','gastos','gasto_anulaciones','pagos','lotes','retiros') then
      if p_tabla = 'anulaciones' and not es_admin then
        raise exception 'Anular ventas solo se puede hacer en el celular de la administradora';
      end if;
      if p_tabla = 'gasto_anulaciones' and not es_admin then
        raise exception 'Anular gastos solo se puede hacer en el celular de la administradora';
      end if;
      if p_tabla = 'abonos' and not es_admin and (f ->> 'valor')::bigint < 0 then
        raise exception 'Corregir abonos solo se puede hacer en el celular de la administradora';
      end if;
      execute format('insert into public.%1$I select * from jsonb_populate_record(null::public.%1$I, $1) on conflict (id) do nothing',
                     p_tabla) using f;

    elsif p_tabla = 'usuarios' and not es_admin then
      -- la tendera solo puede cambiar el PIN de un cajero que ya existe
      if not exists (select 1 from public.usuarios u where u.id = (f ->> 'id')::uuid and u.tienda_id = m.tienda_id and u.rol = 'CAJERO') then
        raise exception 'Crear o cambiar usuarios solo se puede hacer en el celular de la administradora';
      end if;
      update public.usuarios u set pin_hash = f ->> 'pin_hash', cambiado = f ->> 'cambiado'
       where u.id = (f ->> 'id')::uuid and u.cambiado < f ->> 'cambiado';

    elsif p_tabla = 'clientes' and not es_admin then
      -- la tendera no pone ni cambia cupos: un cliente nuevo suyo queda en 0 y uno viejo conserva el suyo
      insert into public.clientes select * from jsonb_populate_record(null::public.clientes, f || '{"cupo": 0, "cupo_cambiado": null, "familia": 0}')
      on conflict (id) do update set nombre = excluded.nombre, documento = excluded.documento, celular = excluded.celular,
        activo = excluded.activo, borrado = excluded.borrado, cambiado = excluded.cambiado
      where public.clientes.cambiado < excluded.cambiado;

    elsif p_tabla = 'productos' and not es_admin then
      -- la tendera no ve costos: se conserva el que había
      insert into public.productos select * from jsonb_populate_record(null::public.productos, f - 'costo' - 'costo_cambiado')
      on conflict (id) do update set nombre = excluded.nombre, codigo = excluded.codigo, categoria_id = excluded.categoria_id,
        unidad = excluded.unidad, precio_venta = excluded.precio_venta, stock_minimo = excluded.stock_minimo,
        activo = excluded.activo, foto = excluded.foto, borrado = excluded.borrado, cambiado = excluded.cambiado
      where public.productos.cambiado < excluded.cambiado;

    else
      -- una versión vieja de la app no manda las columnas nuevas: se conserva lo que había
      if p_tabla = 'productos' and not (f ? 'controla_vence') then
        f := f || jsonb_build_object('controla_vence', (select x.controla_vence from public.productos x where x.id = (f ->> 'id')::uuid));
      elsif p_tabla = 'clientes' and not (f ? 'familia') then
        f := f || jsonb_build_object('familia', (select x.familia from public.clientes x where x.id = (f ->> 'id')::uuid));
      elsif p_tabla = 'categorias' and not (f ? 'foto') then
        f := f || jsonb_build_object('foto', (select x.foto from public.categorias x where x.id = (f ->> 'id')::uuid));
      end if;
      execute format(
        'insert into public.%1$I select * from jsonb_populate_record(null::public.%1$I, $1)
         on conflict (id) do update set (%2$s) = (%3$s) where public.%1$I.cambiado < excluded.cambiado',
        p_tabla,
        (select string_agg(quote_ident(column_name), ', ') from information_schema.columns
          where table_schema = 'public' and table_name = p_tabla and column_name not in ('id', 'tienda_id', 'version')),
        (select string_agg('excluded.' || quote_ident(column_name), ', ') from information_schema.columns
          where table_schema = 'public' and table_name = p_tabla and column_name not in ('id', 'tienda_id', 'version')))
      using f;
      -- el costo y el cupo tienen su propia fecha: gana el más nuevo aunque el resto de la fila sea más viejo
      if p_tabla = 'productos' then
        update public.productos set costo = (f ->> 'costo')::bigint, costo_cambiado = f ->> 'costo_cambiado'
         where id = (f ->> 'id')::uuid and coalesce(costo_cambiado, '') < coalesce(f ->> 'costo_cambiado', '');
      elsif p_tabla = 'clientes' then
        update public.clientes set cupo = (f ->> 'cupo')::bigint, cupo_cambiado = f ->> 'cupo_cambiado'
         where id = (f ->> 'id')::uuid and coalesce(cupo_cambiado, '') < coalesce(f ->> 'cupo_cambiado', '');
      end if;
    end if;
    n := n + 1;
  end loop;
  return n;
end $$;

-- Baja lo que cambió después de la versión p_desde, en orden. A la tendera le quita los costos.
create or replace function public.bajar(p_tabla text, p_desde bigint, p_limite int) returns setof jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  m public.miembros := public.mi_miembro();
begin
  if m.uid is null then raise exception 'Este celular no está vinculado a ninguna tienda'; end if;
  if p_tabla not in ('usuarios','categorias','productos','clientes','proveedores','turnos','ventas','venta_lineas','venta_pagos','anulaciones','abonos','compras','compra_lineas','movimientos','gasto_categorias','gastos_fijos','presupuestos','gastos','gasto_anulaciones','pagos','negocio','lotes','retiros') then
    raise exception 'Tabla desconocida: %', p_tabla;
  end if;
  -- las compras tienen costos y los pagos son de las cuentas: a la tendera no le llegan
  if m.rol <> 'ADMIN' and p_tabla in ('compras', 'compra_lineas', 'pagos') then
    return;
  end if;
  return query execute format(
    'select case when $3 then to_jsonb(t) else to_jsonb(t) - ''costo'' - ''costo_unit'' end
       from public.%I t where t.tienda_id = $1 and t.version > $2 order by t.version limit $4', p_tabla)
    using m.tienda_id, coalesce(p_desde, 0), m.rol = 'ADMIN', least(greatest(coalesce(p_limite, 200), 1), 1000);
end $$;


revoke all on function public.subir(text, jsonb) from public, anon;
revoke all on function public.bajar(text, bigint, int) from public, anon;
grant execute on function public.subir(text, jsonb) to authenticated;
grant execute on function public.bajar(text, bigint, int) to authenticated;
