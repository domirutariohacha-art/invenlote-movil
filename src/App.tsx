import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import ModoFamilia from './pantallas/ModoFamilia';
import EntrarFamilia from './pantallas/EntrarFamilia';
import EntrarTendera from './pantallas/EntrarTendera';
import { esCelularDeFamilia } from './nucleo/modoFamilia';
import { enviarColaFamilia } from './plataforma/modoFamilia';
import type { Db } from './nucleo/db';
import { migrar } from './nucleo/esquema';
import { datosTienda, estadoCelular, olvidarSesion, recordarSesion, sesionAbierta, type DatosTienda } from './nucleo/sesion';
import { App as AppCap } from '@capacitor/app';
import { Catalogo } from './nucleo/catalogo';
import { listarProductos } from './nucleo/productos';
import type { Usuario } from './nucleo/usuarios';
import { abrirDbCapacitor } from './plataforma/dbCapacitor';
import { Contexto, textoError, type Ctx } from './pantallas/contexto';
import Bienvenida, { type Camino } from './pantallas/Bienvenida';
import CrearTienda from './pantallas/CrearTienda';
import EntrarCuenta from './pantallas/EntrarCuenta';
import Entrar from './pantallas/Entrar';
import Vincular from './pantallas/Vincular';
import EntrarPin from './pantallas/EntrarPin';
import Principal from './pantallas/Principal';
import { sincronizarAhora } from './pantallas/sincronizarAhora';
import { usarSincronizacionAutomatica } from './pantallas/sincronizacionAuto';
import { vigilarHerramienta } from './plataforma/fondo';
import { vigilarEscanerGoogle } from './plataforma/escaner';
import { vigilarUsoProveedor } from './plataforma/proveedor';
import { vigilarRespuestasSoporte } from './plataforma/soporte';
import { notificar } from './plataforma/notificaciones';
import { esperaReintento } from './nucleo/fondo';
import { AvisoVersion } from './pantallas/AvisoVersion';
import { Permiso, puede } from './nucleo/permisos';
import { Cubo, Mensaje } from './componentes/ui';
import CuentaCerrada from './pantallas/CuentaCerrada';
import { cosasSinEnviar, entroConCuenta, esPrestado, prestadoVencido } from './nucleo/equipo';
import { borrarEquipo, esComputador, vigilarCuentaCerrada } from './plataforma/equipo';
import { terminarVueltaGoogle, tomarVueltaGoogle, vueltaPendiente } from './plataforma/google';
import { PANTALLA_OLVIDE, nubeVerificar } from './plataforma/verificarAdmin';
import { nube } from './plataforma/nube';

type Fase = { cual: 'cargando' } | { cual: 'error'; texto: string } | { cual: 'nuevo'; camino?: Camino } | { cual: 'familia' }
  | { cual: 'pin'; tienda: DatosTienda } | { cual: 'dentro'; tienda: DatosTienda; usuario: Usuario }
  | { cual: 'cerrada'; tienda: DatosTienda };

