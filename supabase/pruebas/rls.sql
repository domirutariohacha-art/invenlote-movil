-- Pruebas del esquema: se corren como 'authenticated' (lo que es cada celular en Supabase) con distintos auth.uid().
-- Si una prueba falla, el script se detiene con el mensaje "PRUEBA: ...".
\set ON_ERROR_STOP on
\set QUIET on

create function pg_temp.como(u text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', u)::text, false);
end $$;

create function pg_temp.debe_fallar(sql text, contiene text) returns void language plpgsql as $$
begin
  begin
    execute sql;
  exception when others then
    if position(contiene in sqlerrm) = 0 then
      raise exception 'PRUEBA: se esperaba "%" y salió "%"', contiene, sqlerrm;
    end if;
    return;
  end;
  raise exception 'PRUEBA: debía fallar con "%": %', contiene, sql;
end $$;

create function pg_temp.igual(a anyelement, b anyelement, que text) returns void language plpgsql as $$
begin
  if a is distinct from b then raise exception 'PRUEBA %: se esperaba % y salió %', que, b, a; end if;
end $$;

insert into auth.users values ('00000000-0000-0000-0000-00000000000a'), ('00000000-0000-0000-0000-00000000000b'),
  ('00000000-0000-0000-0000-00000000000c'), ('00000000-0000-0000-0000-00000000000d');
set role authenticated;

-- 1. La administradora (a) crea su tienda; otra persona (d) crea otra
select pg_temp.como('00000000-0000-0000-0000-00000000000a');
select public.crear_tienda('Tienda La Florida') as tienda_a \gset
select pg_temp.debe_fallar($$select public.crear_tienda('Otra más')$$, 'Este celular ya pertenece a una tienda');
select pg_temp.como('00000000-0000-0000-0000-00000000000d');
select public.crear_tienda('Otra tienda') as tienda_d \gset

-- 2. La administradora sube un producto con costo
select pg_temp.como('00000000-0000-0000-0000-00000000000a');
select pg_temp.igual(public.subir('productos', jsonb_build_array(jsonb_build_object(
  'id', '10000000-0000-0000-0000-000000000001', 'tienda_id', :'tienda_a', 'creado', 't1', 'cambiado', '2026-12-01T10:00',
  'nombre', 'Arroz', 'precio_venta', 2500, 'costo', 2000, 'unidad', 'UND', 'stock_minimo', 0, 'activo', 1, 'borrado', 0,
  'pendiente', 1, 'version', 999))), 1, 'subir producto');

-- 3. Las tablas están cerradas: nadie las lee ni escribe directo, solo con las funciones
select pg_temp.debe_fallar('select * from public.productos', 'permission denied');
select pg_temp.debe_fallar($$insert into public.categorias (id, tienda_id, creado, cambiado, nombre)
  values (gen_random_uuid(), gen_random_uuid(), 'x', 'x', 'x')$$, 'permission denied');

-- 4. Código para la tendera (b), que se vincula como CAJERO
select public.generar_codigo('CAJERO') as codigo \gset
select pg_temp.como('00000000-0000-0000-0000-00000000000b');
select pg_temp.igual(public.vincular_celular(:'codigo', 'Celular de Ana') ->> 'rol', 'CAJERO', 'rol de la tendera');
select pg_temp.igual((public.vincular_celular(:'codigo', 'Otra vez') ->> 'ok')::boolean, true, 'reintentar si se perdió la respuesta');
-- el código ya usado no sirve (los fallos no lanzan error: devuelven ok=false y quedan anotados)
select pg_temp.como('00000000-0000-0000-0000-00000000000c');
select pg_temp.igual((public.vincular_celular(:'codigo', 'x') ->> 'ok')::boolean, false, 'código usado');
select pg_temp.igual(public.vincular_celular('00000000', 'x') ->> 'error', 'Código no válido o vencido. Pídale uno nuevo a la administradora.', 'código inventado');
-- después de 5 intentos fallidos este celular queda frenado, aunque luego acierte
select public.vincular_celular('11111111', 'x'), public.vincular_celular('22222222', 'x'), public.vincular_celular('33333333', 'x');
select pg_temp.como('00000000-0000-0000-0000-00000000000a');
select public.generar_codigo('CAJERO') as codigo_bueno \gset
select pg_temp.como('00000000-0000-0000-0000-00000000000c');
select pg_temp.igual(public.vincular_celular(:'codigo_bueno', 'x') ->> 'error', 'Demasiados intentos. Espere 15 minutos.', 'freno por celular');
-- un código nuevo anula el anterior que no se usó
select pg_temp.como('00000000-0000-0000-0000-00000000000a');
select public.generar_codigo('CAJERO') as codigo_nuevo \gset
reset role;
select pg_temp.igual((select count(*) from public.codigos_vinculo where not usado and vence > now())::int, 1, 'solo queda el código nuevo');
select pg_temp.igual(length(:'codigo_nuevo'), 8, 'código de 8 números');
set role authenticated;
-- un cajero no genera códigos
select pg_temp.como('00000000-0000-0000-0000-00000000000b');
select pg_temp.debe_fallar($$select public.generar_codigo('CAJERO')$$, 'Solo la administradora');

-- 5. Cajero no lee costo
select pg_temp.igual((select count(*) from public.bajar('productos', 0, 100))::int, 1, 'la tendera baja el producto');
select pg_temp.igual((select f ->> 'costo' from public.bajar('productos', 0, 100) f), null, 'cajero no lee costo');
select pg_temp.igual((select f ->> 'nombre' from public.bajar('productos', 0, 100) f), 'Arroz', 'cajero lee el nombre');
-- la administradora sí
select pg_temp.como('00000000-0000-0000-0000-00000000000a');
select pg_temp.igual((select (f ->> 'costo')::int from public.bajar('productos', 0, 100) f), 2000, 'admin lee costo');

-- 6. Otra tienda no ve nada ni puede subir a la mía
select pg_temp.como('00000000-0000-0000-0000-00000000000d');
select pg_temp.igual((select count(*) from public.bajar('productos', 0, 100))::int, 0, 'otra tienda no ve');
select pg_temp.debe_fallar(format($$select public.subir('categorias', jsonb_build_array(jsonb_build_object(
  'id', gen_random_uuid(), 'tienda_id', %L, 'creado', 'x', 'cambiado', 'x', 'nombre', 'Intruso')))$$, :'tienda_a'),
  'no es de su tienda');
-- tampoco puede pisar un registro de mi tienda usando su propia tienda_id
select pg_temp.debe_fallar(format($$select public.subir('productos', jsonb_build_array(jsonb_build_object(
  'id', '10000000-0000-0000-0000-000000000001', 'tienda_id', %L, 'creado', 'x', 'cambiado', '2099', 'nombre', 'Robado',
  'precio_venta', 1, 'unidad', 'UND', 'stock_minimo', 0, 'activo', 1, 'borrado', 0)))$$, :'tienda_d'), 'no es de su tienda');
-- un celular sin tienda tampoco
select pg_temp.como('00000000-0000-0000-0000-00000000000c');
select pg_temp.debe_fallar($$select * from public.bajar('productos', 0, 10)$$, 'no está vinculado');
select pg_temp.debe_fallar($$select public.subir('tablas_raras', '[]')$$, 'no está vinculado');

-- 7. Subir dos veces la misma venta deja una sola (la tendera)
select pg_temp.como('00000000-0000-0000-0000-00000000000b');
select public.subir('ventas', jsonb_build_array(jsonb_build_object('id', '20000000-0000-0000-0000-000000000001',
  'tienda_id', :'tienda_a', 'creado', 't', 'cambiado', 't', 'numero', 'C2-1', 'turno_id', gen_random_uuid(),
  'usuario_id', gen_random_uuid(), 'fecha', '2026-12-03T10:00', 'total', 5000, 'descuento', 0, 'recibido', 5000, 'vueltas', 0, 'borrado', 0)));
select public.subir('ventas', jsonb_build_array(jsonb_build_object('id', '20000000-0000-0000-0000-000000000001',
  'tienda_id', :'tienda_a', 'creado', 't', 'cambiado', 't', 'numero', 'C2-1', 'turno_id', gen_random_uuid(),
  'usuario_id', gen_random_uuid(), 'fecha', '2026-12-03T10:00', 'total', 99999, 'descuento', 0, 'recibido', 5000, 'vueltas', 0, 'borrado', 0)));
select pg_temp.igual((select count(*) from public.bajar('ventas', 0, 100))::int, 1, 'una sola venta');
select pg_temp.igual((select (f ->> 'total')::int from public.bajar('ventas', 0, 100) f), 5000, 'la venta no se cambia');
select pg_temp.debe_fallar($$select public.subir('tablas_raras', '[]')$$, 'Tabla desconocida');

-- 8. La línea de venta de la tendera toma el costo del producto en la nube (para la ganancia)
select public.subir('venta_lineas', jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'tienda_id', :'tienda_a',
  'creado', 't', 'cambiado', 't', 'venta_id', '20000000-0000-0000-0000-000000000001',
  'producto_id', '10000000-0000-0000-0000-000000000001', 'nombre', 'Arroz', 'unidad', 'UND', 'cantidad', 2,
  'precio_unit', 2500, 'descuento', 0, 'total', 5000, 'costo_unit', null, 'borrado', 0)));
select pg_temp.igual((select f ->> 'costo_unit' from public.bajar('venta_lineas', 0, 100) f), null, 'cajero no ve costo de la línea');
select pg_temp.como('00000000-0000-0000-0000-00000000000a');
select pg_temp.igual((select (f ->> 'costo_unit')::int from public.bajar('venta_lineas', 0, 100) f), 2000, 'costo completado en la nube');

-- 9. La tendera edita el producto: no le borra el costo; el cambio más viejo no pisa al más nuevo
select pg_temp.como('00000000-0000-0000-0000-00000000000b');
select public.subir('productos', jsonb_build_array(jsonb_build_object(
  'id', '10000000-0000-0000-0000-000000000001', 'tienda_id', :'tienda_a', 'creado', 't1', 'cambiado', '2026-12-02T10:00',
  'nombre', 'Arroz Diana', 'precio_venta', 2600, 'costo', null, 'unidad', 'UND', 'stock_minimo', 0, 'activo', 1, 'borrado', 0)));
select public.subir('productos', jsonb_build_array(jsonb_build_object(
  'id', '10000000-0000-0000-0000-000000000001', 'tienda_id', :'tienda_a', 'creado', 't1', 'cambiado', '2026-11-30T10:00',
  'nombre', 'Viejo', 'precio_venta', 1, 'costo', null, 'unidad', 'UND', 'stock_minimo', 0, 'activo', 1, 'borrado', 0)));
select pg_temp.como('00000000-0000-0000-0000-00000000000a');
select pg_temp.igual((select f ->> 'nombre' from public.bajar('productos', 0, 100) f), 'Arroz Diana', 'gana el cambio más nuevo');
select pg_temp.igual((select (f ->> 'costo')::int from public.bajar('productos', 0, 100) f), 2000, 'el costo sigue');

-- 10. Cada cambio sube la versión y bajar desde una versión trae solo lo nuevo
select max((f ->> 'version')::bigint) as v1 from public.bajar('productos', 0, 100) f \gset
select pg_temp.igual((select count(*) from public.bajar('productos', :v1, 100))::int, 0, 'nada nuevo');

