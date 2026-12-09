// ¿Pantalla de computador? (1024 px o más de ancho). En el computador el menú queda fijo a la izquierda,
// Vender muestra la venta a la derecha y las ventanas salen en el centro.
import { useSyncExternalStore } from 'react';

const CONSULTA = '(min-width: 1024px)';
const mq = () => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(CONSULTA) : null);
export const esEscritorio = () => mq()?.matches ?? false;
export function usarEscritorio(): boolean {
  return useSyncExternalStore((o) => {
    const m = mq();
    m?.addEventListener('change', o);
    return () => m?.removeEventListener('change', o);
  }, esEscritorio, () => false);
}
