// Cargar muchos productos de una vez desde Excel o CSV. Primero se revisa (sin tocar nada) y luego se aplica.
import type { Db } from './db';
import type { Celda } from './excel';
import { Permiso, exigir } from './permisos';
import { normalizar } from './catalogo';
import { agregarMovimiento, guardarCategoria, guardarProducto, listarCategorias, listarProductos, puedeVerCostos, stockDe, type Unidad } from './productos';
import type { Usuario } from './usuarios';

/** Las mismas columnas que exporta DomiRuta (productos.csv), para pasar el inventario de una a otra. */
export const ENCABEZADOS = ['nombre', 'codigo', 'unidad', 'precio_venta', 'precio_compra', 'stock', 'minimo', 'categoria'];

/** Filas de la plantilla: encabezados y dos ejemplos. */
export function plantillaProductos(): Celda[][] {
  return [ENCABEZADOS, ['Arroz Diana 500 g', '7702511000014', 'und', 2500, 2000, 24, 6, 'Granos'], ['Azúcar', '', 'lb', 3000, 2400, 50, 10, 'Granos']];
}

type Campo = 'nombre' | 'codigo' | 'categoria' | 'unidad' | 'precio' | 'costo' | 'cantidad' | 'minimo' | 'vence';
/** Palabras con que puede venir cada columna (sin tildes, en minúscula). */
const SINONIMOS: Record<Campo, string[]> = {
  nombre: ['nombre', 'producto', 'descripcion', 'articulo'],
  codigo: ['codigo', 'codigo de barras', 'cod', 'barras', 'referencia', 'ref'],
  categoria: ['categoria', 'grupo', 'linea', 'familia'],
  unidad: ['unidad', 'und', 'medida', 'unidad de medida'],
  precio: ['precio de venta', 'precio', 'venta', 'pvp', 'precio venta', 'valor'],
  costo: ['costo', 'precio de compra', 'precio compra', 'compra', 'costo unitario'],
  cantidad: ['cantidad', 'stock', 'existencias', 'inventario', 'stock inicial', 'cantidad inicial'],
  minimo: ['minimo', 'stock minimo', 'cantidad minima'],
  vence: ['vence', 'vencimiento', 'fecha de vencimiento', 'fecha vencimiento', 'caducidad'],
};

export interface FilaProducto {
  fila: number;
  id?: string;
  nombre: string;
  codigo: string | null;
  categoria: string | null;
  /** null = no vino en el archivo. */
  unidad: Unidad | null;
  precioVenta: number;
  costo: number | null;
  cantidad: number;
  /** La cantidad tal como vino en el archivo (null si la celda estaba vacía). */
  contado: number | null;
  /** Lo que hay hoy en la app (solo en los que ya existen). */
  hayHoy?: number;
  stockMinimo: number;
  /** Vencimiento de lo que hay ('AAAA-MM-DD'), si vino. */
  vence?: string | null;
}
export interface Analisis {
  nuevos: FilaProducto[];
  actualizar: FilaProducto[];
  /** De los que ya existen, los que traen una cantidad distinta a la que hay en la app. */
  cantidadDistinta: number;
  errores: { fila: number; mensaje: string }[];
}

const texto = (c: Celda | undefined) => (c === null || c === undefined ? '' : String(c).trim());
/** «$ 2.500», «2500», 2500 → 2500. «3,5» → 3.5 (cantidades). */
function numero(c: Celda | undefined, entero: boolean): number | null {
  if (typeof c === 'number') return entero ? Math.round(c) : c;
  let s = texto(c).replace(/[$\s]/g, '');
  if (!s) return null;
  if (entero) s = s.replace(/[.,](\d{3})(?!\d)/g, '$1').replace(/,\d{1,2}$/, '').replace(/\.\d{1,2}$/, '');
  // cantidades: con coma, la coma es el decimal («1.250,5»); solo con punto, el punto es el decimal («0.250» kg)
  else s = s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s;
  const n = Number(s);
  return Number.isFinite(n) ? (entero ? Math.round(n) : n) : NaN;
}
/** null = la celda está vacía (al crear queda en unidad; al actualizar se deja la que tenía). */
function unidad(c: Celda | undefined): Unidad | null | undefined {
  const u = normalizar(texto(c)).replace(/\./g, '');
  if (!u) return null;
  if (['und', 'un', 'unidad', 'unidades', 'u'].includes(u)) return 'UND';
  if (['lb', 'libra', 'libras'].includes(u)) return 'LB';
  if (['kg', 'kilo', 'kilos', 'kilogramo', 'kilogramos'].includes(u)) return 'KG';
  return undefined;
}

