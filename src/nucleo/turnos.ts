import type { Medio } from './ventas';
import type { Db } from './db';
import { nuevoId } from './ids';
import { ahora } from './tiempo';
import { leerAjuste, tiendaId } from './ajustes';
import type { Usuario } from './usuarios';

export interface Turno {
  id: string;
  usuarioId: string;
  base: number;
  abierto: string;
  cerrado: string | null;
}

export async function turnoAbierto(db: Db, quien: Usuario): Promise<Turno | null> {
  const [f] = await db.consultar<{ id: string; usuario_id: string; base: number; abierto: string; cerrado: string | null }>(
    'select * from turnos where usuario_id = ? and cerrado is null and borrado = 0 order by abierto desc limit 1', [quien.id]);
  return f ? { id: f.id, usuarioId: f.usuario_id, base: f.base, abierto: f.abierto, cerrado: f.cerrado } : null;
}

export async function abrirTurno(db: Db, quien: Usuario, base: number): Promise<Turno> {
  if (base < 0) throw new Error('La base no puede ser negativa');
  if (await turnoAbierto(db, quien)) throw new Error('Ya tiene un turno abierto');
  const t = ahora();
  const turno: Turno = { id: nuevoId(), usuarioId: quien.id, base: Math.round(base), abierto: t, cerrado: null };
  await db.ejecutar(
    'insert into turnos (id, tienda_id, creado, cambiado, usuario_id, celular, base, abierto) values (?, ?, ?, ?, ?, ?, ?, ?)',
    [turno.id, await tiendaId(db), t, t, quien.id, (await leerAjuste(db, 'celular')) ?? '', turno.base, t]);
  return turno;
}

export interface TurnoDeOtro extends Turno { nombre: string }

/** Turnos que dejaron abiertos otras personas (por ejemplo, alguien que perdió el celular). Solo para la administradora. */
export async function turnosAbiertosDeOtros(db: Db, quien: Usuario): Promise<TurnoDeOtro[]> {
  if (quien.rol !== 'ADMIN') return [];
  const fs = await db.consultar<{ id: string; usuario_id: string; base: number; abierto: string; nombre: string | null }>(
    `select t.id, t.usuario_id, t.base, t.abierto, u.nombre from turnos t left join usuarios u on u.id = t.usuario_id
     where t.cerrado is null and t.borrado = 0 and t.usuario_id <> ? order by t.abierto`, [quien.id]);
  return fs.map((f) => ({ id: f.id, usuarioId: f.usuario_id, base: f.base, abierto: f.abierto, cerrado: null, nombre: f.nombre ?? 'Usuario borrado' }));
}

export interface ResumenTurno {
  ventas: number;
  cantidadVentas: number;
  anuladas: number;
  porMedio: Partial<Record<Medio, number>>;
  base: number;
  /** Abonos de clientes recibidos en el turno (todos los medios). */
  abonos: number;
  /** Plata en efectivo que salió de la caja (gastos y pagos a proveedores). */
  salidas: number;
  efectivoEsperado: number;
}

const NO_ANULADA = 'not exists (select 1 from anulaciones a where a.venta_id = v.id and a.borrado = 0)';

export async function resumenTurno(db: Db, turnoId: string): Promise<ResumenTurno> {
  const [tu] = await db.consultar<{ base: number }>('select base from turnos where id = ?', [turnoId]);
  if (!tu) throw new Error('Ese turno no existe');
  const [v] = await db.consultar<{ total: number; n: number }>(
    `select coalesce(sum(v.total), 0) total, count(case when coalesce(v.tipo, '') <> 'DEVOLUCION' then 1 end) n from ventas v where v.turno_id = ? and v.borrado = 0 and ${NO_ANULADA}`, [turnoId]);
  const [an] = await db.consultar<{ n: number }>(
    `select count(*) n from ventas v where v.turno_id = ? and v.borrado = 0 and not (${NO_ANULADA})`, [turnoId]);
  const medios = await db.consultar<{ medio: Medio; valor: number }>(
    `select p.medio, sum(p.valor) valor from venta_pagos p join ventas v on v.id = p.venta_id
     where v.turno_id = ? and v.borrado = 0 and p.borrado = 0 and ${NO_ANULADA} group by p.medio`, [turnoId]);
  const porMedio: Partial<Record<Medio, number>> = {};
  for (const m of medios) porMedio[m.medio] = m.valor;
  const [ab] = await db.consultar<{ total: number; efectivo: number }>(
    `select coalesce(sum(valor), 0) total, coalesce(sum(case when medio = 'EFECTIVO' then valor else 0 end), 0) efectivo
     from abonos where turno_id = ? and borrado = 0`, [turnoId]);
  const [sal] = await db.consultar<{ s: number }>(
    `select coalesce((select sum(g.valor) from gastos g where g.turno_id = ? and g.borrado = 0
        and not exists (select 1 from gasto_anulaciones a where a.gasto_id = g.id and a.borrado = 0)), 0)
      + coalesce((select sum(p.valor) from pagos p where p.turno_id = ? and p.medio = 'EFECTIVO' and p.borrado = 0), 0)
      + coalesce((select sum(r.valor) from retiros r where r.turno_id = ? and r.borrado = 0), 0) s`, [turnoId, turnoId, turnoId]);
  return { ventas: v.total, cantidadVentas: v.n, anuladas: an.n, porMedio, base: tu.base, abonos: ab.total, salidas: sal.s,
    efectivoEsperado: tu.base + (porMedio.EFECTIVO ?? 0) + ab.efectivo - sal.s };
}

export async function cerrarTurno(db: Db, quien: Usuario, turnoId: string, contado: number, nota?: string): Promise<{ diferencia: number }> {
  const [tu] = await db.consultar<{ usuario_id: string; cerrado: string | null }>('select usuario_id, cerrado from turnos where id = ?', [turnoId]);
  if (!tu) throw new Error('Ese turno no existe');
  if (tu.cerrado) throw new Error('Ese turno ya está cerrado');
  if (tu.usuario_id !== quien.id && quien.rol !== 'ADMIN') throw new Error('Solo quien abrió el turno o un administrador lo puede cerrar');
  if (contado < 0) throw new Error('Lo contado no puede ser negativo');
  const r = await resumenTurno(db, turnoId);
  const diferencia = Math.round(contado) - r.efectivoEsperado;
  const t = ahora();
  await db.ejecutar(
    'update turnos set cerrado = ?, contado = ?, esperado = ?, diferencia = ?, nota = ?, cambiado = ?, pendiente = 1 where id = ?',
    [t, Math.round(contado), r.efectivoEsperado, diferencia, nota?.trim() || null, t, turnoId]);
  return { diferencia };
}
