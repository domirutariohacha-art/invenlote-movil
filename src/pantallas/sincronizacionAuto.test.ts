import { describe, expect, it } from 'vitest';
import { CADA_BAJADA, textoEstadoNube, tocaSincronizar } from './sincronizacionAuto';

describe('sincronización automática', () => {
  it('se envía apenas hay cambios; si no, se baja cada 2 minutos', () => {
    expect(tocaSincronizar(0, null, 1000)).toBe(true); // al abrir
    expect(tocaSincronizar(3, 1000, 2000)).toBe(true); // hay algo por enviar
    expect(tocaSincronizar(0, 1000, 1000 + CADA_BAJADA - 1)).toBe(false);
    expect(tocaSincronizar(0, 1000, 1000 + CADA_BAJADA)).toBe(true);
  });
  it('lo que se ve en el menú', () => {
    const base = { ultima: null, pendientes: 0, problema: null, enCurso: false };
    expect(textoEstadoNube({ ...base, ultima: 0 }, 30_000)).toBe('Al día · hace un momento');
    expect(textoEstadoNube({ ...base, ultima: 0 }, 5 * 60_000)).toBe('Al día · hace 5 min');
    expect(textoEstadoNube({ ...base, ultima: 0, pendientes: 1 }, 0)).toBe('1 cambio sin enviar');
    expect(textoEstadoNube({ ...base, problema: 'Sin internet: se envía al volver', pendientes: 3 }, 0))
      .toBe('Sin internet: se envía al volver (3 cambios sin enviar)');
  });
});
