// «Entrar»: la persona entra con su Google o su correo y el sistema sabe quién es:
// la dueña o una tendera (entra a su tienda), alguien de la familia (modo familia) o alguien nuevo (se le pregunta una vez).
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Barra, Boton, Campo, Mensaje, Tarjeta } from '../componentes/ui';
import { BotonGoogle } from '../componentes/BotonGoogle';
import { CasillaPrestado, anotarPrestado, leerPrestado } from '../componentes/CasillaPrestado';
import type { Db } from '../nucleo/db';
import { unirCelular } from '../nucleo/sesion';
import { marcarConCuenta, marcarPrestado } from '../nucleo/equipo';
import { nube, nubeTienda, mensajeNube } from '../plataforma/nube';
import { GoogleCancelado, entrarConGoogle, hayGoogle, tomarVueltaGoogle } from '../plataforma/google';
import { esComputador } from '../plataforma/equipo';
import { entrarSiYaEsFamilia, familiaMiSolicitud } from '../plataforma/modoFamilia';
import { sincronizarAhora } from './sincronizarAhora';
import CrearTienda from './CrearTienda';
import EntrarTendera from './EntrarTendera';
import EntrarFamilia from './EntrarFamilia';

type Paso = { cual: 'entrar' } | { cual: 'nuevo'; correo: string } | { cual: 'crear'; correo?: string }
  | { cual: 'tendera'; correo: string } | { cual: 'familia'; correo: string };

export default function Entrar({ db, conGoogle, alVolver, alTerminar }:
  { db: Db; conGoogle: boolean; alVolver: () => void; alTerminar: () => void }) {
  const [paso, setPaso] = useState<Paso>({ cual: 'entrar' });
  const [correo, setCorreo] = useState('');
  const [clave, setClave] = useState('');
  const [prestado, setPrestado] = useState(leerPrestado);
  const [ocupado, setOcupado] = useState('');
  const [error, setError] = useState('');
  const yaArranco = useRef(false);

  /** Ya entró: se busca quién es por su cuenta. */
  async function quienEs(mail: string) {
    const t = await nubeTienda.tiendaDeMiCuenta();
    if (t) {
      await unirCelular(db, { tiendaId: t.tienda_id, tienda: t.tienda, rol: t.rol });
      await marcarConCuenta(db);
      if (prestado || leerPrestado()) await marcarPrestado(db);
      await sincronizarAhora(db, setOcupado);
      return alTerminar();
    }
    if (await entrarSiYaEsFamilia(db).catch(() => false)) return alTerminar();
    const s = await familiaMiSolicitud().catch(() => null);
    if (s?.estado === 'PENDIENTE') return setPaso({ cual: 'familia', correo: mail });
    setPaso({ cual: 'nuevo', correo: mail });
  }

  async function entrar(e: FormEvent | null, google: boolean, volvio = false) {
    e?.preventDefault();
    setError('');
    try {
      setOcupado('Entrando…');
      let mail: string;
      if (google) {
        // si quedó una sesión anónima (de un código), se cierra: el acceso queda a nombre de su Google
        const { data } = await nube().auth.getSession();
        if (!volvio && data.session?.user.is_anonymous) await nube().auth.signOut();
        if (!volvio) anotarPrestado(prestado);
        mail = await entrarConGoogle(nube(), 'entrar', volvio);
      } else {
        const r = await nube().auth.signInWithPassword({ email: correo.trim(), password: clave });
        if (r.error) throw r.error;
        mail = r.data.user?.email ?? correo.trim();
      }
      await quienEs(mail);
    } catch (e) {
      if (!(e instanceof GoogleCancelado)) setError(mensajeNube(e));
    } finally {
      setOcupado('');
    }
  }

  useEffect(() => {
    if (yaArranco.current) return;
    yaArranco.current = true;
    // en el computador: volvió de Google, se sigue donde iba
    if (tomarVueltaGoogle('entrar')) return void entrar(null, true, true);
    // en el celular, «Entrar con Google» abre de una vez las cuentas del celular
    if (conGoogle && hayGoogle() && !esComputador()) void entrar(null, true);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const atras = () => setPaso({ cual: 'entrar' });
  if (paso.cual === 'crear') return <CrearTienda db={db} correo={paso.correo} alVolver={atras} alTerminar={alTerminar} />;
  if (paso.cual === 'tendera') return <EntrarTendera db={db} correoInicial={paso.correo} alVolver={atras} alTerminar={alTerminar} />;
  if (paso.cual === 'familia') return <EntrarFamilia db={db} correoInicial={paso.correo} alVolver={atras} alTerminar={alTerminar} />;

  if (paso.cual === 'nuevo') {
    const mail = paso.correo;
    return (
      <div className="min-h-full bg-fondo">
        <Barra titulo="Bienvenido" alVolver={atras} />
        <div className="flex flex-col gap-3 p-4 pb-seguro">
          <p className="text-[13px] text-suave">Entró como {mail}</p>
          <p className="font-titulo text-[18px] font-semibold">Esta cuenta todavía no tiene tienda. ¿Qué va a hacer?</p>
          <Boton variante="principal" ancho onClick={() => setPaso({ cual: 'crear', correo: mail })}>Crear mi tienda</Boton>
          <Boton variante="secundario" ancho onClick={() => setPaso({ cual: 'tendera', correo: mail })}>Trabajo en una tienda (me dieron un código)</Boton>
          <Boton variante="secundario" ancho onClick={() => setPaso({ cual: 'familia', correo: mail })}>Soy de la familia de la dueña</Boton>
          <p className="text-[13px] text-suave">Si ya tenía tienda con otra cuenta, vuelva y entre con esa.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-full bg-fondo">
      <Barra titulo="Entrar" alVolver={alVolver} />
      <div className="flex flex-col gap-4 p-4 pb-seguro">
        <CasillaPrestado valor={prestado} cambiar={setPrestado} />
        {hayGoogle() && (
          <>
            <BotonGoogle ocupado={!!ocupado} onClick={() => void entrar(null, true)}>Entrar con Google</BotonGoogle>
            <p className="text-center text-[13px] text-suave">— o con su correo y contraseña de InvenLote —</p>
          </>
        )}
        <form onSubmit={(e) => void entrar(e, false)} className="flex flex-col gap-4">
          <Tarjeta className="flex flex-col gap-3">
            <Campo etiqueta="Correo" type="email" value={correo} onChange={(e) => setCorreo(e.target.value)} autoComplete="email" />
            <Campo etiqueta="Contraseña" type="password" value={clave} onChange={(e) => setClave(e.target.value)} autoComplete="current-password" />
          </Tarjeta>
          <Boton variante={hayGoogle() ? 'secundario' : 'principal'} ancho type="submit" disabled={!!ocupado || !correo.trim() || !clave}>Entrar</Boton>
        </form>
        {ocupado && <Mensaje tipo="info">{ocupado}</Mensaje>}
        {error && <Mensaje tipo="error">{error}</Mensaje>}
        <Boton variante="texto" ancho onClick={() => setPaso({ cual: 'crear' })}>¿No tiene cuenta? Crear una tienda nueva</Boton>
      </div>
    </div>
  );
}
