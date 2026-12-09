-- =============================================================================================================
-- InvenLote · 019: la familia entra con su Google.
--  · La persona entra con su cuenta de Google (no con un celular): si cambia de celular, vuelve a entrar con Google
--    y le sale todo. La contraseña la maneja Google.
--  · La primera vez escanea el QR fijo de la tienda (la dueña lo imprime una vez) y le llega a la dueña la solicitud:
--    «Juan (juan@gmail.com) quiere entrar como familia». Ella escoge quién es y la acepta con un toque, cuando pueda.
--  · La dueña puede quitarle el acceso cuando quiera.
-- Se corre DESPUÉS de 018, una sola vez.
-- =============================================================================================================

alter table public.tiendas add column if not exists codigo_familia text unique;
alter table public.familia_celulares add column if not exists correo text;

create table if not exists public.solicitudes_familia (
  id uuid primary key default gen_random_uuid(),
  tienda_id uuid not null references public.tiendas(id) on delete cascade,
  uid uuid not null,
  correo text,
  nombre text,
  creado timestamptz not null default now(),
  estado text not null default 'PENDIENTE' check (estado in ('PENDIENTE', 'ACEPTADA', 'RECHAZADA')),
  cliente_id uuid,
  resuelto timestamptz,
  unique (tienda_id, uid)
);
alter table public.solicitudes_familia enable row level security;
revoke all on public.solicitudes_familia from anon, authenticated;

-- El correo y el nombre que trae la sesión de Google (los celulares «anónimos» no tienen)
create or replace function public.familia_quien_google() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('correo', u.email,
    'nombre', coalesce(u.raw_user_meta_data ->> 'full_name', u.raw_user_meta_data ->> 'name', split_part(u.email, '@', 1)))
  from auth.users u where u.id = auth.uid() and u.email is not null and u.email <> ''
$$;

-- La dueña: el código del QR fijo de la tienda (se crea la primera vez; «nuevo» lo cambia y el viejo deja de servir)
create or replace function public.familia_qr(p_nuevo boolean default false) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare
  m public.miembros := public.mi_miembro();
  c text;
begin
  if m.uid is null or m.rol <> 'ADMIN' then raise exception 'Solo la administradora'; end if;
  select codigo_familia into c from public.tiendas where id = m.tienda_id;
  if c is null or p_nuevo then
    loop
      c := upper(substr(translate(encode(gen_random_bytes(12), 'base64'), '+/=0O1Il', ''), 1, 10));
      exit when length(c) = 10 and not exists (select 1 from public.tiendas where codigo_familia = c);
    end loop;
    update public.tiendas set codigo_familia = c where id = m.tienda_id;
  end if;
  return c;
end $$;

-- La persona (entró con Google) pide entrar como familia con el código del QR. Si ya la aceptaron, sigue derecho.
create or replace function public.familia_solicitar(p_codigo text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  yo uuid := auth.uid();
  g jsonb := public.familia_quien_google();
  t record;
begin
  if yo is null or g is null then raise exception 'Primero entre con su cuenta de Google'; end if;
  if exists (select 1 from public.miembros where uid = yo) then
    raise exception 'Esta cuenta ya es de un celular de la tienda; use otra cuenta de Google para la familia';
  end if;
  delete from public.intentos_codigo where creado < now() - interval '15 minutes';
  if (select count(*) from public.intentos_codigo where uid = yo) >= 5 then raise exception 'Demasiados intentos. Espere 15 minutos.'; end if;
  select id, nombre into t from public.tiendas where codigo_familia = upper(trim(coalesce(p_codigo, ''))) and not coalesce(suspendida, false);
  if t.id is null then
    insert into public.intentos_codigo (uid) values (yo);
    raise exception 'Ese QR no es de ninguna tienda (o la dueña lo cambió). Pídale el QR nuevo.';
  end if;
  if exists (select 1 from public.familia_celulares where uid = yo and tienda_id = t.id and activo) then
    return jsonb_build_object('estado', 'ACEPTADA', 'tienda', t.nombre);
  end if;
  insert into public.solicitudes_familia (tienda_id, uid, correo, nombre) values (t.id, yo, g ->> 'correo', left(g ->> 'nombre', 80))
  on conflict (tienda_id, uid) do update set estado = 'PENDIENTE', creado = now(), correo = excluded.correo, nombre = excluded.nombre, resuelto = null
  where public.solicitudes_familia.estado <> 'PENDIENTE';
  return jsonb_build_object('estado', 'PENDIENTE', 'tienda', t.nombre);
end $$;

-- ¿Ya me aceptaron? (la última solicitud de esta cuenta)
create or replace function public.familia_mi_solicitud() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('estado', s.estado, 'tienda', t.nombre)
  from public.solicitudes_familia s join public.tiendas t on t.id = s.tienda_id
  where s.uid = auth.uid() order by s.creado desc limit 1
$$;

-- La dueña: las solicitudes por responder
create or replace function public.familia_solicitudes() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  m public.miembros := public.mi_miembro();
begin
  if m.uid is null or m.rol <> 'ADMIN' then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'correo', s.correo, 'nombre', s.nombre, 'creado', s.creado) order by s.creado)
    from public.solicitudes_familia s where s.tienda_id = m.tienda_id and s.estado = 'PENDIENTE'), '[]'::jsonb);
