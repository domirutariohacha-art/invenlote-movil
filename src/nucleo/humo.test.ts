import { describe, expect, it } from 'vitest';
import { config } from '../config';

describe('humo', () => {
  it('la app apunta al proyecto tienda-pos con la clave pública', () => {
    expect(config.SUPABASE_URL).toBe('https://zrrvbujfgwkmnexwfgxh.supabase.co');
    expect(config.SUPABASE_KEY.startsWith('sb_publishable_')).toBe(true);
  });
});