-- 11. La tendera no crea usuarios ni cambia permisos, pero sí su PIN
select public.subir('usuarios', jsonb_build_array(jsonb_build_object('id', '30000000-0000-0000-0000-000000000001',
  'tienda_id', :'tienda_a', 'creado', 't', 'cambiado', '2026-12-01', 'nombre', 'Ana', 'usuario', 'ana', 'rol', 'CAJERO',
  'permisos', '[]', 'activo', 1, 'pin_hash', 'h1', 'dueno', 0, 'borrado', 0)));
select pg_temp.como('00000000-0000-0000-0000-00000000000b');
select public.subir('usuarios', jsonb_build_array(jsonb_build_object('id', '30000000-0000-0000-0000-000000000001',
  'tienda_id', :'tienda_a', 'creado', 't', 'cambiado', '2026-12-02', 'nombre', 'Ana', 'usuario', 'ana', 'rol', 'ADMIN',
  'permisos', '["VER_COSTOS"]', 'activo', 1, 'pin_hash', 'h2', 'dueno', 0, 'borrado', 0)));
select pg_temp.debe_fallar(format($$select public.subir('usuarios', jsonb_build_array(jsonb_build_object('id', gen_random_uuid(),
  'tienda_id', %L, 'creado', 't', 'cambiado', 't', 'nombre', 'Colada', 'usuario', 'colada', 'rol', 'ADMIN',
  'permisos', '[]', 'activo', 1, 'pin_hash', 'h', 'dueno', 0, 'borrado', 0)))$$, :'tienda_a'), 'solo se puede hacer en el celular de la administradora');
select pg_temp.debe_fallar(format($$select public.subir('anulaciones', jsonb_build_array(jsonb_build_object('id', gen_random_uuid(),
  'tienda_id', %L, 'creado', 't', 'cambiado', 't', 'venta_id', gen_random_uuid(), 'usuario_id', gen_random_uuid(),
  'motivo', 'x', 'fecha', 'x', 'borrado', 0)))$$, :'tienda_a'), 'solo se puede hacer en el celular de la administradora');
select pg_temp.igual((select count(*) from public.bajar('usuarios', 0, 100))::int, 1, 'la tendera no crea usuarios');
select pg_temp.igual((select f ->> 'rol' from public.bajar('usuarios', 0, 100) f), 'CAJERO', 'la tendera no se sube de rol');
select pg_temp.igual((select f ->> 'pin_hash' from public.bajar('usuarios', 0, 100) f), 'h2', 'la tendera cambia su PIN');

-- 13. Fase 2: clientes, abonos, proveedores y compras
select pg_temp.como('00000000-0000-0000-0000-00000000000a');
select public.subir('clientes', jsonb_build_array(jsonb_build_object('id', '40000000-0000-0000-0000-000000000001',
  'tienda_id', :'tienda_a', 'creado', 't', 'cambiado', '2026-12-01', 'nombre', 'Doña Rosa', 'cupo', 20000, 'activo', 1, 'borrado', 0)));
select public.subir('proveedores', jsonb_build_array(jsonb_build_object('id', '50000000-0000-0000-0000-000000000001',
  'tienda_id', :'tienda_a', 'creado', 't', 'cambiado', 't', 'nombre', 'Costa', 'plazo_dias', 15, 'activo', 1, 'borrado', 0)));
select public.subir('compras', jsonb_build_array(jsonb_build_object('id', '60000000-0000-0000-0000-000000000001',
  'tienda_id', :'tienda_a', 'creado', 't', 'cambiado', 't', 'proveedor_id', '50000000-0000-0000-0000-000000000001',
  'fecha', '2026-12-03', 'total', 40000, 'forma', 'CONTADO', 'usuario_id', gen_random_uuid(), 'borrado', 0)));
select pg_temp.igual((select count(*) from public.bajar('compras', 0, 100))::int, 1, 'la admin baja compras');
-- la tendera (que ya se desvinculó arriba no existe aquí: se vincula otra)
select public.generar_codigo('CAJERO') as codigo2 \gset
select pg_temp.como('00000000-0000-0000-0000-00000000000c');
reset role;
delete from public.intentos_codigo;
set role authenticated;
select pg_temp.igual((public.vincular_celular(:'codigo2', 'Celular 2') ->> 'ok')::boolean, true, 'vincula la tendera 2');
select pg_temp.igual((select count(*) from public.bajar('compras', 0, 100))::int, 0, 'la tendera no baja compras');
select pg_temp.igual((select count(*) from public.bajar('compra_lineas', 0, 100))::int, 0, 'la tendera no baja líneas de compra');
select pg_temp.igual((select count(*) from public.bajar('clientes', 0, 100))::int, 1, 'la tendera baja clientes');
select pg_temp.debe_fallar(format($$select public.subir('compras', jsonb_build_array(jsonb_build_object('id', gen_random_uuid(),
  'tienda_id', %L, 'creado', 't', 'cambiado', 't', 'proveedor_id', gen_random_uuid(), 'fecha', 'x', 'total', 1,
  'forma', 'CONTADO', 'usuario_id', gen_random_uuid(), 'borrado', 0)))$$, :'tienda_a'), 'solo se puede hacer en el celular de la administradora');
select pg_temp.debe_fallar(format($$select public.subir('proveedores', jsonb_build_array(jsonb_build_object('id', gen_random_uuid(),
  'tienda_id', %L, 'creado', 't', 'cambiado', 't', 'nombre', 'x', 'plazo_dias', 0, 'activo', 1, 'borrado', 0)))$$, :'tienda_a'),
  'solo se puede hacer en el celular de la administradora');
-- la tendera edita el cliente: cambia el celular pero no el cupo
select public.subir('clientes', jsonb_build_array(jsonb_build_object('id', '40000000-0000-0000-0000-000000000001',
  'tienda_id', :'tienda_a', 'creado', 't', 'cambiado', '2026-12-02', 'nombre', 'Doña Rosa', 'celular', '300', 'cupo', 999999,
  'activo', 1, 'borrado', 0)));
-- y crea uno nuevo, que queda con cupo 0 aunque mande otro
select public.subir('clientes', jsonb_build_array(jsonb_build_object('id', '40000000-0000-0000-0000-000000000002',
  'tienda_id', :'tienda_a', 'creado', 't', 'cambiado', 't', 'nombre', 'Luis', 'cupo', 50000, 'activo', 1, 'borrado', 0)));
-- abono negativo desde la tendera: no
select pg_temp.debe_fallar(format($$select public.subir('abonos', jsonb_build_array(jsonb_build_object('id', gen_random_uuid(),
  'tienda_id', %L, 'creado', 't', 'cambiado', 't', 'cliente_id', '40000000-0000-0000-0000-000000000001', 'valor', -5000,
  'medio', 'EFECTIVO', 'usuario_id', gen_random_uuid(), 'fecha', 'x', 'borrado', 0)))$$, :'tienda_a'), 'solo se puede hacer en el celular de la administradora');
select pg_temp.como('00000000-0000-0000-0000-00000000000a');
select pg_temp.igual((select (f ->> 'cupo')::int from public.bajar('clientes', 0, 100) f where f ->> 'nombre' = 'Doña Rosa'), 20000, 'el cupo sigue');
select pg_temp.igual((select f ->> 'celular' from public.bajar('clientes', 0, 100) f where f ->> 'nombre' = 'Doña Rosa'), '300', 'el celular sí cambia');
select pg_temp.igual((select (f ->> 'cupo')::int from public.bajar('clientes', 0, 100) f where f ->> 'nombre' = 'Luis'), 0, 'cliente nuevo de la tendera sin cupo');

-- 14. Tanda 3: la tendera registra gastos pero no anula ni paga cuentas
select pg_temp.como('00000000-0000-0000-0000-00000000000a');
select public.subir('gasto_categorias', jsonb_build_array(jsonb_build_object('id', '70000000-0000-0000-0000-000000000001',
  'tienda_id', :'tienda_a', 'creado', 't', 'cambiado', 't', 'nombre', 'Servicios', 'inversion', 0, 'activo', 1, 'borrado', 0)));
select pg_temp.como('00000000-0000-0000-0000-00000000000c');
-- la tendera no borra ni cambia categorías, fijos ni presupuesto, y no sube gastos negativos
select pg_temp.debe_fallar(format($$select public.subir('gasto_categorias', jsonb_build_array(jsonb_build_object('id', '70000000-0000-0000-0000-000000000001',
  'tienda_id', %L, 'creado', 't', 'cambiado', 'z', 'nombre', 'Servicios', 'inversion', 1, 'activo', 1, 'borrado', 1)))$$, :'tienda_a'),
  'solo se cambian en el celular de la administradora');
select pg_temp.debe_fallar(format($$select public.subir('gastos', jsonb_build_array(jsonb_build_object('id', gen_random_uuid(),
  'tienda_id', %L, 'creado', 't', 'cambiado', 't', 'categoria_id', '70000000-0000-0000-0000-000000000001',
  'descripcion', 'x', 'valor', -5000, 'medio', 'EFECTIVO', 'forma', 'CONTADO', 'fecha', '2026-12-03',
  'usuario_id', gen_random_uuid(), 'borrado', 0)))$$, :'tienda_a'), 'mayor que cero');
select public.subir('gastos', jsonb_build_array(jsonb_build_object('id', '70000000-0000-0000-0000-000000000002',
  'tienda_id', :'tienda_a', 'creado', 't', 'cambiado', 't', 'categoria_id', '70000000-0000-0000-0000-000000000001',
  'descripcion', 'Bolsas', 'valor', 3000, 'medio', 'EFECTIVO', 'forma', 'CONTADO', 'fecha', '2026-12-03',
  'usuario_id', gen_random_uuid(), 'borrado', 0)));
-- un gasto no se cambia: subirlo otra vez con otro valor no lo toca
select public.subir('gastos', jsonb_build_array(jsonb_build_object('id', '70000000-0000-0000-0000-000000000002',
  'tienda_id', :'tienda_a', 'creado', 't', 'cambiado', 'z', 'categoria_id', '70000000-0000-0000-0000-000000000001',
  'descripcion', 'Bolsas', 'valor', 1, 'medio', 'EFECTIVO', 'forma', 'CONTADO', 'fecha', '2026-12-03',
  'usuario_id', gen_random_uuid(), 'borrado', 0)));
select pg_temp.debe_fallar(format($$select public.subir('gasto_anulaciones', jsonb_build_array(jsonb_build_object('id', gen_random_uuid(),
  'tienda_id', %L, 'creado', 't', 'cambiado', 't', 'gasto_id', '70000000-0000-0000-0000-000000000002', 'usuario_id', gen_random_uuid(),
  'motivo', 'x', 'fecha', 'x', 'borrado', 0)))$$, :'tienda_a'), 'Anular gastos solo se puede hacer en el celular de la administradora');
select pg_temp.debe_fallar(format($$select public.subir('pagos', jsonb_build_array(jsonb_build_object('id', gen_random_uuid(),
  'tienda_id', %L, 'creado', 't', 'cambiado', 't', 'tipo', 'COMPRA', 'documento_id', '60000000-0000-0000-0000-000000000001',
  'valor', 1000, 'medio', 'EFECTIVO', 'usuario_id', gen_random_uuid(), 'fecha', 'x', 'borrado', 0)))$$, :'tienda_a'),
  'Pagar cuentas solo se puede hacer en el celular de la administradora');
