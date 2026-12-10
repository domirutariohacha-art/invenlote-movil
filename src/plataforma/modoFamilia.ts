// Modo familia con la nube: el celular de familia baja productos y envía lo que se lleva;
// el celular con la caja abierta atiende esos pedidos (fiado y «para la casa» solos; «pagado» espera a la cajera).
import { useSyncExternalStore } from 'react';
import type { Db } from '../nucleo/db';
import type { Usuario } from '../nucleo/usuarios';
import type { FormaFamilia } from '../nucleo/clientes';
import type { Medio } from '../nucleo/ventas';
import { turnoAbierto } from '../nucleo/turnos';
import { pesos } from '../nucleo/pesos';
import { guardarAjuste } from '../nucleo/ajustes';
import {
  aplicarPedidoFamilia, colaFamilia, deshacerCasa, cursorProductosFamilia, encolarPedido, guardarProductosFamilia, marcarErrorCola, quitarDeCola,
  textoPedido, type EnCola, type PedidoFamilia, type ProductoFamilia,
} from '../nucleo/modoFamilia';
import { nube, mensajeNube } from './nube';
import { notificar } from './notificaciones';
import { entrarConGoogle } from './google';
import { unirCelularFamilia } from '../nucleo/modoFamilia';

async function rpc<T>(nombre: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await nube().rpc(nombre, args);
  if (error) throw new Error(mensajeNube(error));
  return data as T;
}
const esDeRed = (m: string) => /fetch|network|internet|tiempo|timeout|conex|Failed|tarde/i.test(m);

// ---------- En la tienda ----------

let porConfirmar: PedidoFamilia[] = [];
const oyentes = new Set<() => void>();
const ponerPorConfirmar = (l: PedidoFamilia[]) => { porConfirmar = l; for (const o of oyentes) o(); };
/** Los pagos de la familia que la cajera tiene que confirmar («recibí la plata»). */
export const usarPagosFamilia = () => useSyncExternalStore((o) => { oyentes.add(o); return () => oyentes.delete(o); }, () => porConfirmar);

let atendiendo: Promise<void> | null = null;
/**
 * Mira si la familia registró algo. Solo lo hace el celular de quien tiene la caja abierta:
 * fiado y «para la casa» se registran solos; lo pagado queda esperando a que la cajera confirme.
 */
export function atenderPedidosFamilia(db: Db, quien: Usuario): Promise<void> {
  if (atendiendo) return atendiendo;
  atendiendo = (async () => {
    try {
      const turno = await turnoAbierto(db, quien);
      if (!turno) { ponerPorConfirmar([]); return; }
      const lista = await rpc<PedidoFamilia[]>('familia_pendientes');
      const hechos: string[] = [];
      for (const p of lista.filter((x) => x.forma !== 'PAGADO')) {
        const tomado = await rpc<PedidoFamilia | null>('familia_tomar', { p_id: p.id });
        if (!tomado) continue; // otro celular lo está atendiendo
        try {
          const venta = await aplicarPedidoFamilia(db, quien, turno.id, { ...tomado, nombre: p.nombre });
          await rpc('familia_resolver', { p_id: p.id, p_estado: 'HECHO', p_venta: venta });
          hechos.push(textoPedido({ ...tomado, nombre: p.nombre }, pesos));
        } catch (e) {
          await rpc('familia_resolver', { p_id: p.id, p_estado: 'RECHAZADO', p_nota: `No se pudo registrar: ${mensajeNube(e)}` }).catch(() => {});
        }
      }
      ponerPorConfirmar(lista.filter((x) => x.forma === 'PAGADO'));
      if (hechos.length) await notificar(hechos, 'La familia').catch(() => {});
    } catch { /* sin internet: en la próxima */ }
  })().finally(() => { atendiendo = null; });
  return atendiendo;
}

/** La cajera confirma (o no) que recibió la plata de un pago de la familia. */
export async function confirmarPagoFamilia(db: Db, quien: Usuario, p: PedidoFamilia, recibido: boolean): Promise<string> {
  const turno = await turnoAbierto(db, quien);
  if (!turno) throw new Error('Abra su turno para recibir la plata');
  const tomado = await rpc<PedidoFamilia | null>('familia_tomar', { p_id: p.id });
  ponerPorConfirmar(porConfirmar.filter((x) => x.id !== p.id));
  if (!tomado) throw new Error('Ese pago ya lo atendió otro celular');
  if (!recibido) {
    await rpc('familia_resolver', { p_id: p.id, p_estado: 'RECHAZADO', p_nota: 'La cajera no recibió la plata' });
    return `Listo: a ${p.nombre ?? 'la familia'} le sale que no se recibió la plata.`;
  }
  const venta = await aplicarPedidoFamilia(db, quien, turno.id, { ...tomado, nombre: p.nombre });
  await rpc('familia_resolver', { p_id: p.id, p_estado: 'HECHO', p_venta: venta });
  return `Recibido: ${pesos(p.total)} de ${p.nombre ?? 'la familia'} entraron a su caja.`;
}

