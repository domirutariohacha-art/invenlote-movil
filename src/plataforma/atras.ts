// Botón y gesto de volver de Android (incluido el gesto predictivo de Android 13+).
// El plugin App usa OnBackPressedDispatcher; aquí se decide qué cierra cada "volver".
import { useEffect, useRef } from 'react';
import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { PilaAtras } from '../nucleo/atras';

export const pilaAtras = new PilaAtras();

export const PRIORIDAD = { pestana: 1, pantalla: 2, ventana: 3 } as const;

/** Mientras el componente esté en pantalla (y activo), "volver" llama a f. */
export function usarAtras(prioridad: number, f: () => void, activo = true): void {
  const ultima = useRef(f);
  ultima.current = f;
  useEffect(() => {
    if (!activo) return;
    // se registra una sola vez (si se volviera a registrar en cada pintada, cambiaría el orden)
    return pilaAtras.poner(prioridad, () => ultima.current());
  }, [prioridad, activo]);
}

/** Se llama una vez al arrancar la app. */
export function escucharAtras(): void {
  if (Capacitor.isNativePlatform()) {
    void App.addListener('backButton', () => {
      // en la pantalla de inicio de la app, volver la manda al fondo sin perder la venta que esté a medias
      if (!pilaAtras.atras()) void App.minimizeApp();
    });
  } else {
    // en el navegador, Escape hace de "volver" (sirve para probar)
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') pilaAtras.atras();
    });
  }
}
