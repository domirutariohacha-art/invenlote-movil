// Fechas en hora de Colombia (UTC-5, sin horario de verano), escritas como ISO: 2026-12-03T16:20:00.000-05:00
export function ahora(d = new Date()): string {
  const col = new Date(d.getTime() - 5 * 3600_000);
  return col.toISOString().replace('Z', '-05:00');
}

/** "2026-12-03" del día en Colombia. */
export function dia(iso: string): string {
  return iso.slice(0, 10);
}
