import { useState } from 'react';
import { Boton, Hoja, Mensaje } from '../componentes/ui';
import { MEDIOS_VISIBLES, cobrar, nombreMedio, type Medio, type Pago, type Venta } from '../nucleo/ventas';
import type { Carrito } from '../nucleo/carrito';
import { leerPesos, pesos } from '../nucleo/pesos';
import { HojaComprobante } from './Documentos';
import { textoError, useApp } from './contexto';
import { EscogerCliente } from './Clientes';
import type { ClienteConSaldo } from '../nucleo/clientes';

const BILLETES = [1000, 2000, 5000, 10000, 20000, 50000, 100000];

/** Cobrar: escoger el medio, lo que entrega el cliente y las vueltas. Se puede pagar con varios medios. */
export default function Cobrar({ carrito, turnoId, alCerrar, alTerminar }:
  { carrito: Carrito; turnoId: string; alCerrar: () => void; alTerminar: () => void }) {
  const { db, usuario, recargarCatalogo } = useApp();
  const total = carrito.total();
  const [pagos, setPagos] = useState<Pago[]>([]);
  const [medio, setMedio] = useState<Medio>('EFECTIVO');
  const [valor, setValor] = useState(0);
  const [error, setError] = useState('');
  const [venta, setVenta] = useState<Venta | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [cliente, setCliente] = useState<ClienteConSaldo | null>(null);
  const [escogiendo, setEscogiendo] = useState(false);
  const [recibo, setRecibo] = useState(false);

  const yaPagado = pagos.reduce((s, p) => s + p.valor, 0);
  const falta = total - yaPagado;
  const todos = valor > 0 ? [...pagos, { medio, valor }] : pagos;
  const recibido = todos.reduce((s, p) => s + p.valor, 0);
  const vueltas = recibido - total;

  function escogerMedio(m: Medio) {
    if (m === 'FIADO' && !cliente) setEscogiendo(true);
    setMedio(m);
    setError('');
    setValor(m === 'EFECTIVO' ? 0 : falta); // lo que no es efectivo se paga exacto
  }

  async function terminar() {
    setError('');
    setOcupado(true);
    try {
      const v = await cobrar(db, usuario, turnoId, carrito, todos, cliente?.id ?? null);
      setVenta(v);
      await recargarCatalogo();
    } catch (e) {
      setError(textoError(e));
    } finally {
      setOcupado(false);
    }
  }

  if (venta) {
    return (
      <Hoja titulo="Venta guardada" alCerrar={alTerminar}>
        <div className="flex flex-col items-center gap-1 py-2 text-center">
          <p className="text-[14px] text-suave">Venta {venta.numero} · {pesos(venta.total)}</p>
          {venta.vueltas > 0 ? (
            <>
              <p className="mt-2 text-[15px] font-semibold">Vueltas</p>
              <p className="font-titulo text-[44px] font-bold leading-tight text-exito" data-prueba="vueltas">{pesos(venta.vueltas)}</p>
            </>
          ) : <p className="mt-2 font-titulo text-[22px] font-semibold text-exito">Pago exacto</p>}
        </div>
        <div className="mt-3 flex flex-col gap-2">
          <Boton variante="principal" ancho onClick={alTerminar}>Nueva venta</Boton>
          <Boton variante="texto" ancho onClick={() => setRecibo(true)}>Ver y mandar el recibo</Boton>
        </div>
        {recibo && <HojaComprobante ventaId={venta.id} alCerrar={() => setRecibo(false)} />}
      </Hoja>
    );
  }

  return (
    <Hoja titulo="Cobrar" alCerrar={alCerrar}>
      <div className="mb-3 flex items-end justify-between">
        <span className="text-[14px] text-suave">Total a cobrar</span>
        <span className="font-titulo text-[32px] font-bold leading-none">{pesos(total)}</span>
      </div>

      {pagos.length > 0 && (
        <ul className="mb-3 rounded-m bg-white p-3 text-[14px]">
          {pagos.map((p, i) => (
            <li key={i} className="flex justify-between py-1">
              <span>{nombreMedio(p.medio)}</span>
              <span className="flex items-center gap-3 font-semibold">{pesos(p.valor)}
                <button className="text-error" onClick={() => setPagos(pagos.filter((_, j) => j !== i))}>Quitar</button>
              </span>
            </li>
          ))}
          <li className="flex justify-between border-t border-linea pt-1 font-semibold"><span>Falta</span><span>{pesos(Math.max(falta, 0))}</span></li>
        </ul>
      )}

      {/* los mismos logos de pago de DomiRuta */}
      <div className="mb-3 grid grid-cols-3 gap-2" role="radiogroup" aria-label="Medio de pago">
        {MEDIOS_VISIBLES.map((m) => (
          <button key={m.medio} role="radio" aria-checked={medio === m.medio} aria-label={m.texto} onClick={() => escogerMedio(m.medio)}
            className={`flex min-h-16 flex-col items-center justify-center gap-1 rounded-m border-2 bg-white px-1 py-1.5
              ${medio === m.medio ? 'border-azul' : 'border-linea'}`}>
            <img src={m.logo} alt="" className="h-7 w-full object-contain" />
            <span className={`text-[12px] font-semibold ${medio === m.medio ? 'text-azul' : 'text-texto'}`}>{m.texto}</span>
          </button>
        ))}
      </div>

      {/* a nombre de un cliente: obligatorio para fiar, opcional siempre (así se sabe cuánto compra cada uno) */}
      <div className="mb-3 flex min-h-12 items-center justify-between gap-2 rounded-m bg-white px-3 py-1.5 text-[14px]">
        {cliente
          ? <span className="min-w-0"><b>{cliente.nombre}</b>{(medio === 'FIADO' || cliente.saldo > 0) && <span className="text-suave"> · debe {pesos(cliente.saldo)}{medio === 'FIADO' && ` de cupo ${pesos(cliente.cupo)}`}</span>}</span>
          : <span className={medio === 'FIADO' ? 'font-semibold text-aviso' : 'text-suave'}>{medio === 'FIADO' ? 'Falta escoger a quién se le fía' : '¿A nombre de quién? (opcional)'}</span>}
        <span className="flex shrink-0 gap-3">
          {cliente && medio !== 'FIADO' && <button className="font-semibold text-suave" onClick={() => setCliente(null)}>Quitar</button>}
          <button className="font-semibold text-azul" onClick={() => setEscogiendo(true)}>{cliente ? 'Cambiar' : 'Escoger cliente'}</button>
        </span>
      </div>
      <label className="block">
        <span className="mb-1 block text-[13px] font-semibold text-suave">{medio === 'EFECTIVO' ? '¿Con cuánto paga?' : `Valor por ${nombreMedio(medio)}`}</span>
        <input value={valor ? pesos(valor) : ''} onChange={(e) => setValor(leerPesos(e.target.value))} inputMode="numeric"
          placeholder="$ 0" aria-label="Valor recibido"
          className="h-14 w-full rounded-m border border-borde bg-white px-3 text-right font-titulo text-[24px] font-semibold outline-none focus:outline-2 focus:outline-azul" />
      </label>

      {medio === 'EFECTIVO' && (
        <div className="mt-2 grid grid-cols-4 gap-2">
          {BILLETES.map((b) => (
            <button key={b} onClick={() => setValor(valor + b)} className="min-h-12 rounded-m bg-white text-[14px] font-semibold text-azul">
              {pesos(b).replace('.000', ' mil')}
            </button>
          ))}
          <button onClick={() => setValor(Math.max(falta, 0))} className="min-h-12 rounded-m bg-white text-[14px] font-semibold text-azul">Exacto</button>
        </div>
      )}

      <div className="my-3 flex items-end justify-between" aria-live="polite">
        {vueltas >= 0
          ? <><span className="text-[15px] font-semibold">Vueltas</span><span className="font-titulo text-[28px] font-bold text-exito">{pesos(vueltas)}</span></>
          : <><span className="text-[15px] font-semibold">Falta</span><span className="font-titulo text-[28px] font-bold text-error">{pesos(-vueltas)}</span></>}
      </div>

      {error && <div className="mb-2"><Mensaje tipo="error">{error}</Mensaje></div>}
      <div className="flex flex-col gap-2">
        <Boton variante="principal" ancho disabled={vueltas < 0 || ocupado} onClick={terminar}>
          {ocupado ? 'Guardando…' : `Cobrar ${pesos(total)}`}
        </Boton>
        {valor > 0 && valor < falta && (
          <Boton variante="texto" ancho onClick={() => { setPagos([...pagos, { medio, valor }]); setValor(0); setMedio('EFECTIVO'); }}>
            Pagar el resto con otro medio
          </Boton>
        )}
      </div>
      {escogiendo && <EscogerCliente titulo={medio === 'FIADO' ? '¿A quién se le fía?' : '¿A nombre de quién?'} alCerrar={() => setEscogiendo(false)} alEscoger={(c) => { setCliente(c); setEscogiendo(false); }} />}
    </Hoja>
  );
}
