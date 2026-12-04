// Piezas de formulario que se repiten en gastos y cuentas.
import { MEDIOS_VISIBLES, type Medio } from '../nucleo/ventas';
import { leerPesos, pesos } from '../nucleo/pesos';
import { mesSiguiente } from '../nucleo/fechas';

/** Los logos de pago de DomiRuta para escoger con qué se paga (sin fiado). */
export function EscogerMedio({ valor, alCambiar, etiqueta = 'Medio de pago' }:
  { valor: Medio; alCambiar: (m: Medio) => void; etiqueta?: string }) {
  return (
    <div>
      <span className="mb-1 block text-[13px] font-semibold text-suave">{etiqueta}</span>
      <div className="grid grid-cols-4 gap-1.5" role="radiogroup" aria-label={etiqueta}>
        {MEDIOS_VISIBLES.filter((m) => m.medio !== 'FIADO').map((m) => (
          <button key={m.medio} type="button" role="radio" aria-checked={valor === m.medio} aria-label={m.texto} onClick={() => alCambiar(m.medio)}
            className={`flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-m border-2 bg-white px-0.5 py-1
              ${valor === m.medio ? 'border-azul' : 'border-linea'}`}>
            <img src={m.logo} alt="" className="h-6 w-full object-contain" />
            <span className={`text-[11px] font-semibold leading-tight ${valor === m.medio ? 'text-azul' : 'text-texto'}`}>{m.texto}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** Campo de plata grande, con puntos de miles. */
export function CampoPesos({ etiqueta, valor, alCambiar }: { etiqueta: string; valor: number; alCambiar: (n: number) => void }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[13px] font-semibold text-suave">{etiqueta}</span>
      <input value={valor ? pesos(valor) : ''} onChange={(e) => alCambiar(leerPesos(e.target.value))} inputMode="numeric" placeholder="$ 0"
        aria-label={etiqueta}
        className="h-14 w-full rounded-m border border-borde bg-white px-3 text-right font-titulo text-[22px] font-semibold outline-none focus:outline-2 focus:outline-azul" />
    </label>
  );
}

/** Dos botones grandes: de contado o a crédito. */
export function EscogerForma({ valor, alCambiar }: { valor: 'CONTADO' | 'CREDITO'; alCambiar: (f: 'CONTADO' | 'CREDITO') => void }) {
  return (
    <div role="radiogroup" aria-label="Forma de pago" className="grid grid-cols-2 gap-2">
      {(['CONTADO', 'CREDITO'] as const).map((f) => (
        <button key={f} type="button" role="radio" aria-checked={valor === f} onClick={() => alCambiar(f)}
          className={`min-h-12 rounded-m border-2 font-semibold ${valor === f ? 'border-azul text-azul' : 'border-borde text-suave'}`}>
          {f === 'CONTADO' ? 'Ya se pagó' : 'Se debe (a crédito)'}
        </button>
      ))}
    </div>
  );
}

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
export const nombreMes = (mes: string) => `${MESES[Number(mes.slice(5, 7)) - 1]} ${mes.slice(0, 4)}`;

/** ‹ diciembre 2026 › para moverse de mes. */
export function SelectorMes({ mes, alCambiar }: { mes: string; alCambiar: (m: string) => void }) {
  const flecha = 'grid h-12 w-12 place-items-center rounded-m bg-white font-titulo text-[22px] text-azul';
  return (
    <div className="flex items-center gap-2">
      <button className={flecha} aria-label="Mes anterior" onClick={() => alCambiar(mesSiguiente(mes, -1))}>‹</button>
      <span className="flex-1 text-center font-titulo text-[16px] font-semibold capitalize" aria-live="polite">{nombreMes(mes)}</span>
      <button className={flecha} aria-label="Mes siguiente" onClick={() => alCambiar(mesSiguiente(mes, 1))}>›</button>
    </div>
  );
}

/** Fecha corta en español: «3 dic». */
export const fechaCorta = (iso: string) =>
  new Date(iso.length === 10 ? `${iso}T12:00:00` : iso).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', timeZone: 'America/Bogota' });

/** «vence hoy», «vence en 3 días», «vencido hace 2 días», con su color. */
export function textoVence(dias: number): { texto: string; clase: string } {
  if (dias < 0) return { texto: `Vencido hace ${-dias} día${dias === -1 ? '' : 's'}`, clase: 'text-error' };
  if (dias === 0) return { texto: 'Vence hoy', clase: 'text-error' };
  if (dias <= 5) return { texto: `Vence en ${dias} día${dias === 1 ? '' : 's'}`, clase: 'text-aviso' };
  return { texto: `Vence en ${dias} días`, clase: 'text-suave' };
}
