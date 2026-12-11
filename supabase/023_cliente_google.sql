-- =============================================================================================================
-- InvenLote · 023: el cliente de la página web puede entrar con su Google.
--  Así sus pedidos quedan en su cuenta (los ve desde cualquier teléfono) y no tiene que escribir su nombre cada vez.
--  Sin cuenta se sigue pidiendo igual que antes.
-- Se corre DESPUÉS de 022, una sola vez.
-- =============================================================================================================
alter table public.pedidos_web add column if not exists cliente_uid uuid;
create index if not exists pedidos_web_cliente on public.pedidos_web (cliente_uid, creado desc) where cliente_uid is not null;

-- El cliente pide (la misma de 022; ahora guarda su cuenta si entró con Google). Los precios los pone la tienda (no lo que diga la página). Se puede reintentar con el mismo id.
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
  insert into public.pedidos_web (id, tienda_id, numero, cliente, celular, nota, lineas, total, cliente_uid)
  values (p_id, p.tienda_id, n, left(nom, 60), cel, left(trim(coalesce(p_nota, '')), 200), lineas, total, auth.uid());
  return jsonb_build_object('id', p_id, 'numero', n, 'total', total);
end $$;


-- Los pedidos que el cliente hizo con su cuenta en esta tienda (los últimos 20)
create or replace function public.web_mis_pedidos(p_slug text) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by x ->> 'creado' desc), '[]'::jsonb) from (
    select jsonb_build_object('id', w.id, 'numero', w.numero, 'total', w.total, 'estado', w.estado, 'creado', w.creado,
      'lineas', (select coalesce(jsonb_agg(jsonb_build_object('producto_id', l ->> 'producto_id', 'cantidad', (l ->> 'cantidad')::numeric)), '[]'::jsonb)
                 from jsonb_array_elements(w.lineas) l)) as x
    from public.pedidos_web w join public.paginas_web p on p.tienda_id = w.tienda_id
    where auth.uid() is not null and w.cliente_uid = auth.uid() and p.slug = lower(trim(coalesce(p_slug, '')))
    order by w.creado desc limit 20
  ) t
$$;

revoke all on function public.web_mis_pedidos(text) from public, anon;
grant execute on function public.web_mis_pedidos(text) to authenticated;
revoke all on function public.web_pedir(text, uuid, text, text, text, jsonb) from public;
grant execute on function public.web_pedir(text, uuid, text, text, text, jsonb) to anon, authenticated;
