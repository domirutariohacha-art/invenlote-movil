// El comprobante dibujado como imagen, igual que el recibo térmico de DomiRuta (Comprobante.java):
// logo, datos del negocio, RECIBO DE VENTA N.º, fecha, atendió, cliente, productos, TOTAL, pagos, gracias y pie.
import type { DatosComprobante } from '../nucleo/comprobante';
import { pesos } from '../nucleo/pesos';

const ANCHO = 640;   // px del papel (como un rollo de 80 mm a 2x)
const MARGEN = 36;
const UTIL = ANCHO - MARGEN * 2;

const FECHA = (iso: string) => {
  const d = new Date(iso);
  const f = d.toLocaleDateString('es-CO', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'America/Bogota' });
  const h = d.toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit', timeZone: 'America/Bogota' });
  return `${f} ${h}`;
};

async function cargarImagen(src: string): Promise<HTMLImageElement | null> {
  return new Promise((ok) => {
    const i = new Image();
    i.onload = () => ok(i);
    i.onerror = () => ok(null);
    i.src = src;
  });
}

/** Dibuja el recibo; si `g` es null solo mide. Devuelve el alto usado. */
function dibujar(g: CanvasRenderingContext2D, d: DatosComprobante, logo: HTMLImageElement | null): number {
  const n = d.negocio;
  const fuente = (peso: number, tam: number) => `${peso} ${tam}px Inter, Roboto, Arial, sans-serif`;
  const normal = fuente(400, 22), fuerte = fuente(700, 22), chica = fuente(400, 19), titulo = fuente(700, 28);
  const paso = 30;
  let y = MARGEN;
  g.fillStyle = '#111';
  g.textBaseline = 'alphabetic';

  const partir = (texto: string, f: string, ancho: number): string[] => {
    g.font = f;
    const r: string[] = [];
    let linea = '';
    for (const p of texto.split(/\s+/)) {
      const prueba = linea ? `${linea} ${p}` : p;
      if (g.measureText(prueba).width <= ancho || !linea) linea = prueba;
      else { r.push(linea); linea = p; }
    }
    if (linea) r.push(linea);
    return r.length ? r : [''];
  };
  const centro = (texto: string, f: string, alto = paso) => {
    for (const l of partir(texto, f, UTIL)) { y += alto; g.font = f; g.textAlign = 'center'; g.fillText(l, ANCHO / 2, y); }
  };
  const izq = (texto: string, f: string) => {
    for (const l of partir(texto, f, UTIL)) { y += paso; g.font = f; g.textAlign = 'left'; g.fillText(l, MARGEN, y); }
  };
  const par = (a: string, b: string, f: string, alto = paso) => {
    y += alto;
    g.font = f;
    g.textAlign = 'right'; g.fillText(b, ANCHO - MARGEN, y);
    const ancho = UTIL - g.measureText(b).width - 16;
    g.textAlign = 'left'; g.fillText(partir(a, f, ancho)[0], MARGEN, y);
  };
  const punteada = () => {
    y += 16;
    g.save(); g.strokeStyle = '#111'; g.lineWidth = 1.5; g.setLineDash([6, 5]);
    g.beginPath(); g.moveTo(MARGEN, y); g.lineTo(ANCHO - MARGEN, y); g.stroke(); g.restore();
    y += 4;
  };
  const solida = () => {
    y += 14;
    g.fillRect(MARGEN, y, UTIL, 2);
    y += 4;
  };

  if (logo) {
    const k = Math.min(1, (UTIL * 0.7) / logo.width, 150 / logo.height);
    const w = logo.width * k, h = logo.height * k;
    g.drawImage(logo, (ANCHO - w) / 2, y, w, h);
    y += h + 6;
  }
  centro(n.nombre, titulo, 34);
  if (n.nit) centro(`NIT ${n.nit}`, normal);
  const dir = [n.direccion, n.telefono && `Tel. ${n.telefono}`].filter(Boolean).join(' · ');
  if (dir) centro(dir, normal);
  if (n.ciudad) centro(n.ciudad, normal);
  if (n.regimen && n.regimen !== 'No aplica') centro(n.regimen, normal);
  punteada();
  centro('RECIBO DE VENTA', titulo, 36);
  centro(`N.º ${d.numero}`, normal);
  punteada();
  izq(`Fecha: ${FECHA(d.fecha)}`, normal);
  izq(`Atendió: ${d.atendio}`, normal);
  if (d.cliente) izq(`Cliente: ${d.cliente}`, normal);
  solida();
  for (const l of d.lineas) {
    for (const r of partir(l.nombre, fuerte, UTIL)) { y += paso; g.font = fuerte; g.textAlign = 'left'; g.fillText(r, MARGEN, y); }
    par(`${l.cantidad} x ${l.unitario}`, pesos(l.bruto), normal, 28);
    if (l.descuento) par('   Descuento', `-${pesos(l.descuento)}`, normal, 28);
    y += 4;
  }
  solida();
  par('TOTAL', pesos(d.total), fuente(700, 30), 40);
  y += 4;
  for (const p of d.pagos) if (p.valor > 0) par(p.medio, pesos(p.valor), normal);
  if (d.vueltas > 0) {
    par('Recibido en efectivo', pesos(d.recibidoEfectivo), normal);
    par('Vueltas', pesos(d.vueltas), normal);
  }
  par(`Ítems: ${d.items}`, `Productos: ${d.productos}`, chica, 34);
  punteada();
  if (n.gracias) centro(n.gracias, fuerte);
  if (n.pie) centro(n.pie, chica, 26);
  centro('Este recibo no es una factura electrónica.', chica, 28);
  centro('Sistema InvenLote', chica, 26);
  y += MARGEN;

  if (d.anulada) { // sello de anulada, cruzado
    g.save();
    g.translate(ANCHO / 2, y / 2);
    g.rotate(-0.4);
    g.font = fuente(700, 72);
    g.textAlign = 'center';
    g.fillStyle = 'rgba(204, 32, 39, .55)';
    g.fillText('ANULADA', 0, 0);
    g.restore();
  }
  return y;
}

/** PNG del comprobante. */
export async function imagenComprobante(d: DatosComprobante): Promise<Uint8Array> {
  await document.fonts?.ready;
  const logo = d.negocio.logo ? await cargarImagen(d.negocio.logo) : null;
  const medir = document.createElement('canvas').getContext('2d')!;
  const alto = Math.ceil(dibujar(medir, d, logo));
  const c = document.createElement('canvas');
  c.width = ANCHO;
  c.height = alto;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff';
  g.fillRect(0, 0, ANCHO, alto);
  dibujar(g, d, logo);
  const blob = await new Promise<Blob>((ok, mal) => c.toBlob((b) => (b ? ok(b) : mal(new Error('No se pudo armar la imagen'))), 'image/png'));
  return new Uint8Array(await blob.arrayBuffer());
}

/** Lo mismo como dirección de imagen, para verlo en pantalla. */
export async function verComprobante(d: DatosComprobante): Promise<string> {
  const bytes = await imagenComprobante(d);
  return URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'image/png' }));
}
