import { useState, type FormEvent } from 'react';
import { Barra, Boton, Campo, Mensaje, Tarjeta } from '../componentes/ui';
import { nube, nubeTienda, mensajeNube } from '../plataforma/nube';
import { unirCelular } from '../nucleo/sesion';
import type { Db } from '../nucleo/db';
import { sincronizarAhora } from './sincronizarAhora';

/** La administradora cambió de celular o reinstaló: entra con su correo y baja todo. */
export default function EntrarCuenta({ db, alVolver, alTerminar }: { db: Db; alVolver: () => void; alTerminar: () => void }) {
  const [correo, setCorreo] = useState('');
  const [clave, setClave] = useState('');
  const [error, setError] = useState('');
  const [paso, setPaso] = useState('');

  async function entrar(e: FormEvent) {
    e.preventDefault();
    setError('');
    try {
      setPaso('Entrando…');
      const r = await nube().auth.signInWithPassword({ email: correo.trim(), password: clave });
      if (r.error) throw r.error;
      const t = await nubeTienda.miTienda();
      if (!t) throw new Error('Esta cuenta no tiene tienda. Use «Crear mi tienda».');
      await unirCelular(db, { tiendaId: t.tienda_id, tienda: t.tienda, rol: t.rol });
      await sincronizarAhora(db, setPaso);
      alTerminar();
    } catch (e) {
      setError(mensajeNube(e));
    } finally {
      setPaso('');
    }
  }

  return (
    <div className="min-h-full bg-fondo">
      <Barra titulo="Entrar con mi correo" alVolver={alVolver} />
      <form onSubmit={entrar} className="flex flex-col gap-4 p-4 pb-seguro">
        <Tarjeta className="flex flex-col gap-3">
          <Campo etiqueta="Correo" type="email" value={correo} onChange={(e) => setCorreo(e.target.value)} autoComplete="email" />
          <Campo etiqueta="Contraseña" type="password" value={clave} onChange={(e) => setClave(e.target.value)} autoComplete="current-password" />
        </Tarjeta>
        {error && <Mensaje tipo="error">{error}</Mensaje>}
        {paso && <Mensaje tipo="info">{paso}</Mensaje>}
        <Boton variante="principal" ancho type="submit" disabled={!!paso}>Entrar y traer mi tienda</Boton>
      </form>
    </div>
  );
}
