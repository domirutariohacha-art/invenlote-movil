-- =============================================================================================================
-- InvenLote · 025: empezar de cero (antes del inventario real, cuando la tienda estuvo practicando).
--  · La administradora lo PIDE desde su app. El proveedor lo APRUEBA en su panel. Sin la solicitud no se puede.
--  · Se borra: ventas (y devoluciones), turnos de caja, compras, gastos, pagos, fiados y abonos, clientes, retiros,
--    vencimientos, pedidos de la página y de la familia, y TODOS los movimientos de inventario (las existencias quedan en 0).
--  · Se queda: la tienda, usuarios y PIN, celulares, productos (nombre, precio, código, foto, costo), categorías,
--    proveedores de mercancía, categorías y gastos fijos, presupuestos, Mi negocio y la página web.
--  · Antes de borrar se guarda una copia (respaldos_tienda), por si algo se necesita después.
--  · Cada celular, al sincronizar, ve que la tienda empezó de cero y borra su copia vieja; y la nube no deja que un
--    celular viejo vuelva a subir lo de antes.
-- Se corre DESPUÉS de 024, una sola vez.
-- =============================================================================================================
alter table public.tiendas add column if not exists reinicio int not null default 0;
alter table public.tiendas add column if not exists reinicio_fecha timestamptz;

create table if not exists public.reinicios_tienda (
  id uuid primary key default gen_random_uuid(),
  tienda_id uuid not null references public.tiendas(id) on delete cascade,
  pedido_por uuid not null,
  pedido_nombre text not null default '' check (length(pedido_nombre) <= 80),
  pedido timestamptz not null default now(),
  estado text not null default 'PEDIDO' check (estado in ('PEDIDO', 'HECHO', 'RECHAZADO', 'CANCELADO')),
  resuelto timestamptz,
  motivo text check (length(motivo) <= 200),
  borrado jsonb
);
create unique index if not exists reinicios_un_pedido on public.reinicios_tienda (tienda_id) where estado = 'PEDIDO';
alter table public.reinicios_tienda enable row level security;

create table if not exists public.respaldos_tienda (
  id uuid primary key default gen_random_uuid(),
  tienda_id uuid not null references public.tiendas(id) on delete cascade,
  creado timestamptz not null default now(),
  datos jsonb not null
);
alter table public.respaldos_tienda enable row level security;

-- Lo que se borra (las que viajan con los celulares; los pedidos de la página y de la familia se borran aparte)
create or replace function public.tablas_practica() returns text[]
language sql immutable as $$
  select array['venta_pagos','venta_lineas','anulaciones','ventas','turnos','compra_lineas','compras','movimientos',
               'abonos','retiros','clientes','gasto_anulaciones','gastos','pagos','lotes']
$$;

-- ---------- La administradora (desde su app) ----------

-- En qué va: el número de veces que la tienda ha empezado de cero y la última solicitud
create or replace function public.reinicio_estado() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  m public.miembros := public.mi_miembro();
  t public.tiendas;
  s public.reinicios_tienda;
begin
  if m.uid is null then raise exception 'Este celular no está en una tienda'; end if;
  select * into t from public.tiendas where id = m.tienda_id;
  select * into s from public.reinicios_tienda where tienda_id = m.tienda_id order by pedido desc limit 1;
  return jsonb_build_object('reinicio', t.reinicio, 'fecha', t.reinicio_fecha,
    'solicitud', case when s.id is null then null else jsonb_build_object('estado', s.estado, 'pedido', s.pedido,
      'resuelto', s.resuelto, 'motivo', s.motivo) end);
end $$;

create or replace function public.reinicio_pedir(p_nombre text) returns void
language plpgsql security definer set search_path = public as $$
declare
  m public.miembros := public.mi_miembro();
begin
  if m.uid is null or m.rol <> 'ADMIN' then raise exception 'Solo la administradora puede pedir empezar de cero'; end if;
  if exists (select 1 from public.reinicios_tienda where tienda_id = m.tienda_id and estado = 'PEDIDO') then
    raise exception 'Ya lo pidió. Espere a que el proveedor lo haga.';
  end if;
  insert into public.reinicios_tienda (tienda_id, pedido_por, pedido_nombre)
  values (m.tienda_id, m.uid, left(trim(coalesce(p_nombre, '')), 80));
end $$;

create or replace function public.reinicio_cancelar() returns void
language plpgsql security definer set search_path = public as $$
declare
  m public.miembros := public.mi_miembro();
begin
  if m.uid is null or m.rol <> 'ADMIN' then raise exception 'Solo la administradora puede cancelarlo'; end if;
  update public.reinicios_tienda set estado = 'CANCELADO', resuelto = now() where tienda_id = m.tienda_id and estado = 'PEDIDO';
  if not found then raise exception 'No hay nada pedido'; end if;