select pg_temp.como('00000000-0000-0000-0000-00000000000a');
select pg_temp.igual((select (f ->> 'valor')::int from public.bajar('gastos', 0, 100) f), 3000, 'la admin baja el gasto de la tendera sin cambios');
select public.subir('pagos', jsonb_build_array(jsonb_build_object('id', '70000000-0000-0000-0000-000000000003',
  'tienda_id', :'tienda_a', 'creado', 't', 'cambiado', 't', 'tipo', 'COMPRA', 'documento_id', '60000000-0000-0000-0000-000000000001',
  'valor', 1000, 'medio', 'NEQUI', 'usuario_id', gen_random_uuid(), 'fecha', '2026-12-03', 'borrado', 0)));
select pg_temp.igual((select count(*) from public.bajar('pagos', 0, 100))::int, 1, 'la admin baja sus pagos');
select pg_temp.como('00000000-0000-0000-0000-00000000000c');
select pg_temp.igual((select count(*) from public.bajar('pagos', 0, 100))::int, 0, 'la tendera no baja pagos');
select pg_temp.igual((select count(*) from public.bajar('gasto_categorias', 0, 100))::int, 1, 'la tendera baja categorías de gasto');

-- 15. Tanda 3b: los datos del negocio solo los cambia la administradora; la tendera los recibe
select pg_temp.como('00000000-0000-0000-0000-00000000000c');
select pg_temp.debe_fallar(format($$select public.subir('negocio', jsonb_build_array(jsonb_build_object('id', %L,
  'tienda_id', %L, 'creado', 't', 'cambiado', 't', 'nombre', 'X', 'borrado', 0)))$$, :'tienda_a', :'tienda_a'),
  'datos del negocio solo se puede hacer en el celular de la administradora');
select pg_temp.como('00000000-0000-0000-0000-00000000000a');
select public.subir('negocio', jsonb_build_array(jsonb_build_object('id', :'tienda_a', 'tienda_id', :'tienda_a', 'creado', 't', 'cambiado', 't',
  'nombre', 'Tienda Rosita', 'nit', '123', 'direccion', '', 'telefono', '', 'ciudad', '', 'regimen', '', 'gracias', '', 'pie', '', 'borrado', 0)));
select pg_temp.como('00000000-0000-0000-0000-00000000000c');
select pg_temp.igual((select f ->> 'nombre' from public.bajar('negocio', 0, 10) f), 'Tienda Rosita', 'la tendera recibe los datos del negocio');

-- 16. Una versión vieja de la app (sin la columna foto) no borra la foto de la categoría
select pg_temp.como('00000000-0000-0000-0000-00000000000a');
select public.subir('categorias', jsonb_build_array(jsonb_build_object('id', '80000000-0000-0000-0000-000000000001',
  'tienda_id', :'tienda_a', 'creado', 't', 'cambiado', 'a', 'nombre', 'Bebidas', 'foto', 'data:image/jpeg;base64,AAA', 'borrado', 0)));
select public.subir('categorias', jsonb_build_array(jsonb_build_object('id', '80000000-0000-0000-0000-000000000001',
  'tienda_id', :'tienda_a', 'creado', 't', 'cambiado', 'b', 'nombre', 'Bebidas frías', 'borrado', 0)));
select pg_temp.igual((select f ->> 'foto' from public.bajar('categorias', 0, 100) f where f ->> 'id' = '80000000-0000-0000-0000-000000000001'),
  'data:image/jpeg;base64,AAA', 'la foto sigue');
select pg_temp.igual((select f ->> 'nombre' from public.bajar('categorias', 0, 100) f where f ->> 'id' = '80000000-0000-0000-0000-000000000001'),
  'Bebidas frías', 'el nombre sí cambia');

-- 17. Pacas: la tendera edita la paca; una app vieja (sin esas columnas) no la borra
select pg_temp.como('00000000-0000-0000-0000-00000000000a');
select public.subir('productos', jsonb_build_array(jsonb_build_object('id', '90000000-0000-0000-0000-000000000001',
  'tienda_id', :'tienda_a', 'creado', 't', 'cambiado', 'a', 'nombre', 'Costeña', 'unidad', 'UND', 'precio_venta', 3500, 'stock_minimo', 0,
  'activo', 1, 'borrado', 0, 'paca', 6, 'codigo_paca', '770106', 'precio_paca', 19000)));
select public.subir('productos', jsonb_build_array(jsonb_build_object('id', '90000000-0000-0000-0000-000000000001',
  'tienda_id', :'tienda_a', 'creado', 't', 'cambiado', 'b', 'nombre', 'Costeña lata', 'unidad', 'UND', 'precio_venta', 3600, 'stock_minimo', 0,
  'activo', 1, 'borrado', 0)));
select pg_temp.igual((select (f ->> 'paca')::int from public.bajar('productos', 0, 500) f where f ->> 'id' = '90000000-0000-0000-0000-000000000001'), 6, 'la paca sigue');
select pg_temp.como('00000000-0000-0000-0000-00000000000c');
select public.subir('productos', jsonb_build_array(jsonb_build_object('id', '90000000-0000-0000-0000-000000000001',
  'tienda_id', :'tienda_a', 'creado', 't', 'cambiado', 'c', 'nombre', 'Costeña lata', 'unidad', 'UND', 'precio_venta', 3600, 'stock_minimo', 0,
  'activo', 1, 'borrado', 0, 'paca', 12, 'codigo_paca', '770112', 'precio_paca', null, 'controla_vence', 0)));
select pg_temp.igual((select (f ->> 'paca')::int from public.bajar('productos', 0, 500) f where f ->> 'id' = '90000000-0000-0000-0000-000000000001'), 12, 'la tendera cambia la paca');

-- 12. La administradora ve y desvincula celulares; un celular desvinculado ya no baja nada
select pg_temp.como('00000000-0000-0000-0000-00000000000a');
select pg_temp.igual((select count(*) from public.mis_celulares())::int, 3, 'tres celulares');
select public.desvincular('00000000-0000-0000-0000-00000000000b');
select pg_temp.debe_fallar($$select public.desvincular('00000000-0000-0000-0000-00000000000a')$$, 'No puede desvincular este celular');
select pg_temp.como('00000000-0000-0000-0000-00000000000b');
select pg_temp.debe_fallar($$select * from public.bajar('productos', 0, 10)$$, 'no está vinculado');

-- 18. Panel del proveedor: solo él ve el resumen (sin datos de las tiendas), suspende, topes y máximo de tiendas
select pg_temp.como('00000000-0000-0000-0000-00000000000a');
select pg_temp.debe_fallar($$select public.proveedor_resumen()$$, 'Solo el proveedor');
select pg_temp.debe_fallar($$select public.proveedor_suspender(gen_random_uuid(), true)$$, 'Solo el proveedor');
reset role;
insert into auth.users values ('00000000-0000-0000-0000-0000000000ee', 'proveedor@invenlote.co');
update auth.users set email = 'florida@tienda.co' where id = '00000000-0000-0000-0000-00000000000a';
insert into public.proveedor_invenlote (uid) values ('00000000-0000-0000-0000-0000000000ee');
set role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000000ee');
select public.proveedor_resumen() as resumen \gset
select pg_temp.igual(jsonb_array_length((:'resumen')::jsonb -> 'tiendas'), 2, 'el proveedor ve las dos tiendas');
select pg_temp.igual(((:'resumen')::jsonb -> 'tiendas' -> 0 ->> 'correo'), 'florida@tienda.co', 'con el correo de la dueña');
select pg_temp.igual(((:'resumen')::jsonb -> 'tiendas' -> 0 ->> 'bytes')::bigint > 0, true, 'cuánto ocupa');
select pg_temp.igual(((:'resumen')::jsonb ->> 'max_tiendas')::int, 8, 'máximo de tiendas');
select pg_temp.igual(((:'resumen')::jsonb -> 'tiendas' -> 0) ? 'productos', false, 'no trae datos de la tienda');
-- el proveedor no es de ninguna tienda: no baja nada
select pg_temp.debe_fallar($$select * from public.bajar('productos', 0, 10)$$, 'no está vinculado');
-- suspender: la tienda no sincroniza (y dice por qué); reactivar: vuelve a sincronizar
select public.proveedor_suspender(:'tienda_a', true, 'falta el pago de diciembre');
select pg_temp.como('00000000-0000-0000-0000-00000000000a');
select pg_temp.debe_fallar($$select * from public.bajar('productos', 0, 10)$$, 'TIENDA_SUSPENDIDA');
select pg_temp.debe_fallar($$select public.subir('productos', '[]'::jsonb)$$, 'falta el pago de diciembre');
select pg_temp.como('00000000-0000-0000-0000-00000000000d');
select pg_temp.igual((select count(*) from public.bajar('productos', 0, 10)) >= 0, true, 'la otra tienda sigue normal');
select pg_temp.como('00000000-0000-0000-0000-0000000000ee');
select public.proveedor_suspender(:'tienda_a', false);
select public.proveedor_tope(:'tienda_a', 60);
select pg_temp.debe_fallar($$select public.proveedor_tope(gen_random_uuid(), 60)$$, 'no existe');
select pg_temp.igual(((public.proveedor_resumen() -> 'tiendas' -> 0 ->> 'tope_mb'))::int, 60, 'tope cambiado');
select pg_temp.como('00000000-0000-0000-0000-00000000000a');
select pg_temp.igual((select count(*) from public.bajar('productos', 0, 500)) > 0, true, 'reactivada: sincroniza otra vez');
-- máximo de tiendas: con 2 tiendas y máximo 2, no se crea otra
select pg_temp.como('00000000-0000-0000-0000-0000000000ee');
select public.proveedor_max_tiendas(2);
reset role;
insert into auth.users values ('00000000-0000-0000-0000-0000000000ff', null);
set role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000000ff');
select pg_temp.debe_fallar($$select public.crear_tienda('Tienda nueva')$$, 'no se pueden crear más tiendas');
select pg_temp.como('00000000-0000-0000-0000-0000000000ee');
select public.proveedor_max_tiendas(8);
select pg_temp.como('00000000-0000-0000-0000-0000000000ff');
select pg_temp.igual(public.crear_tienda('Tienda nueva') is not null, true, 'con cupo sí se crea');

