-- =============================================================================================================
-- InvenLote · compras: anular y corregir, «ya estaba contado» y con qué se pagó.
-- Se corre DESPUÉS de 008_soporte.sql, una sola vez, en Supabase › SQL Editor.
-- =============================================================================================================
alter table public.compras add column if not exists anulada text;
alter table public.compras add column if not exists motivo_anulacion text check (length(motivo_anulacion) <= 200);
alter table public.compras add column if not exists ya_contada int default 0; -- sin «not null»: las versiones viejas de la app no la mandan
alter table public.compras add column if not exists medio text;
alter table public.compra_lineas add column if not exists costo_antes bigint;

-- La misma función de 006, con la anulación de compras.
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

    -- una versión vieja de la app no manda las columnas nuevas del producto: se conserva lo que había
    if p_tabla = 'productos' then
      if not (f ? 'controla_vence') then f := f || jsonb_build_object('controla_vence', (select x.controla_vence from public.productos x where x.id = (f ->> 'id')::uuid)); end if;
      if not (f ? 'paca') then
        f := f || (select coalesce(jsonb_build_object('paca', x.paca, 'codigo_paca', x.codigo_paca, 'precio_paca', x.precio_paca), '{}'::jsonb)
                   from (select 1) uno left join public.productos x on x.id = (f ->> 'id')::uuid);
      end if;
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

    -- una compra guardada no se cambia: solo se anula (una vez). Corregir = anular la vieja y subir una nueva.
    if p_tabla = 'compras' and exists (select 1 from public.compras x where x.id = (f ->> 'id')::uuid) then
      update public.compras set anulada = f ->> 'anulada', motivo_anulacion = left(f ->> 'motivo_anulacion', 200), cambiado = f ->> 'cambiado'
       where id = (f ->> 'id')::uuid and tienda_id = m.tienda_id and anulada is null and nullif(f ->> 'anulada', '') is not null;
      n := n + 1;
      continue;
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
        activo = excluded.activo, foto = excluded.foto, borrado = excluded.borrado, cambiado = excluded.cambiado,
        controla_vence = excluded.controla_vence, paca = excluded.paca, codigo_paca = excluded.codigo_paca, precio_paca = excluded.precio_paca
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

revoke all on function public.subir(text, jsonb) from public, anon;
grant execute on function public.subir(text, jsonb) to authenticated;
