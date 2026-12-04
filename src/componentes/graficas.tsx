// Gráficas de barras en SVG con los colores del manual (azul #005198, naranja #F28C1B; paleta revisada para daltonismo).
// Barras delgadas con punta redondeada, rejilla suave, una sola escala, leyenda si hay dos series
// y el valor de cada barra al tocarla (en el celular no hay «pasar el mouse»).
import { useState } from 'react';
import { pesos } from '../nucleo/pesos';

export interface Serie { nombre: string; color: string }
export const AZUL = '#005198';
export const NARANJA = '#F28C1B';

/** «$ 1,2 M», «$ 350 mil», «$ 900» para los ejes. */
export function pesosCortos(n: number): string {
  const a = Math.abs(n), s = n < 0 ? '−' : '';
  if (a >= 1_000_000) return `${s}$ ${(a / 1_000_000).toFixed(a >= 10_000_000 ? 0 : 1).replace('.', ',')} M`;
  if (a >= 1000) return `${s}$ ${Math.round(a / 1000)} mil`;
  return `${s}$ ${a}`;
}

function techo(max: number): number {
  if (max <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(max));
  const r = max / p;
  return (r <= 1 ? 1 : r <= 2 ? 2 : r <= 2.5 ? 2.5 : r <= 5 ? 5 : 10) * p;
}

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
  const [tocado, setTocado] = useState<number | null>(null);
  const n = etiquetas.length;
  const max = techo(Math.max(0, ...valores.flat()));
  const min = Math.min(0, ...valores.flat());
  const bajo = min < 0 ? -techo(-min) : 0;
  const W = 340, izq = 52, der = 6, arriba = 8, abajo = 22;
  const H = alto, ancho = W - izq - der, altoU = H - arriba - abajo;
  const y = (v: number) => arriba + ((max - v) / (max - bajo)) * altoU;
  const grupo = ancho / n;
  const hueco = 2;
  const anchoBarra = Math.max(2, Math.min(18, (grupo - 4) / series.length - hueco));
  // rejilla: desde 0 hacia arriba en cuartos de lo más alto y, si hay negativos, también hacia abajo
  const lineas = [...(bajo < 0 ? [bajo, bajo / 2] : []), 0, max / 4, max / 2, (3 * max) / 4, max];
  const sel = tocado ?? null;
  if (valores.flat().every((v) => !v)) {
    return <p className="grid h-24 place-items-center rounded-m bg-fondo text-[14px] text-suave" role="img" aria-label={titulo}>Todavía no hay datos para esta gráfica.</p>;
  }

  return (
    <figure className="m-0">
      {series.length > 1 && (
        <figcaption className="mb-1 flex flex-wrap gap-3 text-[12.5px] text-suave">
          {series.map((s) => <span key={s.nombre} className="flex items-center gap-1.5"><span className="inline-block h-2.5 w-2.5 rounded-[2px]" style={{ background: s.color }} />{s.nombre}</span>)}
        </figcaption>
      )}
      <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full touch-pan-y" role="img" aria-label={titulo}>
        {lineas.map((v) => (
          <g key={v}>
            <line x1={izq} x2={W - der} y1={y(v)} y2={y(v)} stroke={v === 0 ? '#9aa5b1' : '#e4e7eb'} strokeWidth={1} />
            <text x={izq - 6} y={y(v) + 4} textAnchor="end" fontSize="10.5" fill="#52606d">{formato(v)}</text>
          </g>
        ))}
        {etiquetas.map((e, i) => (
          <g key={i}>
            {/* zona para tocar: toda la columna, más grande que la barra */}
            <rect x={izq + i * grupo} y={arriba} width={grupo} height={altoU} fill={sel === i ? 'rgba(0,81,152,.07)' : 'transparent'}
              onClick={() => setTocado(sel === i ? null : i)} style={{ cursor: 'pointer' }} />
            {series.map((s, k) => {
              const v = valores[k][i] ?? 0;
              const x = izq + i * grupo + (grupo - series.length * (anchoBarra + hueco) + hueco) / 2 + k * (anchoBarra + hueco);
              const y0 = y(0), y1 = y(v);
              const h = Math.abs(y0 - y1);
              if (h < 0.5) return null;
              const r = Math.min(4, anchoBarra / 2, h);
              const top = Math.min(y0, y1);
              // punta redondeada lejos de la base
              const d = v >= 0
                ? `M${x},${y0} V${top + r} Q${x},${top} ${x + r},${top} H${x + anchoBarra - r} Q${x + anchoBarra},${top} ${x + anchoBarra},${top + r} V${y0} Z`
                : `M${x},${y0} V${y1 - r} Q${x},${y1} ${x + r},${y1} H${x + anchoBarra - r} Q${x + anchoBarra},${y1} ${x + anchoBarra},${y1 - r} V${y0} Z`;
              return <path key={k} d={d} fill={s.color} opacity={sel === null || sel === i ? 1 : 0.45} pointerEvents="none" />;
            })}
            {i % marcarCada === 0 && <text x={izq + i * grupo + grupo / 2} y={H - 6} textAnchor="middle" fontSize="10.5" fill="#52606d">{e}</text>}
          </g>
        ))}
      </svg>
      <p className="min-h-6 text-[13px]" aria-live="polite">
        {sel !== null
          ? <><b>{detalle ? detalle(sel) : etiquetas[sel]}:</b> {series.map((s, k) => `${series.length > 1 ? `${s.nombre} ` : ''}${valorTexto(valores[k][sel] ?? 0)}`).join(' · ')}</>
          : <span className="text-suave">Toque una barra para ver el valor.</span>}
      </p>
    </figure>
  );
}