-- 19. Soporte: la tienda escribe (también la tendera y aunque esté suspendida), el proveedor lee y responde;
--     otra tienda no ve la conversación; las fotos se borran a las 24 horas
select pg_temp.como('00000000-0000-0000-0000-00000000000c'); -- la tendera de la tienda A
select public.soporte_enviar('Nelly', 'El escáner no lee la Pony Malta', 'data:image/jpeg;base64,AAAA', '{"version": 25}'::jsonb);
select public.soporte_enviar('Nelly', '', 'data:image/jpeg;base64,BBBB'); -- solo foto, sin texto
select pg_temp.debe_fallar($$select public.soporte_enviar('Nelly', '', null)$$, 'soporte_mensajes');
select pg_temp.como('00000000-0000-0000-0000-00000000000a');
select pg_temp.igual(jsonb_array_length(public.soporte_mios()), 2, 'la administradora ve los mensajes de la tendera');
select pg_temp.como('00000000-0000-0000-0000-00000000000d'); -- otra tienda
select pg_temp.igual(jsonb_array_length(public.soporte_mios()), 0, 'otra tienda no ve la conversación');
select pg_temp.debe_fallar($$select public.proveedor_soporte_lista()$$, 'Solo el proveedor');
select pg_temp.debe_fallar($$select public.proveedor_soporte_responder(gen_random_uuid(), 'hola')$$, 'Solo el proveedor');
select pg_temp.como('00000000-0000-0000-0000-0000000000ee'); -- el proveedor
select pg_temp.igual(public.proveedor_soporte_sin_leer(), 2, 'al proveedor le llegan dos sin leer');
select pg_temp.igual((public.proveedor_soporte_lista() -> 0 ->> 'sin_leer')::int, 2, 'la lista dice cuántos sin leer');
select pg_temp.igual((public.proveedor_soporte_mensajes(:'tienda_a') -> 0 -> 'datos' ->> 'version')::int, 25, 'con los datos del celular');
select pg_temp.igual(public.proveedor_soporte_sin_leer(), 0, 'al abrirla quedan leídos');
select public.proveedor_soporte_responder(:'tienda_a', 'Ya lo reviso, gracias');
select pg_temp.como('00000000-0000-0000-0000-00000000000a');
select pg_temp.igual(public.soporte_sin_leer(), 1, 'a la tienda le llega la respuesta');
select pg_temp.igual((public.soporte_mios() -> 2 ->> 'autor'), 'Soporte InvenLote', 'la respuesta es del soporte');
select pg_temp.igual(public.soporte_sin_leer(), 0, 'al abrir el chat queda leída');
-- suspendida: igual puede escribirle al proveedor
select pg_temp.como('00000000-0000-0000-0000-0000000000ee');
select public.proveedor_suspender(:'tienda_a', true, 'prueba');
select pg_temp.como('00000000-0000-0000-0000-00000000000a');
select pg_temp.igual((public.soporte_enviar('Ana', '¿Por qué no sincroniza?') ->> 'texto'), '¿Por qué no sincroniza?', 'suspendida igual escribe');
select pg_temp.como('00000000-0000-0000-0000-0000000000ee');
select public.proveedor_suspender(:'tienda_a', false);
-- la foto se borra a las 24 horas; el texto queda
reset role;
update public.soporte_mensajes set foto_vence = now() - interval '1 minute' where foto is not null;
set role authenticated;
select pg_temp.como('00000000-0000-0000-0000-00000000000a');
select pg_temp.igual((select count(*) from jsonb_array_elements(public.soporte_mios()) m where m ->> 'foto' is not null)::int, 0, 'la foto vencida se borró');
select pg_temp.igual((public.soporte_mios() -> 0 ->> 'texto'), 'El escáner no lee la Pony Malta', 'el texto queda');
select pg_temp.igual((public.soporte_mios() -> 0 ->> 'tenia_foto')::boolean, true, 'y se sabe que tenía foto');
select pg_temp.igual((public.soporte_mios() -> 1 ->> 'tenia_foto')::boolean, true, 'el mensaje de solo foto sigue, sin la foto');


-- 20. Compras: anular una vez (solo la admin); una compra guardada no se cambia
select pg_temp.como('00000000-0000-0000-0000-00000000000a');
select public.subir('compras', jsonb_build_array(jsonb_build_object('id', '60000000-0000-0000-0000-000000000001',
  'tienda_id', :'tienda_a', 'creado', 't', 'cambiado', 'u', 'proveedor_id', '50000000-0000-0000-0000-000000000001',
  'fecha', '2026-12-03', 'total', 99999, 'forma', 'CONTADO', 'usuario_id', gen_random_uuid(), 'borrado', 0)));
select pg_temp.igual((select (x ->> 'total')::int from public.bajar('compras', 0, 100) x limit 1), 40000, 'una compra guardada no cambia su total');
select public.subir('compras', jsonb_build_array(jsonb_build_object('id', '60000000-0000-0000-0000-000000000001',
  'tienda_id', :'tienda_a', 'creado', 't', 'cambiado', 'v', 'proveedor_id', '50000000-0000-0000-0000-000000000001',
  'fecha', '2026-12-03', 'total', 40000, 'forma', 'CONTADO', 'usuario_id', gen_random_uuid(), 'borrado', 0,
  'anulada', '2026-12-07T10:00', 'motivo_anulacion', 'Mal registrada')));
select pg_temp.igual((select x ->> 'motivo_anulacion' from public.bajar('compras', 0, 100) x limit 1), 'Mal registrada', 'la admin anula la compra');
select public.subir('compras', jsonb_build_array(jsonb_build_object('id', '60000000-0000-0000-0000-000000000001',
  'tienda_id', :'tienda_a', 'creado', 't', 'cambiado', 'w', 'proveedor_id', '50000000-0000-0000-0000-000000000001',
  'fecha', '2026-12-03', 'total', 40000, 'forma', 'CONTADO', 'usuario_id', gen_random_uuid(), 'borrado', 0,
  'anulada', '2026-12-08T10:00', 'motivo_anulacion', 'Otra vez')));
select pg_temp.igual((select x ->> 'motivo_anulacion' from public.bajar('compras', 0, 100) x limit 1), 'Mal registrada', 'se anula una sola vez');
select pg_temp.como('00000000-0000-0000-0000-00000000000c');
select pg_temp.debe_fallar(format($$select public.subir('compras', jsonb_build_array(jsonb_build_object('id', '60000000-0000-0000-0000-000000000001',
  'tienda_id', %L, 'creado', 't', 'cambiado', 'z', 'proveedor_id', gen_random_uuid(), 'fecha', 'x', 'total', 1,
  'forma', 'CONTADO', 'usuario_id', gen_random_uuid(), 'borrado', 0, 'anulada', 'x')))$$, :'tienda_a'), 'solo se puede hacer en el celular de la administradora');


-- 21. Costo aproximado: viaja con el costo
select pg_temp.como('00000000-0000-0000-0000-00000000000a');
select public.subir('productos', jsonb_build_array(jsonb_build_object('id', '70000000-0000-0000-0000-0000000000aa',
  'tienda_id', :'tienda_a', 'creado', 't', 'cambiado', '2026-12-07', 'nombre', 'Oreo', 'unidad', 'UND', 'precio_venta', 1300,
  'costo', 1040, 'costo_cambiado', '2026-12-07', 'costo_aprox', 1, 'stock_minimo', 0, 'activo', 1, 'borrado', 0)));
select pg_temp.igual((select (x ->> 'costo_aprox')::int from public.bajar('productos', 0, 1000) x where x ->> 'id' = '70000000-0000-0000-0000-0000000000aa'), 1, 'baja el costo aproximado');


-- 22. Catálogo común: el proveedor copia los productos con código de fábrica; cualquier tienda busca (sin precios)
select pg_temp.como('00000000-0000-0000-0000-00000000000a');
select public.subir('productos', jsonb_build_array(jsonb_build_object('id', '70000000-0000-0000-0000-0000000000bb',
  'tienda_id', :'tienda_a', 'creado', 't', 'cambiado', '2026-12-07', 'nombre', 'Oreo Original', 'codigo', '7590011251100', 'unidad', 'UND',
  'precio_venta', 1300, 'costo', 1000, 'paca', 12, 'codigo_paca', '7590011151110', 'stock_minimo', 0, 'activo', 1, 'borrado', 0),
  jsonb_build_object('id', '70000000-0000-0000-0000-0000000000cc', 'tienda_id', :'tienda_a', 'creado', 't', 'cambiado', '2026-12-07',
  'nombre', 'Queso por libra', 'codigo', '2000001', 'unidad', 'LB', 'precio_venta', 9000, 'stock_minimo', 0, 'activo', 1, 'borrado', 0)));
select pg_temp.debe_fallar('select public.proveedor_catalogo_desde_tienda(gen_random_uuid())', 'Solo el proveedor');
select pg_temp.como('00000000-0000-0000-0000-0000000000ee');
select pg_temp.igual(public.proveedor_catalogo_desde_tienda(:'tienda_a') >= 1, true, 'el proveedor copia al catálogo');
reset role;
select pg_temp.igual((select count(*) from public.catalogo_comun where codigo = '2000001')::int, 0, 'los códigos internos no van al catálogo');
set role authenticated;
select pg_temp.como('00000000-0000-0000-0000-00000000000c');
select pg_temp.igual(public.catalogo_buscar('7590011251100') ->> 'nombre', 'Oreo Original', 'una tienda busca por el código de la unidad');
select pg_temp.igual((public.catalogo_buscar('7590011151110') ->> 'es_paca')::boolean, true, 'y por el del paquete');
select pg_temp.igual(public.catalogo_buscar('7590011251100') ? 'precio_venta', false, 'el catálogo no tiene precios');
select pg_temp.debe_fallar('select * from public.catalogo_comun', 'permission denied');


-- 23. Modo conteo: el turno guarda la plata del día y la venta por conteo su tipo (subir toma las columnas nuevas solas)
select pg_temp.como('00000000-0000-0000-0000-00000000000a');
select public.subir('turnos', jsonb_build_array(jsonb_build_object('id', '80000000-0000-0000-0000-000000000001', 'tienda_id', :'tienda_a',
  'creado', 't', 'cambiado', '2026-12-07', 'usuario_id', gen_random_uuid(), 'celular', '', 'base', 174200, 'abierto', '2026-12-07', 'cerrado', '2026-12-07',
  'contado', 412500, 'transferencias', 38000, 'fiado_dia', 12000, 'base_queda', 50000, 'vendido_dia', 358300, 'borrado', 0)));
select pg_temp.igual((select (x ->> 'vendido_dia')::int from public.bajar('turnos', 0, 1000) x where x ->> 'id' = '80000000-0000-0000-0000-000000000001'), 358300, 'el cierre guarda lo vendido del día');
select public.subir('ventas', jsonb_build_array(jsonb_build_object('id', '80000000-0000-0000-0000-000000000002', 'tienda_id', :'tienda_a',
  'creado', 't', 'cambiado', 't', 'numero', 'Conteo 2026-12-13', 'turno_id', '80000000-0000-0000-0000-000000000001', 'usuario_id', gen_random_uuid(),
  'fecha', '2026-12-13', 'total', 152000, 'descuento', 0, 'recibido', 0, 'vueltas', 0, 'tipo', 'CONTEO', 'valor_inv', 5310000, 'borrado', 0)));
select pg_temp.igual((select x ->> 'tipo' from public.bajar('ventas', 0, 1000) x where x ->> 'id' = '80000000-0000-0000-0000-000000000002'), 'CONTEO', 'la venta por conteo guarda su tipo');


-- 24. Código del proveedor: viaja con el producto y una versión vieja de la app (sin la columna) no lo borra
select pg_temp.como('00000000-0000-0000-0000-00000000000a');
select public.subir('productos', jsonb_build_array(jsonb_build_object('id', '70000000-0000-0000-0000-0000000000cc',
  'tienda_id', :'tienda_a', 'creado', 't', 'cambiado', '2026-12-08', 'nombre', 'Azúcar', 'unidad', 'UND', 'precio_venta', 4500,
  'cod_proveedor', '{"p1":{"c":"778631","u":25}}', 'stock_minimo', 0, 'activo', 1, 'borrado', 0)));
select pg_temp.igual((select x ->> 'cod_proveedor' from public.bajar('productos', 0, 1000) x where x ->> 'id' = '70000000-0000-0000-0000-0000000000cc'), '{"p1":{"c":"778631","u":25}}', 'baja el código del proveedor');
select public.subir('productos', jsonb_build_array(jsonb_build_object('id', '70000000-0000-0000-0000-0000000000cc',
  'tienda_id', :'tienda_a', 'creado', 't', 'cambiado', '2026-12-09', 'nombre', 'Azúcar Riopaila', 'unidad', 'UND', 'precio_venta', 4500,
  'stock_minimo', 0, 'activo', 1, 'borrado', 0)));