export default function App({ abrirDb = abrirDbCapacitor }: { abrirDb?: () => Promise<Db> }) {
  const [db, setDb] = useState<Db | null>(null);
  const [fase, setFase] = useState<Fase>({ cual: 'cargando' });
  const [catalogo, setCatalogo] = useState(() => new Catalogo());
  const [aviso, setAviso] = useState<{ texto: string; tipo: 'bien' | 'error' } | null>(null);
  const reloj = useRef<number>(undefined);

  const revisar = useCallback(async (base: Db) => {
    if ((await estadoCelular(base)) === 'NUEVO') {
      // en el computador: volvió de Google, se sigue en la pantalla donde iba
      const v = vueltaPendiente();
      return setFase(v === 'entrar' || v === 'cuenta' || v === 'tendera' || v === 'familia' ? { cual: 'nuevo', camino: v } : { cual: 'nuevo' });
    }
    tomarVueltaGoogle('cuenta'); // volvió de Google desde «sesión cerrada»: ya entró
    // equipo prestado que lleva rato sin usarse: se envía lo que falte y se borra todo
    if (await prestadoVencido(base)) {
      await sincronizarAhora(base).catch(() => {});
      if ((await cosasSinEnviar(base)) === 0) return borrarEquipo(base);
    }
    if (await esCelularDeFamilia(base)) return setFase({ cual: 'familia' }); // el celular del hijo, el papá…: solo «me llevé esto»
    const tienda = (await datosTienda(base))!;
    // Android pudo cerrar la app para ahorrar batería: si la persona la estaba usando hace poco, sigue adentro
    const u = await sesionAbierta(base);
    if (u) {
      setCatalogo(new Catalogo(await listarProductos(base, u, true)));
      await recordarSesion(base, u.id);
      return setFase({ cual: 'dentro', tienda, usuario: u });
    }
    setFase({ cual: 'pin', tienda });
  }, []);

  // mientras se usa, la sesión se mantiene fresca; al volver a la app después de 12 horas, pide entrar otra vez
  const dentroDe = fase.cual === 'dentro' ? fase.usuario.id : null;
  useEffect(() => {
    if (!db || !dentroDe || fase.cual !== 'dentro') return;
    const tienda = fase.tienda;
    // se lee la persona otra vez: si la desactivaron sale; si le cambiaron el rol o los permisos, se aplican ya
    const alVolver = async () => {
      const u = await sesionAbierta(db);
      if (!u || u.id !== dentroDe) return setFase({ cual: 'pin', tienda });
      await recordarSesion(db, u.id);
      setFase((f) => (f.cual === 'dentro' && (f.usuario.rol !== u.rol || f.usuario.permisos.join() !== u.permisos.join())
        ? { cual: 'dentro', tienda, usuario: u } : f));
    };
    const reloj = window.setInterval(() => void alVolver(), 5 * 60_000);
    const oyente = AppCap.addListener('resume', () => void alVolver()).catch(() => null);
    const visible = () => { if (document.visibilityState === 'visible') void alVolver(); };
    document.addEventListener('visibilitychange', visible);
    return () => { window.clearInterval(reloj); document.removeEventListener('visibilitychange', visible); void oyente.then((o) => o?.remove()); };
  }, [db, dentroDe]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    (async () => {
      try {
        // al volver de Google: el permiso es de la sesión que lo pidió (la de la tienda, o la de «¿Olvidó su PIN?»)
        await terminarVueltaGoogle(vueltaPendiente() === PANTALLA_OLVIDE ? nubeVerificar() : nube()).catch(() => {});
        const base = await abrirDb();
        await migrar(base);
        setDb(base);
        await revisar(base);
      } catch (e) {
        setFase({ cual: 'error', texto: textoError(e) });
      }
    })();
  }, [abrirDb, revisar]);

  // si cierran esta cuenta desde otro equipo: en el computador se borra todo (si ya se envió); si no, pide entrar otra vez
  const vinculada = fase.cual === 'pin' || fase.cual === 'dentro' ? fase.tienda : null;
  const tiendaVinculada = vinculada?.tiendaId ?? null;
  useEffect(() => {
    if (!db || !vinculada) return;
    const tienda = vinculada;
    let apagar = () => {};
    let vivo = true;
    void (async () => {
      if (!(await entroConCuenta(db)) || !vivo) return;
      apagar = vigilarCuentaCerrada(async () => {
        if (esComputador() && (await cosasSinEnviar(db)) === 0) return borrarEquipo(db);
        setFase({ cual: 'cerrada', tienda });
      });
    })();
    return () => { vivo = false; apagar(); };
  }, [db, tiendaVinculada]); // eslint-disable-line react-hooks/exhaustive-deps

  const avisar = useCallback((texto: string, tipo: 'bien' | 'error' = 'bien') => {
    setAviso({ texto, tipo });
    window.clearTimeout(reloj.current);
    reloj.current = window.setTimeout(() => setAviso(null), 3500);
  }, []);

  if (fase.cual === 'cargando' || !db) {
    return fase.cual === 'error'
      ? <main className="p-6"><Mensaje tipo="error">No se pudo abrir la base del celular: {fase.texto}</Mensaje></main>
      : <main className="grid h-full place-items-center"><Cubo tam={64} /></main>;
  }
  if (fase.cual === 'error') return <main className="p-6"><Mensaje tipo="error">{fase.texto}</Mensaje></main>;

  const listo = () => revisar(db);
  // en el computador las pantallas de entrada van en una columna angosta, como en el celular
  const angosta = (x: ReactNode) => <div className="h-full lg:mx-auto lg:max-w-[460px]">{x}</div>;
  if (fase.cual === 'nuevo') {
    const volver = () => setFase({ cual: 'nuevo' });
    if (fase.camino === 'entrar' || fase.camino === 'correo') return angosta(<Entrar db={db} conGoogle={fase.camino === 'entrar'} alVolver={volver} alTerminar={listo} />);
    if (fase.camino === 'crear') return angosta(<CrearTienda db={db} alVolver={volver} alTerminar={listo} />);
    if (fase.camino === 'cuenta') return angosta(<EntrarCuenta db={db} alVolver={volver} alTerminar={listo} />);
    if (fase.camino === 'codigo') return angosta(<Vincular db={db} alVolver={volver} alTerminar={listo} />);
    if (fase.camino === 'familia') return angosta(<EntrarFamilia db={db} alVolver={volver} alTerminar={listo} />);
    if (fase.camino === 'tendera') return angosta(<EntrarTendera db={db} alVolver={volver} alTerminar={listo} />);
    return angosta(<Bienvenida alEscoger={(c) => setFase({ cual: 'nuevo', camino: c })} />);
  }

  if (fase.cual === 'cerrada') return angosta(<CuentaCerrada db={db} alEntrar={listo} />);

  if (fase.cual === 'familia') return <><ModoFamilia db={db} alSalir={listo} /><AvisoVersion antes={() => enviarColaFamilia(db)} /></>;

  const recargarCatalogo = async (u: Usuario) => setCatalogo(new Catalogo(await listarProductos(db, u, true)));

  if (fase.cual === 'pin') {
    return angosta(<EntrarPin db={db} tienda={fase.tienda.tienda} tiendaId={fase.tienda.tiendaId} esCelularAdmin={fase.tienda.rol === 'ADMIN'}
      alActualizar={async () => { await sincronizarAhora(db); }}
      alEntrar={async (u) => { await recordarSesion(db, u.id); await recargarCatalogo(u); setFase({ cual: 'dentro', tienda: fase.tienda, usuario: u }); }} />);
  }

  const ctx: Ctx = {
    db, tienda: fase.tienda, usuario: fase.usuario, catalogo,
    recargarCatalogo: () => recargarCatalogo(fase.usuario),
    salir: () => {
      void (async () => {
        if (await esPrestado(db)) return salirYBorrar(db); // equipo prestado: al salir se borra todo
        void olvidarSesion(db);
        try { localStorage.removeItem('ruta'); } catch { /* nada */ }
        setFase({ cual: 'pin', tienda: fase.tienda });
      })();
    },
    borrarEquipo: () => void salirYBorrar(db),
    avisar,
    abrirMenu: () => undefined, // los pone Principal
    irA: () => undefined, nuevoProductoConCodigo: () => undefined,
  };
  return (
    <Contexto.Provider value={ctx}>
      <Principal />
      <SincronizaSola db={db} usuario={fase.usuario} alBajarAlgo={() => void recargarCatalogo(fase.usuario)} />
      <AvisoVersion />
      {aviso && (
        <div role="status" style={{ bottom: 'calc(80px + var(--sab))', left: 'calc(12px + var(--sal))', right: 'calc(12px + var(--sar))' }}
          className={`fixed z-20 rounded-m px-4 py-3 text-[14px] font-semibold text-white shadow-lg aviso-app
          ${aviso.tipo === 'error' ? 'bg-error' : 'bg-azul-profundo'}`}>{aviso.texto}</div>
      )}
    </Contexto.Provider>
  );
}

