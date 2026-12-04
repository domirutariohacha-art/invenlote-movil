// Soporte: la conversación entre una tienda y el proveedor (como un chat de WhatsApp, solo texto y fotos).
import { diaCorto, horaCorta } from './fechas';

export interface MensajeSoporte {
  id: string;
  de_proveedor: boolean;
  autor: string;
  texto: string;
  /** La foto (JPEG) mientras no se haya borrado. */
  foto: string | null;
  foto_vence: string | null;
  tenia_foto: boolean;
  datos?: Record<string, unknown> | null;
  creado: string;
  leido: string | null;
  /** Solo en el celular: todavía se está enviando. */
  enviando?: boolean;
}

/** Junta lo que había con lo nuevo (sin repetir), en orden de llegada. */
export function juntar(antes: MensajeSoporte[], nuevos: MensajeSoporte[]): MensajeSoporte[] {
  const porId = new Map(antes.filter((m) => !m.enviando).map((m) => [m.id, m]));
  for (const m of nuevos) porId.set(m.id, m);
  return [...porId.values()].sort((a, b) => Date.parse(a.creado) - Date.parse(b.creado));
}

/** Desde cuándo pedir lo nuevo: el último que llegó. */
export const ultimoCreado = (l: MensajeSoporte[]) => l.filter((m) => !m.enviando).at(-1)?.creado ?? null;

/** «se borra en 5 h», «se borra en 20 min»; null si ya se borró o no tiene foto. */
export function quedaFoto(m: MensajeSoporte, ahora: number): string | null {
  if (!m.foto || !m.foto_vence) return null;
  const ms = Date.parse(m.foto_vence) - ahora;
  if (ms <= 0) return null;
  const h = Math.floor(ms / 3_600_000);
  return h >= 1 ? `se borra en ${h} h` : `se borra en ${Math.max(1, Math.round(ms / 60_000))} min`;
}

/** La foto ya no está (se borró a las 24 horas). */
export const fotoBorrada = (m: MensajeSoporte, ahora: number) => m.tenia_foto && (!m.foto || (!!m.foto_vence && Date.parse(m.foto_vence) <= ahora));

export interface Fila {
  m: MensajeSoporte;
  /** Separador de día antes de este mensaje («Hoy», «Ayer», «3 dic»). */
  dia: string | null;
  /** Primero de un grupo seguido de la misma persona: lleva la colita y el nombre. */
  primero: boolean;
  hora: string;
}

/** Cómo se dibuja la conversación: separadores de día y grupos (lo mismo que en Chat 2). */
export function filas(l: MensajeSoporte[], hoy: string): Fila[] {
  return l.map((m, i) => {
    const antes = l[i - 1];
    const d = diaCorto(m.creado, hoy);
    const diaAntes = antes ? diaCorto(antes.creado, hoy) : null;
    return {
      m,
      dia: d !== diaAntes ? d : null,
      primero: !antes || d !== diaAntes || antes.de_proveedor !== m.de_proveedor || antes.autor !== m.autor,
      hora: horaCorta(m.creado),
    };
  });
}

/** Cuántos mensajes del otro lado no se han leído (los del proveedor para la tienda, y al revés). */
export const sinLeer = (l: MensajeSoporte[], soyProveedor: boolean) => l.filter((m) => m.de_proveedor !== soyProveedor && !m.leido).length;

/** Los datos del celular que viajan con cada mensaje de la tienda, para encontrar la falla sin preguntar. */
export function datosCelular(o: { version: string | null; modelo: string | null; usuario: string; rol: string; rolCelular: string;
  pendientes: number; ultimoProblema: string | null }): Record<string, unknown> {
  return {
    version: o.version, modelo: o.modelo, usuario: o.usuario, rol: o.rol, celular: o.rolCelular,
    sin_enviar: o.pendientes, ...(o.ultimoProblema ? { ultimo_problema: o.ultimoProblema } : {}),
  };
}

/** Los datos en palabras, para el proveedor. */
export function textoDatos(d: Record<string, unknown> | null | undefined): string[] {
  if (!d) return [];
  const r: string[] = [];
  if (d.version) r.push(`Versión 1.${d.version}`);
  if (d.modelo) r.push(`Celular: ${d.modelo}`);
  if (d.usuario) r.push(`Escribió: ${d.usuario}${d.rol ? ` (${d.rol === 'ADMIN' ? 'administradora' : 'cajera'})` : ''}`);
  if (d.celular) r.push(`Celular de ${d.celular === 'ADMIN' ? 'la administradora' : 'la tienda'}`);
  if (typeof d.sin_enviar === 'number') r.push(d.sin_enviar ? `${d.sin_enviar} cambios sin enviar a la nube` : 'Todo enviado a la nube');
  if (d.ultimo_problema) r.push(`Último problema: ${d.ultimo_problema}`);
  return r;
}

/** El modelo del celular, sacado del navegador de Android («M2101K6G», «SM-A145M»). */
export function modeloDe(agente: string): string | null {
  const m = /Android[^;)]*;\s*(?:[a-z]{2}-[a-z]{2};\s*)?([^;)]+?)(?:\s+Build|\))/i.exec(agente);
  const x = m?.[1]?.trim();
  return x && !/^K$/.test(x) ? x : null;
}
