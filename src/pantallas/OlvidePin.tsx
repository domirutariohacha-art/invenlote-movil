// «¿Olvidó su PIN?»: quien entra con la cuenta de un administrador de la tienda (Google o correo) pone un PIN nuevo.
import { useEffect, useState } from 'react';
import { Boton, Campo, Mensaje, Tarjeta, TituloSeccion } from '../componentes/ui';
import { BotonGoogle } from '../componentes/BotonGoogle';
import { restablecerPin, type Usuario } from '../nucleo/usuarios';
import type { Db } from '../nucleo/db';
import { textoError } from './contexto';
import { GoogleCancelado, hayGoogle } from '../plataforma/google';
import { anotarUsuarioOlvide, verificarConCorreo, verificarConGoogle } from '../plataforma/verificarAdmin';

export default function OlvidePin({ db, tiendaId, usuario, esCelularAdmin, volvio, alCancelar, alListo }: {
  db: Db; tiendaId: string; usuario: Usuario; esCelularAdmin: boolean; volvio: boolean;
  alCancelar: () => void; alListo: (u: Usuario) => void;
}) {
  const [cuenta, setCuenta] = useState<string | null>(null);
  const [conCorreo, setConCorreo] = useState(false);
  const [correo, setCorreo] = useState('');
  const [clave, setClave] = useState('');
  const [pin, setPin] = useState('');
  const [repetido, setRepetido] = useState('');
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(volvio);
  const soloEnElDeLaAdmin = usuario.rol !== 'CAJERO' && !esCelularAdmin;

  // en el computador: regresó de Google, se termina de comprobar
  useEffect(() => {
    if (!volvio) return;
    verificarConGoogle(tiendaId, true).then(setCuenta).catch((e) => setError(textoError(e))).finally(() => setOcupado(false));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function conGoogle() {
    setError(''); setOcupado(true);
    anotarUsuarioOlvide(usuario.id); // en el computador la página se va a Google y vuelve aquí
    try { setCuenta(await verificarConGoogle(tiendaId)); }
    catch (e) { if (!(e instanceof GoogleCancelado)) setError(textoError(e)); }
    finally { setOcupado(false); }
  }
  async function conLaClave() {
    setError(''); setOcupado(true);
    try { setCuenta(await verificarConCorreo(tiendaId, correo, clave)); setClave(''); }
    catch (e) { setError(textoError(e)); }
    finally { setOcupado(false); }
  }
  async function guardar() {
    setError(''); setOcupado(true);
    try { alListo(await restablecerPin(db, usuario.id, pin, repetido)); }
    catch (e) { setError(textoError(e)); setOcupado(false); }
  }

  return (
    <Tarjeta className="flex flex-col gap-3">
      <TituloSeccion>Poner un PIN nuevo</TituloSeccion>
      <p className="text-[15px]"><b>{usuario.nombre}</b></p>
      {soloEnElDeLaAdmin ? (
        <Mensaje tipo="info">El PIN de un administrador se cambia en el celular o computador de la administradora. Allí toque «¿Olvidó su PIN?».</Mensaje>
      ) : !cuenta ? (
        <>
          <p className="text-[14px] text-suave">Para comprobar que es de la tienda, entre con la cuenta de Google (o el correo) de un administrador. Si es la tendera, puede hacerlo la administradora con su cuenta.</p>
          {hayGoogle() && <BotonGoogle onClick={() => void conGoogle()} ocupado={ocupado}>{ocupado ? 'Comprobando…' : 'Comprobar con Google'}</BotonGoogle>}
          {!conCorreo ? (
            <Boton variante="texto" onClick={() => setConCorreo(true)}>Con correo y contraseña</Boton>
          ) : (
            <>
              <Campo etiqueta="Correo" type="email" autoComplete="username" value={correo} onChange={(e) => { setError(''); setCorreo(e.target.value); }} />
              <Campo etiqueta="Contraseña" type="password" autoComplete="current-password" value={clave} onChange={(e) => { setError(''); setClave(e.target.value); }} />
              <Boton variante="secundario" ancho disabled={ocupado || !correo.trim() || !clave} onClick={() => void conLaClave()}>{ocupado ? 'Comprobando…' : 'Comprobar'}</Boton>
            </>
          )}
        </>
      ) : (
        <>
          <Mensaje tipo="bien">Comprobado con {cuenta}. Escriba el PIN nuevo.</Mensaje>
          <Campo etiqueta="PIN nuevo (4 a 6 números)" type="password" inputMode="numeric" autoComplete="new-password" maxLength={6}
            value={pin} onChange={(e) => { setError(''); setPin(e.target.value.replace(/\D/g, '')); }} />
          <Campo etiqueta="Repita el PIN nuevo" type="password" inputMode="numeric" autoComplete="new-password" maxLength={6}
            value={repetido} onChange={(e) => { setError(''); setRepetido(e.target.value.replace(/\D/g, '')); }} />
          <Boton variante="principal" ancho disabled={ocupado || pin.length < 4} onClick={() => void guardar()}>Guardar y entrar</Boton>
        </>
      )}
      {error && <Mensaje tipo="error">{error}</Mensaje>}
      <Boton variante="texto" onClick={alCancelar}>Volver</Boton>
    </Tarjeta>
  );
}