end $$;

-- ---------- El proveedor (desde su panel) ----------

-- Lo pedido y cuánto se borraría de cada tienda (para que sepa qué está aprobando)
create or replace function public.proveedor_reinicios() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.es_proveedor() then raise exception 'Solo el proveedor de InvenLote'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'tienda_id', s.tienda_id, 'tienda', t.nombre,
      'pedido', s.pedido, 'pedido_por', s.pedido_nombre,
      'ventas', (select count(*) from public.ventas v where v.tienda_id = s.tienda_id and v.borrado = 0),
      'movimientos', (select count(*) from public.movimientos v where v.tienda_id = s.tienda_id),
      'productos', (select count(*) from public.productos v where v.tienda_id = s.tienda_id and v.borrado = 0)) order by s.pedido)
    from public.reinicios_tienda s join public.tiendas t on t.id = s.tienda_id where s.estado = 'PEDIDO'), '[]'::jsonb);
end $$;

create or replace function public.proveedor_reiniciar(p_pedido uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  s public.reinicios_tienda;
  tab text;
  filas jsonb;
  copia jsonb := '{}'::jsonb;
  cuenta jsonb := '{}'::jsonb;
  n int;
begin
  if not public.es_proveedor() then raise exception 'Solo el proveedor de InvenLote'; end if;
  select * into s from public.reinicios_tienda where id = p_pedido for update;
  if s.id is null or s.estado <> 'PEDIDO' then raise exception 'Esa solicitud ya no está pendiente'; end if;
  perform 1 from public.tiendas where id = s.tienda_id for update;
  -- la copia, antes de borrar
  foreach tab in array public.tablas_practica() || array['pedidos_web', 'pedidos_familia'] loop
    execute format('select coalesce(jsonb_agg(to_jsonb(x)), ''[]''::jsonb) from public.%I x where x.tienda_id = $1', tab)
      into filas using s.tienda_id;
    copia := copia || jsonb_build_object(tab, filas);
    cuenta := cuenta || jsonb_build_object(tab, jsonb_array_length(filas));
  end loop;
  insert into public.respaldos_tienda (tienda_id, datos) values (s.tienda_id, copia);
  foreach tab in array public.tablas_practica() || array['pedidos_web', 'pedidos_familia'] loop
    execute format('delete from public.%I where tienda_id = $1', tab) using s.tienda_id;
  end loop;
  update public.tiendas set reinicio = reinicio + 1, reinicio_fecha = now() where id = s.tienda_id;
  update public.reinicios_tienda set estado = 'HECHO', resuelto = now(), borrado = cuenta where id = s.id;
  return cuenta;
end $$;

create or replace function public.proveedor_rechazar_reinicio(p_pedido uuid, p_motivo text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.es_proveedor() then raise exception 'Solo el proveedor de InvenLote'; end if;
  update public.reinicios_tienda set estado = 'RECHAZADO', resuelto = now(), motivo = left(trim(coalesce(p_motivo, '')), 200)
  where id = p_pedido and estado = 'PEDIDO';
  if not found then raise exception 'Esa solicitud ya no está pendiente'; end if;
end $$;

-- ---------- Que lo de antes no vuelva ----------
-- Un celular que todavía no se enteró (o con una versión vieja de la app) podría volver a subir lo de la práctica:
-- lo creado antes de empezar de cero no se vuelve a guardar.
create or replace function public.no_revivir_practica() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  f timestamptz;
begin
  select reinicio_fecha into f from public.tiendas where id = new.tienda_id;
  if f is not null and new.creado::timestamptz < f then return null; end if;
  return new;
exception when invalid_datetime_format or datetime_field_overflow then
  return new;
end $$;

do $$
declare tab text;
begin
  foreach tab in array public.tablas_practica() loop
    execute format('drop trigger if exists no_revivir on public.%I', tab);
    execute format('create trigger no_revivir before insert on public.%I for each row execute function public.no_revivir_practica()', tab);
  end loop;
end $$;

do $$
declare fn text;
begin
  foreach fn in array array['reinicio_estado()', 'reinicio_pedir(text)', 'reinicio_cancelar()', 'proveedor_reinicios()',
    'proveedor_reiniciar(uuid)', 'proveedor_rechazar_reinicio(uuid, text)'] loop
    execute format('revoke all on function public.%s from public, anon', fn);
    execute format('grant execute on function public.%s to authenticated', fn);
  end loop;
  execute 'revoke all on function public.no_revivir_practica() from public, anon, authenticated';
  execute 'revoke all on function public.tablas_practica() from public, anon';
end $$;
