// La familia de la dueña: compran o fían en la tienda como cualquier cliente, y la plata que sacan de la caja
// queda anotada como préstamo (se devuelve) o retiro (parte de lo que la tienda le deja a la dueña).
import type { Db } from './db';
import { nuevoId } from './ids';
import { pesos } from './pesos';
import { ahora } from './tiempo';
import { diasEntre, mesSiguiente } from './fechas';
import { exigirCelularAdmin, guardarAjuste, leerAjuste, tiendaId } from './ajustes';
import { Permiso, exigir } from './permisos';
import { buscarCliente } from './clientes';
import { resumenTurno } from './turnos';
import type { Usuario } from './usuarios';

export type TipoRetiro = 'PRESTAMO' | 'RETIRO';

/** Alguien de la familia pidió plata de la caja: sale del turno y queda a su nombre. */
export async function registrarRetiro(db: Db, quien: Usuario, turnoId: string | null, personaId: string, valor: number,
  tipo: TipoRetiro, motivo: string): Promise<void> {
  valor = Math.round(valor);
  if (!(valor > 0)) throw new Error('Escriba cuánta plata se sacó');
  if (!motivo.trim()) throw new Error('Escriba para qué fue la plata');
  if (!turnoId) throw new Error('Abra su turno: la plata sale de la caja');
  const p = await buscarCliente(db, personaId);
  if (!p.familia) throw new Error(`${p.nombre} no está marcado como de la familia`);
  const r = await resumenTurno(db, turnoId);
  if (valor > r.efectivoEsperado) throw new Error(`En la caja debería haber ${pesos(r.efectivoEsperado)}; no alcanza para sacar ${pesos(valor)}`);
  const t = ahora();
  await db.ejecutar(
    `insert into retiros (id, tienda_id, creado, cambiado, persona_id, tipo, valor, motivo, turno_id, usuario_id, fecha)
     values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [nuevoId(), await tiendaId(db), t, t, personaId, tipo, valor, motivo.trim(), turnoId, quien.id, t]);
}

export async function listarFamilia(db: Db): Promise<{ id: string; nombre: string }[]> {
  return db.consultar('select id, nombre from clientes where familia = 1 and borrado = 0 and activo = 1 order by nombre collate nocase');
}

export interface PersonaFamilia {
  id: string;
  nombre: string;
  /** Lo que compró en la tienda este mes (de contado o fiado). */
  compras: number;
  /** Plata que sacó de la caja como retiro este mes. */
  retiros: number;
  /** Plata que sacó como préstamo este mes. */
  prestamos: number;
  /** Lo que debe hoy (fiado + préstamos − abonos). */
  debe: number;
  /** Días desde el último abono (o desde que empezó a deber, si nunca ha abonado). null si no debe. */
  diasSinAbonar: number | null;
}

export interface ResumenFamilia {
  personas: PersonaFamilia[];
  compras: number;
  retiros: number;
  prestamos: number;
  debe: number;
  /** Tope al mes que puso la dueña (0 = sin tope). */
  tope: number;
  /** Lo que la familia sacó este mes (compras + retiros + préstamos). */
  usado: number;
  avisos: string[];
}

export async function topeFamilia(db: Db): Promise<number> {
  return Number(await leerAjuste(db, 'tope_familia')) || 0;
}
export async function ponerTopeFamilia(db: Db, quien: Usuario, valor: number): Promise<void> {
  if (quien.rol !== 'ADMIN') throw new Error('Solo un administrador pone el tope');
  await exigirCelularAdmin(db);
  if (valor < 0) throw new Error('El tope no puede ser negativo');
  await guardarAjuste(db, 'tope_familia', String(Math.round(valor)));
}

/** Lo que la familia compró, sacó y debe en el mes ('AAAA-MM'), con los avisos para la dueña. */
export async function resumenFamilia(db: Db, quien: Usuario, mes: string, hoy: string): Promise<ResumenFamilia> {
  exigir(quien, Permiso.VER_COSTOS, 'No tiene permiso para ver las finanzas');
  await exigirCelularAdmin(db);
  const desde = `${mes}-01`, hasta = `${mesSiguiente(mes)}-01`;
  const filas = await db.consultar<{ id: string; nombre: string; compras: number; retiros: number; prestamos: number; debe: number;
    ultimo: string | null; primero: string | null }>(
    `select c.id, c.nombre,
       coalesce((select sum(v.total) from ventas v where v.cliente_id = c.id and v.borrado = 0 and v.fecha >= ? and v.fecha < ?
         and not exists (select 1 from anulaciones a where a.venta_id = v.id and a.borrado = 0)), 0) compras,
       coalesce((select sum(r.valor) from retiros r where r.persona_id = c.id and r.tipo = 'RETIRO' and r.borrado = 0 and r.fecha >= ? and r.fecha < ?), 0) retiros,
       coalesce((select sum(r.valor) from retiros r where r.persona_id = c.id and r.tipo = 'PRESTAMO' and r.borrado = 0 and r.fecha >= ? and r.fecha < ?), 0) prestamos,
       coalesce((select sum(p.valor) from venta_pagos p join ventas v on v.id = p.venta_id where v.cliente_id = c.id and p.medio = 'FIADO'
         and p.borrado = 0 and v.borrado = 0 and not exists (select 1 from anulaciones a where a.venta_id = v.id and a.borrado = 0)), 0)
       + coalesce((select sum(r.valor) from retiros r where r.persona_id = c.id and r.tipo = 'PRESTAMO' and r.borrado = 0), 0)
       - coalesce((select sum(b.valor) from abonos b where b.cliente_id = c.id and b.borrado = 0), 0) debe,
       (select max(b.fecha) from abonos b where b.cliente_id = c.id and b.borrado = 0 and b.valor > 0) ultimo,
       min(coalesce((select min(v.fecha) from ventas v join venta_pagos p on p.venta_id = v.id where v.cliente_id = c.id and p.medio = 'FIADO' and p.borrado = 0), '9999'),
           coalesce((select min(r.fecha) from retiros r where r.persona_id = c.id and r.tipo = 'PRESTAMO' and r.borrado = 0), '9999')) primero
     from clientes c where c.familia = 1 and c.borrado = 0 order by c.nombre collate nocase`,
    [desde, hasta, desde, hasta, desde, hasta]);
  const personas: PersonaFamilia[] = filas.map((f) => {
    const desdeCuando = f.ultimo ?? (f.primero && f.primero !== '9999' ? f.primero : null);
    return { id: f.id, nombre: f.nombre, compras: f.compras, retiros: f.retiros, prestamos: f.prestamos, debe: f.debe,
      diasSinAbonar: f.debe > 0 && desdeCuando ? diasEntre(desdeCuando.slice(0, 10), hoy) : null };
  });
  const suma = (k: 'compras' | 'retiros' | 'prestamos' | 'debe') => personas.reduce((s, p) => s + p[k], 0);
  const tope = await topeFamilia(db);
  const usado = suma('compras') + suma('retiros') + suma('prestamos');
  const avisos: string[] = [];
  if (tope > 0 && usado >= tope) avisos.push(`La familia ya sacó ${pesos(usado)} este mes: se pasó del tope de ${pesos(tope)}.`);
  else if (tope > 0 && usado >= tope * 0.8) avisos.push(`La familia va en ${pesos(usado)} de ${pesos(tope)} este mes (${Math.round((usado / tope) * 100)} %).`);
  for (const p of personas) if (p.diasSinAbonar !== null && p.diasSinAbonar > 30) avisos.push(`${p.nombre} debe ${pesos(p.debe)} y lleva ${p.diasSinAbonar} días sin abonar.`);
  return { personas, compras: suma('compras'), retiros: suma('retiros'), prestamos: suma('prestamos'), debe: suma('debe'), tope, usado, avisos };
}
