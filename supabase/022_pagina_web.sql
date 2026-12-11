-- =============================================================================================================
-- InvenLote · 022: la página web de cada tienda (…/invenlote-movil/t/<nombre-corto>).
--  · Cualquiera ve los productos con foto y precio. Lo agotado sale «Agotado»: nunca cuánto queda, ni costos.
--  · El cliente pide para recoger en la tienda: el pedido llega a la caja (y él puede avisar por WhatsApp).
--  · La dueña enciende la página, escoge la dirección, el WhatsApp y el horario, y oculta productos.
-- Se corre DESPUÉS de 021, una sola vez.
-- =============================================================================================================
create table if not exists public.paginas_web (
  tienda_id uuid primary key references public.tiendas(id) on delete cascade,
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) between 3 and 40),
  activa boolean not null default false,
  whatsapp text not null default '' check (whatsapp ~ '^[0-9]{0,15}$'),
  mensaje text not null default '' check (length(mensaje) <= 200),
  ocultos uuid[] not null default '{}',
  actualizado timestamptz not null default now()
);
alter table public.paginas_web enable row level security; -- cerrada: solo por las funciones de abajo

create table if not exists public.pedidos_web (
  id uuid primary key,
  tienda_id uuid not null references public.tiendas(id) on delete cascade,
  numero int not null,
  cliente text not null check (length(cliente) between 2 and 60),
  celular text not null check (celular ~ '^[0-9]{7,15}$'),
  nota text not null default '' check (length(nota) <= 200),
  lineas jsonb not null,
  total bigint not null,
  estado text not null default 'NUEVO' check (estado in ('NUEVO', 'VISTO', 'LISTO', 'ENTREGADO', 'CANCELADO')),
  creado timestamptz not null default now(),
  cambiado timestamptz not null default now(),
  unique (tienda_id, numero)
);
create index if not exists pedidos_web_tienda on public.pedidos_web (tienda_id, creado desc);
create index if not exists pedidos_web_celular on public.pedidos_web (celular, creado desc);
alter table public.pedidos_web enable row level security;

-- ---------- La tienda (desde la app) ----------

-- La configuración de la página de esta tienda (null si nunca la ha creado). Cualquier celular de la tienda la puede ver.
create or replace function public.web_mi_pagina() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  m public.miembros := public.mi_miembro();
  p public.paginas_web;
begin
  if m.uid is null then raise exception 'Este celular no está en una tienda'; end if;
  select * into p from public.paginas_web where tienda_id = m.tienda_id;
  if p.tienda_id is null then return null; end if;
  return jsonb_build_object('slug', p.slug, 'activa', p.activa, 'whatsapp', p.whatsapp, 'mensaje', p.mensaje,
    'ocultos', to_jsonb(p.ocultos));
end $$;

-- La administradora guarda la página. La dirección (slug) es única entre todas las tiendas.
create or replace function public.web_guardar(p_activa boolean, p_slug text, p_whatsapp text, p_mensaje text) returns void
language plpgsql security definer set search_path = public as $$
declare
  m public.miembros := public.mi_miembro();
  s text := lower(trim(coalesce(p_slug, '')));
  w text := regexp_replace(coalesce(p_whatsapp, ''), '\D', '', 'g');
begin
  if m.uid is null or m.rol <> 'ADMIN' then raise exception 'Solo la administradora puede cambiar la página'; end if;
  if s !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or length(s) not between 3 and 40 then
    raise exception 'La dirección lleva de 3 a 40 letras sin tildes, números o guiones (ej. tienda-la-florida)';
  end if;
  if s in ('app', 'admin', 'api', 'www', 'tienda', 'invenlote', 'domiruta', 'soporte', 'ayuda') then
    raise exception 'Esa dirección no se puede usar. Escoja otra.';
  end if;
  if length(w) = 10 then w := '57' || w; end if; -- celular colombiano sin el 57
  if p_activa and length(w) < 10 then raise exception 'Escriba el WhatsApp de la tienda para recibir los avisos'; end if;
  if exists (select 1 from public.paginas_web where slug = s and tienda_id <> m.tienda_id) then
    raise exception 'Esa dirección ya la tiene otra tienda. Escoja otra.';
  end if;
  insert into public.paginas_web (tienda_id, slug, activa, whatsapp, mensaje)
  values (m.tienda_id, s, coalesce(p_activa, false), w, left(trim(coalesce(p_mensaje, '')), 200))
  on conflict (tienda_id) do update set slug = excluded.slug, activa = excluded.activa, whatsapp = excluded.whatsapp,
    mensaje = excluded.mensaje, actualizado = now();
end $$;

-- La administradora oculta (o vuelve a mostrar) un producto en la página
create or replace function public.web_ocultar(p_producto uuid, p_oculto boolean) returns void
language plpgsql security definer set search_path = public as $$
declare
  m public.miembros := public.mi_miembro();
