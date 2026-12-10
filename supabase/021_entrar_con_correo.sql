-- =============================================================================================================
-- InvenLote · 021: personas que entran con su correo.
--  La administradora escribe una vez el correo de quien trabaja con ella (administrador o tendera).
--  Cuando esa persona entra con su Google (o su correo confirmado) en cualquier equipo, queda en la tienda
--  sin códigos ni otro celular encendido.
-- Se corre DESPUÉS de 020, una sola vez.
-- =============================================================================================================
create table if not exists public.accesos_correo (
  tienda_id uuid not null references public.tiendas(id) on delete cascade,
  correo text not null check (correo = lower(correo) and correo ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  rol text not null check (rol in ('ADMIN', 'CAJERO')),
  nombre text not null default '' check (length(nombre) <= 60),
  creado timestamptz not null default now(),
  creado_por uuid,
  primary key (tienda_id, correo)
);
alter table public.accesos_correo enable row level security; -- cerrada: solo por las funciones de abajo

-- La administradora: lista de correos con acceso (y si ya entraron alguna vez)
create or replace function public.accesos_correo_lista() returns table (correo text, rol text, nombre text, ya_entro boolean)
language plpgsql stable security definer set search_path = public as $$
declare
  m public.miembros := public.mi_miembro();
begin
  if m.uid is null or m.rol <> 'ADMIN' then raise exception 'Solo la administradora puede ver esto'; end if;
  return query
    select a.correo, a.rol, a.nombre,
      exists (select 1 from public.miembros x join auth.users u on u.id = x.uid
              where x.tienda_id = a.tienda_id and x.activo and lower(u.email) = a.correo)
    from public.accesos_correo a where a.tienda_id = m.tienda_id order by a.creado;
end $$;

-- La administradora: agrega (o cambia el rol de) un correo
create or replace function public.agregar_acceso_correo(p_correo text, p_rol text, p_nombre text default '') returns void
language plpgsql security definer set search_path = public as $$
declare
  m public.miembros := public.mi_miembro();
  c text := lower(trim(coalesce(p_correo, '')));
begin
  if m.uid is null or m.rol <> 'ADMIN' then raise exception 'Solo la administradora puede dar acceso'; end if;
  if p_rol not in ('ADMIN', 'CAJERO') then raise exception 'Rol no válido'; end if;
  if c !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Escriba un correo válido'; end if;
  insert into public.accesos_correo (tienda_id, correo, rol, nombre, creado_por)
  values (m.tienda_id, c, p_rol, left(trim(coalesce(p_nombre, '')), 60), m.uid)
  on conflict (tienda_id, correo) do update set rol = excluded.rol, nombre = excluded.nombre;
  -- si ya está en la tienda con ese correo (o lo habían sacado), queda con el rol nuevo y adentro
  update public.miembros x set rol = p_rol, activo = true
  from auth.users u
  where u.id = x.uid and x.tienda_id = m.tienda_id and lower(u.email) = c
    and x.uid <> (select dueno from public.tiendas where id = m.tienda_id);
end $$;

-- La administradora: quita el acceso; si esa persona ya había entrado, queda afuera
create or replace function public.quitar_acceso_correo(p_correo text) returns void
language plpgsql security definer set search_path = public as $$
declare
  m public.miembros := public.mi_miembro();
  c text := lower(trim(coalesce(p_correo, '')));
begin
  if m.uid is null or m.rol <> 'ADMIN' then raise exception 'Solo la administradora puede quitar el acceso'; end if;
  delete from public.accesos_correo where tienda_id = m.tienda_id and correo = c;
  update public.miembros x set activo = false
  from auth.users u
  where u.id = x.uid and x.tienda_id = m.tienda_id and lower(u.email) = c
    and x.uid <> m.uid and x.uid <> (select dueno from public.tiendas where id = m.tienda_id);
end $$;

-- Quien entra: si su correo (confirmado) está en la lista de una tienda, queda en esa tienda. Devuelve lo mismo que mi_tienda().
create or replace function public.entrar_por_correo() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  u auth.users;
  a public.accesos_correo;
begin
  select * into u from auth.users where id = auth.uid();
  if u.id is null or coalesce(u.email, '') = '' or u.email_confirmed_at is null then return null; end if;
  if exists (select 1 from public.miembros where uid = u.id) then return public.mi_tienda(); end if; -- ya está (o lo sacaron)
  select * into a from public.accesos_correo where correo = lower(u.email) order by creado limit 1;
  if a.tienda_id is null then return null; end if;
  insert into public.miembros (uid, tienda_id, rol, activo, nombre_celular)
  values (u.id, a.tienda_id, a.rol, true, left(coalesce(nullif(a.nombre, ''), u.email), 60));
  return public.mi_tienda();
end $$;

do $$
declare fn text;
begin
  foreach fn in array array['accesos_correo_lista()', 'agregar_acceso_correo(text, text, text)', 'quitar_acceso_correo(text)',
    'entrar_por_correo()'] loop
    execute format('revoke all on function public.%s from public, anon', fn);
    execute format('grant execute on function public.%s to authenticated', fn);
  end loop;
end $$;
