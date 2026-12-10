import { useEffect, useState, type FormEvent } from 'react';
import { Barra, Boton, Campo, Mensaje, Tarjeta } from '../componentes/ui';
import { nube, nubeTienda, mensajeNube } from '../plataforma/nube';
import { unirCelular } from '../nucleo/sesion';
import type { Db } from '../nucleo/db';
import { sincronizarAhora } from './sincronizarAhora';
import { BotonGoogle } from '../componentes/BotonGoogle';
import { GoogleCancelado, entrarConGoogle, hayGoogle, tomarVueltaGoogle } from '../plataforma/google';
import { marcarConCuenta, marcarPrestado } from '../nucleo/equipo';
import { esComputador } from '../plataforma/equipo';

// lo escogido se recuerda mientras la página va a Google y vuelve
const PRESTADO = 'entrar_prestado';
const leerPrestado = () => { try { return sessionStorage.getItem(PRESTADO) === '1'; } catch { return false; } };
const anotarPrestado = (v: boolean) => { try { sessionStorage.setItem(PRESTADO, v ? '1' : '0'); } catch { /* nada */ } };

/** La administradora cambió de celular, reinstaló o entra desde un computador: entra con su cuenta y baja todo. */
export default function EntrarCuenta({ db, alVolver, alTerminar }: { db: Db; alVolver: () => void; alTerminar: () => void }) {
  const [correo, setCorreo] = useState('');
  const [clave, setClave] = useState('');
  const [error, setError] = useState('');
  const [paso, setPaso] = useState('');
  const [prestado, setPrestado] = useState(leerPrestado);

  async function entrar(e: FormEvent | null, google = false, volvio = false) {
    e?.preventDefault();
    setError('');
    try {
      setPaso('Entrando…');
      if (google) {
        // si quedó una sesión anónima (de un código), se cierra: la tienda está a nombre de su correo
        const { data } = await nube().auth.getSession();
        if (!volvio && data.session?.user.is_anonymous) await nube().auth.signOut();
        if (!volvio) anotarPrestado(prestado);
        await entrarConGoogle(nube(), 'cuenta', volvio);
      } else {
        const r = await nube().auth.signInWithPassword({ email: correo.trim(), password: clave });
        if (r.error) throw r.error;
      }
      const t = await nubeTienda.miTienda();
      if (!t) throw new Error('Esta cuenta no tiene tienda. Use «Crear mi tienda».');
      await unirCelular(db, { tiendaId: t.tienda_id, tienda: t.tienda, rol: t.rol });
      await marcarConCuenta(db);
      if (prestado || (volvio && leerPrestado())) await marcarPrestado(db);
      await sincronizarAhora(db, setPaso);
      alTerminar();
    } catch (e) {
      if (!(e instanceof GoogleCancelado)) setError(mensajeNube(e));
    } finally {
      setPaso('');
    }
  }

  // en el computador: volvió de Google, se sigue donde iba
  useEffect(() => { if (tomarVueltaGoogle('cuenta')) void entrar(null, true, true); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const casillaPrestado = esComputador() && (
    <label className="mx-4 mt-4 flex min-h-12 items-start gap-3 rounded-m bg-white px-4 py-3 text-[14px]">
      <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-azul" checked={prestado}
        onChange={(e) => { setPrestado(e.target.checked); anotarPrestado(e.target.checked); }} />
      <span><b>Es un equipo prestado.</b> Al salir, o si pasa una hora sin usarlo, se borra todo lo de la tienda de este computador.</span>
    </label>
  );

  return (
    <div className="min-h-full bg-fondo">
      <Barra titulo="Entrar a mi tienda" alVolver={alVolver} />
      {casillaPrestado}
      {hayGoogle() && (
        <div className="flex flex-col gap-2 px-4 pt-4">
          <BotonGoogle ocupado={!!paso} onClick={() => void entrar(null, true)}>Entrar con Google</BotonGoogle>
          <p className="text-center text-[13px] text-suave">— o con el correo y la contraseña de InvenLote —</p>
        </div>
      )}
      <form onSubmit={(e) => void entrar(e)} className="flex flex-col gap-4 p-4 pb-seguro">
        <Tarjeta className="flex flex-col gap-3">
          <Campo etiqueta="Correo" type="email" value={correo} onChange={(e) => setCorreo(e.target.value)} autoComplete="email" />
          <Campo etiqueta="Contraseña" type="password" value={clave} onChange={(e) => setClave(e.target.value)} autoComplete="current-password" />
        </Tarjeta>
        {error && <Mensaje tipo="error">{error}</Mensaje>}
        {paso && <Mensaje tipo="info">{paso}</Mensaje>}
        <Boton variante={hayGoogle() ? 'secundario' : 'principal'} ancho type="submit" disabled={!!paso || !correo.trim() || !clave}>Entrar y traer mi tienda</Boton>

      </form>
    </div>
  );
}
