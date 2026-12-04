// Excel (.xlsx) sin librerías grandes: se arma y se lee el XML a mano dentro del zip (fflate).
// También se leen archivos CSV (separados por coma o punto y coma).
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';

export type Celda = string | number | null;
export interface Hoja { nombre: string; filas: Celda[][] }

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const desesc = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&amp;/g, '&');

function columna(i: number): string {
  let s = '';
  for (i++; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s;
  return s;
}
function indiceColumna(ref: string): number {
  let n = 0;
  for (const ch of ref.replace(/\d+/g, '')) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

/** Arma un libro de Excel. La primera fila de cada hoja sale en negrilla (encabezados). */
export function crearXlsx(hojas: Hoja[]): Uint8Array {
  const nombres = hojas.map((h, i) => esc(h.nombre.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31) || `Hoja${i + 1}`));
  const archivos: Record<string, Uint8Array> = {
    '[Content_Types].xml': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${hojas.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`),
    '_rels/.rels': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`),
    'xl/workbook.xml': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${nombres.map((n, i) => `<sheet name="${n}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`),
    'xl/_rels/workbook.xml.rels': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${hojas.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${hojas.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`),
    // estilo 1: negrilla con fondo gris claro (encabezados); estilo 2: miles con punto
    'xl/styles.xml': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE6EEF6"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`),
  };
  hojas.forEach((h, i) => {
    const anchos = new Map<number, number>();
    const filas = h.filas.map((fila, r) => `<row r="${r + 1}">${fila.map((c, k) => {
      if (c === null || c === '') return '';
      anchos.set(k, Math.max(anchos.get(k) ?? 8, Math.min(50, String(c).length + 2)));
      const ref = `${columna(k)}${r + 1}`;
      const s = r === 0 ? ' s="1"' : typeof c === 'number' && Number.isInteger(c) && Math.abs(c) >= 1000 ? ' s="2"' : '';
      return typeof c === 'number' ? `<c r="${ref}"${s}><v>${c}</v></c>`
        : `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${esc(c)}</t></is></c>`;
    }).join('')}</row>`).join('');
    const cols = anchos.size ? `<cols>${[...anchos].sort((a, b) => a[0] - b[0]).map(([k, w]) => `<col min="${k + 1}" max="${k + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>` : '';
    archivos[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>${cols}<sheetData>${filas}</sheetData></worksheet>`);
  });
  return zipSync(archivos);
}

/** Lee la primera hoja de un .xlsx, o un .csv. Devuelve filas de celdas (texto o número). */
export async function leerHoja(bytes: Uint8Array): Promise<Celda[][]> {
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) return leerXlsx(bytes);
  // Excel en Windows guarda el CSV en ANSI (Windows-1252), no en UTF-8: si no es UTF-8 válido, se lee así
  let texto: string;
  try { texto = new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { texto = new TextDecoder('windows-1252').decode(bytes); }
  return leerCsv(texto);
}

function leerXlsx(bytes: Uint8Array): Celda[][] {
  let zip: Record<string, Uint8Array>;
  try { zip = unzipSync(bytes); } catch { throw new Error('No se pudo leer el archivo. Guárdelo como Excel (.xlsx) o CSV.'); }
  // algunos programas escriben las etiquetas con prefijo (<x:row>): se quita para leer igual
  const texto = (n: string) => (zip[n] ? strFromU8(zip[n]).replace(/<(\/?)[A-Za-z]\w*:(?=[A-Za-z])/g, '<$1') : null);
  // la hoja de «Inventario» o «Productos» si el libro la tiene (el Excel que exporta la app trae varias);
  // si no, la primera hoja según el libro (puede no llamarse sheet1)
  const libro = texto('xl/workbook.xml');
  const rels = texto('xl/_rels/workbook.xml.rels');
  let ruta = 'xl/worksheets/sheet1.xml';
  const hojas = [...(libro ?? '').matchAll(/<sheet\b[^>]*>/g)].map((m) => ({
    nombre: desesc(/\bname="([^"]*)"/.exec(m[0])?.[1] ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim(),
    id: /\br:id="([^"]+)"/.exec(m[0])?.[1],
  }));
  const id = (hojas.find((h) => h.nombre === 'inventario' || h.nombre === 'productos') ?? hojas[0])?.id;
  const destino = id && rels ? new RegExp(`<Relationship\\b[^>]*Id="${id}"[^>]*Target="([^"]+)"`).exec(rels)?.[1]
    ?? new RegExp(`<Relationship\\b[^>]*Target="([^"]+)"[^>]*Id="${id}"`).exec(rels)?.[1] : undefined;
  if (destino) ruta = destino.startsWith('/') ? destino.slice(1) : `xl/${destino.replace(/^\.\//, '')}`;
  const hoja = texto(ruta);
  if (!hoja) throw new Error('No se pudo leer el archivo. Guárdelo como Excel (.xlsx) o CSV.');
  const compartidos = [...(texto('xl/sharedStrings.xml') ?? '').matchAll(/<si>([\s\S]*?)<\/si>/g)]
    .map((m) => desesc([...m[1].matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((t) => t[1]).join('')));
  const filas: Celda[][] = [];
  for (const fm of hoja.matchAll(/<row\b([^>]*?)\/>|<row\b([^>]*)>([\s\S]*?)<\/row>/g)) {
    const r = Number(/\br="(\d+)"/.exec(fm[1] ?? fm[2] ?? '')?.[1] ?? filas.length + 1) - 1;
    const fila: Celda[] = [];
    for (const cm of (fm[3] ?? '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = cm[1];
      const k = indiceColumna(/\br="([A-Z]+)\d*"/.exec(attrs)?.[1] ?? columna(fila.length));
      const tipo = /\bt="([^"]+)"/.exec(attrs)?.[1];
      const cuerpo = cm[2] ?? '';
      const v = /<v>([\s\S]*?)<\/v>/.exec(cuerpo)?.[1];
      let valor: Celda = null;
      if (tipo === 's' && v !== undefined) valor = compartidos[Number(v)] ?? '';
      else if (tipo === 'inlineStr') valor = desesc([...cuerpo.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((t) => t[1]).join(''));
      else if (tipo === 'str' || tipo === 'b' || tipo === 'e') valor = v !== undefined ? desesc(v) : null;
      else if (v !== undefined) valor = Number(v);
      while (fila.length < k) fila.push('');
      fila[k] = valor ?? '';
    }
    while (filas.length < r) filas.push([]);
    filas[r] = fila;
  }
  return quitarVaciasAlFinal(filas);
}

function leerCsv(t: string): Celda[][] {
  t = t.replace(/^﻿/, '');
  const primera = t.split(/\r?\n/, 1)[0];
  const sep = (primera.match(/;/g)?.length ?? 0) > (primera.match(/,/g)?.length ?? 0) ? ';' : primera.includes('\t') && !primera.includes(',') ? '\t' : ',';
  const filas: Celda[][] = [];
  let fila: string[] = [], celda = '', comillas = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (comillas) {
      if (ch === '"' && t[i + 1] === '"') { celda += '"'; i++; } else if (ch === '"') comillas = false; else celda += ch;
    } else if (ch === '"') comillas = true;
    else if (ch === sep) { fila.push(celda); celda = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && t[i + 1] === '\n') i++;
      fila.push(celda); filas.push(fila); fila = []; celda = '';
    } else celda += ch;
  }
  if (celda !== '' || fila.length) { fila.push(celda); filas.push(fila); }
  return quitarVaciasAlFinal(filas);
}

function quitarVaciasAlFinal(filas: Celda[][]): Celda[][] {
  while (filas.length && filas[filas.length - 1].every((c) => c === '' || c === null)) filas.pop();
  return filas;
}
