// El dibujo de las gráficas con react-plotly.js (versión liviana de Plotly: barras, líneas y torta).
// Se carga aparte, solo cuando una pantalla muestra una gráfica, para que la app abra rápido.
import createPlotlyComponent from 'react-plotly.js/factory';
import Plotly from 'plotly.js-basic-dist-min';
import type { Serie } from './graficas';

const Plot = createPlotlyComponent(Plotly);
const TEXTO = '#52606d', REJILLA = '#e4e7eb', CERO = '#9aa5b1';

export default function BarrasPlotly({ etiquetas, series, valores, alto, marcas, formato, valorTexto, detalle, titulo, marcarCada, sel, alTocar }: {
  etiquetas: string[]; series: Serie[]; valores: number[][]; alto: number; marcas: number[];
  formato: (n: number) => string; valorTexto: (n: number) => string; detalle: (i: number) => string;
  titulo: string; marcarCada: number; sel: number | null; alTocar: (i: number | null) => void;
}) {
  const x = etiquetas.map((_, i) => i);
  return (
    <Plot
      data={series.map((s, k) => ({
        type: 'bar', name: s.nombre, x, y: valores[k],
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
      style={{ width: '100%', height: alto }}
      onClick={(e: { points?: { x?: unknown }[] }) => { const i = Number(e.points?.[0]?.x); alTocar(Number.isFinite(i) ? (sel === i ? null : i) : null); }}
      className="touch-pan-y"
      aria-label={titulo}
    />
  );
}
