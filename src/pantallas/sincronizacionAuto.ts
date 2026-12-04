// Sincronización automática: los dos celulares se juntan solos, sin tocar ningún botón.
// Lo que se cambia en el celular se envía a los pocos segundos; lo del otro celular se baja cada 2 minutos,
// al abrir la app y al volver a ella. Sin internet no pasa nada: todo queda guardado y se envía al volver.
import { useEffect, useSyncExternalStore } from 'react';
import type { Db } from '../nucleo/db';
import type { Usuario } from '../nucleo/usuarios';
import { pendientes } from '../nucleo/sincronizar';
import { mensajeNube } from '../plataforma/nube';
import { sincronizarAhora } from './sincronizarAhora';

export interface EstadoNube {
  /** Cuándo fue la última vez que se juntó bien (ms). */
  ultima: number | null;
  /** Cambios de este celular que faltan por enviar. */
  pendientes: number;
  /** Por qué no se pudo la última vez (null si se pudo). */
  problema: string | null;
  enCurso: boolean;
}

export const CADA_REVISION = 15_000; // se mira si hay algo por enviar
export const CADA_BAJADA = 120_000; // se baja lo del otro celular aunque aquí no haya cambios

let estado: EstadoNube = { ultima: null, pendientes: 0, problema: null, enCurso: false };
const oyentes = new Set<() => void>();
function poner(cambio: Partial<EstadoNube>) {
  estado = { ...estado, ...cambio };
  for (const o of oyentes) o();
}
export function usarEstadoNube(): EstadoNube {
  return useSyncExternalStore((o) => { oyentes.add(o); return () => oyentes.delete(o); }, () => estado);
}

/** ¿Toca sincronizar? Si hay algo por enviar, o si ya pasó el tiempo de bajar lo nuevo. */
export function tocaSincronizar(porEnviar: number, ultimoIntento: number | null, ahora: number): boolean {
  return porEnviar > 0 || ultimoIntento === null || ahora - ultimoIntento >= CADA_BAJADA;
}

/** «Al día · hace 1 min», «3 cambios sin enviar», «Sin internet: …». */
export function textoEstadoNube(e: EstadoNube, ahora: number): string {
  if (e.problema) return e.pendientes > 0 ? `${e.problema} (${e.pendientes} cambio${e.pendientes === 1 ? '' : 's'} sin enviar)` : e.problema;
  if (e.pendientes > 0) return `${e.pendientes} cambio${e.pendientes === 1 ? '' : 's'} sin enviar`;
  if (e.ultima === null) return e.enCurso ? 'Actualizando…' : 'Todavía no se ha actualizado';
  const min = Math.floor((ahora - e.ultima) / 60_000);
  return `Al día · ${min < 1 ? 'hace un momento' : min === 1 ? 'hace 1 min' : min < 60 ? `hace ${min} min` : `hace ${Math.floor(min / 60)} h`}`;
}

/** Mientras haya alguien adentro, la app se junta sola con la nube. */
export function usarSincronizacionAutomatica(db: Db, usuario: Usuario, alBajarAlgo: () => void, activa = true) {
  useEffect(() => {
    if (!activa) return;
    let vivo = true;
    let ultimoIntento: number | null = null;
    const revisar = async (forzar = false) => {
      if (!vivo || estado.enCurso) return;
      const n = await pendientes(db).catch(() => 0);
      poner({ pendientes: n });
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return poner({ problema: 'Sin internet: se envía al volver' });
      if (!forzar && !tocaSincronizar(n, ultimoIntento, Date.now())) return;
      ultimoIntento = Date.now();
      poner({ enCurso: true });
      try {
        const r = await sincronizarAhora(db, undefined, usuario);
        poner({ ultima: Date.now(), problema: null, pendientes: await pendientes(db).catch(() => 0) });
        if (r.bajadas > 0 && vivo) alBajarAlgo();
      } catch (e) {
        poner({ problema: mensajeNube(e) });
      } finally {
        poner({ enCurso: false });
      }
    };
    void revisar(true);
    const reloj = window.setInterval(() => void revisar(), CADA_REVISION);
    const alVolver = () => { if (document.visibilityState === 'visible') void revisar(true); };
    const conInternet = () => void revisar(true);
    document.addEventListener('visibilitychange', alVolver);
    window.addEventListener('online', conInternet);
    return () => {
      vivo = false;
      window.clearInterval(reloj);
      document.removeEventListener('visibilitychange', alVolver);
      window.removeEventListener('online', conInternet);
    };
  }, [db, usuario.id, activa]); // eslint-disable-line react-hooks/exhaustive-deps
}