select pg_temp.igual((select x ->> 'cod_proveedor' from public.bajar('productos', 0, 1000) x where x ->> 'id' = '70000000-0000-0000-0000-0000000000cc'), '{"p1":{"c":"778631","u":25}}', 'una app vieja no borra el código del proveedor');


-- 25. Foto de la paca: la tendera también la guarda, y una app vieja (sin la columna) no la borra
select pg_temp.como('00000000-0000-0000-0000-00000000000c');
select public.subir('productos', jsonb_build_array(jsonb_build_object('id', '70000000-0000-0000-0000-0000000000cc',
  'tienda_id', :'tienda_a', 'creado', 't', 'cambiado', '2026-12-10', 'nombre', 'Azúcar Riopaila', 'unidad', 'UND', 'precio_venta', 4500,
  'paca', 25, 'foto_paca', 'data:paca', 'stock_minimo', 0, 'activo', 1, 'borrado', 0)));
select pg_temp.igual((select x ->> 'foto_paca' from public.bajar('productos', 0, 1000) x where x ->> 'id' = '70000000-0000-0000-0000-0000000000cc'), 'data:paca', 'la tendera guarda la foto de la paca');
select pg_temp.como('00000000-0000-0000-0000-00000000000a');
select public.subir('productos', jsonb_build_array(jsonb_build_object('id', '70000000-0000-0000-0000-0000000000cc',
  'tienda_id', :'tienda_a', 'creado', 't', 'cambiado', '2026-12-11', 'nombre', 'Azúcar Riopaila 1 Kg', 'unidad', 'UND', 'precio_venta', 4500,
  'paca', 25, 'stock_minimo', 0, 'activo', 1, 'borrado', 0)));
select pg_temp.igual((select x ->> 'foto_paca' from public.bajar('productos', 0, 1000) x where x ->> 'id' = '70000000-0000-0000-0000-0000000000cc'), 'data:paca', 'una app vieja no borra la foto de la paca');


-- 26. El catálogo se llena solo: un producto con código de fábrica entra; si ya estaba, solo se completa lo que falta
select pg_temp.como('00000000-0000-0000-0000-00000000000a');
select public.subir('productos', jsonb_build_array(jsonb_build_object('id', '70000000-0000-0000-0000-0000000000dd',
  'tienda_id', :'tienda_a', 'creado', 't', 'cambiado', '2026-12-08', 'nombre', 'Café Sello Rojo 250 g', 'codigo', '7702032120345', 'unidad', 'UND',
  'precio_venta', 7000, 'stock_minimo', 0, 'activo', 1, 'borrado', 0),
  jsonb_build_object('id', '70000000-0000-0000-0000-0000000000de', 'tienda_id', :'tienda_a', 'creado', 't', 'cambiado', '2026-12-08',
  'nombre', 'Relleno', 'codigo', '7700000000017', 'unidad', 'UND', 'precio_venta', 100, 'stock_minimo', 0, 'activo', 1, 'borrado', 0)));
select pg_temp.como('00000000-0000-0000-0000-00000000000d');
select pg_temp.igual(public.catalogo_buscar('7702032120345') ->> 'nombre', 'Café Sello Rojo 250 g', 'otra tienda lo encuentra sin que nadie lo copie');
select pg_temp.igual(public.catalogo_buscar('7700000000017'), null, 'los de precio de relleno no entran');
select pg_temp.como('00000000-0000-0000-0000-00000000000a');
select public.subir('productos', jsonb_build_array(jsonb_build_object('id', '70000000-0000-0000-0000-0000000000dd',
  'tienda_id', :'tienda_a', 'creado', 't', 'cambiado', '2026-12-09', 'nombre', 'cafe', 'codigo', '7702032120345', 'unidad', 'UND',
  'precio_venta', 7000, 'foto', 'data:cafe', 'stock_minimo', 0, 'activo', 1, 'borrado', 0)));
select pg_temp.como('00000000-0000-0000-0000-00000000000d');
select pg_temp.igual(public.catalogo_buscar('7702032120345') ->> 'foto', 'data:cafe', 'se completa la foto que faltaba');
select pg_temp.igual(public.catalogo_buscar('7702032120345') ->> 'nombre', 'Café Sello Rojo 250 g', 'el nombre no se cambia');
select pg_temp.igual(jsonb_array_length(public.catalogo_listar('cafe sello')), 1, 'la lista busca sin tildes');
select pg_temp.igual(public.catalogo_listar('cafe sello') -> 0 ? 'precio_venta', false, 'la lista no tiene precios');
select pg_temp.igual(jsonb_array_length(public.catalogo_listar('', 0, 1)), 1, 'la lista va de a pocos');


-- 27. El catálogo en el celular: baja todo de a pedazos y después solo lo que cambió
select pg_temp.como('00000000-0000-0000-0000-00000000000d');
select pg_temp.igual(jsonb_array_length(public.catalogo_cambios(null, '', 200)) >= 2, true, 'baja todo la primera vez');
select pg_temp.igual(jsonb_array_length(public.catalogo_cambios(null, '', 1)), 1, 'de a pedazos');
select pg_temp.igual((select count(*) from (
  select public.catalogo_cambios(null, '', 1) -> 0 as a) t
  where public.catalogo_cambios((a ->> 'actualizado')::timestamptz, a ->> 'codigo', 200) @> jsonb_build_array(a)) ::int, 0, 'el siguiente pedazo no repite');
select pg_temp.igual(jsonb_array_length(public.catalogo_cambios(now() + interval '1 day', '', 200)), 0, 'si no cambió nada no baja nada');
select pg_temp.igual(public.catalogo_cambios(null, '', 1) -> 0 ? 'precio_venta', false, 'sin precios');


-- 28. Guardar otra vez un producto que no trae nada nuevo no cambia la fecha del catálogo (los celulares no lo vuelven a bajar)
reset role;
update public.catalogo_comun set actualizado = '2026-01-01' where codigo = '7702032120345';
set role authenticated;
select pg_temp.como('00000000-0000-0000-0000-00000000000a');
select public.subir('productos', jsonb_build_array(jsonb_build_object('id', '70000000-0000-0000-0000-0000000000dd',
  'tienda_id', :'tienda_a', 'creado', 't', 'cambiado', '2026-12-10', 'nombre', 'cafe', 'codigo', '7702032120345', 'unidad', 'UND',
  'precio_venta', 7500, 'foto', 'data:cafe', 'stock_minimo', 0, 'activo', 1, 'borrado', 0)));
reset role;
select pg_temp.igual((select actualizado from public.catalogo_comun where codigo = '7702032120345') = '2026-01-01'::timestamptz, true, 'sin nada nuevo no cambia la fecha');
set role authenticated;


-- 29. Modo familia: el hijo registra desde su celular lo que se lleva; su celular no ve nada más de la tienda
reset role;
insert into auth.users values ('00000000-0000-0000-0000-00000000000f');
set role authenticated;
select pg_temp.como('00000000-0000-0000-0000-00000000000a');
select public.subir('clientes', jsonb_build_array(jsonb_build_object('id', '90000000-0000-0000-0000-000000000001', 'tienda_id', :'tienda_a',
  'creado', 't', 'cambiado', '2026-12-09', 'nombre', 'Juan (hijo)', 'cupo', 30000, 'activo', 1, 'familia', 1,
  'familia_opciones', 'FIADO,CASA', 'borrado', 0)));
select pg_temp.debe_fallar($$select public.familia_generar_codigo('10000000-0000-0000-0000-000000000001')$$, 'no está marcada como de la familia');
select public.familia_generar_codigo('90000000-0000-0000-0000-000000000001') as cod_familia \gset
select pg_temp.como('00000000-0000-0000-0000-00000000000c');
select pg_temp.debe_fallar($$select public.familia_generar_codigo('90000000-0000-0000-0000-000000000001')$$, 'Solo la administradora');
select pg_temp.como('00000000-0000-0000-0000-00000000000f');
select pg_temp.igual(public.vincular_celular(:'cod_familia', 'Celular de Juan') ->> 'rol', 'FAMILIA', 'el celular de Juan queda de familia');
select pg_temp.debe_fallar($$select public.bajar('ventas', 0, 100)$$, 'no está vinculado');
select pg_temp.debe_fallar($$select public.subir('productos', '[]'::jsonb)$$, 'no está vinculado');
select pg_temp.igual(public.familia_yo() ->> 'nombre', 'Juan (hijo)', 'sabe quién es');
select pg_temp.igual(public.familia_yo() -> 'opciones', '["FIADO", "CASA"]'::jsonb, 'solo las opciones que le dejó la dueña');
select pg_temp.igual((select count(*) from jsonb_array_elements(public.familia_productos('', null, 300)) x where x ? 'costo')::int, 0, 'no ve costos');
select pg_temp.igual((select (x ->> 'precio_venta')::int from jsonb_array_elements(public.familia_productos('', null, 300)) x
  where x ->> 'id' = '10000000-0000-0000-0000-000000000001'), 2600, 've los precios');
select pg_temp.debe_fallar($$select public.familia_pedir(gen_random_uuid(), '[{"producto_id":"10000000-0000-0000-0000-000000000001","cantidad":1}]', 'PAGADO', 'EFECTIVO')$$, 'no le dejó esa opción');
select pg_temp.debe_fallar($$select public.familia_pedir(gen_random_uuid(), '[{"producto_id":"10000000-0000-0000-0000-000000000001","cantidad":13}]', 'FIADO')$$, 'Se pasa del cupo');
select pg_temp.igual((public.familia_pedir('91000000-0000-0000-0000-000000000001',
  '[{"producto_id":"10000000-0000-0000-0000-000000000001","cantidad":2,"precio_unit":1}]', 'FIADO') ->> 'total')::int, 5200, 'el precio lo pone la tienda');
select pg_temp.igual((public.familia_pedir('91000000-0000-0000-0000-000000000001',
  '[{"producto_id":"10000000-0000-0000-0000-000000000001","cantidad":2}]', 'FIADO') ->> 'total')::int, 5200, 'mandarlo otra vez no lo repite');
select pg_temp.debe_fallar($$select public.familia_pedir(gen_random_uuid(), '[{"producto_id":"10000000-0000-0000-0000-000000000001","cantidad":11}]', 'FIADO')$$, 'Se pasa del cupo');
select pg_temp.igual(jsonb_array_length(public.familia_pendientes()), 0, 'el celular de familia no ve los pedidos de la tienda');
-- la cajera lo atiende; si otro celular intenta, no lo logra
select pg_temp.como('00000000-0000-0000-0000-00000000000c');
select pg_temp.igual(jsonb_array_length(public.familia_pendientes()), 1, 'la caja ve el pedido');
select pg_temp.igual(public.familia_pendientes() -> 0 ->> 'nombre', 'Juan (hijo)', 'con el nombre');
select pg_temp.igual(public.familia_tomar('91000000-0000-0000-0000-000000000001') ->> 'estado', 'TOMADO', 'la cajera lo toma');
select pg_temp.como('00000000-0000-0000-0000-00000000000a');
select pg_temp.igual(public.familia_tomar('91000000-0000-0000-0000-000000000001'), null, 'otro celular no lo puede tomar');
select pg_temp.como('00000000-0000-0000-0000-00000000000c');
select public.familia_resolver('91000000-0000-0000-0000-000000000001', 'HECHO', '91000000-0000-0000-0000-000000000001');
select pg_temp.como('00000000-0000-0000-0000-00000000000f');
select pg_temp.igual(public.familia_yo() -> 'pedidos' -> 0 ->> 'estado', 'HECHO', 'Juan ve que ya quedó');
select pg_temp.como('00000000-0000-0000-0000-00000000000d');
select pg_temp.igual(jsonb_array_length(public.familia_pendientes()), 0, 'otra tienda no ve los pedidos');
select pg_temp.como('00000000-0000-0000-0000-00000000000a');
select pg_temp.igual(jsonb_array_length(public.familia_historial(now() - interval '1 day')), 1, 'la dueña ve lo que se llevó la familia');
select pg_temp.igual(jsonb_array_length(public.familia_celulares_lista()), 1, 'y el celular de Juan');
select public.familia_desvincular('00000000-0000-0000-0000-00000000000f');
select pg_temp.como('00000000-0000-0000-0000-00000000000f');
select pg_temp.debe_fallar($$select public.familia_yo()$$, 'ya no está vinculad');