export async function analizarImportacion(db: Db, quien: Usuario, filas: Celda[][]): Promise<Analisis> {
  exigir(quien, Permiso.EDITAR_PRODUCTOS, 'No tiene permiso para editar productos');
  const r: Analisis = { nuevos: [], actualizar: [], cantidadDistinta: 0, errores: [] };
  if (filas.length === 0) return r;
  // qué columna es cada cosa (por el encabezado); si no se reconoce, el orden de la plantilla
  // «precio_venta», «Precio-de-venta» y «Precio de venta» son lo mismo
  const enc = filas[0].map((c) => normalizar(texto(c)).replace(/[_\-.]+/g, ' ').replace(/\s+/g, ' ').trim());
  const col = {} as Record<Campo, number>;
  (Object.keys(SINONIMOS) as Campo[]).forEach((campo, i) => {
    const k = SINONIMOS[campo].map((s) => enc.indexOf(s)).find((x) => x >= 0);
    col[campo] = k ?? (enc.some((e) => Object.values(SINONIMOS).flat().includes(e)) ? -1 : i);
  });
  // un archivo solo con «código y costo» (o «código y precio») sirve para actualizar los que ya existen
  const soloActualizar = col.codigo >= 0 && (col.costo >= 0 || col.precio >= 0);
  if ((col.nombre < 0 || col.precio < 0) && !soloActualizar) {
    r.errores.push({ fila: 1, mensaje: 'No se encontraron las columnas «Nombre» y «Precio de venta» (o «Código» y «Costo»). Use la plantilla.' });
    return r;
  }
  const verCostos = await puedeVerCostos(db, quien);
  const existentes = await listarProductos(db, quien);
  const porCodigo = new Map(existentes.filter((p) => p.codigo).map((p) => [p.codigo!, p]));
  const porNombre = new Map(existentes.map((p) => [normalizar(p.nombre), p]));
  const vistos = new Set<string>();
  const celda = (f: Celda[], c: Campo) => (col[c] >= 0 ? f[col[c]] : undefined);

  filas.slice(1).forEach((f, i) => {
    const n = i + 2; // número de fila como se ve en Excel
    if (f.every((c) => texto(c) === '')) return;
    const error = (mensaje: string) => r.errores.push({ fila: n, mensaje });
    const codigoCelda = celda(f, 'codigo');
    const codigo = (typeof codigoCelda === 'number' ? codigoCelda.toFixed(0) : texto(codigoCelda).replace(/\.0$/, '').replace(/\s+/g, '')) || null;
    if (codigo && /\d[.,]\d+e\+?\d+/i.test(codigo)) {
      return error(`El código «${codigo}» lo dañó Excel. Ponga la columna de códigos como Texto y vuelva a guardar`);
    }
    // un producto que ya existe se encuentra por su código: así sirve un archivo solo con «código y costo» (o «código y precio»)
    const yaPorCodigo = codigo ? porCodigo.get(codigo) : undefined;
    const nombre = texto(celda(f, 'nombre')) || yaPorCodigo?.nombre || '';
    if (!nombre) return error(codigo ? `No hay ningún producto con el código ${codigo} y falta el nombre` : 'Falta el nombre');
    const precio = numero(celda(f, 'precio'), true) ?? yaPorCodigo?.precioVenta ?? null;
    if (precio === null) return error('Falta el precio de venta');
    if (Number.isNaN(precio) || precio <= 0) return error(`El precio «${texto(celda(f, 'precio'))}» no es válido`);
    const u = unidad(celda(f, 'unidad'));
    if (u === undefined) return error(`Unidad «${texto(celda(f, 'unidad'))}» no se conoce (use und, lb o kg)`);
    const costo = numero(celda(f, 'costo'), true);
    const cantidad = numero(celda(f, 'cantidad'), false);
    const minimo = numero(celda(f, 'minimo'), false);
    const venceTexto = texto(celda(f, 'vence'));
    const vence = leerFecha(celda(f, 'vence'));
    if (venceTexto && !vence) return error(`La fecha de vencimiento «${venceTexto}» no se entiende (use 2027-03-30 o 30/03/2027)`);
    if ([costo, cantidad, minimo].some((x) => Number.isNaN(x) || (x !== null && x < 0))) return error('Hay un costo o una cantidad que no es un número válido');
    const clave = codigo ?? normalizar(nombre);
    // con código, el código manda (dos presentaciones pueden llamarse igual: «Coca-Cola» de 400 ml y de 1,5 L);
    // sin código, el nombre
    if (vistos.has(clave)) return error(codigo ? `El código ${codigo} está repetido en el archivo` : `${nombre} está repetido en el archivo`);
    vistos.add(clave);
    const ya = codigo ? porCodigo.get(codigo) : porNombre.get(normalizar(nombre));
    const p: FilaProducto = { fila: n, id: ya ? ya.id : undefined, nombre, codigo, categoria: texto(celda(f, 'categoria')) || null, unidad: u,
      precioVenta: precio, costo: verCostos && costo ? costo : null, cantidad: cantidad ?? 0, contado: cantidad, stockMinimo: minimo ?? 0, vence }; // costo 0 = no se sabe
    if (ya) {
      p.hayHoy = ya.stock;
      if (cantidad !== null && Math.round((cantidad - ya.stock) * 1000) !== 0) r.cantidadDistinta++;
    }
    (ya ? r.actualizar : r.nuevos).push(p);
  });
  return r;
}

