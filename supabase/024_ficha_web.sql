-- =============================================================================================================
-- InvenLote · 024: la ficha de cada producto en la página web (como en las tiendas grandes).
--  · La administradora le pone a un producto: marca, descripción, características (Contenido: 500 g…) y hasta 4 fotos más.
--  · Solo vive en la nube y solo se usa en la página: no cambia el producto de la caja ni la sincronización.
--  · La página pública la ve sin cuenta, y solo de productos que se muestran.
-- Se corre DESPUÉS de 023, una sola vez.
-- =============================================================================================================
create table if not exists public.fichas_web (
  producto_id uuid primary key references public.productos(id) on delete cascade,
  tienda_id uuid not null references public.tiendas(id) on delete cascade,
  marca text not null default '' check (length(marca) <= 60),
  descripcion text not null default '' check (length(descripcion) <= 800),
  caracteristicas jsonb not null default '[]' check (jsonb_typeof(caracteristicas) = 'array' and jsonb_array_length(caracteristicas) <= 12),
  fotos text[] not null default '{}' check (coalesce(array_length(fotos, 1), 0) <= 4),
  actualizado timestamptz not null default now()
);
create index if not exists fichas_web_tienda on public.fichas_web (tienda_id);
alter table public.fichas_web enable row level security; -- cerrada: solo por las funciones de abajo

create or replace function public.web_ficha_json(f public.fichas_web) returns jsonb
language sql immutable set search_path = public as $$
  select case when f.producto_id is null then null else jsonb_build_object('marca', f.marca, 'descripcion', f.descripcion,
    'caracteristicas', f.caracteristicas, 'fotos', to_jsonb(f.fotos)) end
$$;

-- La ficha de un producto de esta tienda (desde la app). null si no tiene.
create or replace function public.web_ficha_mia(p_producto uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  m public.miembros := public.mi_miembro();
  f public.fichas_web;
begin
  if m.uid is null then raise exception 'Este celular no está en una tienda'; end if;
  select * into f from public.fichas_web where producto_id = p_producto and tienda_id = m.tienda_id;
  return public.web_ficha_json(f);
end $$;

-- La administradora guarda la ficha. Todo vacío = se borra.
create or replace function public.web_guardar_ficha(p_producto uuid, p_marca text, p_descripcion text, p_caracteristicas jsonb, p_fotos text[])
returns void
language plpgsql security definer set search_path = public as $$
declare
  m public.miembros := public.mi_miembro();
  mar text := left(trim(coalesce(p_marca, '')), 60);
  des text := left(trim(coalesce(p_descripcion, '')), 800);
  car jsonb := '[]'::jsonb;
  c jsonb;
  fotos text[] := coalesce(p_fotos, '{}');
  f text;
begin
  if m.uid is null or m.rol <> 'ADMIN' then raise exception 'Solo la administradora puede cambiar la página'; end if;
  if not exists (select 1 from public.productos where id = p_producto and tienda_id = m.tienda_id and borrado = 0) then
    raise exception 'Ese producto no es de esta tienda';
  end if;
  if p_caracteristicas is not null and jsonb_typeof(p_caracteristicas) = 'array' then
    for c in select * from jsonb_array_elements(p_caracteristicas) loop
      if jsonb_typeof(c) = 'object' and trim(coalesce(c ->> 'nombre', '')) <> '' and trim(coalesce(c ->> 'valor', '')) <> '' then
        car := car || jsonb_build_object('nombre', left(trim(c ->> 'nombre'), 40), 'valor', left(trim(c ->> 'valor'), 120));
      end if;
    end loop;
  end if;
  if jsonb_array_length(car) > 12 then raise exception 'Máximo 12 características'; end if;
  if coalesce(array_length(fotos, 1), 0) > 4 then raise exception 'Máximo 4 fotos más'; end if;
  foreach f in array fotos loop
    if f !~ '^data:image/(jpeg|png|webp);base64,' then raise exception 'Una foto no es válida'; end if;
    if length(f) > 450000 then raise exception 'Una foto es muy pesada'; end if;
  end loop;
  if mar = '' and des = '' and jsonb_array_length(car) = 0 and coalesce(array_length(fotos, 1), 0) = 0 then
    delete from public.fichas_web where producto_id = p_producto and tienda_id = m.tienda_id;
    return;
  end if;
  insert into public.fichas_web (producto_id, tienda_id, marca, descripcion, caracteristicas, fotos)
  values (p_producto, m.tienda_id, mar, des, car, fotos)
  on conflict (producto_id) do update set marca = excluded.marca, descripcion = excluded.descripcion,
    caracteristicas = excluded.caracteristicas, fotos = excluded.fotos, actualizado = now()
  where public.fichas_web.tienda_id = m.tienda_id;
end $$;

-- La página pública: la ficha de un producto que se muestra (sin cuenta)
create or replace function public.web_ficha(p_slug text, p_producto uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  p public.paginas_web := public.web_pagina_activa(p_slug);
  f public.fichas_web;
begin
  if p.tienda_id is null then return null; end if;
  select fw.* into f from public.fichas_web fw
  where fw.producto_id = p_producto and fw.tienda_id = p.tienda_id
    and exists (select 1 from public.web_visibles(p) v where v.id = p_producto);
  return public.web_ficha_json(f);
end $$;

do $$
declare fn text;
begin
  foreach fn in array array['web_ficha_mia(uuid)', 'web_guardar_ficha(uuid, text, text, jsonb, text[])'] loop
    execute format('revoke all on function public.%s from public, anon', fn);
    execute format('grant execute on function public.%s to authenticated', fn);
  end loop;
  execute 'revoke all on function public.web_ficha(text, uuid) from public';
  execute 'grant execute on function public.web_ficha(text, uuid) to anon, authenticated';
  execute 'revoke all on function public.web_ficha_json(public.fichas_web) from public, anon, authenticated';
end $$;
