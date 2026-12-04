-- =====================================================================
-- InvenLote · foto por categoría (la usan los productos sin foto propia)
-- Se corre DESPUÉS de 004_tanda3b.sql, una sola vez, en Supabase › SQL Editor.
-- subir y bajar toman las columnas de la tabla solas: no hay que cambiarlas.
-- =====================================================================
alter table public.categorias add column if not exists foto text;
alter table public.categorias drop constraint if exists foto_pequena;
alter table public.categorias add constraint foto_pequena check (foto is null or length(foto) <= 300000);
