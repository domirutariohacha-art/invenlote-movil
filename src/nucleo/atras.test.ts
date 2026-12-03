import { describe, expect, it } from 'vitest';
import { PilaAtras } from './atras';

describe('botón y gesto de volver', () => {
  it('sin nada abierto, la app se va al fondo', () => {
    const p = new PilaAtras();
    expect(p.atras()).toBe(false);
  });

  it('cierra primero lo de más arriba: ventana, luego pantalla, luego pestaña', () => {
    const p = new PilaAtras();
    const hecho: string[] = [];
    p.poner(1, () => hecho.push('pestaña')); // se registra último (en React el padre registra después del hijo)
    p.poner(3, () => hecho.push('ventana'));
    p.poner(2, () => hecho.push('pantalla'));
    expect(p.atras()).toBe(true);
    expect(hecho).toEqual(['ventana']);
  });

  it('entre iguales gana el que se abrió de último (una ventana encima de otra)', () => {
    const p = new PilaAtras();
    const hecho: string[] = [];
    p.poner(3, () => hecho.push('cobrar'));
    p.poner(3, () => hecho.push('escoger cliente'));
    p.atras();
    expect(hecho).toEqual(['escoger cliente']);
  });

  it('al quitar uno, el siguiente toma su lugar', () => {
    const p = new PilaAtras();
    const hecho: string[] = [];
    p.poner(1, () => hecho.push('pestaña'));
    const quitar = p.poner(2, () => hecho.push('pantalla'));
    quitar();
    p.atras();
    expect(hecho).toEqual(['pestaña']);
  });
});
