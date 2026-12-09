-- =============================================================================================================
-- InvenLote · 018: modo familia. El hijo, el papá… registran desde su celular lo que se llevan de la tienda.
--  · Su celular se une con un código de familia y queda atado a esa persona (un cliente marcado como familia).
--    NO es un celular de la tienda: no está en «miembros», así que no puede bajar ni subir nada de la tienda
--    (ventas, costos, reportes). Solo usa las funciones «familia_…» de aquí abajo.
--  · Lo que registra queda como «pedido de familia». El celular que tiene la caja abierta lo vuelve venta:
--    fiado y «para la casa» entran solos; «lo pago ahora» espera a que la cajera diga «recibí la plata».
--  · La dueña decide qué formas puede escoger cada persona. El fiado respeta el cupo (sin cupo puesto, sin tope).
-- Se corre DESPUÉS de 017, una sola vez.
-- =============================================================================================================

-- Qué puede escoger cada persona de la familia (PAGADO, FIADO, CASA separados por coma)
alter table public.clientes add column if not exists familia_opciones text default 'PAGADO,FIADO,CASA';

-- Los códigos de vínculo ahora también pueden ser de familia (atados a una persona)
alter table public.codigos_vinculo add column if not exists cliente_id uuid;
alter table public.codigos_vinculo drop constraint if exists codigos_vinculo_rol_check;
alter table public.codigos_vinculo add constraint codigos_vinculo_rol_check check (rol in ('ADMIN', 'CAJERO', 'FAMILIA'));

create table if not exists public.familia_celulares (
  uid uuid primary key,
  tienda_id uuid not null references public.tiendas(id) on delete cascade,
  cliente_id uuid not null,
  nombre_celular text not null default '' check (length(nombre_celular) <= 60),
  activo boolean not null default true,
  creado timestamptz not null default now()
);
alter table public.familia_celulares enable row level security;
revoke all on public.familia_celulares from anon, authenticated;

create table if not exists public.pedidos_familia (
  id uuid primary key,
  tienda_id uuid not null references public.tiendas(id) on delete cascade,
  cliente_id uuid not null,
  uid uuid not null,
  creado timestamptz not null default now(),
  lineas jsonb not null,
  total bigint not null check (total > 0),
  forma text not null check (forma in ('PAGADO', 'FIADO', 'CASA')),
  medio text,
  estado text not null default 'PENDIENTE' check (estado in ('PENDIENTE', 'TOMADO', 'HECHO', 'RECHAZADO')),
  tomado timestamptz,
  tomado_por uuid,
  venta_id uuid,
  nota text,
  resuelto timestamptz
);
create index if not exists pedidos_familia_tienda on public.pedidos_familia (tienda_id, estado, creado);
alter table public.pedidos_familia enable row level security;
revoke all on public.pedidos_familia from anon, authenticated;

-- ---------- Vincular ----------

-- La administradora genera el código para el celular de una persona de la familia
create or replace function public.familia_generar_codigo(p_cliente uuid) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare
  m public.miembros := public.mi_miembro();
  c text;
begin
  if m.uid is null or m.rol <> 'ADMIN' then raise exception 'Solo la administradora puede vincular celulares'; end if;
  if not exists (select 1 from public.clientes x where x.id = p_cliente and x.tienda_id = m.tienda_id and x.borrado = 0 and x.familia = 1) then
    raise exception 'Esa persona no está marcada como de la familia (o todavía no se ha enviado a la nube)';
  end if;
  delete from public.codigos_vinculo where (tienda_id = m.tienda_id and not usado) or vence < now() - interval '1 day';
  loop
    c := lpad(((('x' || encode(gen_random_bytes(4), 'hex'))::bit(32)::bigint) % 100000000)::text, 8, '0');
    exit when not exists (select 1 from public.codigos_vinculo where codigo = c);
  end loop;
  insert into public.codigos_vinculo (codigo, tienda_id, rol, vence, creado_por, cliente_id)
  values (c, m.tienda_id, 'FAMILIA', now() + interval '15 minutes', m.uid, p_cliente);
  return c;
