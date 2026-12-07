-- =============================================================================================================
-- InvenLote · catálogo común: nombre, foto, categoría y paca por código de barras, para que una tienda nueva no tenga
-- que escribir ni tomar fotos de lo que ya está. NO tiene precios, costos ni cantidades (eso es de cada tienda).
-- La tienda se lleva una COPIA: lo que cambie en su tienda no toca el catálogo, y al revés.
-- Se corre DESPUÉS de 010_costo_aprox.sql, una sola vez, en Supabase › SQL Editor.
-- =============================================================================================================

create table if not exists public.catalogo_comun (
  codigo text primary key check (length(codigo) between 8 and 40),
  nombre text not null check (length(nombre) between 1 and 200),
  foto text check (foto is null or length(foto) <= 300000),
  categoria text check (length(categoria) <= 80),
  unidad text,
  paca numeric,
  codigo_paca text,
  origen uuid,
  actualizado timestamptz not null default now()
);
create index if not exists catalogo_comun_paca on public.catalogo_comun (codigo_paca) where codigo_paca is not null;
alter table public.catalogo_comun enable row level security;
revoke all on public.catalogo_comun from anon, authenticated;

-- Busca un código (el de la unidad o el del paquete). Cualquier celular unido a una tienda puede buscar.
create or replace function public.catalogo_buscar(p_codigo text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  c text := regexp_replace(coalesce(p_codigo, ''), '\s', '', 'g');
  r jsonb;
begin
  if auth.uid() is null or not exists (select 1 from public.miembros m where m.uid = auth.uid() and m.activo) then return null; end if;
  if length(c) < 8 then return null; end if;
  select jsonb_build_object('codigo', k.codigo, 'nombre', k.nombre, 'foto', k.foto, 'categoria', k.categoria, 'unidad', k.unidad,
                            'paca', k.paca, 'codigo_paca', k.codigo_paca, 'es_paca', k.codigo <> c)
    into r from public.catalogo_comun k where k.codigo = c or k.codigo_paca = c limit 1;
  return r;
end $$;

-- El proveedor copia al catálogo los productos de una tienda (con permiso de la dueña): solo los que tienen un código
-- de fábrica (8 dígitos o más, no los internos que empiezan por 2). Si el código ya estaba, se actualiza.
create or replace function public.proveedor_catalogo_desde_tienda(p_tienda uuid) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not public.es_proveedor() then raise exception 'Solo el proveedor de InvenLote puede hacer esto'; end if;
  with fuente as (
    select distinct on (cod) cod, p.nombre, p.foto, c.nombre as categoria, p.unidad, p.paca,
           nullif(regexp_replace(coalesce(p.codigo_paca, ''), '\s', '', 'g'), '') as cod_paca
    from (select x.*, regexp_replace(x.codigo, '\s', '', 'g') as cod from public.productos x) p
    left join public.categorias c on c.id = p.categoria_id and c.borrado = 0
    where p.tienda_id = p_tienda and p.borrado = 0 and p.codigo is not null and length(p.cod) between 8 and 40 and left(p.cod, 1) <> '2'
    order by cod, p.cambiado desc)
  insert into public.catalogo_comun (codigo, nombre, foto, categoria, unidad, paca, codigo_paca, origen, actualizado)
  select cod, left(nombre, 200), case when length(foto) <= 300000 then foto end, left(categoria, 80), unidad, paca, cod_paca, p_tienda, now()
  from fuente
  on conflict (codigo) do update set nombre = excluded.nombre, foto = coalesce(excluded.foto, public.catalogo_comun.foto),
    categoria = coalesce(excluded.categoria, public.catalogo_comun.categoria), unidad = excluded.unidad, paca = excluded.paca,
    codigo_paca = excluded.codigo_paca, origen = excluded.origen, actualizado = now();
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function public.proveedor_catalogo_total() returns int
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.es_proveedor() then raise exception 'Solo el proveedor de InvenLote puede ver esto'; end if;
  return (select count(*)::int from public.catalogo_comun);
end $$;

revoke all on function public.catalogo_buscar(text) from public, anon;
revoke all on function public.proveedor_catalogo_desde_tienda(uuid) from public, anon;
revoke all on function public.proveedor_catalogo_total() from public, anon;
grant execute on function public.catalogo_buscar(text) to authenticated;
grant execute on function public.proveedor_catalogo_desde_tienda(uuid) to authenticated;
grant execute on function public.proveedor_catalogo_total() to authenticated;
