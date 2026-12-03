// Identificadores únicos creados en el celular: así una venta tiene el mismo id aquí y en la nube.
export function nuevoId(): string {
  return crypto.randomUUID();
}