end $$;

-- La misma de siempre, que ahora también une celulares de familia (en su propia tabla, no en «miembros»)
create or replace function public.vincular_celular(p_codigo text, p_nombre_celular text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  k public.codigos_vinculo;
  yo uuid := auth.uid();
  respuesta jsonb;
begin
  if yo is null then raise exception 'Primero inicie sesión'; end if;
  -- si ya se vinculó con este código (se perdió la respuesta), se le contesta igual
  select * into k from public.codigos_vinculo where usado_por = yo order by vence desc limit 1;
  if k.codigo is not null and (exists (select 1 from public.miembros where uid = yo and tienda_id = k.tienda_id and activo)
     or exists (select 1 from public.familia_celulares where uid = yo and tienda_id = k.tienda_id and activo)) then
    return jsonb_build_object('ok', true, 'tienda_id', k.tienda_id, 'rol', k.rol, 'cliente_id', k.cliente_id,
                              'cliente', (select nombre from public.clientes where id = k.cliente_id),
                              'tienda', (select nombre from public.tiendas where id = k.tienda_id));
  end if;
  if exists (select 1 from public.miembros where uid = yo) or exists (select 1 from public.familia_celulares where uid = yo and activo) then
    return jsonb_build_object('ok', false, 'error', 'Este celular ya pertenece a una tienda');
  end if;
  delete from public.intentos_codigo where creado < now() - interval '15 minutes';
  if (select count(*) from public.intentos_codigo where uid = yo) >= 5
     or (select count(*) from public.intentos_codigo) >= 300 then
    return jsonb_build_object('ok', false, 'error', 'Demasiados intentos. Espere 15 minutos.');
  end if;
  select * into k from public.codigos_vinculo
   where codigo = trim(coalesce(p_codigo, '')) and not usado and vence > now() for update;
  if k.codigo is null then
    insert into public.intentos_codigo (uid) values (yo);
    return jsonb_build_object('ok', false, 'error', 'Código no válido o vencido. Pídale uno nuevo a la administradora.');
  end if;
  update public.codigos_vinculo set usado = true, usado_por = yo where codigo = k.codigo;
  if k.rol = 'FAMILIA' then
    insert into public.familia_celulares (uid, tienda_id, cliente_id, nombre_celular)
    values (yo, k.tienda_id, k.cliente_id, left(coalesce(trim(p_nombre_celular), ''), 60))
    on conflict (uid) do update set tienda_id = excluded.tienda_id, cliente_id = excluded.cliente_id, activo = true,
      nombre_celular = excluded.nombre_celular;
  else
    insert into public.miembros (uid, tienda_id, rol, nombre_celular)
    values (yo, k.tienda_id, k.rol, left(coalesce(trim(p_nombre_celular), ''), 60));
  end if;
  return jsonb_build_object('ok', true, 'tienda_id', k.tienda_id, 'rol', k.rol, 'cliente_id', k.cliente_id,
                            'cliente', (select nombre from public.clientes where id = k.cliente_id),
                            'tienda', (select nombre from public.tiendas where id = k.tienda_id));
end $$;

-- El celular de familia de este usuario (o nada)
create or replace function public.familia_yo_celular() returns public.familia_celulares
language sql stable security definer set search_path = public as $$
  select f.* from public.familia_celulares f join public.tiendas t on t.id = f.tienda_id
   where f.uid = auth.uid() and f.activo and not coalesce(t.suspendida, false)
$$;

-- Lo que debe una persona: lo fiado (sin anuladas) − abonos + préstamos (igual que en el celular)
create or replace function public.familia_saldo(p_cliente uuid) returns bigint
language sql stable security definer set search_path = public as $$
  select coalesce((select sum(p.valor) from public.venta_pagos p join public.ventas v on v.id = p.venta_id
      where v.cliente_id = p_cliente and p.medio = 'FIADO' and p.borrado = 0 and v.borrado = 0
        and not exists (select 1 from public.anulaciones a where a.venta_id = v.id and a.borrado = 0)), 0)
    - coalesce((select sum(b.valor) from public.abonos b where b.cliente_id = p_cliente and b.borrado = 0), 0)
    + coalesce((select sum(r.valor) from public.retiros r where r.persona_id = p_cliente and r.tipo = 'PRESTAMO' and r.borrado = 0), 0)
$$;

-- ---------- Lo que usa el celular de familia ----------

-- Quién soy, qué puedo escoger, cuánto debo, si hay caja abierta y lo último que registré
create or replace function public.familia_yo() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  f public.familia_celulares := public.familia_yo_celular();
  c record;
  pend bigint;
begin
  if f.uid is null then raise exception 'Este celular ya no está vinculado como celular de familia. Pida un código nuevo.'; end if;
  select x.nombre, x.cupo, x.activo, x.familia, coalesce(x.familia_opciones, 'PAGADO,FIADO,CASA') opciones into c
    from public.clientes x where x.id = f.cliente_id and x.borrado = 0;
  if c.nombre is null or coalesce(c.familia, 0) <> 1 then raise exception 'La dueña ya no lo tiene como de la familia. Hable con ella.'; end if;
  select coalesce(sum(total), 0) into pend from public.pedidos_familia
   where cliente_id = f.cliente_id and forma = 'FIADO' and estado in ('PENDIENTE', 'TOMADO');
  return jsonb_build_object(
    'tienda', (select nombre from public.tiendas where id = f.tienda_id),
    'cliente_id', f.cliente_id, 'nombre', c.nombre, 'cupo', c.cupo, 'activo', c.activo = 1,
    'opciones', string_to_array(c.opciones, ','),
    'debe', public.familia_saldo(f.cliente_id), 'fiado_pendiente', pend,
    'caja_abierta', exists (select 1 from public.turnos t where t.tienda_id = f.tienda_id and t.cerrado is null and t.borrado = 0),
    'pedidos', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'creado', p.creado, 'total', p.total, 'forma', p.forma,
        'medio', p.medio, 'estado', p.estado, 'nota', p.nota, 'lineas', p.lineas) order by p.creado desc)
      from (select * from public.pedidos_familia where cliente_id = f.cliente_id order by creado desc limit 20) p), '[]'::jsonb));
