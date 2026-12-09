-- =============================================================================================================
-- InvenLote · 017: arreglo del catálogo automático.
-- Antes, cada vez que una tienda guardaba un producto que en el catálogo no tiene paca (o foto), se le cambiaba la fecha
-- «actualizado» aunque no llegara nada nuevo, y todos los celulares lo volvían a bajar con su foto. Ahora solo cambia
-- cuando de verdad se completa algo. Se corre DESPUÉS de 016.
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
  where (public.catalogo_comun.foto is null and excluded.foto is not null)
     or (public.catalogo_comun.categoria is null and excluded.categoria is not null)
     or (public.catalogo_comun.paca is null and excluded.paca is not null)
     or (public.catalogo_comun.codigo_paca is null and excluded.codigo_paca is not null);
  return new;
exception when others then
  return new; -- el catálogo nunca debe impedir que la tienda guarde su producto
end $$;
