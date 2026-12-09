-- InvenLote · 013: código con que cada proveedor llama al producto en su factura.
-- Se corre DESPUÉS de 012_modo_conteo.sql, una sola vez, en Supabase › SQL Editor.
-- Es un texto JSON: { "<id del proveedor>": { "c": "778631", "u": 25 } }  (c = código, u = unidades que trae)

alter table public.productos add column if not exists cod_proveedor text;

-- Una versión vieja de la app no manda esta columna: no se borra lo que ya estaba anotado.
create or replace function public.conservar_cod_proveedor() returns trigger
language plpgsql as $$
begin
  if new.cod_proveedor is null and old.cod_proveedor is not null then
    new.cod_proveedor := old.cod_proveedor;
  end if;
  return new;
end $$;

drop trigger if exists conservar_cod_proveedor on public.productos;
create trigger conservar_cod_proveedor before update on public.productos
  for each row execute function public.conservar_cod_proveedor();
