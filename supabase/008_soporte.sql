-- =============================================================================================================
-- InvenLote · soporte: cada tienda le escribe al proveedor (texto y fotos de las fallas) y él responde.
-- Se corre DESPUÉS de 007_panel_proveedor.sql, una sola vez, en Supabase › SQL Editor.
-- Las fotos se borran solas a las 24 horas y los mensajes a los 90 días: el soporte nunca llena la base.
-- =============================================================================================================

create table if not exists public.soporte_mensajes (
  id uuid primary key default gen_random_uuid(),
  tienda_id uuid not null references public.tiendas(id) on delete cascade,
  de_proveedor boolean not null default false,
  autor text not null check (length(autor) between 1 and 60),
  uid uuid,
  texto text not null default '' check (length(texto) <= 2000),
  foto text check (foto is null or (foto like 'data:image/jpeg;base64,%' and length(foto) <= 450000)),
  foto_vence timestamptz,
  tenia_foto boolean not null default false,
  datos jsonb check (datos is null or length(datos::text) <= 4000),
  creado timestamptz not null default now(),
  leido timestamptz,
  check (length(texto) > 0 or foto is not null or tenia_foto) -- una foto sola es válida aunque ya se haya borrado
);
create index if not exists soporte_tienda_creado on public.soporte_mensajes (tienda_id, creado);
create index if not exists soporte_fotos_vencen on public.soporte_mensajes (foto_vence) where foto is not null;
alter table public.soporte_mensajes enable row level security;
revoke all on public.soporte_mensajes from anon, authenticated;

-- Borra las fotos de más de 24 horas y los mensajes de más de 90 días. Lo llama cada función del soporte
-- (así no depende de tareas programadas) y es barato: usa los índices.
create or replace function public.soporte_limpiar() returns void
language sql security definer set search_path = public as $$
  update public.soporte_mensajes set foto = null where foto is not null and foto_vence < now();
  delete from public.soporte_mensajes where creado < now() - interval '90 days';
$$;

-- La tienda de este celular para el soporte. A propósito NO usa mi_miembro(): una tienda suspendida
-- también tiene que poder escribirle al proveedor (justo ahí es cuando más lo necesita).
create or replace function public.soporte_mi_tienda() returns uuid
language sql stable security definer set search_path = public as $$
  select m.tienda_id from public.miembros m where m.uid = auth.uid() and m.activo
$$;

create or replace function public.soporte_fila(s public.soporte_mensajes) returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_object('id', s.id, 'de_proveedor', s.de_proveedor, 'autor', s.autor, 'texto', s.texto, 'foto', s.foto,
    'foto_vence', s.foto_vence, 'tenia_foto', s.tenia_foto, 'datos', s.datos, 'creado', s.creado, 'leido', s.leido)
$$;

-- ---------- lado de la tienda ----------