end $$;

-- Los productos de la tienda (sin costos ni cantidades), de a pedazos por fecha de cambio
create or replace function public.familia_productos(p_desde text default '', p_id uuid default null, p_cuantos int default 200) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  f public.familia_celulares := public.familia_yo_celular();
begin
  if f.uid is null then raise exception 'Este celular ya no está vinculado como celular de familia.'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', x.id, 'nombre', x.nombre, 'codigo', x.codigo, 'codigo_paca', x.codigo_paca, 'paca', x.paca,
        'precio_venta', x.precio_venta, 'precio_paca', x.precio_paca, 'unidad', x.unidad, 'foto', x.foto, 'activo', x.activo,
        'borrado', x.borrado, 'cambiado', x.cambiado) order by x.cambiado, x.id)
    from (select * from public.productos p
          where p.tienda_id = f.tienda_id
            and (p.cambiado > coalesce(p_desde, '') or (p.cambiado = coalesce(p_desde, '') and p.id > coalesce(p_id, '00000000-0000-0000-0000-000000000000'::uuid)))
          order by p.cambiado, p.id
          limit least(greatest(p_cuantos, 1), 300)) x), '[]'::jsonb);
end $$;

-- Registrar lo que se lleva. El precio lo pone la nube (el de la tienda), no el celular. Se puede mandar dos veces (mismo id).
create or replace function public.familia_pedir(p_id uuid, p_lineas jsonb, p_forma text, p_medio text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  f public.familia_celulares := public.familia_yo_celular();
  c record;
  l jsonb;
  pr record;
  cant numeric;
  lineas jsonb := '[]'::jsonb;
  total bigint := 0;
  debe bigint;
  pend bigint;
begin
  if f.uid is null then raise exception 'Este celular ya no está vinculado como celular de familia.'; end if;
  if exists (select 1 from public.pedidos_familia where id = p_id) then
    return (select to_jsonb(x) from public.pedidos_familia x where x.id = p_id and x.uid = f.uid);
  end if;
  select x.nombre, x.cupo, x.activo, x.familia, coalesce(x.familia_opciones, 'PAGADO,FIADO,CASA') opciones into c
    from public.clientes x where x.id = f.cliente_id and x.borrado = 0;
  if c.nombre is null or coalesce(c.familia, 0) <> 1 then raise exception 'La dueña ya no lo tiene como de la familia.'; end if;
  if c.activo <> 1 then raise exception 'Su cuenta está desactivada. Hable con la dueña.'; end if;
  if p_forma not in ('PAGADO', 'FIADO', 'CASA') or not (p_forma = any (string_to_array(c.opciones, ','))) then
    raise exception 'La dueña no le dejó esa opción';
  end if;
  if p_forma = 'PAGADO' and coalesce(p_medio, '') not in ('EFECTIVO', 'NEQUI', 'DAVIPLATA', 'BREB', 'TRANSFERENCIA', 'BANCOLOMBIA') then
    raise exception 'Escoja cómo paga';
  end if;
  if jsonb_typeof(p_lineas) <> 'array' or jsonb_array_length(p_lineas) = 0 or jsonb_array_length(p_lineas) > 100 then
    raise exception 'No hay productos';
  end if;
  for l in select * from jsonb_array_elements(p_lineas) loop
    cant := (l ->> 'cantidad')::numeric;
    if cant is null or cant <= 0 or cant > 1000 then raise exception 'Cantidad no válida'; end if;
    select id, nombre, unidad, precio_venta into pr from public.productos
     where id = (l ->> 'producto_id')::uuid and tienda_id = f.tienda_id and borrado = 0;
    if pr.id is null then raise exception 'Un producto ya no está en la tienda. Actualice y vuelva a intentar.'; end if;
    lineas := lineas || jsonb_build_object('producto_id', pr.id, 'nombre', pr.nombre, 'unidad', pr.unidad, 'cantidad', cant,
      'precio_unit', pr.precio_venta, 'total', round(cant * pr.precio_venta));
    total := total + round(cant * pr.precio_venta);
  end loop;
  if total <= 0 then raise exception 'El total no puede ser cero'; end if;
  if p_forma = 'FIADO' and c.cupo > 0 then
    debe := public.familia_saldo(f.cliente_id);
    select coalesce(sum(x.total), 0) into pend from public.pedidos_familia x
     where x.cliente_id = f.cliente_id and x.forma = 'FIADO' and x.estado in ('PENDIENTE', 'TOMADO');
    if debe + pend + total > c.cupo then
      raise exception 'Se pasa del cupo de fiado: debe % y su cupo es %. Hable con la dueña.',
        to_char(debe + pend, 'FM$999G999G999'), to_char(c.cupo, 'FM$999G999G999');
    end if;
  end if;
  insert into public.pedidos_familia (id, tienda_id, cliente_id, uid, lineas, total, forma, medio)
  values (p_id, f.tienda_id, f.cliente_id, f.uid, lineas, total, p_forma, case when p_forma = 'PAGADO' then p_medio end);
  return (select to_jsonb(x) from public.pedidos_familia x where x.id = p_id);
end $$;

-- ---------- Lo que usan los celulares de la tienda ----------

-- Pedidos por atender (los «tomados» hace más de 10 minutos sin terminar se pueden volver a tomar)
create or replace function public.familia_pendientes() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  m public.miembros := public.mi_miembro();
begin
  if m.uid is null then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(to_jsonb(p) || jsonb_build_object('nombre', c.nombre) order by p.creado)
    from public.pedidos_familia p left join public.clientes c on c.id = p.cliente_id
   where p.tienda_id = m.tienda_id
     and (p.estado = 'PENDIENTE' or (p.estado = 'TOMADO' and p.tomado < now() - interval '10 minutes'))), '[]'::jsonb);
