-- =============================================================================================================
-- InvenLote · panel del proveedor (el dueño del sistema): ver las tiendas, cuánto espacio usan, suspender y topes.
-- Se corre DESPUÉS de 006_pacas.sql, una sola vez, en Supabase › SQL Editor.
-- El panel NO deja ver las ventas ni los datos de las tiendas: solo cuánto ocupan y si están activas.
-- =============================================================================================================

-- Quién es el proveedor (su cuenta de correo). Se agrega a mano, una vez:
--   insert into public.proveedor_invenlote (uid) select id from auth.users where email = 'correo@del.proveedor';
-- (no se llama «proveedores» porque esa tabla ya es la de los proveedores de mercancía de cada tienda)
create table if not exists public.proveedor_invenlote (
  uid uuid primary key,
  creado timestamptz not null default now()
);
alter table public.proveedor_invenlote enable row level security;
revoke all on public.proveedor_invenlote from anon, authenticated;

-- Ajustes del sistema: cuántas tiendas se aceptan y el límite de la base (el del plan gratis de Supabase).
create table if not exists public.ajustes_sistema (
  id int primary key default 1 check (id = 1),
  max_tiendas int not null default 8 check (max_tiendas between 1 and 1000),
  limite_mb int not null default 500 check (limite_mb between 50 and 100000)
);
insert into public.ajustes_sistema (id) values (1) on conflict (id) do nothing;
alter table public.ajustes_sistema enable row level security;
revoke all on public.ajustes_sistema from anon, authenticated;

-- Cada tienda: si está suspendida (no sincroniza) y su tope de espacio.
alter table public.tiendas add column if not exists suspendida boolean not null default false;
alter table public.tiendas add column if not exists motivo_suspension text check (length(motivo_suspension) <= 200);
alter table public.tiendas add column if not exists tope_mb int not null default 40 check (tope_mb between 1 and 10000);

create or replace function public.es_proveedor() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.proveedor_invenlote where uid = auth.uid())
$$;

-- Una tienda suspendida no sincroniza: todo lo que pregunta «¿de qué tienda es este celular?» pasa por aquí.
-- El celular sigue vendiendo sin internet y guarda todo; se envía cuando la reactiven.
create or replace function public.mi_miembro() returns public.miembros
language plpgsql stable security definer set search_path = public as $$
declare
  m public.miembros;
  motivo text;
begin
  select * into m from public.miembros where uid = auth.uid() and activo;
  if m.uid is not null then
    select t.motivo_suspension into motivo from public.tiendas t where t.id = m.tienda_id and t.suspendida;
    if found then
      raise exception 'TIENDA_SUSPENDIDA: Esta tienda está suspendida%. Lo vendido queda guardado en el celular. Comuníquese con el proveedor de InvenLote.',
        coalesce(' (' || nullif(trim(motivo), '') || ')', '');
    end if;
  end if;
  return m;
end $$;