/**
 * Guarda lo revisado: crea categorías que falten y productos nuevos con su cantidad; a los que ya existen les pone
 * los datos nuevos. La cantidad de los que ya existen no se toca, salvo con `comoConteo`: entonces la cantidad
 * del archivo se toma como un conteo (queda un ajuste de inventario, igual que al contar a mano).
 */
export async function aplicarImportacion(db: Db, quien: Usuario, a: Analisis, o: { comoConteo?: boolean } = {}): Promise<{ creados: number; actualizados: number; ajustados: number }> {
  exigir(quien, Permiso.EDITAR_PRODUCTOS, 'No tiene permiso para editar productos');
  // todo o nada: si una fila falla no queda la mitad cargada (y al reintentar no se duplica)
  return db.transaccion((db) => aplicar(db, quien, a, !!o.comoConteo));
}

async function aplicar(db: Db, quien: Usuario, a: Analisis, comoConteo: boolean): Promise<{ creados: number; actualizados: number; ajustados: number }> {
  const cats = new Map((await listarCategorias(db)).map((c) => [normalizar(c.nombre), c.id]));
  const categoria = async (nombre: string | null) => {
    if (!nombre) return undefined;
    const k = normalizar(nombre);
    if (!cats.has(k)) cats.set(k, (await guardarCategoria(db, quien, { nombre })).id);
    return cats.get(k);
  };
  const actuales = new Map((await listarProductos(db, quien)).map((p) => [p.id, p]));
  let ajustados = 0;
  for (const p of a.nuevos) {
    await guardarProducto(db, quien, { nombre: p.nombre, codigo: p.codigo ?? undefined, categoriaId: await categoria(p.categoria), unidad: p.unidad ?? 'UND',
      precioVenta: p.precioVenta, costo: p.costo ?? undefined, stockMinimo: p.stockMinimo }, p.cantidad, p.vence ?? null);
  }
  for (const p of a.actualizar) {
    const ya = actuales.get(p.id!);
    if (!ya) continue;
    await guardarProducto(db, quien, { ...ya, nombre: p.nombre, codigo: p.codigo ?? ya.codigo, unidad: p.unidad ?? ya.unidad, precioVenta: p.precioVenta,
      categoriaId: (await categoria(p.categoria)) ?? ya.categoriaId, costo: p.costo ?? ya.costo, stockMinimo: p.stockMinimo || ya.stockMinimo });
    if (comoConteo && p.contado !== null) {
      // contra lo que hay ahora (no lo de cuando se revisó el archivo): el ajuste es la diferencia
      const dif = Math.round((p.contado - (await stockDe(db, ya.id))) * 1000) / 1000;
      if (dif !== 0) {
        await agregarMovimiento(db, { tipo: 'AJUSTE', productoId: ya.id, cantidad: dif, usuarioId: quien.id, motivo: 'Conteo desde Excel' });
        ajustados++;
      }
    }
  }
  return { creados: a.nuevos.length, actualizados: a.actualizar.length, ajustados };
}

/** «2027-03-30», «30/03/2027», «30-3-27» o una fecha de Excel (número de días) → 'AAAA-MM-DD'. */
function leerFecha(c: Celda | undefined): string | null {
  if (typeof c === 'number' && c > 20000 && c < 80000) return new Date(Date.UTC(1899, 11, 30) + c * 86400_000).toISOString().slice(0, 10);
  const t = texto(c);
  let a = '', mes = '', d = '';
  let m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) [a, mes, d] = [m[1], m[2], m[3]];
  else if ((m = t.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/))) [a, mes, d] = [m[3].length === 2 ? `20${m[3]}` : m[3], m[2], m[1]];
  else return null;
  const f = `${a}-${mes.padStart(2, '0')}-${d.padStart(2, '0')}`;
  // que la fecha exista de verdad (nada de 31 de febrero ni mes 13)
  const x = new Date(`${f}T12:00:00Z`);
  return !Number.isNaN(x.getTime()) && x.toISOString().slice(0, 10) === f ? f : null;
}
