// En la caja: pedidos que hicieron los clientes en la página web (para recoger en la tienda).
import { useEffect, useState } from 'react';
import { Boton, Hoja, Mensaje } from './ui';
import { pesos } from '../nucleo/pesos';
import { fechaConHora } from '../nucleo/fechas';
import { ahora, dia } from '../nucleo/tiempo';
import { ESTADO_PEDIDO, enlaceWhatsapp, textoPedidoListo, type PedidoWeb } from '../nucleo/paginaWeb';
import { cambiarEstadoPedido, revisarPedidosWeb, usarPedidosWeb } from '../plataforma/paginaWeb';
import { IcoCampanaConAviso, IcoMensaje, IcoWhatsapp } from './iconosNuevos';
import { textoError, useApp } from '../pantallas/contexto';

const cant = (n: number, u: string) => `${String(Math.round(n * 1000) / 1000).replace('.', ',')}${u === 'UND' ? '' : ` ${u.toLowerCase()}`}`;

/** `alPasar`: pone los productos del pedido en la venta que se está armando. Devuelve un aviso si algo no alcanzó. */
export function AvisoPedidosWeb({ alPasar }: { alPasar: (p: PedidoWeb) => string | null }) {
  const { tienda, avisar } = useApp();
  const lista = usarPedidosWeb();
  const [abierto, setAbierto] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { void revisarPedidosWeb(); }, []);
  if (!lista.length) return null;
  const nuevos = lista.filter((p) => p.estado === 'NUEVO').length;
  const p = lista.find((x) => x.id === abierto) ?? null;

  async function estado(ped: PedidoWeb, e: PedidoWeb['estado'], aviso?: string) {
    setOcupado(true); setError('');
    try {
      await cambiarEstadoPedido(ped.id, e);
      if (aviso) avisar(aviso);
      if (e === 'ENTREGADO' || e === 'CANCELADO') setAbierto(null);
    } catch (er) { setError(textoError(er)); } finally { setOcupado(false); }
  }

  function pasar(ped: PedidoWeb) {
    const problema = alPasar(ped);
    if (problema) return setError(problema);
    setAbierto(null);
    if (ped.estado === 'NUEVO') void estado(ped, 'VISTO');
    avisar(`Pedido No. ${ped.numero} pasó a la venta`);
  }

  function listo(ped: PedidoWeb) {
    window.open(enlaceWhatsapp(ped.celular, textoPedidoListo(ped, tienda.tienda)), '_blank');
    setAbierto(null);
    void estado(ped, 'LISTO', 'Se marcó como listo para recoger');
  }

  return (
    <>
      <section className="flex flex-col gap-1 rounded-m border border-linea bg-white px-4 py-3 shadow-[0_1px_4px_rgba(0,0,0,.06)]" aria-label="Pedidos de la página web" data-prueba="pedidos-web">
        <p className="flex items-center gap-2 text-[15px] font-semibold">
          <span className="text-azul">{nuevos > 0 ? <IcoCampanaConAviso tam={22} /> : <IcoMensaje tam={22} />}</span>
          {nuevos > 0 ? `${nuevos} pedido${nuevos === 1 ? '' : 's'} nuevo${nuevos === 1 ? '' : 's'} de la página web` : 'Pedidos de la página web por entregar'}
        </p>
        <ul className="flex flex-col">
          {lista.map((x) => (
            <li key={x.id}>
              <button onClick={() => { setError(''); setAbierto(x.id); }} className="flex min-h-11 w-full items-center gap-2 text-left text-[14px]">
                <span className="flex-1"><b>No. {x.numero}</b> · {x.cliente} · {pesos(x.total)}</span>
                <span className={`text-[13px] font-semibold ${x.estado === 'NUEVO' ? 'text-aviso' : x.estado === 'LISTO' ? 'text-exito' : 'text-suave'}`}>{ESTADO_PEDIDO[x.estado]}</span>
                <span className="font-semibold text-azul">Ver ›</span>
              </button>
            </li>
          ))}
        </ul>
      </section>
      {p && (
        <Hoja titulo={`Pedido No. ${p.numero}`} alCerrar={() => setAbierto(null)}>
          <p className="text-[15px]"><b>{p.cliente}</b> · {p.celular.replace(/^57/, '')}</p>
          <p className="text-[13px] text-suave">{fechaConHora(p.creado, dia(ahora()))} · Para recoger en la tienda · {ESTADO_PEDIDO[p.estado]}</p>
          {p.nota && <p className="mt-2 rounded-m bg-fondo px-3 py-2 text-[14px]">Nota: {p.nota}</p>}
          <ul className="mt-3 flex flex-col divide-y divide-linea">
            {p.lineas.map((l, i) => (
              <li key={i} className="flex min-h-10 items-center gap-2 text-[14px]">
                <span className="w-14 font-semibold">{cant(l.cantidad, l.unidad)}</span>
                <span className="flex-1">{l.nombre}</span>
                <span className="font-semibold">{pesos(l.total)}</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 flex justify-between font-titulo text-[20px] font-bold"><span>Total</span><span>{pesos(p.total)}</span></p>
          {error && <div className="mt-2"><Mensaje tipo="error">{error}</Mensaje></div>}
          <div className="mt-3 flex flex-col gap-2">
            <Boton variante="secundario" ancho disabled={ocupado} onClick={() => pasar(p)}>Pasar a la venta (para cobrarlo)</Boton>
            {p.estado !== 'LISTO'
              ? <Boton variante="secundario" ancho disabled={ocupado} onClick={() => listo(p)}><IcoWhatsapp tam={22} /> Está listo: avisar por WhatsApp</Boton>
              : <Boton variante="secundario" ancho disabled={ocupado} onClick={() => void estado(p, 'ENTREGADO', 'Pedido entregado')}>Ya lo recogió</Boton>}
            <Boton variante="texto" ancho disabled={ocupado}
              onClick={() => { if (window.confirm(`¿Cancelar el pedido No. ${p.numero} de ${p.cliente}?`)) void estado(p, 'CANCELADO', 'Pedido cancelado'); }}>
              Cancelar el pedido</Boton>
          </div>
        </Hoja>
      )}
    </>
  );
}