-- 30. La familia entra con su Google: QR fijo de la tienda, la dueña acepta una vez, y en otro celular sigue igual
reset role;
insert into auth.users values ('00000000-0000-0000-0000-0000000000f1', 'pedro@gmail.com', '{"full_name": "Pedro Ipuana"}'),
  ('00000000-0000-0000-0000-0000000000f2', null, null);
set role authenticated;
select pg_temp.como('00000000-0000-0000-0000-00000000000c');
select pg_temp.debe_fallar($$select public.familia_qr()$$, 'Solo la administradora');
select pg_temp.como('00000000-0000-0000-0000-00000000000a');
select public.familia_qr() as qr_tienda \gset
select pg_temp.igual(public.familia_qr(), :'qr_tienda', 'el QR fijo no cambia solo');
select pg_temp.como('00000000-0000-0000-0000-0000000000f2');
select pg_temp.debe_fallar(format($$select public.familia_solicitar(%L)$$, :'qr_tienda'), 'Primero entre con su cuenta de Google');
select pg_temp.como('00000000-0000-0000-0000-0000000000f1');
select pg_temp.debe_fallar($$select public.familia_solicitar('NOEXISTE00')$$, 'no es de ninguna tienda');
select pg_temp.igual(public.familia_solicitar(lower(:'qr_tienda')) ->> 'estado', 'PENDIENTE', 'Pedro pide entrar');
select pg_temp.debe_fallar($$select public.familia_yo()$$, 'ya no está vinculada');
select pg_temp.como('00000000-0000-0000-0000-00000000000a');
select pg_temp.igual(public.familia_solicitudes() -> 0 ->> 'correo', 'pedro@gmail.com', 'a la dueña le llega con el correo');
select pg_temp.igual(public.familia_solicitudes() -> 0 ->> 'nombre', 'Pedro Ipuana', 'y el nombre de Google');
select (public.familia_solicitudes() -> 0 ->> 'id') as sol_pedro \gset
select pg_temp.debe_fallar(format($$select public.familia_aceptar(%L, '10000000-0000-0000-0000-000000000001')$$, :'sol_pedro'), 'no está marcada como de la familia');
select public.subir('clientes', jsonb_build_array(jsonb_build_object('id', '90000000-0000-0000-0000-000000000002', 'tienda_id', :'tienda_a',
  'creado', 't', 'cambiado', '2026-12-09', 'nombre', 'Pedro (papá)', 'cupo', 0, 'activo', 1, 'familia', 1, 'familia_opciones', 'CASA', 'borrado', 0)));
select public.familia_aceptar(:'sol_pedro', '90000000-0000-0000-0000-000000000002');
select pg_temp.igual(jsonb_array_length(public.familia_solicitudes()), 0, 'ya no queda por responder');
select pg_temp.como('00000000-0000-0000-0000-0000000000f1');
select pg_temp.igual(public.familia_mi_solicitud() ->> 'estado', 'ACEPTADA', 'Pedro ve que lo aceptaron');
select pg_temp.igual(public.familia_yo() ->> 'nombre', 'Pedro (papá)', 'entra como Pedro');
select pg_temp.igual(public.familia_yo() ->> 'tienda_id', :'tienda_a', 'y sabe de qué tienda');
-- en otro celular, con la misma cuenta de Google, sigue igual (la cuenta es la misma)
select pg_temp.igual(public.familia_solicitar(:'qr_tienda') ->> 'estado', 'ACEPTADA', 'otra vez el QR: ya está aceptado');
-- la dueña cambia el QR: el viejo deja de servir
select pg_temp.como('00000000-0000-0000-0000-00000000000a');
select pg_temp.igual(public.familia_qr(true) <> :'qr_tienda', true, 'QR nuevo');
select pg_temp.como('00000000-0000-0000-0000-0000000000f1');
select pg_temp.debe_fallar(format($$select public.familia_solicitar(%L)$$, :'qr_tienda'), 'no es de ninguna tienda');
-- la dueña le quita el acceso
select pg_temp.como('00000000-0000-0000-0000-00000000000a');
select public.familia_desvincular('00000000-0000-0000-0000-0000000000f1');
select pg_temp.como('00000000-0000-0000-0000-0000000000f1');
select pg_temp.debe_fallar($$select public.familia_yo()$$, 'ya no está vinculada');


-- 31. Corregir errores: la tendera anula o devuelve su venta del turno abierto (30 min); lo viejo, solo la administradora
select pg_temp.como('00000000-0000-0000-0000-00000000000c');
select public.subir('turnos', jsonb_build_array(jsonb_build_object('id', 'a0000000-0000-0000-0000-000000000001', 'tienda_id', :'tienda_a',
  'creado', 't', 'cambiado', '2026-12-10T09:00:00Z', 'usuario_id', gen_random_uuid(), 'celular', '', 'base', 0, 'abierto', '2026-12-10T09:00:00Z', 'borrado', 0)));
select public.subir('ventas', jsonb_build_array(
  jsonb_build_object('id', 'a0000000-0000-0000-0000-000000000002', 'tienda_id', :'tienda_a', 'creado', 't', 'cambiado', 't', 'numero', 'C-1',
    'turno_id', 'a0000000-0000-0000-0000-000000000001', 'usuario_id', gen_random_uuid(), 'fecha', '2026-12-10T10:00:00Z', 'total', 5000, 'descuento', 0, 'recibido', 0, 'vueltas', 0, 'borrado', 0),
  jsonb_build_object('id', 'a0000000-0000-0000-0000-000000000003', 'tienda_id', :'tienda_a', 'creado', 't', 'cambiado', 't', 'numero', 'C-2',
    'turno_id', 'a0000000-0000-0000-0000-000000000001', 'usuario_id', gen_random_uuid(), 'fecha', '2026-12-10T10:00:00Z', 'total', 7000, 'descuento', 0, 'recibido', 0, 'vueltas', 0, 'borrado', 0)));
select pg_temp.igual(public.subir('anulaciones', jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'tienda_id', :'tienda_a',
  'creado', 't', 'cambiado', 't', 'venta_id', 'a0000000-0000-0000-0000-000000000002', 'usuario_id', gen_random_uuid(), 'motivo', 'Me equivoqué',
  'fecha', '2026-12-10T10:10:00Z', 'borrado', 0))), 1, 'la tendera anula su error de hace 10 minutos');
select pg_temp.debe_fallar(format($$select public.subir('anulaciones', jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'tienda_id', %L,
  'creado', 't', 'cambiado', 't', 'venta_id', 'a0000000-0000-0000-0000-000000000003', 'usuario_id', gen_random_uuid(), 'motivo', 'tarde',
  'fecha', '2026-12-10T12:00:00Z', 'borrado', 0)))$$, :'tienda_a'), 'solo se puede hacer en el celular de la administradora');
select pg_temp.igual(public.subir('ventas', jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'tienda_id', :'tienda_a', 'creado', 't',
  'cambiado', 't', 'numero', 'C-3', 'turno_id', 'a0000000-0000-0000-0000-000000000001', 'usuario_id', gen_random_uuid(), 'fecha', '2026-12-10T10:20:00Z',
  'total', -3500, 'descuento', 0, 'recibido', 0, 'vueltas', 0, 'tipo', 'DEVOLUCION', 'devuelve_venta_id', 'a0000000-0000-0000-0000-000000000003', 'borrado', 0))), 1, 'la tendera devuelve a tiempo');
select pg_temp.debe_fallar(format($$select public.subir('ventas', jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'tienda_id', %L, 'creado', 't',
  'cambiado', 't', 'numero', 'C-4', 'turno_id', 'a0000000-0000-0000-0000-000000000001', 'usuario_id', gen_random_uuid(), 'fecha', '2026-12-11T10:20:00Z',
  'total', -3500, 'descuento', 0, 'recibido', 0, 'vueltas', 0, 'tipo', 'DEVOLUCION', 'devuelve_venta_id', 'a0000000-0000-0000-0000-000000000003', 'borrado', 0)))$$, :'tienda_a'), 'Devolver ventas viejas');
-- sin internet: anuló a tiempo y después cerró el turno; el turno cerrado llega primero y la anulación igual entra
select public.subir('turnos', jsonb_build_array(jsonb_build_object('id', 'a0000000-0000-0000-0000-000000000009', 'tienda_id', :'tienda_a',
  'creado', 't', 'cambiado', '2026-12-10T14:00:00Z', 'usuario_id', gen_random_uuid(), 'celular', '', 'base', 0, 'abierto', '2026-12-10T09:00:00Z',
  'cerrado', '2026-12-10T14:00:00Z', 'borrado', 0)));
select public.subir('ventas', jsonb_build_array(jsonb_build_object('id', 'a0000000-0000-0000-0000-000000000010', 'tienda_id', :'tienda_a', 'creado', 't',
  'cambiado', 't', 'numero', 'C-9', 'turno_id', 'a0000000-0000-0000-0000-000000000009', 'usuario_id', gen_random_uuid(), 'fecha', '2026-12-10T13:00:00Z',
  'total', 1000, 'descuento', 0, 'recibido', 0, 'vueltas', 0, 'borrado', 0)));
select pg_temp.igual(public.subir('anulaciones', jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'tienda_id', :'tienda_a',
  'creado', 't', 'cambiado', 't', 'venta_id', 'a0000000-0000-0000-0000-000000000010', 'usuario_id', gen_random_uuid(), 'motivo', 'error',
  'fecha', '2026-12-10T13:10:00Z', 'borrado', 0))), 1, 'la anulación hecha antes de cerrar entra aunque llegue después');
select pg_temp.debe_fallar(format($$select public.subir('anulaciones', jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'tienda_id', %L,
  'creado', 't', 'cambiado', 't', 'venta_id', 'a0000000-0000-0000-0000-000000000010', 'usuario_id', gen_random_uuid(), 'motivo', 'después',
  'fecha', '2026-12-10T14:20:00Z', 'borrado', 0)))$$, :'tienda_a'), 'solo se puede hacer en el celular de la administradora');
select pg_temp.como('00000000-0000-0000-0000-00000000000a');
select pg_temp.igual(public.subir('anulaciones', jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'tienda_id', :'tienda_a',
  'creado', 't', 'cambiado', 't', 'venta_id', 'a0000000-0000-0000-0000-000000000003', 'usuario_id', gen_random_uuid(), 'motivo', 'La dueña',
  'fecha', '2026-12-12T10:00:00Z', 'borrado', 0))), 1, 'la administradora anula cuando sea');

