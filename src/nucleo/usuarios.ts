import type { Db } from './db';
import { nuevoId } from './ids';
import { Permiso, PERMISOS_QUE_SE_DAN, exigir, type Rol } from './permisos';
import { hashPin, revisarFormatoPin, revisarPin } from './pin';
import { ahora } from './tiempo';
import { exigirCelularAdmin, esCelularDeTendera, tiendaId } from './ajustes';

export interface Usuario {
  id: string;
  nombre: string;
  usuario: string;
  rol: Rol;
  permisos: Permiso[];
  activo: boolean;
  pinHash: string;
  creado: string;
}

interface Fila {
  id: string; nombre: string; usuario: string; rol: Rol; permisos: string; activo: number; pin_hash: string; creado: string;
}

const deFila = (f: Fila): Usuario => ({
  id: f.id, nombre: f.nombre, usuario: f.usuario, rol: f.rol, permisos: JSON.parse(f.permisos),
  activo: f.activo === 1, pinHash: f.pin_hash, creado: f.creado,
});

export async function buscarUsuario(db: Db, id: string): Promise<Usuario> {
  const [f] = await db.consultar<Fila>('select * from usuarios where id = ? and borrado = 0', [id]);
  if (!f) throw new Error('Ese usuario no existe');
  return deFila(f);
}

export async function listarUsuarios(db: Db): Promise<Usuario[]> {
  return (await db.consultar<Fila>('select * from usuarios where borrado = 0 order by nombre')).map(deFila);
}

/** El dueño es el primer administrador que se creó. */
export async function idDueno(db: Db): Promise<string | null> {
  const [f] = await db.consultar<{ id: string }>(
    "select id from usuarios where rol = 'ADMIN' and borrado = 0 order by dueno desc, creado, id limit 1");
  return f?.id ?? null;
}

/** Quién puede tocar la cuenta de quién (igual que DomiRuta). */
export async function revisarQuienPuede(db: Db, quien: Usuario, aId: string): Promise<void> {
  if (quien.id === aId) return;
  if (quien.rol !== 'ADMIN') throw new Error('Solo un administrador puede cambiar otras cuentas');
  const dueno = await idDueno(db);
  if (aId === dueno) throw new Error('Es la cuenta del dueño: solo él la puede cambiar');
  const a = await buscarUsuario(db, aId);
  if (a.rol === 'ADMIN' && quien.id !== dueno) {
    throw new Error('Solo el dueño puede cambiar la contraseña o desactivar a otro administrador');
  }
}

export interface NuevoUsuario {
  nombre: string;
  usuario: string;
  rol: Rol;
  pin: string;
  permisos?: Permiso[];
}

/** Revisa nombre, usuario y PIN sin tocar la base. Devuelve el usuario en minúsculas. */
export function validarDatosUsuario(n: { nombre: string; usuario: string; pin: string }, queNombre = 'el nombre'): string {
  if (!n.nombre.trim()) throw new Error(`Escriba ${queNombre}`);
  const usuario = n.usuario.trim().toLowerCase();
  if (!/^[a-z0-9._-]{3,20}$/.test(usuario)) throw new Error('El usuario debe tener de 3 a 20 letras o números, sin espacios');
  revisarFormatoPin(n.pin);
  return usuario;
}

