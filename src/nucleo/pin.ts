// El PIN nunca se guarda tal cual: se guarda su resumen con PBKDF2 (como las claves de DomiRuta).
const VUELTAS = 100000;

function aHex(b: ArrayBuffer | Uint8Array): string {
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
}

async function derivar(pin: string, salHex: string, vueltas: number): Promise<string> {
  const sal = new Uint8Array(salHex.match(/../g)!.map((h) => parseInt(h, 16)));
  const llave = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: sal, iterations: vueltas }, llave, 256);
  return aHex(bits);
}

export function revisarFormatoPin(pin: string) {
  if (!/^\d{4,6}$/.test(pin)) throw new Error('El PIN debe tener 4 a 6 números');
}

export async function hashPin(pin: string, sal?: string): Promise<string> {
  revisarFormatoPin(pin);
  const s = sal ?? aHex(crypto.getRandomValues(new Uint8Array(16)));
  return `pbkdf2$${VUELTAS}$${s}$${await derivar(pin, s, VUELTAS)}`;
}

export async function revisarPin(pin: string, guardado: string): Promise<boolean> {
  const [tipo, vueltas, sal, hash] = guardado.split('$');
  if (tipo !== 'pbkdf2' || !hash) return false;
  const otro = await derivar(pin, sal, Number(vueltas));
  let dif = 0; // comparación sin cortar antes, para no dar pistas por el tiempo
  for (let i = 0; i < Math.max(otro.length, hash.length); i++) dif |= (otro.charCodeAt(i) || 0) ^ (hash.charCodeAt(i) || 0);
  return dif === 0;
}