-- 32. La familia cancela lo que registró mientras espera; la dueña deshace un «para la casa»
reset role;
update public.familia_celulares set activo = true where uid = '00000000-0000-0000-0000-00000000000f';
set role authenticated;
select pg_temp.como('00000000-0000-0000-0000-00000000000f');
select public.familia_pedir('92000000-0000-0000-0000-000000000001', '[{"producto_id":"10000000-0000-0000-0000-000000000001","cantidad":1}]', 'CASA');
select public.familia_cancelar('92000000-0000-0000-0000-000000000001');
select pg_temp.igual(public.familia_yo() -> 'pedidos' -> 0 ->> 'nota', 'Lo canceló usted', 'Juan cancela su error');
select pg_temp.debe_fallar($$select public.familia_cancelar('91000000-0000-0000-0000-000000000001')$$, 'Ya no se puede cancelar');
select public.familia_pedir('92000000-0000-0000-0000-000000000002', '[{"producto_id":"10000000-0000-0000-0000-000000000001","cantidad":1}]', 'CASA');
select pg_temp.como('00000000-0000-0000-0000-00000000000c');
select public.familia_tomar('92000000-0000-0000-0000-000000000002');
select public.familia_resolver('92000000-0000-0000-0000-000000000002', 'HECHO');
select pg_temp.debe_fallar($$select public.familia_deshacer('92000000-0000-0000-0000-000000000002')$$, 'Solo la administradora');
select pg_temp.como('00000000-0000-0000-0000-00000000000a');
select pg_temp.igual(public.familia_deshacer('92000000-0000-0000-0000-000000000002') ->> 'nota', 'La dueña lo deshizo', 'la dueña deshace el para la casa');
select pg_temp.debe_fallar($$select public.familia_deshacer('91000000-0000-0000-0000-000000000001')$$, 'no se puede deshacer');

-- 33. Personas que entran con su correo: la administradora lo escribe y esa persona entra sin código
reset role;
insert into auth.users (id, email, email_confirmed_at) values
  ('00000000-0000-0000-0000-000000000c01', 'agustina@gmail.com', now()),
  ('00000000-0000-0000-0000-000000000c02', 'sinconfirmar@gmail.com', null),
  ('00000000-0000-0000-0000-000000000c03', 'otro@gmail.com', now());
set role authenticated;
select pg_temp.como('00000000-0000-0000-0000-00000000000c');
select pg_temp.debe_fallar($$select public.agregar_acceso_correo('x@gmail.com', 'CAJERO')$$, 'Solo la administradora');
select pg_temp.como('00000000-0000-0000-0000-00000000000a');
select pg_temp.debe_fallar($$select public.agregar_acceso_correo('no es correo', 'CAJERO')$$, 'correo válido');
select public.agregar_acceso_correo('  Agustina@Gmail.com ', 'CAJERO', 'Agustina');
select public.agregar_acceso_correo('sinconfirmar@gmail.com', 'ADMIN');
select pg_temp.igual((select count(*) from public.accesos_correo_lista()), 2::bigint, 'la lista tiene los dos correos');
select pg_temp.igual((select ya_entro from public.accesos_correo_lista() where correo = 'agustina@gmail.com'), false, 'todavía no ha entrado');
select pg_temp.como('00000000-0000-0000-0000-000000000c01');
select pg_temp.igual(public.entrar_por_correo() ->> 'rol', 'CAJERO', 'Agustina entra con su correo como tendera');
select pg_temp.igual(public.mi_tienda() ->> 'tienda_id', :'tienda_a', 'y queda en la tienda de la lista');
select pg_temp.como('00000000-0000-0000-0000-000000000c02');
select pg_temp.igual(public.entrar_por_correo(), null::jsonb, 'un correo sin confirmar no entra');
select pg_temp.como('00000000-0000-0000-0000-000000000c03');
select pg_temp.igual(public.entrar_por_correo(), null::jsonb, 'un correo que no está en la lista no entra');
select pg_temp.debe_fallar($$select * from public.accesos_correo$$, 'permission denied');
select pg_temp.como('00000000-0000-0000-0000-00000000000a');
select pg_temp.igual((select ya_entro from public.accesos_correo_lista() where correo = 'agustina@gmail.com'), true, 'ya entró');
select public.agregar_acceso_correo('agustina@gmail.com', 'ADMIN', 'Agustina');
select pg_temp.como('00000000-0000-0000-0000-000000000c01');
select pg_temp.igual(public.mi_tienda() ->> 'rol', 'ADMIN', 'cambiarle el rol se aplica de una vez');
select pg_temp.como('00000000-0000-0000-0000-00000000000a');
select public.quitar_acceso_correo('agustina@gmail.com');
select pg_temp.como('00000000-0000-0000-0000-000000000c01');
select pg_temp.igual(public.mi_tienda(), null::jsonb, 'al quitarle el acceso queda afuera');
select pg_temp.igual(public.entrar_por_correo(), null::jsonb, 'y no puede volver a entrar sola');
select pg_temp.como('00000000-0000-0000-0000-00000000000a');
select public.agregar_acceso_correo('agustina@gmail.com', 'CAJERO');
select pg_temp.como('00000000-0000-0000-0000-000000000c01');
select pg_temp.igual(public.mi_tienda() ->> 'rol', 'CAJERO', 'si se la vuelve a agregar, entra otra vez');

-- 34. La página web: la dueña la enciende; cualquiera ve productos y precios (nunca costos ni cuánto queda) y pide
reset role;
insert into public.productos (id, tienda_id, creado, cambiado, nombre, unidad, precio_venta, costo, foto) values
  ('34000000-0000-0000-0000-000000000001', :'tienda_a', 't', 't', 'Gaseosa', 'UND', 3000, 2000, 'data:image/jpeg;base64,AAA'),
  ('34000000-0000-0000-0000-000000000002', :'tienda_a', 't', 't', 'Azúcar', 'LB', 2500, 1800, null),
  ('34000000-0000-0000-0000-000000000003', :'tienda_a', 't', 't', 'Secreto', 'UND', 9999, 1, null);
insert into public.movimientos (id, tienda_id, creado, cambiado, tipo, producto_id, cantidad, fecha) values
  (gen_random_uuid(), :'tienda_a', 't', 't', 'ENTRADA', '34000000-0000-0000-0000-000000000001', 12, 't');
set role authenticated;
select pg_temp.como('00000000-0000-0000-0000-00000000000c');
select pg_temp.debe_fallar($$select public.web_guardar(true, 'la-florida', '3001234567', '')$$, 'Solo la administradora');
select pg_temp.como('00000000-0000-0000-0000-00000000000a');
select pg_temp.debe_fallar($$select public.web_guardar(true, 'La Florida!', '3001234567', '')$$, 'de 3 a 40 letras');
select pg_temp.debe_fallar($$select public.web_guardar(true, 'app', '3001234567', '')$$, 'no se puede usar');
select pg_temp.debe_fallar($$select public.web_guardar(true, 'la-florida', '', '')$$, 'WhatsApp');
select public.web_guardar(false, 'la-florida', '300 123 4567', 'Abierto de 6 a. m. a 9 p. m.');
select pg_temp.igual(public.web_mi_pagina() ->> 'whatsapp', '573001234567', 'el WhatsApp queda con el 57');
select public.web_ocultar('34000000-0000-0000-0000-000000000003', true);
set role anon;
select pg_temp.como('');
select pg_temp.igual(public.web_tienda('la-florida'), null::jsonb, 'apagada no se ve');
reset role; set role authenticated;
select pg_temp.como('00000000-0000-0000-0000-00000000000a');
select public.web_guardar(true, 'la-florida', '3001234567', 'Abierto de 6 a. m. a 9 p. m.');
set role anon;
select pg_temp.como('');
select public.web_tienda('La-Florida') as pagina \gset
select pg_temp.igual(:'pagina'::jsonb ->> 'mensaje', 'Abierto de 6 a. m. a 9 p. m.', 'se ve la página');
select pg_temp.igual(position('costo' in :'pagina'), 0, 'la página no tiene costos');
select pg_temp.igual(position('Secreto' in :'pagina'), 0, 'lo oculto no sale');
select pg_temp.igual((select x ->> 'hay' from jsonb_array_elements(:'pagina'::jsonb -> 'productos') x where x ->> 'nombre' = 'Gaseosa'), 'true', 'hay gaseosa');
select pg_temp.igual((select x ->> 'hay' from jsonb_array_elements(:'pagina'::jsonb -> 'productos') x where x ->> 'nombre' = 'Azúcar'), 'false', 'el azúcar sale agotado');
select pg_temp.igual(position('12' in (select (x - 'precio' - 'id')::text from jsonb_array_elements(:'pagina'::jsonb -> 'productos') x where x ->> 'nombre' = 'Gaseosa')), 0, 'no dice cuántas quedan');
select pg_temp.igual(public.web_fotos('la-florida', array['34000000-0000-0000-0000-000000000001'::uuid, '34000000-0000-0000-0000-000000000003'::uuid]),
  '{"34000000-0000-0000-0000-000000000001": "data:image/jpeg;base64,AAA"}'::jsonb, 'las fotos de lo visible');
select pg_temp.debe_fallar($$select * from public.paginas_web$$, 'permission denied');
select pg_temp.debe_fallar($$select * from public.productos$$, 'permission denied');
select pg_temp.debe_fallar($$select public.web_pedir('la-florida', gen_random_uuid(), 'Ana', '3009998877', '', '[{"producto_id":"34000000-0000-0000-0000-000000000003","cantidad":1}]')$$, 'ya no está en la página');
select pg_temp.debe_fallar($$select public.web_pedir('la-florida', gen_random_uuid(), 'Ana', '3009998877', '', '[{"producto_id":"34000000-0000-0000-0000-000000000001","cantidad":1.5}]')$$, 'Cantidad no válida');
select pg_temp.debe_fallar($$select public.web_pedir('la-florida', gen_random_uuid(), 'Ana', '12', '', '[{"producto_id":"34000000-0000-0000-0000-000000000001","cantidad":1}]')$$, 'celular');
select pg_temp.igual(public.web_pedir('la-florida', '34100000-0000-0000-0000-000000000001', 'Ana', '300 999 8877', 'sin hielo',
  '[{"producto_id":"34000000-0000-0000-0000-000000000001","cantidad":2,"precio":1},{"producto_id":"34000000-0000-0000-0000-000000000002","cantidad":1.5}]') ->> 'total',
  '9750', 'el precio lo pone la tienda (2 × 3.000 + 1,5 lb × 2.500)');
