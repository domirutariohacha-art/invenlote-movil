// Calculadora de precios: «llegaron 24 kilos y costaron $ 85.000» → costo por kilo; luego se prueba
// con el precio de venta o con el porcentaje y se ve cuánto se gana por unidad y por todo lo que llegó.
import { useState } from 'react';
import { Boton } from './ui';
import { costoPorUnidad, ganancia, precioConPorcentaje } from '../nucleo/precios';
import { leerPesos, pesos } from '../nucleo/pesos';

const campo = 'h-12 w-full rounded-m border border-borde bg-white px-3 text-right font-titulo text-[18px] font-semibold outline-none focus:outline-2 focus:outline-azul';
const PORCENTAJES = [10, 15, 20, 25, 30, 40];

export function Calculadora({ inicial, unidad = 'und', alUsar }: {
  inicial?: { costo?: number | null; precio?: number | null; paca?: number | null };
  unidad?: string;
  /** Si viene, sale el botón «Usar este precio» (desde el producto). */
  alUsar?: (r: { precio: number; costo: number }) => void;
}) {
  const [modo, setModo] = useState<'total' | 'unidad'>(inicial?.costo ? 'unidad' : 'total');
  const [cantidad, setCantidad] = useState(inicial?.paca ? String(inicial.paca) : '');
  const [total, setTotal] = useState(0);
  const [costoU, setCostoU] = useState(inicial?.costo ?? 0);
  const [precio, setPrecio] = useState(inicial?.precio ?? 0);
  const [pct, setPct] = useState('');

  const n = Number(cantidad.replace(',', '.')) || 0;
  const costo = modo === 'total' ? costoPorUnidad(total, n) : costoU;
  const g = ganancia(precio, costo);
  const porPorcentaje = (p: number) => { setPct(String(p)); setPrecio(precioConPorcentaje(costo, p)); };

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Cómo sé el costo">
        {([['total', 'Sé lo que costó todo'], ['unidad', 'Sé lo que costó cada uno']] as const).map(([k, t]) => (
          <button key={k} type="button" role="radio" aria-checked={modo === k} onClick={() => setModo(k)}
            className={`min-h-11 rounded-m border-2 px-2 text-[13px] font-semibold ${modo === k ? 'border-azul text-azul' : 'border-linea bg-white text-suave'}`}>{t}</button>
        ))}
      </div>
      {modo === 'total' ? (
        <div className="grid grid-cols-2 gap-2">
          <label><span className="mb-1 block text-[13px] font-semibold text-suave">¿Cuántos llegaron? ({unidad})</span>
            <input aria-label="Cuántos llegaron" value={cantidad} onChange={(e) => setCantidad(e.target.value)} inputMode="decimal" placeholder="24" className={campo} /></label>
          <label><span className="mb-1 block text-[13px] font-semibold text-suave">¿Cuánto costó todo?</span>
            <input aria-label="Cuánto costó todo" value={total ? pesos(total) : ''} onChange={(e) => setTotal(leerPesos(e.target.value))} inputMode="numeric" placeholder="$ 0" className={campo} /></label>
        </div>
      ) : (
        <label><span className="mb-1 block text-[13px] font-semibold text-suave">¿Cuánto costó cada uno?</span>
          <input aria-label="Costo de cada uno" value={costoU ? pesos(costoU) : ''} onChange={(e) => setCostoU(leerPesos(e.target.value))} inputMode="numeric" placeholder="$ 0" className={campo} /></label>
      )}
      <div className="flex items-end justify-between rounded-m bg-fondo px-3 py-2">
        <span className="text-[14px] text-suave">Cada {unidad === 'und' ? 'uno' : unidad} le salió a</span>
        <span className="font-titulo text-[22px] font-bold" data-prueba="costo-unidad">{costo ? pesos(costo) : '—'}</span>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <label><span className="mb-1 block text-[13px] font-semibold text-suave">Precio de venta</span>
          <input aria-label="Precio de venta" value={precio ? pesos(precio) : ''} inputMode="numeric" placeholder="$ 0" className={campo}
            onChange={(e) => { setPrecio(leerPesos(e.target.value)); setPct(''); }} /></label>
        <label><span className="mb-1 block text-[13px] font-semibold text-suave">o el % que quiere ganar</span>
          <input aria-label="Porcentaje de ganancia" value={pct} inputMode="decimal" placeholder="25 %" className={campo} disabled={!costo}
            onChange={(e) => { const v = e.target.value.replace(/[^\d.,]/g, ''); setPct(v); const p = Number(v.replace(',', '.')); if (p > 0) setPrecio(precioConPorcentaje(costo, p)); }} /></label>
      </div>
      {costo > 0 && (
        <div className="flex flex-wrap gap-1.5" aria-label="Porcentajes rápidos">
          {PORCENTAJES.map((p) => (
            <button key={p} type="button" onClick={() => porPorcentaje(p)}
              className={`min-h-10 rounded-m border px-2.5 text-[13px] ${pct === String(p) ? 'border-azul bg-azul text-white' : 'border-linea bg-white'}`}>
              {p} % <b>{pesos(precioConPorcentaje(costo, p))}</b>
            </button>
          ))}
        </div>
      )}

      {g && (
        <div className={`rounded-m border-l-4 bg-white p-3 ${g.pesos < 0 ? 'border-error' : g.sobreVenta < 10 ? 'border-aviso' : 'border-exito'}`} aria-live="polite">
          <p className={`font-titulo text-[20px] font-bold ${g.pesos < 0 ? 'text-error' : 'text-exito'}`} data-prueba="gana-unidad">
            {g.pesos < 0 ? `Pierde ${pesos(-g.pesos)}` : `Gana ${pesos(g.pesos)}`} por {unidad === 'und' ? 'unidad' : unidad}
          </p>
          <p className="text-[14px]"><b>{g.sobreVenta} %</b> del precio de venta <span className="text-suave">· {g.sobreCosto} % sobre lo que costó</span></p>
          {modo === 'total' && n > 0 && <p className="text-[14px]">Por los {String(n).replace('.', ',')} que llegaron: <b>{pesos(Math.round(g.pesos * n))}</b> de ganancia</p>}
          {g.sobreVenta < 10 && g.pesos >= 0 && <p className="mt-1 text-[13px] font-semibold text-aviso">Deja muy poco. Con 20 % sería {pesos(precioConPorcentaje(costo, 20))}.</p>}
        </div>
      )}
      {alUsar && <Boton variante="principal" ancho disabled={!precio || !costo} onClick={() => alUsar({ precio, costo })}>Usar este precio y costo</Boton>}
    </div>
  );
}
