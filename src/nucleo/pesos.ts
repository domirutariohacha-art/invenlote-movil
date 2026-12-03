// Plata en pesos colombianos, siempre en enteros (sin centavos).

export function pesos(n: number): string {
  const s = Math.abs(Math.round(n)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return (n < 0 ? '-$ ' : '$ ') + s;
}

/** Lee "$ 12.500", "12.500" o "12500". Lo que no sea número se ignora. */
export function leerPesos(s: string): number {
  const d = s.replace(/\D/g, '');
  return d === '' ? 0 : parseInt(d, 10);
}