select pg_temp.igual(public.web_pedir('la-florida', '34100000-0000-0000-0000-000000000001', 'Ana', '3009998877', '', '[]') ->> 'numero', '1', 'reintentar no duplica');
select public.web_pedir('la-florida', gen_random_uuid(), 'Ana', '3009998877', '', '[{"producto_id":"34000000-0000-0000-0000-000000000001","cantidad":1}]');
select public.web_pedir('la-florida', gen_random_uuid(), 'Ana', '3009998877', '', '[{"producto_id":"34000000-0000-0000-0000-000000000001","cantidad":1}]');
select pg_temp.debe_fallar($$select public.web_pedir('la-florida', gen_random_uuid(), 'Ana', '3009998877', '', '[{"producto_id":"34000000-0000-0000-0000-000000000001","cantidad":1}]')$$, 'Ya tiene pedidos esperando');
select pg_temp.igual(public.web_ver_pedido('la-florida', '34100000-0000-0000-0000-000000000001') ->> 'estado', 'NUEVO', 'el cliente ve su pedido');
select pg_temp.debe_fallar($$select public.web_pedidos()$$, 'permission denied');
reset role; set role authenticated;
select pg_temp.como('00000000-0000-0000-0000-00000000000c');
select pg_temp.igual(jsonb_array_length(public.web_pedidos()), 3, 'la tendera ve los pedidos');
select public.web_pedido_estado('34100000-0000-0000-0000-000000000001', 'LISTO');
select pg_temp.como('00000000-0000-0000-0000-00000000000d');
select pg_temp.debe_fallar($$select public.web_pedido_estado('34100000-0000-0000-0000-000000000001', 'CANCELADO')$$, 'Ese pedido');
set role anon;
select pg_temp.como('');
select pg_temp.igual(public.web_ver_pedido('la-florida', '34100000-0000-0000-0000-000000000001') ->> 'estado', 'LISTO', 'y ve que está listo');
reset role; set role authenticated;
select pg_temp.como('00000000-0000-0000-0000-00000000000c');
select public.web_pedido_estado('34100000-0000-0000-0000-000000000001', 'ENTREGADO');
select pg_temp.debe_fallar($$select public.web_pedido_estado('34100000-0000-0000-0000-000000000001', 'CANCELADO')$$, 'ya se entregó');

-- 35. El cliente de la página entra con Google: sus pedidos quedan en su cuenta; otro no los ve
reset role;
insert into auth.users (id, email, email_confirmed_at) values ('00000000-0000-0000-0000-000000000e01', 'cliente@gmail.com', now()),
  ('00000000-0000-0000-0000-000000000e02', 'otro.cliente@gmail.com', now());
set role authenticated;
select pg_temp.como('00000000-0000-0000-0000-000000000e01');
select public.web_pedir('la-florida', '35000000-0000-0000-0000-000000000001', 'Luz', '3005556677', '', '[{"producto_id":"34000000-0000-0000-0000-000000000001","cantidad":3}]');
select pg_temp.igual(jsonb_array_length(public.web_mis_pedidos('la-florida')), 1, 've su pedido');
select pg_temp.igual((public.web_mis_pedidos('la-florida') -> 0 -> 'lineas' -> 0 ->> 'cantidad')::numeric, 3::numeric, 'con lo que pidió');
select pg_temp.como('00000000-0000-0000-0000-000000000e02');
select pg_temp.igual(jsonb_array_length(public.web_mis_pedidos('la-florida')), 0, 'otro cliente no lo ve');
set role anon;
select pg_temp.como('');
select pg_temp.debe_fallar($$select public.web_mis_pedidos('la-florida')$$, 'permission denied');

-- 36. La ficha del producto en la página: marca, descripción, características y fotos; solo la dueña la cambia
reset role; set role authenticated;
select pg_temp.como('00000000-0000-0000-0000-00000000000c');
select pg_temp.debe_fallar($$select public.web_guardar_ficha('34000000-0000-0000-0000-000000000001', 'Postobón', '', '[]', '{}')$$, 'Solo la administradora');
select pg_temp.como('00000000-0000-0000-0000-00000000000d');
select pg_temp.debe_fallar($$select public.web_guardar_ficha('34000000-0000-0000-0000-000000000001', 'Postobón', '', '[]', '{}')$$, 'no es de esta tienda');
select pg_temp.como('00000000-0000-0000-0000-00000000000a');
select pg_temp.debe_fallar($$select public.web_guardar_ficha('34000000-0000-0000-0000-000000000001', '', '', '[]', array['http://malo.com/x.jpg'])$$, 'no es válida');
select pg_temp.debe_fallar($$select public.web_guardar_ficha('34000000-0000-0000-0000-000000000001', '', '', '[]', array['data:image/jpeg;base64,A','data:image/jpeg;base64,B','data:image/jpeg;base64,C','data:image/jpeg;base64,D','data:image/jpeg;base64,E'])$$, 'Máximo 4');
select public.web_guardar_ficha('34000000-0000-0000-0000-000000000001', ' Postobón ', 'Gaseosa sabor a manzana.',
  '[{"nombre":"Contenido","valor":"400 ml"},{"nombre":"","valor":"vacío se quita"},{"nombre":"Sabor","valor":"Manzana"}]', array['data:image/jpeg;base64,BBB']);
select pg_temp.igual(public.web_ficha_mia('34000000-0000-0000-0000-000000000001') ->> 'marca', 'Postobón', 'la ficha queda guardada');
select pg_temp.igual(jsonb_array_length(public.web_ficha_mia('34000000-0000-0000-0000-000000000001') -> 'caracteristicas'), 2, 'sin las características vacías');
select public.web_guardar_ficha('34000000-0000-0000-0000-000000000003', 'Oculta', '', '[]', '{}');
set role anon;
select pg_temp.como('');
select pg_temp.igual(public.web_ficha('la-florida', '34000000-0000-0000-0000-000000000001') -> 'fotos' ->> 0, 'data:image/jpeg;base64,BBB', 'el cliente ve las fotos');
select pg_temp.igual(public.web_ficha('la-florida', '34000000-0000-0000-0000-000000000003'), null::jsonb, 'lo oculto no tiene ficha');
select pg_temp.debe_fallar($$select * from public.fichas_web$$, 'permission denied');
select pg_temp.debe_fallar($$select public.web_ficha_mia('34000000-0000-0000-0000-000000000001')$$, 'permission denied');
reset role; set role authenticated;
select pg_temp.como('00000000-0000-0000-0000-00000000000a');
select public.web_guardar_ficha('34000000-0000-0000-0000-000000000001', '', '', '[]', '{}');
select pg_temp.igual(public.web_ficha_mia('34000000-0000-0000-0000-000000000001'), null::jsonb, 'todo vacío borra la ficha');

-- 37. Empezar de cero: la dueña lo pide, el proveedor lo hace; se borra lo de la práctica y quedan los productos
reset role; set role authenticated;
select pg_temp.como('00000000-0000-0000-0000-00000000000c');
select pg_temp.debe_fallar($$select public.reinicio_pedir('Rosa')$$, 'Solo la administradora');
select pg_temp.como('00000000-0000-0000-0000-00000000000a');
select pg_temp.debe_fallar($$select public.reinicio_cancelar()$$, 'No hay nada pedido');
select public.reinicio_pedir('Nelly');
select pg_temp.debe_fallar($$select public.reinicio_pedir('Nelly')$$, 'Ya lo pidió');
select pg_temp.igual(public.reinicio_estado() -> 'solicitud' ->> 'estado', 'PEDIDO', 'queda pedido');
select pg_temp.debe_fallar($$select public.proveedor_reiniciar(gen_random_uuid())$$, 'Solo el proveedor');
reset role;
select count(*) as productos_antes from public.productos where tienda_id = :'tienda_a' \gset
select count(*) as usuarios_antes from public.usuarios where tienda_id = :'tienda_a' \gset
select count(*) as mov_otra from public.movimientos where tienda_id = :'tienda_d' \gset
select (select count(*) from public.ventas where tienda_id = :'tienda_a') > 0 as habia_ventas \gset
select id as pedido_reinicio from public.reinicios_tienda where tienda_id = :'tienda_a' and estado = 'PEDIDO' \gset
set role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000000ee');
select pg_temp.igual(public.proveedor_reinicios() -> 0 ->> 'pedido_por', 'Nelly', 'el proveedor ve quién lo pidió');
select pg_temp.igual(:'habia_ventas'::boolean, true, 'la tienda tenía ventas de práctica');
select public.proveedor_reiniciar(:'pedido_reinicio');
select pg_temp.debe_fallar(format($$select public.proveedor_reiniciar(%L)$$, :'pedido_reinicio'), 'ya no está pendiente');
reset role;
select pg_temp.igual((select count(*) from public.ventas where tienda_id = :'tienda_a')::int, 0, 'sin ventas');
select pg_temp.igual((select count(*) from public.movimientos where tienda_id = :'tienda_a')::int, 0, 'existencias en 0');
select pg_temp.igual((select count(*) from public.productos where tienda_id = :'tienda_a')::int, :'productos_antes'::int, 'los productos se quedan');
select pg_temp.igual((select count(*) from public.usuarios where tienda_id = :'tienda_a')::int, :'usuarios_antes'::int, 'los usuarios se quedan');
select pg_temp.igual((select count(*) from public.movimientos where tienda_id = :'tienda_d')::int, :'mov_otra'::int, 'la otra tienda no se toca');
select pg_temp.igual((select count(*) from public.respaldos_tienda where tienda_id = :'tienda_a')::int, 1, 'queda la copia');
set role authenticated;
select pg_temp.como('00000000-0000-0000-0000-00000000000a');
select pg_temp.igual((public.reinicio_estado() ->> 'reinicio')::int, 1, 'los celulares ven que empezó de cero');
select pg_temp.igual(public.reinicio_estado() -> 'solicitud' ->> 'estado', 'HECHO', 'y que ya se hizo');
-- un celular viejo vuelve a subir una venta de la práctica: no vuelve; una venta nueva sí entra
select public.subir('ventas', jsonb_build_array(jsonb_build_object('id', '37000000-0000-0000-0000-000000000001',
  'tienda_id', :'tienda_a', 'creado', '2026-01-02T10:00:00.000-05:00', 'cambiado', '2026-01-02T10:00:00.000-05:00', 'numero', 'C9-1', 'turno_id', gen_random_uuid(),
  'usuario_id', gen_random_uuid(), 'fecha', '2026-01-02T10:00', 'total', 5000, 'descuento', 0, 'recibido', 5000, 'vueltas', 0, 'borrado', 0)));
select public.subir('ventas', jsonb_build_array(jsonb_build_object('id', '37000000-0000-0000-0000-000000000002',
  'tienda_id', :'tienda_a', 'creado', to_char(now() + interval '1 minute', 'YYYY-MM-DD"T"HH24:MI:SS.MSOF":00"'), 'cambiado', 'x', 'numero', 'C9-2', 'turno_id', gen_random_uuid(),
  'usuario_id', gen_random_uuid(), 'fecha', '2026-12-11T10:00', 'total', 7000, 'descuento', 0, 'recibido', 7000, 'vueltas', 0, 'borrado', 0)));
select pg_temp.igual((select string_agg(f ->> 'numero', ',') from public.bajar('ventas', 0, 100) f), 'C9-2', 'lo de antes no vuelve; lo nuevo sí');
-- el proveedor también puede decir que no
select public.reinicio_pedir('Nelly');
reset role;
select id as pedido_dos from public.reinicios_tienda where tienda_id = :'tienda_a' and estado = 'PEDIDO' \gset
set role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000000ee');
select public.proveedor_rechazar_reinicio(:'pedido_dos', 'Primero hablemos');
select pg_temp.como('00000000-0000-0000-0000-00000000000a');
select pg_temp.igual(public.reinicio_estado() -> 'solicitud' ->> 'motivo', 'Primero hablemos', 'la dueña ve por qué no');
set role anon;
select pg_temp.como('');
select pg_temp.debe_fallar($$select * from public.respaldos_tienda$$, 'permission denied');
select pg_temp.debe_fallar($$select public.reinicio_estado()$$, 'permission denied');

reset role;
\echo 'TODAS LAS PRUEBAS PASARON'