export const generarCodigoFamilia = (clienteId: string) => rpc<string>('familia_generar_codigo', { p_cliente: clienteId });
export const celularesFamilia = () => rpc<{ uid: string; cliente_id: string; nombre: string; nombre_celular: string; creado: string }[]>('familia_celulares_lista');
export const desvincularFamilia = (uid: string) => rpc<void>('familia_desvincular', { p_uid: uid });
export const historialFamilia = (desde: string) => rpc<PedidoFamilia[]>('familia_historial', { p_desde: desde });

// ---------- En el celular de familia ----------

export interface Yo {
  tienda: string; tienda_id?: string; cliente_id: string; nombre: string; cupo: number; activo: boolean; opciones: FormaFamilia[];
  debe: number; fiado_pendiente: number; caja_abierta: boolean; pedidos: PedidoFamilia[];
}
const esDemo = () => import.meta.env.DEV && new URLSearchParams(location.search).get('demo') === 'familia';
const demoPedidos: PedidoFamilia[] = [];
export const familiaYo = () => (esDemo()
  ? Promise.resolve<Yo>({ tienda: 'Tienda La Florida', cliente_id: 'juan', nombre: 'Juan', cupo: 50000, activo: true, opciones: ['PAGADO', 'FIADO', 'CASA'],
      debe: 12000, fiado_pendiente: demoPedidos.filter((p) => p.forma === 'FIADO').reduce((s, p) => s + p.total, 0), caja_abierta: true, pedidos: [...demoPedidos] })
  : rpc<Yo>('familia_yo'));

/** Baja los productos nuevos o cambiados (la primera vez, todos). */
export async function bajarProductosFamilia(db: Db): Promise<number> {
  if (esDemo()) return 0;
  let n = 0;
  for (let i = 0; i < 50; i++) {
    const { desde, id } = await cursorProductosFamilia(db);
    const filas = await rpc<ProductoFamilia[]>('familia_productos', { p_desde: desde, p_id: id, p_cuantos: 200 });
    await guardarProductosFamilia(db, filas);
    n += filas.length;
    if (filas.length < 200) break;
  }
  return n;
}

let enviando: Promise<{ enviados: number; errores: string[] }> | null = null;
/** Envía lo que esté en la cola. Sin internet se queda ahí; si la nube lo rechaza (cupo, opción), queda con el porqué. */
export function enviarColaFamilia(db: Db): Promise<{ enviados: number; errores: string[] }> {
  if (enviando) return enviando;
  enviando = (async () => {
    let enviados = 0;
    const errores: string[] = [];
    for (const c of await colaFamilia(db)) {
      if (c.error) continue;
      try {
        if (esDemo()) {
          demoPedidos.unshift({ id: c.id, cliente_id: 'juan', creado: new Date().toISOString(), total: c.total, forma: c.forma, medio: c.medio, estado: 'PENDIENTE',
            lineas: c.nombres.map((n, i) => ({ producto_id: c.lineas[i].producto_id, nombre: n, unidad: 'UND', cantidad: c.lineas[i].cantidad, precio_unit: 0, total: 0 })) });
        } else await rpc('familia_pedir', { p_id: c.id, p_lineas: c.lineas, p_forma: c.forma, p_medio: c.medio });
        await quitarDeCola(db, c.id);
        enviados++;
      } catch (e) {
        const m = mensajeNube(e);
        if (esDeRed(m)) break;
        await marcarErrorCola(db, c.id, m);
        errores.push(m);
      }
    }
    return { enviados, errores };
  })().finally(() => { enviando = null; });
  return enviando;
}

/** Registra lo que se lleva: queda en el celular y se envía ya (o cuando vuelva el internet). */
export async function pedirFamilia(db: Db, p: { lineas: { producto_id: string; cantidad: number }[]; forma: FormaFamilia; medio: Medio | null; total: number; nombres: string[] }):
  Promise<{ enCola: EnCola; enviado: boolean; error: string | null }> {
  const enCola = await encolarPedido(db, p);
  const r = await enviarColaFamilia(db);
  const quedo = (await colaFamilia(db)).find((c) => c.id === enCola.id);
  return { enCola, enviado: !quedo, error: quedo?.error ?? (r.errores[0] ?? null) };
}

/** Le quitaron el acceso (o se va a vincular a otra tienda): el celular vuelve a empezar. */
export async function olvidarCelularFamilia(db: Db): Promise<void> {
  for (const k of ['tienda_id', 'tienda', 'rol_celular', 'familia_cliente', 'familia_nombre']) await guardarAjuste(db, k, '');
  await nube().auth.signOut().catch(() => {}); // cierra la cuenta de Google en este celular (en otro puede volver a entrar)
  await db.ejecutar('delete from familia_productos');
  await db.ejecutar('delete from familia_cola');
}

// ---------- Entrar con Google y el QR fijo de la tienda ----------

