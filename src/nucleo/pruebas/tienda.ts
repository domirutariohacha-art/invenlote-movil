// Arma una tienda de prueba con dueño, otro administrador y una cajera.
import type { Db } from '../db';
import { migrar } from '../esquema';
import { crearUsuario, type Usuario } from '../usuarios';
import { guardarAjuste } from '../ajustes';
import { dbEnMemoria } from './dbPrueba';

export interface TiendaPrueba { db: Db; dueno: Usuario; cajera: Usuario }

export async function tiendaPrueba(db: Db = dbEnMemoria(), tienda = 'tienda-1'): Promise<TiendaPrueba> {
  await migrar(db);
  await guardarAjuste(db, 'tienda_id', tienda);
  const dueno = await crearUsuario(db, null, { nombre: 'Dueña', usuario: 'duena', rol: 'ADMIN', pin: '1111' });
  const cajera = await crearUsuario(db, dueno, { nombre: 'Ana', usuario: 'ana', rol: 'CAJERO', pin: '3333' });
  return { db, dueno, cajera };
}