/** Mientras alguien esté adentro, la app se junta sola con la nube (en la tienda de ejemplo no hay nube). */
function SincronizaSola({ db, usuario, alBajarAlgo }: { db: Db; usuario: Usuario; alBajarAlgo: () => void }) {
  const demo = import.meta.env.DEV && new URLSearchParams(location.search).has('demo');
  usarSincronizacionAutomatica(db, usuario, alBajarAlgo, !demo);
  // la herramienta para quitar fondos de las fotos se descarga sola (una vez), para quien puede editar productos
  // (y si falla, la reintenta sola cada vez más espaciado, sin que nadie tenga que hacer nada)
  useEffect(() => (puede(usuario, Permiso.EDITAR_PRODUCTOS) ? vigilarHerramienta() : undefined), [usuario]);
  // el escáner de Google (el más rápido para leer un solo código) también se deja descargado de antemano
  useEffect(() => vigilarEscanerGoogle(esperaReintento), []);
  // en el teléfono del proveedor: aviso cuando la nube llegue al 70 % y al 85 % del plan gratis
  useEffect(() => vigilarUsoProveedor(notificar), []);
  // las respuestas del soporte: aviso en el menú y notificación (no en la tienda de ejemplo)
  useEffect(() => (demo ? undefined : vigilarRespuestasSoporte(notificar)), []); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

/** Antes de borrar se intenta enviar todo; si algo no se pudo enviar, se pregunta. */
async function salirYBorrar(db: Db): Promise<void> {
  await sincronizarAhora(db).catch(() => {});
  const n = await cosasSinEnviar(db);
  const texto = n > 0
    ? `Hay ${n} cosas que no se han enviado a la nube (no hay internet). Si borra el equipo ahora, se pierden. ¿Borrar de todos modos?`
    : 'Se borra todo lo de la tienda de este equipo y se cierra su cuenta aquí. Lo vendido ya está en la nube. ¿Seguir?';
  if (window.confirm(texto)) await borrarEquipo(db);
}
