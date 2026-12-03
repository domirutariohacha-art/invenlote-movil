# InvenLote móvil, fase 2 — Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Clientes con fiado (cupo y abonos), compras a proveedores (contado o crédito) y ajustes de inventario,
con la misma forma de trabajar de la fase 1 (primero en el celular, luego a la nube).

**Spec:** `docs/superpowers/specs/2026-12-03-invenlote-movil-design.md` (sección 6, fase 2)

## Global Constraints

- Las de la fase 1 siguen todas (dinero en enteros, registros de plata que no se editan, roles de DomiRuta,
  lo que tiene costos solo en el celular de la administradora, manual de marca, sin atribuciones).
- Fiado = medio de pago `FIADO` en `venta_pagos`. Saldo del cliente = fiado de ventas no anuladas − abonos.
- Todo cajero fía **dentro del cupo**; el cupo lo pone solo la administradora.
- Compras tienen costos: solo en el celular de la administradora y con `REGISTRAR_COMPRAS`; la nube no se las baja a la tendera.
- Los abonos no se editan; un error se corrige con un abono de corrección (negativo) que solo hace la administradora.

## Review Focus

1. Vender fiado justo en el límite del cupo y uno más: el segundo se niega con el saldo y el cupo en el mensaje.
2. Anular una venta fiada: el saldo del cliente baja.
3. Abono en efectivo durante el turno: cuenta en el efectivo que debe haber al cerrar.
4. La tendera edita un cliente: no le cambia el cupo (en el celular ni en la nube).
5. Ajuste de inventario por conteo: el stock queda exactamente en lo contado.

---

### Task 1: Esquema local v2 (clientes, proveedores, compras, abonos)
Migración 2 en `src/nucleo/esquema.ts`: tablas `clientes(nombre, documento, celular, cupo, activo)`,
`abonos(cliente_id, valor, medio, turno_id, usuario_id, nota, fecha)`, `proveedores(nombre, nit, celular, plazo_dias, activo)`,
`compras(proveedor_id, factura, fecha, total, forma, vence, usuario_id)`, `compra_lineas(compra_id, producto_id, nombre, cantidad, costo_unit, total)`;
`ventas.cliente_id`, `movimientos.compra_id`. Agregarlas a `TABLAS_SYNC` en orden.
Prueba: `migrar` desde v1 con datos conserva los datos y agrega las tablas.

### Task 2: Clientes y fiado
`src/nucleo/clientes.ts`: `guardarCliente(db, quien, c)` (cupo solo ADMIN; la tendera conserva el cupo),
`listarClientes(db)` con saldo, `saldoCliente(db, id)`, `abonar(db, quien, turnoId|null, clienteId, valor, medio, nota)`,
`movimientosCliente(db, id)` (ventas fiadas y abonos). `cobrar` acepta `clienteId` y medio `FIADO`; revisa el cupo.
`resumenTurno` suma los abonos en efectivo al efectivo esperado.

### Task 3: Proveedores y compras
`src/nucleo/compras.ts`: `guardarProveedor`, `listarProveedores`, `registrarCompra(db, quien, {proveedorId, factura, forma, lineas})`
(exige REGISTRAR_COMPRAS y celular de administradora; crea movimientos ENTRADA y actualiza el costo del producto; a crédito
calcula `vence` con el plazo del proveedor), `listarCompras(db, quien, desde, hasta)`.

### Task 4: Ajuste de inventario
`ajustarInventario(db, quien, productoId, contado, motivo)` en `productos.ts`: movimiento AJUSTE por la diferencia.

### Task 5: Nube v2
`supabase/002_fase2.sql` (se corre después de 001): tablas espejo, versión, RLS cerrado; `subir`/`bajar` aceptan las tablas nuevas;
la tendera no baja `compras`/`compra_lineas`, no sube compras ni proveedores, y al subir clientes no cambia `cupo`.
Pruebas en `supabase/pruebas/rls.sql`. La función `subir`/`bajar` se reemplaza (create or replace).

### Task 6: Pantallas
Cobrar: medio **Fiado** con escoger cliente (y crear uno rápido). Más › **Clientes** (saldo, abonar, historial, cupo).
Más › **Compras** (solo celular de administradora con permiso): proveedores, nueva compra, lista. Productos: **Ajustar (conteo)**.
Prueba de pantallas ampliada.

### Task 7: Revisión final, copia a la carpeta y commit propuesto
