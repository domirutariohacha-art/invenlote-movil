import type { Db } from './db';

// Columnas que lleva toda tabla que se sincroniza con la nube.
//  version: la pone la nube (contador); pendiente = 1 si falta enviarla; borrado = 1 en vez de borrar.
const COMUNES = `id TEXT PRIMARY KEY, tienda_id TEXT NOT NULL DEFAULT '',
  version INTEGER NOT NULL DEFAULT 0, pendiente INTEGER NOT NULL DEFAULT 1, borrado INTEGER NOT NULL DEFAULT 0,
  creado TEXT NOT NULL, cambiado TEXT NOT NULL`;

/** Tablas que viajan a la nube, en el orden en que se envían. */
export const TABLAS_SYNC = [
  'usuarios', 'categorias', 'productos', 'clientes', 'proveedores', 'turnos', 'ventas', 'venta_lineas', 'venta_pagos',
  'anulaciones', 'abonos', 'compras', 'compra_lineas', 'movimientos',
  'gasto_categorias', 'gastos_fijos', 'presupuestos', 'gastos', 'gasto_anulaciones', 'pagos', 'negocio', 'lotes', 'retiros',
] as const;

/** Todas las tablas locales. */
export const TABLAS = [...TABLAS_SYNC, 'ajustes', 'sync_estado', 'en_espera'] as const;

