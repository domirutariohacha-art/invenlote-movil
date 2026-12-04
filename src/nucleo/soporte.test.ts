import { describe, expect, it } from 'vitest';
import { datosCelular, filas, fotoBorrada, juntar, modeloDe, quedaFoto, sinLeer, textoDatos, ultimoCreado, type MensajeSoporte } from './soporte';

const m = (o: Partial<MensajeSoporte>): MensajeSoporte => ({ id: 'x', de_proveedor: false, autor: 'Nelly', texto: 'hola', foto: null, foto_vence: null,
  tenia_foto: false, creado: '2026-12-04T10:00:00-05:00', leido: null, ...o });

describe('soporte', () => {
  it('junta lo nuevo sin repetir y en orden; el que se estaba enviando se reemplaza', () => {
    const a = [m({ id: '1', creado: '2026-12-04T10:00:00-05:00' }), m({ id: 'tmp', enviando: true, creado: '2026-12-04T10:05:00-05:00' })];
    const r = juntar(a, [m({ id: '2', creado: '2026-12-04T10:05:00-05:00' }), m({ id: '1', creado: '2026-12-04T10:00:00-05:00', leido: 'x' })]);
    expect(r.map((x) => x.id)).toEqual(['1', '2']);
    expect(r[0].leido).toBe('x');
    expect(ultimoCreado(r)).toBe('2026-12-04T10:05:00-05:00');
  });

  it('separadores de día y grupos como en WhatsApp', () => {
    const l = [
      m({ id: '1', creado: '2026-12-03T10:00:00-05:00' }),
      m({ id: '2', creado: '2026-12-04T09:00:00-05:00' }),
      m({ id: '3', creado: '2026-12-04T09:01:00-05:00' }),
      m({ id: '4', creado: '2026-12-04T09:02:00-05:00', de_proveedor: true, autor: 'Soporte InvenLote' }),
      m({ id: '5', creado: '2026-12-04T09:03:00-05:00', autor: 'Ana' }),
    ];
    const f = filas(l, '2026-12-04');
    expect(f.map((x) => x.dia)).toEqual(['Ayer', 'Hoy', null, null, null]);
    expect(f.map((x) => x.primero)).toEqual([true, true, false, true, true]); // otra persona de la tienda también empieza grupo
    expect(f[1].hora).toBe('9:00 a. m.');
  });

  it('la foto: cuánto le queda y cuándo ya se borró', () => {
    const ahora = Date.parse('2026-12-04T15:00:00Z');
    expect(quedaFoto(m({ foto: 'data:', foto_vence: '2026-12-04T20:30:00Z', tenia_foto: true }), ahora)).toBe('se borra en 5 h');
    expect(quedaFoto(m({ foto: 'data:', foto_vence: '2026-12-04T15:20:00Z', tenia_foto: true }), ahora)).toBe('se borra en 20 min');
    expect(fotoBorrada(m({ foto: null, tenia_foto: true }), ahora)).toBe(true);
    expect(fotoBorrada(m({ foto: 'data:', foto_vence: '2026-12-04T14:00:00Z', tenia_foto: true }), ahora)).toBe(true);
    expect(fotoBorrada(m({}), ahora)).toBe(false);
  });

  it('cuántos sin leer de cada lado', () => {
    const l = [m({ de_proveedor: true }), m({ de_proveedor: true, leido: 'x' }), m({})];
    expect(sinLeer(l, false)).toBe(1);
    expect(sinLeer(l, true)).toBe(1);
  });

  it('los datos del celular, en palabras', () => {
    const d = datosCelular({ version: '25', modelo: 'M2101K6G', usuario: 'Nelly', rol: 'CAJERO', rolCelular: 'CAJERO', pendientes: 3, ultimoProblema: 'No hay internet' });
    expect(textoDatos(d)).toEqual(['Versión 1.25', 'Celular: M2101K6G', 'Escribió: Nelly (cajera)', 'Celular de la tienda', '3 cambios sin enviar a la nube', 'Último problema: No hay internet']);
    expect(modeloDe('Mozilla/5.0 (Linux; Android 13; M2101K6G Build/TKQ1.221013.002; wv) AppleWebKit/537.36')).toBe('M2101K6G');
    expect(modeloDe('Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36')).toBeNull();
  });
});
