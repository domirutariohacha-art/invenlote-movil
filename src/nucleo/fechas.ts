// Cuentas con días ('AAAA-MM-DD'), sin horas, para vencimientos.
export function sumarDias(diaIso: string, n: number): string {
  const [a, m, d] = diaIso.split('-').map(Number);
  return new Date(Date.UTC(a, m - 1, d + n)).toISOString().slice(0, 10);
}

export function diasEntre(desde: string, hasta: string): number {
  return Math.round((Date.parse(hasta) - Date.parse(desde)) / 86400000);
}

/** El día del mes, sin pasarse del último (el 31 en febrero es el 28 o 29). */
export function diaEnMes(mes: string, dia: number): string {
  const [a, m] = mes.split('-').map(Number);
  const ultimo = new Date(Date.UTC(a, m, 0)).getUTCDate();
  return `${mes}-${String(Math.min(dia, ultimo)).padStart(2, '0')}`;
}

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
/** «diciembre 2026». */
export const nombreMes = (mes: string) => `${MESES[Number(mes.slice(5, 7)) - 1]} ${mes.slice(0, 4)}`;

export function mesSiguiente(mes: string, n = 1): string {
  const [a, m] = mes.split('-').map(Number);
  const d = new Date(Date.UTC(a, m - 1 + n, 1));
  return d.toISOString().slice(0, 7);
}

const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
/** La hora de Colombia de una fecha guardada (sirve con «-05:00» o con «Z»). */
function enColombia(iso: string): Date {
  return new Date(Date.parse(iso) - 5 * 3600_000); // se leen los campos UTC
}
/** «Hoy», «Ayer», «3 dic» o «3 dic 2025» (el año solo si no es el de `hoy`). */
export function diaCorto(iso: string, hoy: string): string {
  const d = iso.length === 10 ? new Date(`${iso}T00:00:00Z`) : enColombia(iso);
  const dia = d.toISOString().slice(0, 10);
  if (dia === hoy) return 'Hoy';
  if (dia === sumarDias(hoy, -1)) return 'Ayer';
  const t = `${d.getUTCDate()} ${MESES_CORTOS[d.getUTCMonth()]}`;
  return dia.slice(0, 4) === hoy.slice(0, 4) ? t : `${t} ${dia.slice(0, 4)}`;
}
/** «4:20 p. m.». */
export function horaCorta(iso: string): string {
  const d = enColombia(iso);
  const h = d.getUTCHours();
  return `${h % 12 || 12}:${String(d.getUTCMinutes()).padStart(2, '0')} ${h >= 12 ? 'p. m.' : 'a. m.'}`;
}
/** «Hoy · 4:20 p. m.», «3 dic · 9:05 a. m.», «3 dic 2025 · 9:05 a. m.». */
export const fechaConHora = (iso: string, hoy: string) => `${diaCorto(iso, hoy)} · ${horaCorta(iso)}`;
