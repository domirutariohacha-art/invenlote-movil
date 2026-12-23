import { useEffect, useState } from 'react';
import { Boton, Campo, Logo, Mensaje, Tarjeta, Teclado } from '../componentes/ui';
import { crearUsuario, entrar, listarUsuarios, type Usuario } from '../nucleo/usuarios';
import type { Db } from '../nucleo/db';
import { textoError } from './contexto';
import { PRIORIDAD, usarAtras } from '../plataforma/atras';
import { cambiarHuella, huellaPermitida, usaHuella, yaSePreguntoHuella } from '../nucleo/sesion';
import { hayHuella, pedirHuella } from '../plataforma/huella';
import OlvidePin from './OlvidePin';
import { PANTALLA_OLVIDE, anotarUsuarioOlvide, usuarioOlvide } from '../plataforma/verificarAdmin';
import { tomarVueltaGoogle, vueltaPendiente } from '../plataforma/google';

/** Cada persona escoge su nombre y escribe su PIN (sirve sin internet). */
export default function EntrarPin({ db, tienda, tiendaId, esCelularAdmin, alEntrar: entrarYa, alActualizar }:
  { db: Db; tienda: string; tiendaId: string; esCelularAdmin: boolean; alEntrar: (u: Usuario) => void; alActualizar: () => Promise<void> }) {
  const [celularConHuella, setCelularConHuella] = useState(false);
  const [conHuella, setConHuella] = useState<Set<string>>(new Set());
  const [preguntar, setPreguntar] = useState<Usuario | null>(null);
  useEffect(() => { hayHuella().then(setCelularConHuella); }, []);

  /** Entró con su PIN: la primera vez se le ofrece la huella para las próximas. */
  async function alEntrar(u: Usuario) {
    if (celularConHuella && huellaPermitida(u, esCelularAdmin ? 'ADMIN' : 'CAJERO') && !(await yaSePreguntoHuella(db, u.id))) return setPreguntar(u);
    entrarYa(u);
  }
  async function conLaHuella(u: Usuario) {
    setError('');
    if (await pedirHuella(u.nombre)) entrarYa(u);
    else setError('No se reconoció. Intente otra vez o escriba su PIN.');
  }
  async function escoger(u: Usuario) {
    setQuien(u);
    setPin('');
    setError('');
    if (conHuella.has(u.id)) void conLaHuella(u); // la huella sale sola; el PIN sigue sirviendo
  }
  const [usuarios, setUsuarios] = useState<Usuario[]>([]);
  const [quien, setQuien] = useState<Usuario | null>(null);
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [cargando, setCargando] = useState(false);
  // «¿Olvidó su PIN?»: abierto para esta persona; `volvio` = la página regresó de Google (computador)
  const [olvide, setOlvide] = useState<{ volvio: boolean } | null>(null);
  usarAtras(PRIORIDAD.pantalla, () => { setQuien(null); setPin(''); setError(''); }, !!quien);

  const leer = () => listarUsuarios(db).then(async (l) => {
    const activos = l.filter((u) => u.activo);
    setUsuarios(activos);
    const con = new Set<string>();
    for (const u of activos) if (huellaPermitida(u, esCelularAdmin ? 'ADMIN' : 'CAJERO') && await usaHuella(db, u)) con.add(u.id);
    setConHuella(con);
  });
  /** Sin usuarios en el celular: 'trayendo' de la nube, 'sinNube' (no se pudo) o 'vacia' (la nube confirmó que la tienda no tiene). */
  const [estadoVacio, setEstadoVacio] = useState<'trayendo' | 'sinNube' | 'vacia' | null>(null);
  async function traerUsuarios() {
    setEstadoVacio('trayendo');
    try {
      await alActualizar();
      const n = (await listarUsuarios(db)).filter((u) => u.activo).length;
      await leer();
      setEstadoVacio(n ? null : 'vacia');
    } catch { setEstadoVacio('sinNube'); }
  }
  // un celular recién unido llega sin usuarios: se traen solos, así nadie crea otro usuario por error
  useEffect(() => { void leer().then(async () => { if (!(await listarUsuarios(db)).some((u) => u.activo)) void traerUsuarios(); }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const id = usuarioOlvide();
    if (vueltaPendiente() !== PANTALLA_OLVIDE || !id) return;
    void listarUsuarios(db).then((l) => {
      const u = l.find((x) => x.id === id && x.activo);
      const volvio = tomarVueltaGoogle(PANTALLA_OLVIDE);
      if (u) { setQuien(u); setOlvide({ volvio }); } else anotarUsuarioOlvide(null);
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function tocar(t: string) {
    setError('');
    const nuevo = t === '⌫' ? pin.slice(0, -1) : (pin + t).slice(0, 6);
    setPin(nuevo);
    if (quien && nuevo.length >= 4) {
      try {
        alEntrar(await entrar(db, quien.usuario, nuevo));
      } catch (e) {
        if (nuevo.length === 6) {
          setError(textoError(e));
          setPin('');
        }
      }
    }
  }

  async function actualizar() {
    setCargando(true);
    setError('');
    try {
      await alActualizar();
      await leer();
    } catch (e) {
      setError(textoError(e));
    } finally {
      setCargando(false);
    }
  }

  if (quien && olvide) {
    return (
      <main className="flex min-h-full flex-col gap-4 bg-fondo p-4 pt-6 pb-seguro">
        <div className="flex flex-col items-center gap-1"><Logo tam={36} /><p className="text-[14px] text-suave">{tienda}</p></div>
        <OlvidePin db={db} tiendaId={tiendaId} usuario={quien} esCelularAdmin={esCelularAdmin} volvio={olvide.volvio}
          alCancelar={() => { anotarUsuarioOlvide(null); setOlvide(null); setPin(''); setError(''); }}
          alListo={async (u) => { anotarUsuarioOlvide(null); setOlvide(null); try { await alActualizar(); } catch { /* se envía en la próxima sincronización */ } void alEntrar(u); }} />
      </main>
    );
  }

  if (preguntar) {
    const responder = async (si: boolean) => {
      if (si && !(await pedirHuella(preguntar.nombre))) return setError('No se pudo comprobar la huella. Puede activarla después desde el menú.');
      await cambiarHuella(db, preguntar, si);
      entrarYa(preguntar);
    };
    return (
      <main className="flex min-h-full flex-col items-center justify-center gap-4 bg-fondo p-6 text-center pb-seguro">
        <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="#005198" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
          <path d="M12 11v3a8 8 0 0 1-1.5 4.6M8.5 7.7A5 5 0 0 1 17 11v2c0 1.7-.3 3.3-.9 4.8M7 11a5 5 0 0 1 .3-1.6M7 14c0 2-.6 3.8-1.6 5.3M15 13.5c0 2.4-.6 4.6-1.7 6.5M4.6 15A9 9 0 0 1 4 11a8 8 0 0 1 13-6.2M20 11v1" />
        </svg>
        <h2 className="font-titulo text-[20px] font-semibold">¿Entrar con huella la próxima vez?</h2>
        <p className="text-[15px] text-suave">{preguntar.nombre}, en vez de escribir el PIN puede poner el dedo (o usar el bloqueo de su celular). El PIN sigue sirviendo.</p>
        {error && <Mensaje tipo="error">{error}</Mensaje>}
        <Boton variante="principal" ancho onClick={() => void responder(true)}>Sí, usar huella</Boton>
        <Boton variante="texto" ancho onClick={() => void responder(false)}>Ahora no</Boton>
      </main>
    );
  }

  return (
    <main className="flex min-h-full flex-col gap-4 bg-fondo p-4 pt-6 pb-seguro">
      <div className="flex flex-col items-center gap-1">
        <Logo tam={36} />
        <p className="text-[14px] text-suave">{tienda}</p>
      </div>
      {!quien ? (
        <>
          <h2 className="font-titulo text-[18px] font-semibold">¿Quién va a usar la caja?</h2>
          <ul className="flex flex-col gap-2">
            {usuarios.map((u) => (
              <li key={u.id}>
                <button onClick={() => void escoger(u)}
                  className="flex min-h-14 w-full items-center justify-between rounded-m bg-white px-4 text-left shadow-[0_2px_8px_rgba(0,0,0,.08)]">
                  <span className="font-semibold">{u.nombre}{celularConHuella && conHuella.has(u.id) && <span className="ml-2 text-[13px] font-normal text-azul">· huella</span>}</span>
                  <span className="text-[13px] text-suave">{u.rol === 'ADMIN' ? 'Administrador' : 'Cajero'}</span>
                </button>
              </li>
            ))}
          </ul>
          {usuarios.length === 0 && estadoVacio === 'trayendo' && <Mensaje tipo="info">Trayendo los usuarios de la tienda desde la nube…</Mensaje>}
          {usuarios.length === 0 && estadoVacio === 'sinNube' && (
            <Mensaje tipo="error">No se pudieron traer los usuarios. Conéctese a internet y toque «Traer mis usuarios». Su usuario y su PIN son los mismos de siempre: no cree otro.</Mensaje>
          )}
          {usuarios.length === 0 && estadoVacio === 'vacia' && !esCelularAdmin && (
            <Mensaje tipo="info">Esta tienda todavía no tiene usuarios. La administradora debe crearle uno; después toque «Traer mis usuarios».</Mensaje>
          )}
          {usuarios.length === 0 && estadoVacio === 'vacia' && esCelularAdmin && <CrearDueno db={db} alCrear={leer} />}
          {error && <Mensaje tipo="error">{error}</Mensaje>}
          <Boton variante={usuarios.length === 0 && estadoVacio === 'sinNube' ? 'secundario' : 'texto'} onClick={usuarios.length === 0 ? traerUsuarios : actualizar}
            disabled={cargando || estadoVacio === 'trayendo'}>{cargando || estadoVacio === 'trayendo' ? 'Trayendo…' : usuarios.length === 0 ? 'Traer mis usuarios' : 'Actualizar usuarios'}</Boton>
        </>
      ) : (
        <>
          <div className="text-center">
            <p className="font-titulo text-[18px] font-semibold">{quien.nombre}</p>
            <p className="text-[14px] text-suave">Escriba su PIN</p>
            <div className="my-3 flex justify-center gap-3" aria-label={`${pin.length} números escritos`}>
              {Array.from({ length: 6 }, (_, i) => (
                <span key={i} className={`h-3.5 w-3.5 rounded-full ${i < pin.length ? 'bg-azul' : 'border-2 border-borde'}`} />
              ))}
            </div>
            {error && <Mensaje tipo="error">{error}</Mensaje>}
          </div>
          <Teclado alTocar={tocar} />
          {pin.length >= 4 && pin.length < 6 && (
            <Boton variante="secundario" ancho onClick={async () => {
              try { alEntrar(await entrar(db, quien.usuario, pin)); } catch (e) { setError(textoError(e)); setPin(''); }
            }}>Entrar</Boton>
          )}
          {celularConHuella && conHuella.has(quien.id) && (
            <Boton variante="secundario" ancho onClick={() => void conLaHuella(quien)}>Entrar con huella</Boton>
          )}
          <div className="flex justify-center gap-2">
            <Boton variante="texto" onClick={() => { setQuien(null); setError(''); }}>No soy yo</Boton>
            <Boton variante="texto" onClick={() => { setError(''); setOlvide({ volvio: false }); }}>¿Olvidó su PIN?</Boton>
          </div>
        </>
      )}
    </main>
  );
}

/** Si la tienda quedó sin usuarios (por ejemplo, se cortó al crearla), la administradora crea el suyo aquí. */
function CrearDueno({ db, alCrear }: { db: Db; alCrear: () => void }) {
  const [d, setD] = useState({ nombre: '', usuario: '', pin: '' });
  const [error, setError] = useState('');
  async function crear() {
    setError('');
    try {
      await crearUsuario(db, null, { ...d, rol: 'ADMIN' });
      alCrear();
    } catch (e) {
      setError(textoError(e));
    }
  }
  return (
    <Tarjeta className="flex flex-col gap-3">
      <p className="text-[14px] text-suave">La nube confirma que esta tienda todavía no tiene usuarios. Cree el suyo (será la administradora):</p>
      <Campo etiqueta="Su nombre" value={d.nombre} onChange={(e) => setD({ ...d, nombre: e.target.value })} />
      <Campo etiqueta="Usuario" value={d.usuario} autoCapitalize="none" onChange={(e) => setD({ ...d, usuario: e.target.value })} />
      <Campo etiqueta="PIN" type="password" inputMode="numeric" maxLength={6} value={d.pin}
        onChange={(e) => setD({ ...d, pin: e.target.value.replace(/\D/g, '') })} />
      {error && <Mensaje tipo="error">{error}</Mensaje>}
      <Boton variante="principal" ancho onClick={crear}>Crear mi usuario</Boton>
    </Tarjeta>
  );
}
