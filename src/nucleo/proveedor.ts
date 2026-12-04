// Panel del proveedor (el dueño del sistema): cuentas y avisos para no pasarse nunca del plan gratis de Supabase.

export interface TiendaDelSistema {
  id: string;
  nombre: string;
  creado: string;
  suspendida: boolean;
  motivo: string | null;
  tope_mb: number;
  correo: string | null;
  celulares: number;
  bytes: number;
  ultimo_uso: string | null;
}

export interface ResumenSistema {
  /** Bytes que ocupa toda la base. */
  usado: number;
  limite_mb: number;
  max_tiendas: number;
  tiendas: TiendaDelSistema[];
}

export const MB = 1_048_576;

/** «12,4 MB», «850 KB». */
export function tamano(bytes: number): string {
  if (bytes < MB) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / MB).toFixed(bytes < 10 * MB ? 1 : 0).replace('.', ',')} MB`;
}

/** Porcentaje usado (0 a 100, sin decimales). */
export const porcentaje = (usado: number, limite: number) => (limite > 0 ? Math.min(100, Math.round((usado / limite) * 100)) : 0);

/** bien (< 70 %), aviso (70 % a 84 %), peligro (85 % o más). */
export function nivel(pct: number): 'bien' | 'aviso' | 'peligro' {
  return pct >= 85 ? 'peligro' : pct >= 70 ? 'aviso' : 'bien';
}

/** Días desde la última vez que la tienda usó la app (null si nunca). */
export function diasSinUso(ultimo: string | null, ahora: number): number | null {
  if (!ultimo) return null;
  const t = Date.parse(ultimo);
  return Number.isNaN(t) ? null : Math.max(0, Math.floor((ahora - t) / 86_400_000));
}

/** Los avisos para el proveedor: la base, las tiendas cerca de su tope y las que dejaron de usar la app. */
export function avisosSistema(r: ResumenSistema, ahora: number): string[] {
  const avisos: string[] = [];
  const pct = porcentaje(r.usado, r.limite_mb * MB);
  if (nivel(pct) === 'peligro') avisos.push(`La base va en ${pct} % del plan gratis (${tamano(r.usado)} de ${r.limite_mb} MB). Hay que archivar lo viejo o subir de plan.`);
  else if (nivel(pct) === 'aviso') avisos.push(`La base va en ${pct} % del plan gratis (${tamano(r.usado)} de ${r.limite_mb} MB).`);
  if (r.tiendas.length >= r.max_tiendas) avisos.push(`Ya hay ${r.tiendas.length} tiendas: es el máximo (${r.max_tiendas}). No se pueden crear más.`);
  for (const t of r.tiendas) {
    const p = porcentaje(t.bytes, t.tope_mb * MB);
    if (p >= 85) avisos.push(`${t.nombre} va en ${p} % de su tope (${tamano(t.bytes)} de ${t.tope_mb} MB).`);
    const d = diasSinUso(t.ultimo_uso, ahora);
    if (!t.suspendida && d !== null && d >= 7) avisos.push(`${t.nombre} no usa la app hace ${d} días.`);
  }
  return avisos;
}

/** Cuánto espacio les queda repartir: lo que suman los topes frente al límite (para no prometer más de lo que hay). */
export function topesRepartidos(r: ResumenSistema): { suma: number; libre: number } {
  const suma = r.tiendas.reduce((s, t) => s + t.tope_mb, 0);
  return { suma, libre: r.limite_mb - suma };
}
