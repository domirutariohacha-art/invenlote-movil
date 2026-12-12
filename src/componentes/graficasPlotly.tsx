// El dibujo de las gráficas con react-plotly.js (versión liviana de Plotly: barras, líneas y torta).
// Se carga aparte, solo cuando una pantalla muestra una gráfica, para que la app abra rápido.
import { useEffect, useRef, useState } from 'react';
import createPlotlyComponent from 'react-plotly.js/factory';
import Plotly from 'plotly.js-basic-dist-min';
import type { Serie } from './graficas';

const Plot = createPlotlyComponent(Plotly);
const P = Plotly as { animate(gd: HTMLElement, frame: object, opts: object): Promise<void> };
const TEXTO = '#52606d', REJILLA = '#e4e7eb', CERO = '#9aa5b1';
/** Quien pidió menos movimiento en el celular (accesibilidad) ve las gráficas sin animación. */
const sinMovimiento = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
export const DURACION = 450;

export default function BarrasPlotly({ etiquetas, series, valores, alto, marcas, formato, valorTexto, detalle, titulo, marcarCada, sel, alTocar }: {
  etiquetas: string[]; series: Serie[]; valores: number[][]; alto: number; marcas: number[];
  formato: (n: number) => string; valorTexto: (n: number) => string; detalle: (i: number) => string;
  titulo: string; marcarCada: number; sel: number | null; alTocar: (i: number | null) => void;
}) {
  const x = etiquetas.map((_, i) => i);
  // al abrir, las barras nacen en 0 y suben hasta su valor; al cambiar los datos (otro mes) crecen o bajan
  const quieto = sinMovimiento();
  const [mostrados, setMostrados] = useState<number[][]>(() => (quieto ? valores : ceros(valores)));
  const actuales = useRef(mostrados);
  actuales.current = mostrados;
  const grafica = useRef<HTMLElement | null>(null);
  const clave = JSON.stringify(valores);
  const llevada = useRef<string | null>(null);

  async function llevarA(destino: number[][]) {
    const g = grafica.current;
    if (!g || quieto) { setMostrados(destino); return; }
    if (actuales.current[0]?.length !== destino[0]?.length) {
      // otra cantidad de barras (un mes de 30 días y otro de 31): nacen de 0
      setMostrados(ceros(destino));
      for (let i = 0; i < 30 && (g as unknown as { data?: { y?: unknown[] }[] }).data?.[0]?.y?.length !== destino[0]?.length; i++) await cuadro();
    }
    await cuadro();
    try {
      await P.animate(g, { data: destino.map((y) => ({ y })), traces: destino.map((_, k) => k) },
        { transition: { duration: DURACION, easing: 'cubic-in-out' }, frame: { duration: DURACION, redraw: false }, mode: 'immediate' });
    } catch { /* si no se pudo animar, igual queda el valor */ }
    setMostrados(destino);
  }
  useEffect(() => {
    if (grafica.current && llevada.current !== clave) { llevada.current = clave; void llevarA(valores); }
  }, [clave]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Plot
      data={series.map((s, k) => ({
        type: 'bar', name: s.nombre, x, y: mostrados[k] ?? valores[k],
        marker: { color: s.color, opacity: x.map((i) => (sel === null || sel === i ? 1 : 0.45)) },
        customdata: x.map((i) => [detalle(i), valorTexto(valores[k][i] ?? 0)]),
        hovertemplate: `%{customdata[0]}<br>${series.length > 1 ? `${s.nombre}: ` : ''}<b>%{customdata[1]}</b><extra></extra>`,
      }))}
      layout={{
        height: alto, autosize: true, showlegend: false, bargap: series.length > 1 ? 0.3 : 0.35, bargroupgap: 0.12,
        barcornerradius: 4, dragmode: false, hovermode: 'closest',
        margin: { l: 56, r: 6, t: 8, b: 26 },
        paper_bgcolor: 'rgba(0,0,0,0)', plot_bgcolor: 'rgba(0,0,0,0)',
        font: { family: 'Inter, system-ui, sans-serif', size: 11, color: TEXTO },
        hoverlabel: { bgcolor: '#1F2933', bordercolor: '#1F2933', font: { family: 'Inter, system-ui, sans-serif', color: '#fff', size: 12 } },
        xaxis: { fixedrange: true, tickmode: 'array', tickvals: x.filter((i) => i % marcarCada === 0),
          ticktext: etiquetas.filter((_, i) => i % marcarCada === 0), showgrid: false, zeroline: false, ticks: '', tickangle: 0 },
        yaxis: { fixedrange: true, tickmode: 'array', tickvals: marcas, ticktext: marcas.map(formato), range: [marcas[0], marcas[marcas.length - 1]],
          gridcolor: REJILLA, zeroline: true, zerolinecolor: CERO, ticks: '' },
      }}
      config={{ displayModeBar: false, responsive: true, scrollZoom: false, doubleClick: false, locale: 'es' }}
      useResizeHandler
      onInitialized={(_f: unknown, div: HTMLElement) => { grafica.current = div; llevada.current = clave; void llevarA(valores); }}
      style={{ width: '100%', height: alto }}
      onClick={(e: { points?: { x?: unknown }[] }) => { const i = Number(e.points?.[0]?.x); alTocar(Number.isFinite(i) ? (sel === i ? null : i) : null); }}
      className="touch-pan-y"
      aria-label={titulo}
    />
  );
}

// casi cero: Plotly no anima una barra que no se dibuja (altura 0), así que nacen de una rayita
const ceros = (v: number[][]) => v.map((s) => s.map((x) => x * 0.01));
const cuadro = () => new Promise<void>((ok) => requestAnimationFrame(() => ok()));
