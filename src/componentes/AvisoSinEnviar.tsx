// «Tiene ventas sin enviar»: si el celular lleva horas sin mandar sus ventas a la nube, se avisa para no perderlas.
import { useEffect, useState } from 'react';
import { ventasSinEnviar } from '../nucleo/sincronizar';
import { useApp } from '../pantallas/contexto';

function hace(desde: string): string {
  const h = Math.floor((Date.now() - Date.parse(desde)) / 3600_000);
  if (h < 24) return `hace ${h} hora${h === 1 ? '' : 's'}`;
  const d = Math.floor(h / 24);
  return `hace ${d} día${d === 1 ? '' : 's'}`;
}

export function AvisoSinEnviar() {
  const { db, irA } = useApp();
  const [aviso, setAviso] = useState<{ n: number; desde: string } | null>(null);
  useEffect(() => {
    const revisar = () => void ventasSinEnviar(db).then(setAviso).catch(() => {});
    revisar();
    const h = window.setInterval(revisar, 5 * 60_000);
    return () => window.clearInterval(h);
  }, [db]);
  if (!aviso) return null;
  return (
    <button onClick={() => irA('nube')} data-prueba="aviso-sin-enviar"
      className="flex w-full flex-col gap-0.5 rounded-m border-l-4 border-error bg-white px-4 py-3 text-left shadow-[0_1px_4px_rgba(0,0,0,.06)]">
      <span className="font-semibold">{aviso.n} venta{aviso.n === 1 ? '' : 's'} sin enviar a la nube desde {hace(aviso.desde)}</span>
      <span className="text-[13px] text-suave">Si este celular se daña o se desinstala la app, se perderían. Conéctese a internet y envíelas.</span>
      <span className="mt-1 text-[13px] font-semibold text-azul">Enviar ahora ›</span>
    </button>
  );
}