/** quien = null solo se permite si todavía no hay usuarios (el dueño al crear la tienda). */
export async function crearUsuario(db: Db, quien: Usuario | null, n: NuevoUsuario): Promise<Usuario> {
  const hay = (await db.consultar<{ c: number }>('select count(*) c from usuarios where borrado = 0'))[0].c;
  if (quien === null ? hay > 0 : false) throw new Error('No tiene permiso para manejar usuarios');
  if (quien) exigir(quien, Permiso.ADMIN_USUARIOS, 'No tiene permiso para manejar usuarios');
  await exigirCelularAdmin(db);
  if (quien === null && n.rol !== 'ADMIN') throw new Error('El primer usuario debe ser administrador');
  const usuario = validarDatosUsuario(n);
  const [rep] = await db.consultar('select 1 from usuarios where usuario = ? and borrado = 0', [usuario]);
  if (rep) throw new Error(`Ya existe el usuario «${usuario}»`);
  const t = ahora();
  const u: Usuario = {
    id: nuevoId(), nombre: n.nombre.trim(), usuario, rol: n.rol,
    permisos: limpiarPermisos(n.permisos ?? []), activo: true, pinHash: await hashPin(n.pin), creado: t,
  };
  await db.ejecutar(
    `insert into usuarios (id, tienda_id, creado, cambiado, nombre, usuario, rol, permisos, activo, pin_hash, dueno)
     values (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
    [u.id, await tiendaId(db), t, t, u.nombre, u.usuario, u.rol, JSON.stringify(u.permisos), u.pinHash, quien === null ? 1 : 0]);
  return u;
}

const limpiarPermisos = (ps: Permiso[]) => PERMISOS_QUE_SE_DAN.filter((p) => ps.includes(p));

async function cambiar(db: Db, id: string, campos: Record<string, unknown>): Promise<Usuario> {
  const ks = Object.keys(campos);
  await db.ejecutar(
    `update usuarios set ${ks.map((k) => `${k} = ?`).join(', ')}, cambiado = ?, pendiente = 1 where id = ?`,
    [...ks.map((k) => campos[k]), ahora(), id]);
  return buscarUsuario(db, id);
}

export async function cambiarPin(db: Db, quien: Usuario, id: string, pin: string): Promise<void> {
  // en el celular de la tendera solo se cambia el PIN propio de un cajero (es lo único que la nube acepta de allí)
  if ((await esCelularDeTendera(db)) && !(quien.id === id && quien.rol === 'CAJERO')) await exigirCelularAdmin(db);
  await revisarQuienPuede(db, quien, id);
  await cambiar(db, id, { pin_hash: await hashPin(pin) });
}

export async function cambiarActivo(db: Db, quien: Usuario, id: string, activo: boolean): Promise<void> {
  if (quien.id === id && !activo) throw new Error('No puede desactivar su propio usuario');
  await exigirCelularAdmin(db);
  await revisarQuienPuede(db, quien, id);
  await cambiar(db, id, { activo: activo ? 1 : 0 });
}

export async function cambiarPermisos(db: Db, quien: Usuario, id: string, permisos: Permiso[]): Promise<Usuario> {
  exigir(quien, Permiso.ADMIN_USUARIOS, 'No tiene permiso para manejar usuarios');
  await exigirCelularAdmin(db);
  await revisarQuienPuede(db, quien, id);
  return cambiar(db, id, { permisos: JSON.stringify(limpiarPermisos(permisos)) });
}

export async function entrar(db: Db, usuario: string, pin: string): Promise<Usuario> {
  const [f] = await db.consultar<Fila>(
    'select * from usuarios where usuario = ? and activo = 1 and borrado = 0', [usuario.trim().toLowerCase()]);
  if (!f || !(await revisarPin(pin, f.pin_hash))) throw new Error('Usuario o PIN incorrecto');
  return deFila(f);
}

/**
 * «¿Olvidó su PIN?»: pone un PIN nuevo sin saber el viejo. Solo se llama después de comprobar en la nube que quien lo
 * pide entró con la cuenta (Google o correo) de un administrador de esta tienda.
 * En el celular de la tendera solo se puede con un cajero: la nube no acepta allí cambios a un administrador.
 */
export async function restablecerPin(db: Db, id: string, pin: string, repetido: string): Promise<Usuario> {
  revisarFormatoPin(pin);
  if (pin !== repetido) throw new Error('Los dos PIN no son iguales');
  const u = await buscarUsuario(db, id).catch(() => null);
  if (!u || !u.activo) throw new Error('Ese usuario no está activo');
  if (u.rol !== 'CAJERO' && (await esCelularDeTendera(db))) {
    throw new Error('El PIN de un administrador se cambia en el celular de la administradora');
  }
  return cambiar(db, id, { pin_hash: await hashPin(pin) });
}