end $$;

-- Tomar un pedido para atenderlo: solo uno de los celulares lo logra (así no se registra dos veces)
create or replace function public.familia_tomar(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  m public.miembros := public.mi_miembro();
  r jsonb;
begin
  if m.uid is null then raise exception 'Este celular no está vinculado a ninguna tienda'; end if;
  update public.pedidos_familia p set estado = 'TOMADO', tomado = now(), tomado_por = m.uid
   where p.id = p_id and p.tienda_id = m.tienda_id
     and (p.estado = 'PENDIENTE' or (p.estado = 'TOMADO' and (p.tomado < now() - interval '10 minutes' or p.tomado_por = m.uid)))
  returning to_jsonb(p) into r;
  return r;
end $$;

-- Terminar: HECHO (ya se registró la venta o el consumo) o RECHAZADO (por ejemplo, la cajera no recibió la plata)
create or replace function public.familia_resolver(p_id uuid, p_estado text, p_venta uuid default null, p_nota text default null) returns void
language plpgsql security definer set search_path = public as $$
declare
  m public.miembros := public.mi_miembro();
begin
  if m.uid is null then raise exception 'Este celular no está vinculado a ninguna tienda'; end if;
  if p_estado not in ('HECHO', 'RECHAZADO') then raise exception 'Estado no válido'; end if;
  update public.pedidos_familia set estado = p_estado, venta_id = p_venta, nota = left(nullif(trim(coalesce(p_nota, '')), ''), 200), resuelto = now()
   where id = p_id and tienda_id = m.tienda_id and estado = 'TOMADO' and (tomado_por = m.uid or m.rol = 'ADMIN');
  if not found then raise exception 'Ese pedido ya lo atendió otro celular'; end if;
end $$;

-- Para la dueña: lo que se ha llevado la familia (desde una fecha)
create or replace function public.familia_historial(p_desde timestamptz) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  m public.miembros := public.mi_miembro();
begin
  if m.uid is null or m.rol <> 'ADMIN' then raise exception 'Solo la administradora'; end if;
  return coalesce((select jsonb_agg(to_jsonb(p) || jsonb_build_object('nombre', c.nombre) order by p.creado desc)
    from public.pedidos_familia p left join public.clientes c on c.id = p.cliente_id
   where p.tienda_id = m.tienda_id and p.creado >= p_desde), '[]'::jsonb);
end $$;

-- Los celulares de familia de la tienda, y quitarle el acceso a uno
create or replace function public.familia_celulares_lista() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  m public.miembros := public.mi_miembro();
begin
  if m.uid is null or m.rol <> 'ADMIN' then raise exception 'Solo la administradora'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('uid', f.uid, 'cliente_id', f.cliente_id, 'nombre', c.nombre,
      'nombre_celular', f.nombre_celular, 'creado', f.creado) order by f.creado)
    from public.familia_celulares f left join public.clientes c on c.id = f.cliente_id
   where f.tienda_id = m.tienda_id and f.activo), '[]'::jsonb);
end $$;

create or replace function public.familia_desvincular(p_uid uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  m public.miembros := public.mi_miembro();
begin
  if m.uid is null or m.rol <> 'ADMIN' then raise exception 'Solo la administradora'; end if;
  update public.familia_celulares set activo = false where uid = p_uid and tienda_id = m.tienda_id;
end $$;

do $$
declare fn text;
begin
  foreach fn in array array['familia_generar_codigo(uuid)', 'vincular_celular(text, text)', 'familia_yo()', 'familia_productos(text, uuid, int)',
    'familia_pedir(uuid, jsonb, text, text)', 'familia_pendientes()', 'familia_tomar(uuid)', 'familia_resolver(uuid, text, uuid, text)',
    'familia_historial(timestamptz)', 'familia_celulares_lista()', 'familia_desvincular(uuid)'] loop
    execute format('revoke all on function public.%s from public, anon', fn);
    execute format('grant execute on function public.%s to authenticated', fn);
  end loop;
end $$;
revoke all on function public.familia_yo_celular() from public, anon, authenticated;
revoke all on function public.familia_saldo(uuid) from public, anon, authenticated;