create or replace function public.soporte_enviar(p_autor text, p_texto text, p_foto text default null, p_datos jsonb default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  t uuid := public.soporte_mi_tienda();
  s public.soporte_mensajes;
begin
  if t is null then raise exception 'Este celular no está vinculado a una tienda'; end if;
  perform public.soporte_limpiar();
  if (select count(*) from public.soporte_mensajes where tienda_id = t and not de_proveedor and creado > now() - interval '1 hour') >= 60 then
    raise exception 'Son muchos mensajes seguidos. Espere un rato y vuelva a escribir.';
  end if;
  insert into public.soporte_mensajes (tienda_id, de_proveedor, autor, uid, texto, foto, foto_vence, tenia_foto, datos)
  values (t, false, left(coalesce(nullif(trim(p_autor), ''), 'Tienda'), 60), auth.uid(), left(coalesce(trim(p_texto), ''), 2000),
          p_foto, case when p_foto is not null then now() + interval '24 hours' end, p_foto is not null, p_datos)
  returning * into s;
  return public.soporte_fila(s);
end $$;

-- La conversación de mi tienda (desde una fecha, para ir trayendo solo lo nuevo). Marca leídas las respuestas.
create or replace function public.soporte_mios(p_desde timestamptz default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  t uuid := public.soporte_mi_tienda();
  r jsonb;
begin
  if t is null then raise exception 'Este celular no está vinculado a una tienda'; end if;
  perform public.soporte_limpiar();
  select coalesce(jsonb_agg(public.soporte_fila(s) order by s.creado), '[]'::jsonb) into r
  from public.soporte_mensajes s where s.tienda_id = t and (p_desde is null or s.creado > p_desde);
  update public.soporte_mensajes set leido = now() where tienda_id = t and de_proveedor and leido is null;
  return r;
end $$;

-- Cuántas respuestas del proveedor no ha visto la tienda (para el aviso en el menú y la notificación).
create or replace function public.soporte_sin_leer() returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from public.soporte_mensajes where tienda_id = public.soporte_mi_tienda() and de_proveedor and leido is null
$$;

-- ---------- lado del proveedor ----------

-- Las conversaciones: cada tienda con su último mensaje y cuántos no ha leído él.
create or replace function public.proveedor_soporte_lista() returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not public.es_proveedor() then raise exception 'Solo el proveedor de InvenLote puede ver esto'; end if;
  perform public.soporte_limpiar();
  return coalesce((
    select jsonb_agg(x order by x ->> 'ultimo' desc nulls last) from (
      select jsonb_build_object('tienda_id', t.id, 'tienda', t.nombre,
        'sin_leer', (select count(*) from public.soporte_mensajes s where s.tienda_id = t.id and not s.de_proveedor and s.leido is null),
        'ultimo', (select max(s.creado) from public.soporte_mensajes s where s.tienda_id = t.id),
        'ultimo_texto', (select case when s.texto <> '' then s.texto else '📷 Foto' end from public.soporte_mensajes s
                         where s.tienda_id = t.id order by s.creado desc limit 1)) x
      from public.tiendas t) y), '[]'::jsonb);
end $$;

create or replace function public.proveedor_soporte_mensajes(p_tienda uuid, p_desde timestamptz default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r jsonb;
begin
  if not public.es_proveedor() then raise exception 'Solo el proveedor de InvenLote puede ver esto'; end if;
  perform public.soporte_limpiar();
  select coalesce(jsonb_agg(public.soporte_fila(s) order by s.creado), '[]'::jsonb) into r
  from public.soporte_mensajes s where s.tienda_id = p_tienda and (p_desde is null or s.creado > p_desde);
  update public.soporte_mensajes set leido = now() where tienda_id = p_tienda and not de_proveedor and leido is null;
  return r;
end $$;

create or replace function public.proveedor_soporte_responder(p_tienda uuid, p_texto text, p_foto text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare s public.soporte_mensajes;
begin
  if not public.es_proveedor() then raise exception 'Solo el proveedor de InvenLote puede hacer esto'; end if;
  if not exists (select 1 from public.tiendas where id = p_tienda) then raise exception 'Esa tienda no existe'; end if;
  perform public.soporte_limpiar();
  insert into public.soporte_mensajes (tienda_id, de_proveedor, autor, uid, texto, foto, foto_vence, tenia_foto)
  values (p_tienda, true, 'Soporte InvenLote', auth.uid(), left(coalesce(trim(p_texto), ''), 2000), p_foto,
          case when p_foto is not null then now() + interval '24 hours' end, p_foto is not null)
  returning * into s;
  return public.soporte_fila(s);
end $$;

-- Mensajes que el proveedor no ha leído, de todas las tiendas (para su notificación).
create or replace function public.proveedor_soporte_sin_leer() returns int
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.es_proveedor() then return 0; end if;
  return (select count(*)::int from public.soporte_mensajes where not de_proveedor and leido is null);
end $$;

do $$
declare f text;
begin
  foreach f in array array['soporte_limpiar()', 'soporte_mi_tienda()', 'soporte_fila(public.soporte_mensajes)', 'soporte_enviar(text, text, text, jsonb)',
                           'soporte_mios(timestamptz)', 'soporte_sin_leer()', 'proveedor_soporte_lista()', 'proveedor_soporte_mensajes(uuid, timestamptz)',
                           'proveedor_soporte_responder(uuid, text, text)', 'proveedor_soporte_sin_leer()'] loop
    execute format('revoke all on function public.%s from public, anon', f);
  end loop;
  foreach f in array array['soporte_enviar(text, text, text, jsonb)', 'soporte_mios(timestamptz)', 'soporte_sin_leer()',
                           'proveedor_soporte_lista()', 'proveedor_soporte_mensajes(uuid, timestamptz)',
                           'proveedor_soporte_responder(uuid, text, text)', 'proveedor_soporte_sin_leer()'] loop
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
