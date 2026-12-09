-- =============================================================================================================
-- InvenLote · 020: devoluciones y corregir errores al vender.
--  · Devolver una parte de una venta: queda como una venta «DEVOLUCION» con valores negativos, en la caja abierta
--    (así la plata devuelta sale de la caja de hoy y cuadra), y apunta a la venta original.
--  · La tendera puede anular o devolver una venta suya de su turno abierto, dentro de los 30 minutos.
--  · La familia puede cancelar lo que registró mientras espera a la caja; la dueña puede deshacer un «para la casa».
-- Se corre DESPUÉS de 019, una sola vez.
-- =============================================================================================================
alter table public.ventas drop constraint if exists ventas_tipo_check;
alter table public.ventas add constraint ventas_tipo_check check (tipo is null or tipo in ('CONTEO', 'DEVOLUCION'));
alter table public.ventas add column if not exists devuelve_venta_id uuid;

-- Fecha del celular (texto) a fecha de verdad; si viene dañada, null (así una fila rara no rompe la sincronización)
create or replace function public.a_fecha(t text) returns timestamptz
language plpgsql immutable as $$
begin
  return t::timestamptz;
exception when others then
  return null;
end $$;

-- La misma función de 014, con las reglas nuevas para anular y devolver desde el celular de la tendera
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
      -- la tendera puede anular o devolver una venta suya de su turno abierto, dentro de los 30 minutos (un error al cobrar);
      -- lo demás solo en el celular de la administradora
      if p_tabla = 'anulaciones' and not es_admin and not exists (
          select 1 from public.ventas v join public.turnos t on t.id = v.turno_id
           where v.id = (f ->> 'venta_id')::uuid and v.tienda_id = m.tienda_id
             and (t.cerrado is null or public.a_fecha(f ->> 'fecha') <= public.a_fecha(t.cerrado)) -- se hizo antes de cerrar (aunque llegue después, sin internet)
             and public.a_fecha(f ->> 'fecha') - public.a_fecha(v.fecha) <= interval '35 minutes') then
        raise exception 'Anular ventas solo se puede hacer en el celular de la administradora';
      end if;
      if p_tabla = 'ventas' and not es_admin and f ->> 'tipo' = 'DEVOLUCION' and not exists (
          select 1 from public.ventas v join public.turnos t on t.id = v.turno_id
           where v.id = (f ->> 'devuelve_venta_id')::uuid and v.tienda_id = m.tienda_id
             and (t.cerrado is null or public.a_fecha(f ->> 'fecha') <= public.a_fecha(t.cerrado))
             and v.turno_id = (f ->> 'turno_id')::uuid
             and public.a_fecha(f ->> 'fecha') - public.a_fecha(v.fecha) <= interval '35 minutes') then
        raise exception 'Devolver ventas viejas solo se puede hacer en el celular de la administradora';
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
        controla_vence = excluded.controla_vence, paca = excluded.paca, codigo_paca = excluded.codigo_paca, precio_paca = excluded.precio_paca,
        foto_paca = excluded.foto_paca
      where public.productos.cambiado < excluded.cambiado;

    else
      -- una versión vieja de la app no manda las columnas nuevas: se conserva lo que había
      if p_tabla = 'productos' then
        if not (f ? 'controla_vence') then
          f := f || jsonb_build_object('controla_vence', (select x.controla_vence from public.productos x where x.id = (f ->> 'id')::uuid));
        end if;
        if not (f ? 'foto_paca') then
          f := f || jsonb_build_object('foto_paca', (select x.foto_paca from public.productos x where x.id = (f ->> 'id')::uuid));
        end if;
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
        update public.productos set costo = (f ->> 'costo')::bigint, costo_cambiado = f ->> 'costo_cambiado',
          costo_aprox = coalesce((f ->> 'costo_aprox')::int, 0)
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

-- La familia cancela lo que registró por error, mientras siga esperando a la caja
create or replace function public.familia_cancelar(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  f public.familia_celulares := public.familia_yo_celular();
begin
  if f.uid is null then raise exception 'Esta cuenta ya no está vinculada como de la familia.'; end if;
  update public.pedidos_familia set estado = 'RECHAZADO', nota = 'Lo canceló usted', resuelto = now()
   where id = p_id and cliente_id = f.cliente_id and estado = 'PENDIENTE';
  if not found then raise exception 'Ya no se puede cancelar: la caja ya lo registró. Pídale a la dueña que lo devuelva.'; end if;
end $$;

-- La dueña deshace un «para la casa» (el celular devuelve los productos al inventario; aquí queda anotado)
create or replace function public.familia_deshacer(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  m public.miembros := public.mi_miembro();
  r jsonb;
begin
  if m.uid is null or m.rol <> 'ADMIN' then raise exception 'Solo la administradora'; end if;
  update public.pedidos_familia p set estado = 'RECHAZADO', nota = 'La dueña lo deshizo', resuelto = now()
   where p.id = p_id and p.tienda_id = m.tienda_id and p.estado = 'HECHO' and p.forma = 'CASA'
  returning to_jsonb(p) into r;
  if r is null then raise exception 'Ese registro no se puede deshacer'; end if;
  return r;
end $$;

revoke all on function public.familia_cancelar(uuid) from public, anon;
grant execute on function public.familia_cancelar(uuid) to authenticated;
revoke all on function public.familia_deshacer(uuid) from public, anon;
grant execute on function public.familia_deshacer(uuid) to authenticated;