// Cada migración se corre una sola vez, en orden. Para cambiar el esquema se agrega una nueva al final.
const MIGRACIONES: string[] = [
  `
  CREATE TABLE usuarios (${COMUNES}, nombre TEXT NOT NULL, usuario TEXT NOT NULL, rol TEXT NOT NULL,
    permisos TEXT NOT NULL DEFAULT '[]', activo INTEGER NOT NULL DEFAULT 1, pin_hash TEXT NOT NULL,
    dueno INTEGER NOT NULL DEFAULT 0);
  CREATE TABLE categorias (${COMUNES}, nombre TEXT NOT NULL);
  CREATE TABLE productos (${COMUNES}, nombre TEXT NOT NULL, codigo TEXT, categoria_id TEXT,
    unidad TEXT NOT NULL DEFAULT 'UND', precio_venta INTEGER NOT NULL, costo INTEGER,
    stock_minimo REAL NOT NULL DEFAULT 0, activo INTEGER NOT NULL DEFAULT 1, foto TEXT);
  CREATE TABLE turnos (${COMUNES}, usuario_id TEXT NOT NULL, celular TEXT NOT NULL DEFAULT '',
    base INTEGER NOT NULL, abierto TEXT NOT NULL, cerrado TEXT, contado INTEGER, esperado INTEGER,
    diferencia INTEGER, nota TEXT);
  CREATE TABLE ventas (${COMUNES}, numero TEXT NOT NULL, turno_id TEXT NOT NULL, usuario_id TEXT NOT NULL,
    fecha TEXT NOT NULL, total INTEGER NOT NULL, descuento INTEGER NOT NULL DEFAULT 0,
    recibido INTEGER NOT NULL DEFAULT 0, vueltas INTEGER NOT NULL DEFAULT 0, cliente TEXT);
  CREATE TABLE venta_lineas (${COMUNES}, venta_id TEXT NOT NULL, producto_id TEXT NOT NULL, nombre TEXT NOT NULL,
    unidad TEXT NOT NULL, cantidad REAL NOT NULL, precio_unit INTEGER NOT NULL, descuento INTEGER NOT NULL DEFAULT 0,
    total INTEGER NOT NULL, costo_unit INTEGER);
  CREATE TABLE venta_pagos (${COMUNES}, venta_id TEXT NOT NULL, medio TEXT NOT NULL, valor INTEGER NOT NULL);
  CREATE TABLE anulaciones (${COMUNES}, venta_id TEXT NOT NULL, usuario_id TEXT NOT NULL, motivo TEXT NOT NULL,
    fecha TEXT NOT NULL);
  CREATE TABLE movimientos (${COMUNES}, tipo TEXT NOT NULL, producto_id TEXT NOT NULL, cantidad REAL NOT NULL,
    costo_unit INTEGER, venta_id TEXT, usuario_id TEXT, motivo TEXT, fecha TEXT NOT NULL);
  CREATE INDEX movimientos_producto ON movimientos(producto_id);
  CREATE INDEX venta_lineas_venta ON venta_lineas(venta_id);
  CREATE INDEX ventas_fecha ON ventas(fecha);
  CREATE TABLE ajustes (clave TEXT PRIMARY KEY, valor TEXT NOT NULL);
  CREATE TABLE sync_estado (tabla TEXT PRIMARY KEY, cursor INTEGER NOT NULL DEFAULT 0);
  CREATE TABLE en_espera (id TEXT PRIMARY KEY, nombre TEXT NOT NULL, carrito TEXT NOT NULL, creado TEXT NOT NULL);
  `,
  // Fase 2: clientes y fiado, proveedores y compras
  `
  CREATE TABLE clientes (${COMUNES}, nombre TEXT NOT NULL, documento TEXT, celular TEXT, cupo INTEGER NOT NULL DEFAULT 0,
    activo INTEGER NOT NULL DEFAULT 1);
  CREATE TABLE abonos (${COMUNES}, cliente_id TEXT NOT NULL, valor INTEGER NOT NULL, medio TEXT NOT NULL, turno_id TEXT,
    usuario_id TEXT NOT NULL, nota TEXT, fecha TEXT NOT NULL);
  CREATE TABLE proveedores (${COMUNES}, nombre TEXT NOT NULL, nit TEXT, celular TEXT, plazo_dias INTEGER NOT NULL DEFAULT 0,
    activo INTEGER NOT NULL DEFAULT 1);
  CREATE TABLE compras (${COMUNES}, proveedor_id TEXT NOT NULL, factura TEXT, fecha TEXT NOT NULL, total INTEGER NOT NULL,
    forma TEXT NOT NULL, vence TEXT, usuario_id TEXT NOT NULL);
  CREATE TABLE compra_lineas (${COMUNES}, compra_id TEXT NOT NULL, producto_id TEXT NOT NULL, nombre TEXT NOT NULL,
    cantidad REAL NOT NULL, costo_unit INTEGER NOT NULL, total INTEGER NOT NULL);
  ALTER TABLE ventas ADD COLUMN cliente_id TEXT;
  ALTER TABLE productos ADD COLUMN costo_cambiado TEXT;
  ALTER TABLE clientes ADD COLUMN cupo_cambiado TEXT;
  ALTER TABLE movimientos ADD COLUMN compra_id TEXT;
  CREATE INDEX abonos_cliente ON abonos(cliente_id);
  CREATE INDEX ventas_cliente ON ventas(cliente_id);
  `,
  // Tanda 3: gastos, gastos fijos, presupuesto y pagos de cuentas por pagar
  `
  CREATE TABLE gasto_categorias (${COMUNES}, nombre TEXT NOT NULL, inversion INTEGER NOT NULL DEFAULT 0,
    activo INTEGER NOT NULL DEFAULT 1);
  CREATE TABLE gastos (${COMUNES}, categoria_id TEXT NOT NULL, proveedor_id TEXT, descripcion TEXT NOT NULL,
    valor INTEGER NOT NULL, medio TEXT NOT NULL, forma TEXT NOT NULL, vence TEXT, fecha TEXT NOT NULL,
    turno_id TEXT, usuario_id TEXT NOT NULL, fijo_id TEXT);
  CREATE TABLE gasto_anulaciones (${COMUNES}, gasto_id TEXT NOT NULL, usuario_id TEXT NOT NULL, motivo TEXT NOT NULL,
    fecha TEXT NOT NULL);
  CREATE TABLE gastos_fijos (${COMUNES}, nombre TEXT NOT NULL, categoria_id TEXT NOT NULL, valor INTEGER NOT NULL,
    medio TEXT NOT NULL DEFAULT 'EFECTIVO', dia INTEGER NOT NULL, activo INTEGER NOT NULL DEFAULT 1);
  CREATE TABLE presupuestos (${COMUNES}, categoria_id TEXT NOT NULL, mes TEXT NOT NULL, valor INTEGER NOT NULL);
  CREATE TABLE pagos (${COMUNES}, tipo TEXT NOT NULL, documento_id TEXT NOT NULL, valor INTEGER NOT NULL,
    medio TEXT NOT NULL, turno_id TEXT, usuario_id TEXT NOT NULL, nota TEXT, fecha TEXT NOT NULL);
  CREATE INDEX gastos_fecha ON gastos(fecha);
  CREATE INDEX pagos_documento ON pagos(documento_id);
  `,
  // Tanda 3b: datos del negocio para el comprobante (una sola fila, id = tienda)
  `
  CREATE TABLE negocio (${COMUNES}, nombre TEXT NOT NULL, nit TEXT NOT NULL DEFAULT '', direccion TEXT NOT NULL DEFAULT '',
    telefono TEXT NOT NULL DEFAULT '', ciudad TEXT NOT NULL DEFAULT '', regimen TEXT NOT NULL DEFAULT '',
    gracias TEXT NOT NULL DEFAULT '', pie TEXT NOT NULL DEFAULT '', logo TEXT);
  ALTER TABLE gastos ADD COLUMN periodo TEXT;
  `,
  // Foto por categoría (como en DomiRuta): la usan los productos sin foto propia
  `
  ALTER TABLE categorias ADD COLUMN foto TEXT;
  `,
  // Vencimientos por lote: cada llegada de mercancía con su fecha (lo que queda de cada lote se calcula)
  `
  ALTER TABLE productos ADD COLUMN controla_vence INTEGER NOT NULL DEFAULT 0;
  CREATE TABLE lotes (${COMUNES}, producto_id TEXT NOT NULL, cantidad REAL NOT NULL, vence TEXT NOT NULL,
    fecha TEXT NOT NULL, compra_id TEXT, usuario_id TEXT);
  CREATE INDEX lotes_producto ON lotes(producto_id);
  CREATE INDEX movimientos_fecha ON movimientos(fecha);
  ALTER TABLE movimientos ADD COLUMN lote_id TEXT;
  CREATE INDEX venta_lineas_producto ON venta_lineas(producto_id);
  `,
  // Retiros: la familia de la dueña es cliente «de la casa»; la plata que sacan de la caja queda como préstamo o retiro
  `
  ALTER TABLE clientes ADD COLUMN familia INTEGER DEFAULT 0;
  CREATE TABLE retiros (${COMUNES}, persona_id TEXT NOT NULL, tipo TEXT NOT NULL, valor INTEGER NOT NULL, motivo TEXT NOT NULL,
    turno_id TEXT, usuario_id TEXT NOT NULL, fecha TEXT NOT NULL);
  CREATE INDEX retiros_persona ON retiros(persona_id);
  `,
  // Pacas: el inventario sigue en unidades; la paca es para contar al comprar y para vender la paca completa
  `
  ALTER TABLE productos ADD COLUMN paca REAL;
  ALTER TABLE productos ADD COLUMN codigo_paca TEXT;
  ALTER TABLE productos ADD COLUMN precio_paca INTEGER;
  `,
  // Compras: anular (una vez, queda en el historial), «ya estaba contado» (no suma unidades), con qué se pagó y el costo de antes
  `
  ALTER TABLE compras ADD COLUMN anulada TEXT;
  ALTER TABLE compras ADD COLUMN motivo_anulacion TEXT;
  ALTER TABLE compras ADD COLUMN ya_contada INTEGER DEFAULT 0;
  ALTER TABLE compras ADD COLUMN medio TEXT;
  ALTER TABLE compra_lineas ADD COLUMN costo_antes INTEGER;
  `,
  // Costo aproximado (≈): puesto a ojo desde el precio de venta; la primera compra real lo reemplaza
  `
  ALTER TABLE productos ADD COLUMN costo_aprox INTEGER DEFAULT 0;
  `,
  // Modo «Cuento cada cierto tiempo»: el cierre de la noche guarda la plata del día; el conteo deja una venta por conteo
  `
  ALTER TABLE turnos ADD COLUMN transferencias INTEGER;
  ALTER TABLE turnos ADD COLUMN fiado_dia INTEGER;
  ALTER TABLE turnos ADD COLUMN base_queda INTEGER;
  ALTER TABLE turnos ADD COLUMN vendido_dia INTEGER;
  ALTER TABLE ventas ADD COLUMN tipo TEXT;
  ALTER TABLE ventas ADD COLUMN valor_inv INTEGER;
  `,
  // Código con que cada proveedor llama al producto (el de su factura): { proveedorId: { c: código, u: unidades que trae } }
  `
  ALTER TABLE productos ADD COLUMN cod_proveedor TEXT;
  `,
  // Foto de la paca (el paquete se ve distinto a la unidad)
  `
  ALTER TABLE productos ADD COLUMN foto_paca TEXT;
  `,
  // Copia del catálogo común de InvenLote en el celular (no se sube: solo se baja). «buscar» = nombre y categoría sin tildes.
  `
  CREATE TABLE catalogo_comun (
    codigo TEXT PRIMARY KEY, nombre TEXT NOT NULL, foto TEXT, categoria TEXT, unidad TEXT, paca REAL, codigo_paca TEXT,
    actualizado TEXT NOT NULL, buscar TEXT NOT NULL DEFAULT ''
  );
  CREATE INDEX catalogo_comun_paca ON catalogo_comun (codigo_paca);
  CREATE INDEX catalogo_comun_actualizado ON catalogo_comun (actualizado, codigo);
  `,
  // Modo familia: qué puede escoger cada persona; y, en el celular de familia, los productos (sin costos) y lo que falta enviar
  `
  ALTER TABLE clientes ADD COLUMN familia_opciones TEXT DEFAULT 'PAGADO,FIADO,CASA';
  CREATE TABLE familia_productos (
    id TEXT PRIMARY KEY, nombre TEXT NOT NULL, codigo TEXT, codigo_paca TEXT, paca REAL, precio_venta INTEGER NOT NULL,
    precio_paca INTEGER, unidad TEXT NOT NULL DEFAULT 'UND', foto TEXT, activo INTEGER NOT NULL DEFAULT 1,
    borrado INTEGER NOT NULL DEFAULT 0, cambiado TEXT NOT NULL
  );
  CREATE TABLE familia_cola (id TEXT PRIMARY KEY, datos TEXT NOT NULL, creado TEXT NOT NULL, error TEXT);
  `,
  // Devoluciones: una venta «DEVOLUCION» (valores negativos) que apunta a la venta original
  `
  ALTER TABLE ventas ADD COLUMN devuelve_venta_id TEXT;
  `,
];

/** Pone la base al día y devuelve la versión del esquema. */
export async function migrar(db: Db, hasta = MIGRACIONES.length): Promise<number> {
  const [{ user_version: actual }] = await db.consultar<{ user_version: number }>('PRAGMA user_version');
  for (let i = actual; i < hasta; i++) {
    await db.transaccion(async (db) => {
      for (const sentencia of MIGRACIONES[i].split(';').map((s) => s.trim()).filter(Boolean)) {
        await db.ejecutar(sentencia);
      }
      await db.ejecutar(`PRAGMA user_version = ${i + 1}`);
    });
  }
  return Math.max(actual, hasta);
}
