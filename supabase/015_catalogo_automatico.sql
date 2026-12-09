-- =============================================================================================================
-- InvenLote · 015: el catálogo común se llena solo y se puede recorrer.
--  · Cada producto con código de fábrica que guarde cualquier tienda entra al catálogo si todavía no estaba.
--    Si ya estaba, solo se completa lo que le falte (foto, categoría, paca); el nombre no se cambia.
--  · Cualquier celular unido a una tienda puede ver la lista (con buscador) para agregar varios de una vez.
-- Nunca lleva precios, costos ni cantidades. Se corre DESPUÉS de 014_foto_paca.sql, una sola vez.
-- =============================================================================================================

create or replace function public.catalogo_desde_producto() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  c text := regexp_replace(coalesce(new.codigo, ''), '\s', '', 'g');
  cp text := nullif(regexp_replace(coalesce(new.codigo_paca, ''), '\s', '', 'g'), '');
  cat text;
begin
  if new.borrado <> 0 or length(c) not between 8 and 40 or left(c, 1) = '2' or c !~ '^[0-9]+$' then return new; end if;
  if length(trim(coalesce(new.nombre, ''))) = 0 or coalesce(new.precio_venta, 0) <= 100 then return new; end if; -- productos de relleno no
  select x.nombre into cat from public.categorias x where x.id = new.categoria_id and x.borrado = 0;
  insert into public.catalogo_comun (codigo, nombre, foto, categoria, unidad, paca, codigo_paca, origen, actualizado)
  values (c, left(trim(new.nombre), 200), case when length(new.foto) <= 300000 then new.foto end, left(cat, 80), new.unidad,
          case when new.paca > 1 then new.paca end, case when new.paca > 1 then cp end, new.tienda_id, now())
  on conflict (codigo) do update set
    foto = coalesce(public.catalogo_comun.foto, excluded.foto),
    categoria = coalesce(public.catalogo_comun.categoria, excluded.categoria),
    paca = coalesce(public.catalogo_comun.paca, excluded.paca),
    codigo_paca = coalesce(public.catalogo_comun.codigo_paca, excluded.codigo_paca),
    actualizado = now()
  where public.catalogo_comun.foto is null or public.catalogo_comun.categoria is null
     or public.catalogo_comun.paca is null or public.catalogo_comun.codigo_paca is null;
  return new;
exception when others then
  return new; -- el catálogo nunca debe impedir que la tienda guarde su producto
end $$;

drop trigger if exists catalogo_desde_producto on public.productos;
create trigger catalogo_desde_producto after insert or update on public.productos
  for each row execute function public.catalogo_desde_producto();

-- La lista del catálogo, con buscador (sin tildes ni mayúsculas), de a pocos por las fotos.
create or replace function public.catalogo_listar(p_texto text default '', p_desde int default 0, p_cuantos int default 30) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  t text := lower(translate(trim(coalesce(p_texto, '')), 'ÁÉÍÓÚÜÑáéíóúüñ', 'AEIOUUNaeiouun'));
begin
  if auth.uid() is null or not exists (select 1 from public.miembros m where m.uid = auth.uid() and m.activo) then return '[]'::jsonb; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('codigo', k.codigo, 'nombre', k.nombre, 'foto', k.foto, 'categoria', k.categoria,
                                        'unidad', k.unidad, 'paca', k.paca, 'codigo_paca', k.codigo_paca) order by k.nombre)
    from (select * from public.catalogo_comun x
          where t = '' or x.codigo like t || '%'
             or lower(translate(x.nombre, 'ÁÉÍÓÚÜÑáéíóúüñ', 'AEIOUUNaeiouun')) like '%' || t || '%'
             or lower(translate(coalesce(x.categoria, ''), 'ÁÉÍÓÚÜÑáéíóúüñ', 'AEIOUUNaeiouun')) like '%' || t || '%'
          order by x.nombre
          offset greatest(p_desde, 0) limit least(greatest(p_cuantos, 1), 60)) k), '[]'::jsonb);
end $$;

revoke all on function public.catalogo_listar(text, int, int) from public, anon;
grant execute on function public.catalogo_listar(text, int, int) to authenticated;
revoke all on function public.catalogo_desde_producto() from public, anon, authenticated;
