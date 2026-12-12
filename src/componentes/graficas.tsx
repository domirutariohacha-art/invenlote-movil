// Gráficas de barras con react-plotly.js y los colores del manual (azul #005198, naranja #F28C1B; paleta revisada para daltonismo).
// Barras delgadas con punta redondeada, rejilla suave, una sola escala, leyenda si hay dos series
// y el valor de cada barra al tocarla (en el celular no hay «pasar el mouse»).
import { lazy, Suspense, useState } from 'react';
import { pesos } from '../nucleo/pesos';

export interface Serie { nombre: string; color: string }
export const AZUL = '#005198';
export const NARANJA = '#F28C1B';

/** «$ 1,2 M», «$ 350 mil», «$ 900» para los ejes. */
export function pesosCortos(n: number): string {
  const a = Math.abs(n), s = n < 0 ? '−' : '';
  if (a >= 1_000_000) return `${s}$ ${(a / 1_000_000).toFixed(a >= 10_000_000 ? 0 : 1).replace('.', ',')} M`;
  if (a >= 1000) return `${s}$ ${a < 10_000 && a % 1000 ? (a / 1000).toFixed(1).replace('.', ',') : Math.round(a / 1000)} mil`;
  return `${s}$ ${a}`;
}

function techo(max: number): number {
  if (max <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(max));
  const r = max / p;
  return (r <= 1 ? 1 : r <= 2 ? 2 : r <= 2.5 ? 2.5 : r <= 5 ? 5 : 10) * p;
}

const BarrasPlotly = lazy(() => import('./graficasPlotly'));

export function Barras({ etiquetas, series, valores, alto = 180, formato = pesosCortos, valorTexto = pesos, detalle, titulo, marcarCada = 1 }: {
  etiquetas: string[];
  series: Serie[];
  /** valores[serie][punto] */
  valores: number[][];
  alto?: number;
  formato?: (n: number) => string;
  /** Cómo se escribe el valor al tocar la barra. */
  valorTexto?: (n: number) => string;
  /** Texto largo de un punto al tocarlo (por defecto, la etiqueta). */
  detalle?: (i: number) => string;
  titulo: string;
  /** Mostrar una de cada N etiquetas del eje (para 31 días). */
  marcarCada?: number;
}) {
  const [sel, setSel] = useState<number | null>(null);
  const max = techo(Math.max(0, ...valores.flat()));
  const min = Math.min(0, ...valores.flat());
  const bajo = min < 0 ? -techo(-min) : 0;
  // rejilla: desde 0 hacia arriba en cuartos de lo más alto y, si hay negativos, también hacia abajo
  const marcas = [...(bajo < 0 ? [bajo, bajo / 2] : []), 0, max / 4, max / 2, (3 * max) / 4, max];
  const textoDe = detalle ?? ((i: number) => etiquetas[i]);
  if (valores.flat().every((v) => !v)) {
    return <p className="grid h-24 place-items-center rounded-m bg-fondo text-[14px] text-suave" role="img" aria-label={titulo}>Todavía no hay datos para esta gráfica.</p>;
  }

  return (
    <figure className="m-0" role="group" aria-label={titulo}>
      {series.length > 1 && (
        <figcaption className="mb-1 flex flex-wrap gap-3 text-[12.5px] text-suave">
          {series.map((s) => <span key={s.nombre} className="flex items-center gap-1.5"><span className="inline-block h-2.5 w-2.5 rounded-[2px]" style={{ background: s.color }} />{s.nombre}</span>)}
        </figcaption>
      )}
      <Suspense fallback={<div className="animate-pulse rounded-m bg-fondo" style={{ height: alto }} aria-hidden />}>
        <BarrasPlotly etiquetas={etiquetas} series={series} valores={valores} alto={alto} marcas={marcas} formato={formato}
          valorTexto={valorTexto} detalle={textoDe} titulo={titulo} marcarCada={marcarCada} sel={sel} alTocar={setSel} />
      </Suspense>
      <p className="min-h-6 text-[13px]" aria-live="polite">
        {sel !== null
          ? <><b>{textoDe(sel)}:</b> {series.map((s, k) => `${series.length > 1 ? `${s.nombre} ` : ''}${valorTexto(valores[k][sel] ?? 0)}`).join(' · ')}</>
          : <span className="text-suave">Toque una barra para ver el valor.</span>}
      </p>
    </figure>
  );
}