-- Crear tienda: igual que antes, pero sin pasarse del máximo de tiendas.
create or replace function public.crear_tienda(p_nombre text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  t uuid;
begin
  if auth.uid() is null then raise exception 'Primero inicie sesión'; end if;
  if exists (select 1 from public.miembros where uid = auth.uid()) then
    raise exception 'Este celular ya pertenece a una tienda';
  end if;
  if (select count(*) from public.tiendas) >= (select max_tiendas from public.ajustes_sistema where id = 1) then
    raise exception 'Por ahora no se pueden crear más tiendas. Comuníquese con el proveedor de InvenLote.';
  end if;
  insert into public.tiendas (nombre, dueno) values (trim(p_nombre), auth.uid()) returning id into t;
  insert into public.miembros (uid, tienda_id, rol, nombre_celular) values (auth.uid(), t, 'ADMIN', 'Celular de la administradora');
  return t;
end $$;

-- Cuánto ocupa una tienda (bytes de sus filas en todas las tablas que se sincronizan).
create or replace function public.tamano_tienda(p_tienda uuid) returns bigint
language plpgsql stable security definer set search_path = public as $$
declare
  t text;
  n bigint;
  total bigint := 0;
begin
  foreach t in array array['usuarios', 'categorias', 'productos', 'clientes', 'proveedores', 'turnos', 'ventas', 'venta_lineas',
      'venta_pagos', 'anulaciones', 'abonos', 'compras', 'compra_lineas', 'movimientos', 'gasto_categorias', 'gastos_fijos',
      'presupuestos', 'gastos', 'gasto_anulaciones', 'pagos', 'negocio', 'lotes', 'retiros'] loop
    if to_regclass('public.' || t) is not null then
      execute format('select coalesce(sum(pg_column_size(x.*)), 0) from public.%I x where x.tienda_id = $1', t) into n using p_tienda;
      total := total + n;
    end if;
  end loop;
  return total;
end $$;

-- Lo que ve el proveedor: uso de la base y cada tienda (sin ventas ni datos de la tienda).
create or replace function public.proveedor_resumen() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  a public.ajustes_sistema;
begin
  if not public.es_proveedor() then raise exception 'Solo el proveedor de InvenLote puede ver esto'; end if;
  select * into a from public.ajustes_sistema where id = 1;
  return jsonb_build_object(
    'usado', pg_database_size(current_database()),
    'limite_mb', a.limite_mb,
    'max_tiendas', a.max_tiendas,
    'tiendas', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', t.id, 'nombre', t.nombre, 'creado', t.creado, 'suspendida', t.suspendida, 'motivo', t.motivo_suspension,
        'tope_mb', t.tope_mb,
        'correo', (select u.email from auth.users u where u.id = t.dueno),
        'celulares', (select count(*) from public.miembros m where m.tienda_id = t.id and m.activo),
        'bytes', public.tamano_tienda(t.id),
        'ultimo_uso', greatest(
          (select max(v.fecha) from public.ventas v where v.tienda_id = t.id),
          (select max(mv.cambiado) from public.movimientos mv where mv.tienda_id = t.id),
          (select max(p.cambiado) from public.productos p where p.tienda_id = t.id))
      ) order by t.creado)
      from public.tiendas t), '[]'::jsonb));
end $$;

create or replace function public.proveedor_suspender(p_tienda uuid, p_suspender boolean, p_motivo text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.es_proveedor() then raise exception 'Solo el proveedor de InvenLote puede hacer esto'; end if;
  update public.tiendas set suspendida = p_suspender,
    motivo_suspension = case when p_suspender then nullif(left(trim(coalesce(p_motivo, '')), 200), '') end
  where id = p_tienda;
  if not found then raise exception 'Esa tienda no existe'; end if;
end $$;

create or replace function public.proveedor_tope(p_tienda uuid, p_mb int) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.es_proveedor() then raise exception 'Solo el proveedor de InvenLote puede hacer esto'; end if;
  if p_mb is null or p_mb < 1 or p_mb > 10000 then raise exception 'El tope debe estar entre 1 y 10000 MB'; end if;
  update public.tiendas set tope_mb = p_mb where id = p_tienda;
  if not found then raise exception 'Esa tienda no existe'; end if;
end $$;

create or replace function public.proveedor_max_tiendas(p_max int) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.es_proveedor() then raise exception 'Solo el proveedor de InvenLote puede hacer esto'; end if;
  if p_max is null or p_max < 1 or p_max > 1000 then raise exception 'El máximo de tiendas debe estar entre 1 y 1000'; end if;
  update public.ajustes_sistema set max_tiendas = p_max where id = 1;
end $$;

-- Permisos: las funciones internas no se llaman desde afuera; las del panel, solo con sesión (y adentro revisan
-- que sea el proveedor).
do $$
declare f text;
begin
  foreach f in array array['es_proveedor()', 'mi_miembro()', 'crear_tienda(text)', 'tamano_tienda(uuid)', 'proveedor_resumen()',
                           'proveedor_suspender(uuid, boolean, text)', 'proveedor_tope(uuid, int)', 'proveedor_max_tiendas(int)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
  end loop;
  foreach f in array array['es_proveedor()', 'crear_tienda(text)', 'proveedor_resumen()', 'proveedor_suspender(uuid, boolean, text)',
                           'proveedor_tope(uuid, int)', 'proveedor_max_tiendas(int)'] loop
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
