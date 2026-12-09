// «Hay una versión nueva»: la app revisa sola (al abrir y cada 6 horas) y se actualiza desde el mismo celular.
import { useContext, useEffect, useSyncExternalStore } from 'react';
import { Boton, Hoja, Mensaje } from '../componentes/ui';
import { ProgresoNube } from '../componentes/ProgresoNube';
import { megas } from '../nucleo/actualizar';
import { buscarVersionNueva, descargarEInstalar, estadoActualizacion, puedeActualizarse, usarActualizacion, versionInstalada } from '../plataforma/actualizar';
import { sincronizarAhora } from './sincronizarAhora';
import { Contexto } from './contexto';

const CADA = 3600_000; // una vez por hora (si falla, se reintenta a los 10 minutos)
const REINTENTO = 10 * 60_000;

// la hoja se muestra cuando hay versión nueva, hasta que la persona toque «Más tarde» (vuelve a salir al rato)
let visible = false;
const oyentes = new Set<() => void>();
const ponerVisible = (v: boolean) => { visible = v; for (const o of oyentes) o(); };
const usarVisible = () => useSyncExternalStore((o) => { oyentes.add(o); return () => oyentes.delete(o); }, () => visible);
// mientras se envía a la nube (antes de descargar) el botón ya queda quieto: así un segundo toque no arranca otra descarga
let preparando = false;
const ponerPreparando = (v: boolean) => { preparando = v; for (const o of oyentes) o(); };
const usarPreparando = () => useSyncExternalStore((o) => { oyentes.add(o); return () => oyentes.delete(o); }, () => preparando);

async function revisar(forzar = false) {
  let ultima = 0;
  try { ultima = Number(localStorage.getItem('version_revisada')) || 0; } catch { /* sin almacenamiento */ }
  if (!forzar && Date.now() - ultima < CADA) return;
  const nueva = await buscarVersionNueva();
  // si no se pudo revisar (sin internet o GitHub no respondió) se vuelve a intentar pronto, no en una hora
  const marca = estadoActualizacion().problema ? Date.now() - CADA + REINTENTO : Date.now();
  try { localStorage.setItem('version_revisada', String(marca)); } catch { /* nada */ }
  if (nueva) ponerVisible(true);
}

/**
 * Va dentro de la app: revisa sola y muestra la hoja cuando hay versión nueva.
 * En el celular de familia (sin tienda ni usuario) recibe `antes`: lo que se envía antes de actualizar.
 */
export function AvisoVersion({ antes }: { antes?: () => Promise<unknown> }) {
  const ctx = useContext(Contexto);
  const e = usarActualizacion();
  const ver = usarVisible();
  const enviando = usarPreparando();
  useEffect(() => {
    if (!puedeActualizarse()) return;
    void versionInstalada();
    const r = window.setTimeout(() => void revisar(), 8000);
    const alVolver = () => { if (document.visibilityState === 'visible') void revisar(); };
    document.addEventListener('visibilitychange', alVolver);
    return () => { window.clearTimeout(r); document.removeEventListener('visibilitychange', alVolver); };
  }, []);

  if (!ver || !e.nueva) return null;
  const v = e.nueva;
  async function actualizar() {
    if (preparando || estadoActualizacion().bajando !== null) return;
    ponerPreparando(true);
    try {
      // primero se envía a la nube lo que haya en el celular: así nada se pierde aunque algo salga mal
      try { await (antes ? antes() : ctx ? sincronizarAhora(ctx.db, undefined, ctx.usuario) : Promise.resolve()); } catch {
        if (!window.confirm('No se pudo enviar a la nube lo de este celular (¿hay internet?). Lo guardado queda en el celular igual. ¿Actualizar de todos modos?')) return;
      }
    } finally { ponerPreparando(false); }
    await descargarEInstalar(v).catch(() => {});
  }
  const ocupado = enviando || e.bajando !== null;
  return (
    <Hoja titulo="Hay una versión nueva" alCerrar={() => ponerVisible(false)}>
      <div className="flex flex-col gap-3">
        <p className="text-[15px]"><b>{v.nombre}</b>{v.tamano > 0 && <span className="text-suave"> · {megas(v.tamano)}</span>}
          {e.instalada !== null && <span className="block text-[13px] text-suave">Usted tiene la versión 1.{e.instalada}.</span>}</p>
        {v.notas && <p className="rounded-m bg-fondo p-3 text-[14px]"><span className="block text-[12.5px] font-semibold text-suave">Qué trae</span>{v.notas}</p>}
        <p className="text-[13px] text-suave">Lo que hay en este celular no se borra. Antes de actualizar se envía todo a la nube. Android le pedirá tocar «Instalar» (la primera vez, también permitir que InvenLote instale actualizaciones).</p>
        {(enviando || e.bajando !== null) && (
          <div aria-live="polite" className="py-2">
            {enviando
              ? <ProgresoNube modo="subir" progreso={null} tam={140} texto="Enviando a la nube lo de este celular…" />
              : <ProgresoNube modo="bajar" progreso={e.bajando} listo={e.bajando === 100} tam={140}
                  texto={e.bajando === 100 ? 'Descargada: abriendo el instalador' : `Descargando ${v.nombre}`} />}
          </div>
        )}
        {e.problema && <Mensaje tipo="error">{e.problema}</Mensaje>}
        <Boton variante="principal" ancho disabled={ocupado} onClick={actualizar}>{enviando ? 'Enviando a la nube…' : e.bajando !== null ? 'Descargando…' : 'Actualizar ahora'}</Boton>
        <Boton variante="texto" ancho onClick={() => ponerVisible(false)}>Más tarde</Boton>
      </div>
    </Hoja>
  );
}

/** En el menú: la versión instalada y «Buscar actualización». */
export function BotonVersion() {
  const e = usarActualizacion();
  if (!puedeActualizarse()) return null;
  return (
    <button className="mt-1 flex min-h-10 items-center gap-2 text-left text-[12.5px] text-white/80" disabled={e.buscando}
      onClick={async () => { await revisar(true); }}>
      Versión 1.{e.instalada ?? '…'} · <span className="font-semibold text-white underline">{e.buscando ? 'Buscando…' : e.nueva ? 'Hay una nueva: actualizar' : e.alDia ? 'Al día ✓' : 'Buscar actualización'}</span>
    </button>
  );
}
