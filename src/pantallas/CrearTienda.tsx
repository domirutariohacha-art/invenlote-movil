import { useState, type FormEvent } from 'react';
import { Barra, Boton, Campo, Mensaje, Tarjeta, TituloSeccion } from '../componentes/ui';
import { nube, nubeTienda, mensajeNube } from '../plataforma/nube';
import { crearTiendaLocal, validarDueno } from '../nucleo/sesion';
import type { Db } from '../nucleo/db';
import { sincronizarAhora } from './sincronizarAhora';
import { BotonGoogle } from '../componentes/BotonGoogle';
import { marcarConCuenta } from '../nucleo/equipo';
import { GoogleCancelado, entrarConGoogle, hayGoogleAlCrear as hayGoogle } from '../plataforma/google';

/** La administradora crea su cuenta en la nube, la tienda y su usuario con PIN. */
/** `correo`: ya entró con su cuenta (Google o correo) en «Entrar»: no se le vuelve a pedir. */
export default function CrearTienda({ db, alVolver, alTerminar, correo }: { db: Db; alVolver: () => void; alTerminar: () => void; correo?: string }) {
  const [d, setD] = useState({ tienda: '', nombre: '', usuario: '', pin: '', correo: '', clave: '' });
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const [ocupado, setOcupado] = useState(false);
  // con Google (recomendado en el celular) o con correo y contraseña
  const [conGoogle, setConGoogle] = useState(hayGoogle() || !!correo);
  const poner = (k: keyof typeof d) => (e: { target: { value: string } }) => setD({ ...d, [k]: e.target.value });

  async function crear(e: FormEvent) {
    e.preventDefault();
    setError('');
    setAviso('');
    try {
      if (!d.tienda.trim()) throw new Error('Escriba el nombre de la tienda');
      validarDueno({ nombre: d.nombre, usuario: d.usuario, pin: d.pin }); // antes de ir a la nube
      if (!conGoogle && d.clave.length < 8) throw new Error('La contraseña debe tener mínimo 8 caracteres');
      setOcupado(true);
      let { data } = await nube().auth.getSession();
      // si antes intentó con un código, quedó una sesión anónima: la tienda debe quedar a nombre de su correo
      if (data.session?.user.is_anonymous) {
        await nube().auth.signOut();
        data = (await nube().auth.getSession()).data;
      }
      if (!data.session && conGoogle) {
        await entrarConGoogle(nube()); // la cuenta queda a nombre de su correo de Google, sin contraseña nueva
      } else if (!data.session) {
        const r = await nube().auth.signUp({ email: d.correo.trim(), password: d.clave });
        if (r.error) {
          // si ya existe la cuenta, se intenta entrar con ella
          const s = await nube().auth.signInWithPassword({ email: d.correo.trim(), password: d.clave });
          if (s.error) throw r.error;
        } else if (!r.data.session) {
          setAviso('Le llegó un correo para confirmar la cuenta. Ábralo, confirme y vuelva a oprimir «Crear mi tienda».');
          return;
        }
      }
      // si la tienda ya se creó (se perdió la respuesta o falló después), se sigue con esa
      const yaTiene = await nubeTienda.miTienda();
      if (yaTiene && yaTiene.rol !== 'ADMIN') throw new Error('Esta cuenta está vinculada como tendera');
      const tiendaId = yaTiene?.tienda_id ?? (await nubeTienda.crearTienda(d.tienda.trim()));
      await crearTiendaLocal(db, { tiendaId, tienda: d.tienda.trim() }, { nombre: d.nombre, usuario: d.usuario, pin: d.pin });
      await marcarConCuenta(db);
      await sincronizarAhora(db);
      alTerminar();
    } catch (e) {
      if (!(e instanceof GoogleCancelado)) setError(mensajeNube(e));
    } finally {
      setOcupado(false);
    }
  }

  return (
    <div className="min-h-full bg-fondo">
      <Barra titulo="Crear mi tienda" alVolver={alVolver} />
      <form onSubmit={crear} className="flex flex-col gap-4 p-4 pb-seguro">
        <Tarjeta className="flex flex-col gap-3">
          <TituloSeccion>La tienda</TituloSeccion>
          <Campo etiqueta="Nombre de la tienda" value={d.tienda} onChange={poner('tienda')} autoComplete="organization" />
        </Tarjeta>
        <Tarjeta className="flex flex-col gap-3">
          <TituloSeccion>Usted en la caja</TituloSeccion>
          <Campo etiqueta="Su nombre" value={d.nombre} onChange={poner('nombre')} autoComplete="name" />
          <Campo etiqueta="Usuario" value={d.usuario} onChange={poner('usuario')} autoCapitalize="none"
            nota="Con este nombre entra a la caja. Sin espacios." />
          <Campo etiqueta="PIN" value={d.pin} onChange={poner('pin')} type="password" inputMode="numeric" maxLength={6}
            nota="De 4 a 6 números. Lo usa cada vez que entra." />
        </Tarjeta>
        {correo ? <p className="text-center text-[13px] text-suave">La tienda queda a nombre de {correo}</p> : (
        <Tarjeta className="flex flex-col gap-3">
          <TituloSeccion>Cuenta en la nube</TituloSeccion>
          {hayGoogle() && (
            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Cómo entra a la nube">
              {([[true, 'Con Google'], [false, 'Con correo']] as const).map(([k, t]) => (
                <button key={t} type="button" role="radio" aria-checked={conGoogle === k} onClick={() => setConGoogle(k)}
                  className={`min-h-11 rounded-m border-2 text-[14px] font-semibold ${conGoogle === k ? 'border-azul text-azul' : 'border-linea bg-white text-suave'}`}>{t}</button>
              ))}
            </div>
          )}
          {conGoogle ? (
            <p className="text-[14px] text-suave">Al tocar «Crear mi tienda», Android le muestra sus cuentas de Google: escoge la suya y listo. No necesita otra contraseña, y si cambia de celular entra igual con Google.</p>
          ) : (
            <>
              <Campo etiqueta="Correo" value={d.correo} onChange={poner('correo')} type="email" autoComplete="email" />
              <Campo etiqueta="Contraseña" value={d.clave} onChange={poner('clave')} type="password" autoComplete="new-password"
                nota="Mínimo 8 caracteres. Con el correo y esta contraseña recupera la tienda si cambia de celular." />
            </>
          )}
        </Tarjeta>
        )}
        {error && <Mensaje tipo="error">{error}</Mensaje>}
        {aviso && <Mensaje tipo="aviso">{aviso}</Mensaje>}
        {correo
          ? <Boton variante="principal" ancho type="submit" disabled={ocupado}>{ocupado ? 'Creando…' : 'Crear mi tienda'}</Boton>
          : conGoogle
          ? <BotonGoogle tipo="submit" ocupado={ocupado}>{ocupado ? 'Creando…' : 'Crear mi tienda con Google'}</BotonGoogle>
          : <Boton variante="principal" ancho type="submit" disabled={ocupado}>{ocupado ? 'Creando…' : 'Crear mi tienda'}</Boton>}
      </form>
    </div>
  );
}
