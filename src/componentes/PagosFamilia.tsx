// En la caja: la familia registró algo «pagado ahora» desde su celular. La cajera confirma que recibió la plata.
import { useEffect, useState } from 'react';
import { Boton } from './ui';
import { pesos } from '../nucleo/pesos';
import { atenderPedidosFamilia, confirmarPagoFamilia, usarPagosFamilia } from '../plataforma/modoFamilia';
import { textoError, useApp } from '../pantallas/contexto';

export function PagosFamilia() {
  const { db, usuario, avisar } = useApp();
  const lista = usarPagosFamilia();
  const [ocupado, setOcupado] = useState<string | null>(null);
  useEffect(() => { void atenderPedidosFamilia(db, usuario); }, [db, usuario]);
  if (!lista.length) return null;
  async function responder(id: string, recibido: boolean) {
    const p = lista.find((x) => x.id === id)!;
    setOcupado(id);
    try { avisar(await confirmarPagoFamilia(db, usuario, p, recibido)); } catch (e) { avisar(textoError(e), 'error'); } finally { setOcupado(null); }
  }
  return (
    <section className="flex flex-col gap-2" aria-label="Pagos de la familia por confirmar">
      {lista.map((p) => (
        <div key={p.id} className="flex flex-col gap-2 rounded-m border-l-4 border-naranja bg-white px-4 py-3 shadow-[0_1px_4px_rgba(0,0,0,.06)]" data-prueba="pago-familia">
          <p className="text-[15px]"><b>{p.nombre ?? 'La familia'}</b> dice que pagó <b>{pesos(p.total)}</b> con {(p.medio ?? 'EFECTIVO').toLowerCase()}</p>
          <p className="text-[13px] text-suave">{p.lineas.map((l) => `${String(l.cantidad).replace('.', ',')} ${l.nombre}`).join(', ')}</p>
          <div className="grid grid-cols-2 gap-2">
            <Boton variante="secundario" disabled={ocupado === p.id} onClick={() => void responder(p.id, true)}>Recibí la plata</Boton>
            <Boton variante="texto" disabled={ocupado === p.id} onClick={() => void responder(p.id, false)}>No la recibí</Boton>
          </div>
        </div>
      ))}
    </section>
  );
}
