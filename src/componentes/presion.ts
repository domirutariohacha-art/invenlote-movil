// Un toque hace una cosa y mantener presionado (medio segundo) hace otra, como en las apps del celular.
import { useRef } from 'react';

export function usarPresion(alTocar: () => void, alMantener: () => void, ms = 500) {
  const reloj = useRef<number | undefined>(undefined);
  const largo = useRef(false);
  const inicio = useRef<{ x: number; y: number } | null>(null);
  const cancelar = () => { window.clearTimeout(reloj.current); reloj.current = undefined; };
  return {
    onPointerDown: (e: React.PointerEvent) => {
      largo.current = false;
      inicio.current = { x: e.clientX, y: e.clientY };
      cancelar();
      reloj.current = window.setTimeout(() => {
        largo.current = true;
        try { navigator.vibrate?.(30); } catch { /* sin vibración */ }
        alMantener();
      }, ms);
    },
    onPointerMove: (e: React.PointerEvent) => {
      // si el dedo se mueve es para desplazar la lista, no para mantener
      if (inicio.current && Math.hypot(e.clientX - inicio.current.x, e.clientY - inicio.current.y) > 10) cancelar();
    },
    onPointerUp: cancelar,
    onPointerLeave: cancelar,
    onPointerCancel: cancelar,
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(), // que Android no abra su menú al mantener
    onClick: () => { if (!largo.current) alTocar(); largo.current = false; },
  };
}