end $$;

-- La dueña acepta: escoge quién es (una persona marcada como familia) y queda para siempre en esa cuenta de Google
create or replace function public.familia_aceptar(p_solicitud uuid, p_cliente uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  m public.miembros := public.mi_miembro();
  s public.solicitudes_familia;
begin
  if m.uid is null or m.rol <> 'ADMIN' then raise exception 'Solo la administradora'; end if;
  select * into s from public.solicitudes_familia where id = p_solicitud and tienda_id = m.tienda_id for update;
  if s.id is null then raise exception 'Esa solicitud no existe'; end if;
  if not exists (select 1 from public.clientes x where x.id = p_cliente and x.tienda_id = m.tienda_id and x.borrado = 0 and x.familia = 1) then
    raise exception 'Esa persona no está marcada como de la familia (o todavía no se ha enviado a la nube)';
  end if;
  insert into public.familia_celulares (uid, tienda_id, cliente_id, nombre_celular, correo)
  values (s.uid, m.tienda_id, p_cliente, left(coalesce(s.nombre, ''), 60), s.correo)
  on conflict (uid) do update set tienda_id = excluded.tienda_id, cliente_id = excluded.cliente_id, activo = true, correo = excluded.correo;
  update public.solicitudes_familia set estado = 'ACEPTADA', cliente_id = p_cliente, resuelto = now() where id = s.id;
end $$;

create or replace function public.familia_rechazar(p_solicitud uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  m public.miembros := public.mi_miembro();
begin
  if m.uid is null or m.rol <> 'ADMIN' then raise exception 'Solo la administradora'; end if;
  update public.solicitudes_familia set estado = 'RECHAZADA', resuelto = now() where id = p_solicitud and tienda_id = m.tienda_id;
end $$;

-- familia_yo también devuelve el id de la tienda (para guardarla en el celular)
create or replace function public.familia_yo() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  f public.familia_celulares := public.familia_yo_celular();
  c record;
  pend bigint;
begin
  if f.uid is null then raise exception 'Esta cuenta ya no está vinculada como de la familia. Pídale a la dueña que la acepte otra vez.'; end if;
  select x.nombre, x.cupo, x.activo, x.familia, coalesce(x.familia_opciones, 'PAGADO,FIADO,CASA') opciones into c
    from public.clientes x where x.id = f.cliente_id and x.borrado = 0;
  if c.nombre is null or coalesce(c.familia, 0) <> 1 then raise exception 'La dueña ya no lo tiene como de la familia. Hable con ella.'; end if;
  select coalesce(sum(total), 0) into pend from public.pedidos_familia
   where cliente_id = f.cliente_id and forma = 'FIADO' and estado in ('PENDIENTE', 'TOMADO');
  return jsonb_build_object(
    'tienda', (select nombre from public.tiendas where id = f.tienda_id), 'tienda_id', f.tienda_id,
    'cliente_id', f.cliente_id, 'nombre', c.nombre, 'cupo', c.cupo, 'activo', c.activo = 1,
    'opciones', string_to_array(c.opciones, ','),
    'debe', public.familia_saldo(f.cliente_id), 'fiado_pendiente', pend,
    'caja_abierta', exists (select 1 from public.turnos t where t.tienda_id = f.tienda_id and t.cerrado is null and t.borrado = 0),
    'pedidos', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'creado', p.creado, 'total', p.total, 'forma', p.forma,
        'medio', p.medio, 'estado', p.estado, 'nota', p.nota, 'lineas', p.lineas) order by p.creado desc)
      from (select * from public.pedidos_familia where cliente_id = f.cliente_id order by creado desc limit 20) p), '[]'::jsonb));
end $$;

-- La lista de la dueña muestra también el correo de cada cuenta
create or replace function public.familia_celulares_lista() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  m public.miembros := public.mi_miembro();
begin
  if m.uid is null or m.rol <> 'ADMIN' then raise exception 'Solo la administradora'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('uid', f.uid, 'cliente_id', f.cliente_id, 'nombre', c.nombre,
      'nombre_celular', coalesce(f.correo, f.nombre_celular), 'creado', f.creado) order by f.creado)
    from public.familia_celulares f left join public.clientes c on c.id = f.cliente_id
   where f.tienda_id = m.tienda_id and f.activo), '[]'::jsonb);
end $$;

do $$
declare fn text;
begin
  foreach fn in array array['familia_qr(boolean)', 'familia_solicitar(text)', 'familia_mi_solicitud()', 'familia_solicitudes()',
    'familia_aceptar(uuid, uuid)', 'familia_rechazar(uuid)', 'familia_yo()', 'familia_celulares_lista()'] loop
    execute format('revoke all on function public.%s from public, anon', fn);
    execute format('grant execute on function public.%s to authenticated', fn);
  end loop;
end $$;
revoke all on function public.familia_quien_google() from public, anon, authenticated;
