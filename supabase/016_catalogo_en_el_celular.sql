-- =============================================================================================================
-- InvenLote · 016: el catálogo común se guarda en cada celular.
-- El celular baja todo una vez y después solo lo nuevo o lo que cambió (por la fecha «actualizado»), de a pedazos.
-- Así al escanear sale el nombre y la foto al instante, aunque no haya señal. Se corre DESPUÉS de 015.
-- =============================================================================================================
create index if not exists catalogo_comun_actualizado on public.catalogo_comun (actualizado, codigo);

-- Lo que cambió después de (p_desde, p_codigo), en orden. El celular guarda el último que recibió y pide desde ahí.
create or replace function public.catalogo_cambios(p_desde timestamptz default null, p_codigo text default '', p_cuantos int default 100) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or not exists (select 1 from public.miembros m where m.uid = auth.uid() and m.activo) then return '[]'::jsonb; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('codigo', k.codigo, 'nombre', k.nombre, 'foto', k.foto, 'categoria', k.categoria, 'unidad', k.unidad,
                                        'paca', k.paca, 'codigo_paca', k.codigo_paca, 'actualizado', k.actualizado) order by k.actualizado, k.codigo)
    from (select * from public.catalogo_comun x
          where p_desde is null or (x.actualizado, x.codigo) > (p_desde, coalesce(p_codigo, ''))
          order by x.actualizado, x.codigo
          limit least(greatest(p_cuantos, 1), 200)) k), '[]'::jsonb);
end $$;

revoke all on function public.catalogo_cambios(timestamptz, text, int) from public, anon;
grant execute on function public.catalogo_cambios(timestamptz, text, int) to authenticated;