export { codigoDeQr, enlaceQrFamilia } from '../nucleo/modoFamilia';

// en la tienda de ejemplo (?demo) se responde sin nube, para poder probar las pantallas
const esDemoTienda = () => import.meta.env.DEV && new URLSearchParams(location.search).get('demo') === '';
let demoSolicitudes: SolicitudFamilia[] = [{ id: 'sol-demo', correo: 'pedro@gmail.com', nombre: 'Pedro Ipuana', creado: '2026-12-09T15:00:00Z' }];
export const familiaQr = (nuevo = false) => (esDemoTienda() ? Promise.resolve(nuevo ? 'NUEVO23456' : 'DEMO23456A') : rpc<string>('familia_qr', { p_nuevo: nuevo }));
export const familiaSolicitar = (codigo: string) => rpc<{ estado: 'PENDIENTE' | 'ACEPTADA'; tienda: string }>('familia_solicitar', { p_codigo: codigo });
export const familiaMiSolicitud = () => rpc<{ estado: 'PENDIENTE' | 'ACEPTADA' | 'RECHAZADA'; tienda: string } | null>('familia_mi_solicitud');
export interface SolicitudFamilia { id: string; correo: string | null; nombre: string | null; creado: string }
export const aceptarFamilia = (id: string, clienteId: string) => (esDemoTienda()
  ? Promise.resolve(void (demoSolicitudes = demoSolicitudes.filter((x) => x.id !== id)))
  : rpc<void>('familia_aceptar', { p_solicitud: id, p_cliente: clienteId }));
export const rechazarFamilia = (id: string) => rpc<void>('familia_rechazar', { p_solicitud: id });

/** Si esta cuenta de Google ya es de la familia de una tienda, deja el celular listo y devuelve true. */
export async function entrarSiYaEsFamilia(db: Db): Promise<boolean> {
  try {
    const y = await familiaYo();
    await unirCelularFamilia(db, { tiendaId: y.tienda_id ?? 'familia', tienda: y.tienda, clienteId: y.cliente_id, nombre: y.nombre });
    await bajarProductosFamilia(db).catch(() => 0);
    return true;
  } catch { return false; }
}
/** Entra con Google: si ya lo aceptaron (por ejemplo, en otro celular), queda adentro de una vez. */
export async function entrarFamiliaConGoogle(db: Db, volvio = false): Promise<{ correo: string; adentro: boolean }> {
  const correo = await entrarConGoogle(nube(), 'familia', volvio);
  return { correo, adentro: await entrarSiYaEsFamilia(db) };
}

// La dueña: quién pide entrar como familia (se avisa una vez por cada solicitud nueva)
let solicitudes: SolicitudFamilia[] = [];
const oyentesSol = new Set<() => void>();
const ponerSolicitudes = (l: SolicitudFamilia[]) => { solicitudes = l; for (const o of oyentesSol) o(); };
export const usarSolicitudesFamilia = () => useSyncExternalStore((o) => { oyentesSol.add(o); return () => oyentesSol.delete(o); }, () => solicitudes);
export async function revisarSolicitudesFamilia(quien: Usuario): Promise<void> {
  if (quien.rol !== 'ADMIN') return;
  try {
    const l = esDemoTienda() ? demoSolicitudes : await rpc<SolicitudFamilia[]>('familia_solicitudes');
    ponerSolicitudes(l);
    let avisadas: string[] = [];
    try { avisadas = JSON.parse(localStorage.getItem('familia_avisadas') ?? '[]') as string[]; } catch { /* nada */ }
    const nuevas = l.filter((x) => !avisadas.includes(x.id));
    if (nuevas.length) {
      await notificar(nuevas.map((x) => `${x.nombre ?? 'Alguien'} (${x.correo ?? 'sin correo'}) quiere entrar como familia`), 'La familia').catch(() => {});
      try { localStorage.setItem('familia_avisadas', JSON.stringify([...avisadas, ...nuevas.map((x) => x.id)].slice(-50))); } catch { /* nada */ }
    }
  } catch { /* sin internet o sin la función todavía */ }
}
export const quitarSolicitud = (id: string) => ponerSolicitudes(solicitudes.filter((x) => x.id !== id));

/** La familia cancela lo que registró mientras siga esperando a la caja. */
export async function cancelarPedidoFamilia(id: string): Promise<void> {
  if (esDemo()) {
    const p = demoPedidos.find((x) => x.id === id);
    if (p) { p.estado = 'RECHAZADO'; p.nota = 'Lo canceló usted'; }
    return;
  }
  await rpc('familia_cancelar', { p_id: id });
}
/** La dueña deshace un «para la casa»: queda anotado en la nube y los productos vuelven al inventario en este celular. */
export async function deshacerCasaFamilia(db: Db, quien: Usuario, p: PedidoFamilia): Promise<void> {
  await rpc('familia_deshacer', { p_id: p.id });
  await deshacerCasa(db, quien, p);
}