begin
  if m.uid is null or m.rol <> 'ADMIN' then raise exception 'Solo la administradora puede cambiar la página'; end if;
  if not exists (select 1 from public.paginas_web where tienda_id = m.tienda_id) then
    raise exception 'Primero guarde la página web';
  end if;
  update public.paginas_web set
    ocultos = case when p_oculto then array(select distinct unnest(ocultos || p_producto))
                   else array_remove(ocultos, p_producto) end,
    actualizado = now()
  where tienda_id = m.tienda_id;
end $$;

-- Los pedidos de la página: los que faltan por entregar y los de los últimos 2 días
create or replace function public.web_pedidos() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  m public.miembros := public.mi_miembro();
begin
  if m.uid is null then raise exception 'Este celular no está en una tienda'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', w.id, 'numero', w.numero, 'cliente', w.cliente, 'celular', w.celular,
      'nota', w.nota, 'lineas', w.lineas, 'total', w.total, 'estado', w.estado, 'creado', w.creado) order by w.creado desc)
    from public.pedidos_web w
    where w.tienda_id = m.tienda_id
      and (w.estado in ('NUEVO', 'VISTO', 'LISTO') or w.creado > now() - interval '2 days')), '[]'::jsonb);
end $$;

create or replace function public.web_pedido_estado(p_id uuid, p_estado text) returns void
language plpgsql security definer set search_path = public as $$
declare
  m public.miembros := public.mi_miembro();
begin
  if m.uid is null then raise exception 'Este celular no está en una tienda'; end if;
  if p_estado not in ('VISTO', 'LISTO', 'ENTREGADO', 'CANCELADO') then raise exception 'Estado no válido'; end if;
  update public.pedidos_web set estado = p_estado, cambiado = now()
  where id = p_id and tienda_id = m.tienda_id and estado not in ('ENTREGADO', 'CANCELADO');
  if not found then raise exception 'Ese pedido ya se entregó o se canceló'; end if;
end $$;

-- ---------- La página pública (sin cuenta: la llama cualquiera con la llave pública) ----------

create or replace function public.web_pagina_activa(p_slug text) returns public.paginas_web
language sql stable security definer set search_path = public as $$
  select p.* from public.paginas_web p join public.tiendas t on t.id = p.tienda_id
  where p.slug = lower(trim(coalesce(p_slug, ''))) and p.activa and not t.suspendida
$$;

-- Los productos que se muestran: activos, no borrados y no ocultos
create or replace function public.web_visibles(p public.paginas_web) returns setof public.productos
language sql stable security definer set search_path = public as $$
  select pr.* from public.productos pr
  where pr.tienda_id = p.tienda_id and pr.borrado = 0 and pr.activo = 1 and not (pr.id = any (p.ocultos))
$$;

create or replace function public.web_tienda(p_slug text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  p public.paginas_web := public.web_pagina_activa(p_slug);
  n public.negocio;
begin
  if p.tienda_id is null then return null; end if;
  select * into n from public.negocio where tienda_id = p.tienda_id and borrado = 0 order by cambiado desc limit 1;
  return jsonb_build_object(
    'nombre', coalesce(nullif(n.nombre, ''), (select nombre from public.tiendas where id = p.tienda_id)),
    'direccion', coalesce(n.direccion, ''), 'ciudad', coalesce(n.ciudad, ''), 'logo', n.logo,
    'whatsapp', p.whatsapp, 'mensaje', p.mensaje,
    'categorias', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'nombre', c.nombre, 'foto', c.foto) order by c.nombre)
      from public.categorias c where c.tienda_id = p.tienda_id and c.borrado = 0
        and exists (select 1 from public.web_visibles(p) v where v.categoria_id = c.id)), '[]'::jsonb),
    -- «hay»: si queda algo (nunca cuánto)
    'productos', coalesce((select jsonb_agg(jsonb_build_object('id', v.id, 'nombre', v.nombre, 'precio', v.precio_venta,
        'unidad', v.unidad, 'categoria_id', v.categoria_id, 'con_foto', v.foto is not null and v.foto <> '',
        'hay', coalesce((select sum(mv.cantidad) from public.movimientos mv where mv.producto_id = v.id and mv.borrado = 0), 0) > 0)
        order by v.nombre)
      from public.web_visibles(p) v), '[]'::jsonb));
end $$;

-- Las fotos se piden de a poco (las que se están viendo), para no bajar todo de una vez
create or replace function public.web_fotos(p_slug text, p_ids uuid[]) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  p public.paginas_web := public.web_pagina_activa(p_slug);
begin
  if p.tienda_id is null or coalesce(array_length(p_ids, 1), 0) = 0 then return '{}'::jsonb; end if;
  if array_length(p_ids, 1) > 40 then raise exception 'Máximo 40 fotos a la vez'; end if;
  return coalesce((select jsonb_object_agg(v.id, v.foto) from public.web_visibles(p) v
    where v.id = any (p_ids) and v.foto is not null and v.foto <> ''), '{}'::jsonb);
