-- =============================================================================================================
-- InvenLote · modo «Cuento cada cierto tiempo»: el cierre de la noche guarda la plata del día en el turno, y el
-- conteo de la semana deja una venta marcada «CONTEO» con la plata metida en mercancía en ese momento.
-- Se corre DESPUÉS de 011_catalogo_comun.sql, una sola vez, en Supabase › SQL Editor.
-- (subir y bajar toman las columnas solas: no hay que cambiarlas)
-- =============================================================================================================
alter table public.turnos add column if not exists transferencias bigint;
alter table public.turnos add column if not exists fiado_dia bigint;
alter table public.turnos add column if not exists base_queda bigint;
alter table public.turnos add column if not exists vendido_dia bigint;
alter table public.ventas add column if not exists tipo text check (tipo is null or tipo in ('CONTEO'));
alter table public.ventas add column if not exists valor_inv bigint;