end $$;

-- El cliente pide. Los precios los pone la tienda (no lo que diga la página). Se puede reintentar con el mismo id.
create or replace function public.web_pedir(p_slug text, p_id uuid, p_cliente text, p_celular text, p_nota text, p_lineas jsonb)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  p public.paginas_web := public.web_pagina_activa(p_slug);
  cel text := regexp_replace(coalesce(p_celular, ''), '\D', '', 'g');
  nom text := trim(coalesce(p_cliente, ''));
  ya public.pedidos_web;
  l jsonb;
  pr public.productos;
  cant numeric;
  lineas jsonb := '[]'::jsonb;
  total bigint := 0;
  n int;
begin
  if p.tienda_id is null then raise exception 'Esta tienda no está recibiendo pedidos por la página'; end if;
  select * into ya from public.pedidos_web where id = p_id;
  if ya.id is not null then
    if ya.tienda_id <> p.tienda_id then raise exception 'Pedido no válido'; end if;
    return jsonb_build_object('id', ya.id, 'numero', ya.numero, 'total', ya.total);
  end if;
  if length(nom) < 2 then raise exception 'Escriba su nombre'; end if;
  if length(cel) = 10 then cel := '57' || cel; end if;
  if cel !~ '^[0-9]{10,15}$' then raise exception 'Escriba su número de celular'; end if;
  if jsonb_typeof(p_lineas) <> 'array' or jsonb_array_length(p_lineas) = 0 then raise exception 'El pedido está vacío'; end if;
  if jsonb_array_length(p_lineas) > 60 then raise exception 'Máximo 60 productos por pedido'; end if;
  -- frenos para que nadie llene la tienda de pedidos falsos
  if (select count(*) from public.pedidos_web where celular = cel and estado = 'NUEVO') >= 3 then
    raise exception 'Ya tiene pedidos esperando. Espere a que la tienda los vea.';
  end if;
  if (select count(*) from public.pedidos_web where tienda_id = p.tienda_id and creado > now() - interval '10 minutes') >= 40 then
    raise exception 'La tienda está recibiendo muchos pedidos. Intente en unos minutos.';
  end if;
  for l in select * from jsonb_array_elements(p_lineas) loop
    begin
      cant := (l ->> 'cantidad')::numeric;
    exception when others then
      raise exception 'Cantidad no válida';
    end;
    select v.* into pr from public.web_visibles(p) v where v.id = (l ->> 'producto_id')::uuid;
    if pr.id is null then raise exception 'Un producto ya no está en la página. Actualice la página.'; end if;
    if cant is null or cant <= 0 or cant > 999 or (pr.unidad = 'UND' and cant <> trunc(cant)) then
      raise exception 'Cantidad no válida para %', pr.nombre;
    end if;
    lineas := lineas || jsonb_build_object('producto_id', pr.id, 'nombre', pr.nombre, 'unidad', pr.unidad,
      'cantidad', cant, 'precio', pr.precio_venta, 'total', round(cant * pr.precio_venta)::bigint);
    total := total + round(cant * pr.precio_venta)::bigint;
  end loop;
  perform pg_advisory_xact_lock(hashtext(p.tienda_id::text));
  select coalesce(max(numero), 0) + 1 into n from public.pedidos_web where tienda_id = p.tienda_id;
  insert into public.pedidos_web (id, tienda_id, numero, cliente, celular, nota, lineas, total)
  values (p_id, p.tienda_id, n, left(nom, 60), cel, left(trim(coalesce(p_nota, '')), 200), lineas, total);
  return jsonb_build_object('id', p_id, 'numero', n, 'total', total);
end $$;

-- El cliente mira cómo va su pedido (el id solo lo conoce quien lo hizo)
create or replace function public.web_ver_pedido(p_slug text, p_id uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('numero', w.numero, 'estado', w.estado, 'total', w.total)
  from public.pedidos_web w join public.paginas_web p on p.tienda_id = w.tienda_id
  where w.id = p_id and p.slug = lower(trim(coalesce(p_slug, '')))
$$;

do $$
declare fn text;
begin
  foreach fn in array array['web_mi_pagina()', 'web_guardar(boolean, text, text, text)', 'web_ocultar(uuid, boolean)',
    'web_pedidos()', 'web_pedido_estado(uuid, text)'] loop
    execute format('revoke all on function public.%s from public, anon', fn);
    execute format('grant execute on function public.%s to authenticated', fn);
  end loop;
  foreach fn in array array['web_tienda(text)', 'web_fotos(text, uuid[])', 'web_pedir(text, uuid, text, text, text, jsonb)',
    'web_ver_pedido(text, uuid)'] loop
    execute format('revoke all on function public.%s from public', fn);
    execute format('grant execute on function public.%s to anon, authenticated', fn);
  end loop;
  foreach fn in array array['web_pagina_activa(text)', 'web_visibles(public.paginas_web)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', fn);
  end loop;
end $$;
