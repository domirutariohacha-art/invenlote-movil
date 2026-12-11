import { useEffect, useState } from 'react';
import { cambiarHuella, huellaPermitida, usaHuella } from '../nucleo/sesion';
import { entrar } from '../nucleo/usuarios';
import { hayHuella, pedirHuella } from '../plataforma/huella';
import { Boton, Campo, Logo } from '../componentes/ui';
import { IcoChev, IcoNube, IcoSalir, IcoUsuarios, IconoDR, type NombreIconoDR } from '../componentes/iconos';
import { Permiso, puede } from '../nucleo/permisos';
import { PRIORIDAD, usarAtras } from '../plataforma/atras';
import { useApp, type Ruta } from './contexto';
import { textoEstadoNube, usarEstadoNube } from './sincronizacionAuto';
import { BotonVersion } from './AvisoVersion';
import { usarSinLeerSoporte } from '../plataforma/soporte';
import { esPrestado } from '../nucleo/equipo';
import { esComputador } from '../plataforma/equipo';

interface Opcion { ruta: Ruta; texto: string; ver: boolean }
/** En el computador: teclas para ir rápido (se ven al lado de cada opción). */
export const ATAJOS: Partial<Record<Ruta, string>> = { vender: 'F1', productos: 'F6', turno: 'F7', ventas: 'F8' };
interface Grupo { id: string; texto: string; icono?: NombreIconoDR; ruta?: Ruta; opciones?: Opcion[]; ver: boolean }

/**
 * Menú lateral azul, como la barra de DomiRuta: grupos TIENDA y AJUSTES, submenús que se abren
 * y la opción activa en blanco. Cada persona solo ve lo que su usuario puede hacer.
 */
export default function MenuLateral({ ruta, alCerrar, fijo = false }: { ruta: Ruta; alCerrar: () => void; fijo?: boolean }) {
  const { usuario, tienda, irA, salir, borrarEquipo, db } = useApp();
  const [prestado, setPrestado] = useState(false);
  useEffect(() => { void esPrestado(db).then(setPrestado); }, [db]);
  usarAtras(PRIORIDAD.ventana, alCerrar, !fijo); // volver cierra el menú (en el computador el menú queda fijo)
  const admin = tienda.rol === 'ADMIN'; // celular de la administradora
  const p = (x: Permiso) => puede(usuario, x);

  const tiendaGrupos: Grupo[] = [
    { id: 'vender', texto: 'Vender', icono: 'carrito', ruta: 'vender', ver: true },
    { id: 'inventario', texto: 'Inventario', icono: 'bodega', ver: true, opciones: [
      { ruta: 'productos', texto: 'Productos', ver: true },
      { ruta: 'categorias', texto: 'Categorías', ver: p(Permiso.EDITAR_PRODUCTOS) },
      { ruta: 'faltantes', texto: 'Lo que se está acabando', ver: true },
      { ruta: 'vencer', texto: 'Por vencer', ver: true },
      { ruta: 'calculadora', texto: 'Calculadora de precios', ver: true },
      { ruta: 'kardex', texto: 'Movimientos (kárdex)', ver: true },
      { ruta: 'valor', texto: 'Valor del inventario', ver: p(Permiso.VER_COSTOS) && admin },
      { ruta: 'precios', texto: 'Revisar precios', ver: p(Permiso.EDITAR_PRODUCTOS) },
      { ruta: 'catalogo', texto: 'Catálogo común', ver: p(Permiso.EDITAR_PRODUCTOS) },
      { ruta: 'costos', texto: 'Poner costos', ver: p(Permiso.VER_COSTOS) && p(Permiso.EDITAR_PRODUCTOS) && admin },
      { ruta: 'importar', texto: 'Importar desde Excel', ver: p(Permiso.EDITAR_PRODUCTOS) },
    ] },
    { id: 'compras', texto: 'Compras', icono: 'lote', ver: p(Permiso.REGISTRAR_COMPRAS) && admin, opciones: [
      { ruta: 'compra', texto: 'Nueva compra', ver: true },
      { ruta: 'compras', texto: 'Historial de compras', ver: true },
      { ruta: 'proveedores', texto: 'Proveedores', ver: true },
    ] },
    { id: 'gastos', texto: 'Gastos', icono: 'subir', ver: p(Permiso.REGISTRAR_GASTOS), opciones: [
      { ruta: 'gastos', texto: 'Gastos del mes', ver: true },
      { ruta: 'gastosFijos', texto: 'Gastos fijos', ver: true },
      { ruta: 'presupuesto', texto: 'Presupuesto', ver: usuario.rol === 'ADMIN' && admin },
      { ruta: 'gastoCategorias', texto: 'Categorías de gastos', ver: usuario.rol === 'ADMIN' && admin },
    ] },
    { id: 'cuentas', texto: 'Cuentas', icono: 'notas', ver: true, opciones: [
      { ruta: 'clientes', texto: 'Clientes y fiado', ver: true },
      { ruta: 'porPagar', texto: 'Cuentas por pagar', ver: p(Permiso.VER_CARTERA) && admin },
      { ruta: 'flujo', texto: 'Flujo de efectivo', ver: p(Permiso.VER_CARTERA) && admin },
    ] },
    { id: 'caja', texto: 'Caja', icono: 'calendario', ver: true, opciones: [
      { ruta: 'turno', texto: 'Turno y cierre de caja', ver: true },
      { ruta: 'cierreDia', texto: 'Cierre de la noche', ver: true },
      { ruta: 'conteo', texto: 'Conteo de la semana', ver: p(Permiso.EDITAR_PRODUCTOS) },
      { ruta: 'semana', texto: 'La semana', ver: p(Permiso.VER_COSTOS) && admin },
      { ruta: 'ventas', texto: 'Historial de ventas', ver: true },
      { ruta: 'finanzas', texto: 'Finanzas', ver: p(Permiso.VER_COSTOS) && admin },
      { ruta: 'reportes', texto: 'Reportes', ver: true },
      { ruta: 'exportar', texto: 'Exportar a Excel', ver: usuario.rol === 'ADMIN' && admin },
    ] },
  ];
  const sinLeerSoporte = usarSinLeerSoporte();
  const ajustes: Grupo[] = [
    { id: 'config', texto: 'Configuración', ver: p(Permiso.ADMIN_USUARIOS) && admin, opciones: [
      { ruta: 'negocio', texto: 'Mi negocio', ver: true },
      { ruta: 'usuarios', texto: 'Usuarios', ver: true },
      { ruta: 'celulares', texto: 'Celulares', ver: true },
      { ruta: 'pagina', texto: 'Página web', ver: true },
      { ruta: 'modo', texto: 'Cómo vende la tienda', ver: true },
      { ruta: 'reiniciar', texto: 'Empezar de cero', ver: usuario.rol === 'ADMIN' },
    ] },
    { id: 'nube', texto: 'Sincronizar', ruta: 'nube', ver: true },
    { id: 'soporte', texto: sinLeerSoporte ? `Ayuda y soporte (${sinLeerSoporte} nuevo${sinLeerSoporte === 1 ? '' : 's'})` : 'Ayuda y soporte', ruta: 'soporte', ver: true },
  ];

  const grupoDe = (r: Ruta) => [...tiendaGrupos, ...ajustes].find((g) => g.opciones?.some((o) => o.ruta === r))?.id;
  const [abierto, setAbierto] = useState<string | undefined>(grupoDe(ruta));
  const ir = (r: Ruta) => { irA(r); alCerrar(); };

  const pintar = (g: Grupo) => {
    if (!g.ver) return null;
    const opciones = g.opciones?.filter((o) => o.ver) ?? [];
    if (g.opciones && opciones.length === 0) return null;
    const activo = g.ruta === ruta;
    const icono = g.icono ? <IconoDR nombre={g.icono} tam={22} />
      : g.id === 'nube' ? <IcoNube tam={22} />
      : g.id === 'soporte' ? <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" /><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5V14" /><path d="M12 17h.01" /></svg>
      : <IcoUsuarios tam={22} />;
    if (g.ruta) {
      return (
        <li key={g.id}>
          <button onClick={() => ir(g.ruta!)} aria-current={activo ? 'page' : undefined}
            className={`flex min-h-12 w-full items-center gap-3 rounded-m px-3 text-left text-[15px] font-semibold ${activo ? 'bg-white text-azul' : 'text-white'}`}>
            {icono}<span className="flex-1">{g.texto}</span>
            {fijo && ATAJOS[g.ruta!] && <kbd className={`font-texto text-[12px] font-semibold ${activo ? 'text-azul' : 'text-white/80'}`}>{ATAJOS[g.ruta!]}</kbd>}
          </button>
        </li>
      );
    }
    const esteAbierto = abierto === g.id;
    return (
      <li key={g.id}>
        <button onClick={() => setAbierto(esteAbierto ? undefined : g.id)} aria-expanded={esteAbierto}
          className="flex min-h-12 w-full items-center gap-3 rounded-m px-3 text-left text-[15px] font-semibold text-white">
          {icono}<span className="flex-1">{g.texto}</span>
          <span className={`transition-transform ${esteAbierto ? 'rotate-90' : ''}`}><IcoChev tam={18} /></span>
        </button>
        {esteAbierto && (
          <ul className="mt-0.5 mb-1 ml-9 flex flex-col gap-0.5">
            {opciones.map((o) => (
              <li key={o.ruta}>
                <button onClick={() => ir(o.ruta)} aria-current={o.ruta === ruta ? 'page' : undefined}
                  className={`flex min-h-11 w-full items-center rounded-m px-3 text-left text-[14px] ${o.ruta === ruta ? 'bg-white font-semibold text-azul' : 'text-white/90'}`}>
                  <span className="flex-1">{o.texto}</span>
                  {fijo && ATAJOS[o.ruta] && <kbd className={`font-texto text-[12px] font-semibold ${o.ruta === ruta ? 'text-azul' : 'text-white/80'}`}>{ATAJOS[o.ruta]}</kbd>}
                </button>
              </li>
            ))}
          </ul>
        )}
      </li>
    );
  };

  return (
    fijo ? (
      // en el computador: la barra azul de la izquierda, siempre a la vista
      <nav aria-label="Menú principal" className="flex h-full w-56 shrink-0 xl:w-64 flex-col overflow-y-auto bg-azul px-3 pt-5 pb-3">
        <div className="mb-2 pl-3"><Logo tam={30} blanco /></div>
        <EstadoNubeChico />
        <p className="mb-1 pl-3 text-[12px] font-semibold tracking-[.08em] text-white/70 uppercase">Tienda</p>
        <ul className="flex flex-col gap-0.5">{tiendaGrupos.map(pintar)}</ul>
        <p className="mt-5 mb-1 pl-3 text-[12px] font-semibold tracking-[.08em] text-white/70 uppercase">Ajustes</p>
        <ul className="flex flex-col gap-0.5">{ajustes.map(pintar)}</ul>
        <div className="mt-auto border-t border-white/20 pt-3 pl-3 text-white">
          <p className="text-[14px] font-semibold">{usuario.nombre}</p>
          <p className="text-[12.5px] text-white/70">{tienda.tienda} · {usuario.rol === 'ADMIN' ? 'Administrador' : 'Cajero'}</p>
          <BotonHuella />
          <button onClick={() => { alCerrar(); salir(); }} className="mt-2 flex min-h-11 items-center gap-2 text-[14px] font-semibold">
            <IcoSalir tam={20} /> {prestado ? 'Salir y borrar este equipo' : 'Cambiar de persona'}
          </button>
          {esComputador() && !prestado && (
            <button onClick={() => { alCerrar(); borrarEquipo(); }} className="min-h-9 text-left text-[13px] font-semibold text-white/80 underline">
              Salir y borrar este equipo
            </button>
          )}
          <BotonVersion />
          <button onClick={() => ir('proveedor')} className="mt-1 min-h-9 text-left text-[12px] text-white/60 underline">Panel de proveedor</button>
        </div>
      </nav>
    ) : (
    <div className="fixed inset-0 z-40 flex" onClick={alCerrar}>
      <nav aria-label="Menú principal" onClick={(e) => e.stopPropagation()}
        className="flex h-full w-[84%] max-w-80 flex-col overflow-y-auto bg-azul shadow-2xl"
        style={{ paddingTop: 'calc(var(--sat) + 20px)', paddingLeft: 'calc(var(--sal) + 12px)', paddingRight: 12, paddingBottom: 'calc(var(--sab) + 12px)' }}>
        <div className="mb-2 pl-3"><Logo tam={30} blanco /></div>
        <EstadoNubeChico />
        <p className="mb-1 pl-3 text-[12px] font-semibold tracking-[.08em] text-white/70 uppercase">Tienda</p>
        <ul className="flex flex-col gap-0.5">{tiendaGrupos.map(pintar)}</ul>
        <p className="mt-5 mb-1 pl-3 text-[12px] font-semibold tracking-[.08em] text-white/70 uppercase">Ajustes</p>
        <ul className="flex flex-col gap-0.5">{ajustes.map(pintar)}</ul>
        <div className="mt-auto border-t border-white/20 pt-3 pl-3 text-white">
          <p className="text-[14px] font-semibold">{usuario.nombre}</p>
          <p className="text-[12.5px] text-white/70">{tienda.tienda} · {usuario.rol === 'ADMIN' ? 'Administrador' : 'Cajero'}</p>
          <BotonHuella />
          <button onClick={() => { alCerrar(); salir(); }} className="mt-2 flex min-h-11 items-center gap-2 text-[14px] font-semibold">
            <IcoSalir tam={20} /> {prestado ? 'Salir y borrar este equipo' : 'Cambiar de persona'}
          </button>
          {esComputador() && !prestado && (
            <button onClick={() => { alCerrar(); borrarEquipo(); }} className="min-h-9 text-left text-[13px] font-semibold text-white/80 underline">
              Salir y borrar este equipo
            </button>
          )}
          <BotonVersion />
          <button onClick={() => ir('proveedor')} className="mt-1 min-h-9 text-left text-[12px] text-white/60 underline">Panel de proveedor</button>
        </div>
      </nav>
      <div className="flex-1 bg-black/40" />
    </div>
    )
  );
}

/** Activar (pidiendo el PIN) o quitar la entrada con huella de quien está usando la app. */
function BotonHuella() {
  const { db, usuario, tienda, avisar } = useApp();
  const [hay, setHay] = useState(false);
  const [activa, setActiva] = useState(false);
  const [pidiendoPin, setPidiendoPin] = useState(false);
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    if (!huellaPermitida(usuario, tienda.rol)) return;
    hayHuella().then(async (h) => { setHay(h); if (h) setActiva(await usaHuella(db, usuario)); });
  }, [db, usuario, tienda.rol]);
  if (!hay) return null;
  async function quitar() {
    await cambiarHuella(db, usuario, false);
    setActiva(false);
    avisar('Ya no entrará con huella');
  }
  async function activar() {
    setError('');
    try {
      const u = await entrar(db, usuario.usuario, pin); // quien activa la huella demuestra que sabe el PIN
      if (!(await pedirHuella(u.nombre))) return setError('No se pudo comprobar la huella');
      await cambiarHuella(db, u, true);
      setActiva(true);
      setPidiendoPin(false);
      setPin('');
      avisar('Listo: la próxima vez entra con la huella');
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  }
  return (
    <>
      <button onClick={() => (activa ? void quitar() : setPidiendoPin(true))} className="mt-1 flex min-h-11 items-center gap-2 text-[14px] font-semibold" aria-pressed={activa}>
        <span aria-hidden="true">{activa ? '✓' : '○'}</span> Entrar con huella
      </button>
      {pidiendoPin && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-6" onClick={(e) => e.stopPropagation()}>
          <div className="w-full max-w-sm rounded-m bg-white p-4 text-texto" role="dialog" aria-label="Activar huella">
            <p className="mb-2 font-titulo text-[17px] font-semibold">Activar huella</p>
            <Campo etiqueta="Escriba su PIN" type="password" inputMode="numeric" value={pin} autoFocus onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))} />
            {error && <p className="mt-2 text-[14px] font-semibold text-error">{error}</p>}
            <div className="mt-3 flex gap-2">
              <Boton variante="texto" onClick={() => { setPidiendoPin(false); setPin(''); setError(''); }}>Cancelar</Boton>
              <Boton variante="secundario" className="flex-1" disabled={pin.length < 4} onClick={() => void activar()}>Seguir</Boton>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

/** «Al día · hace 1 min» o «3 cambios sin enviar», debajo del logo. */
function EstadoNubeChico() {
  const e = usarEstadoNube();
  const [, setReloj] = useState(0);
  useEffect(() => { const r = window.setInterval(() => setReloj((n) => n + 1), 30_000); return () => window.clearInterval(r); }, []);
  if (e.ultima === null && !e.problema && !e.enCurso && e.pendientes === 0) return <div className="mb-4" />;
  const mal = !!e.problema || e.pendientes > 0;
  return (
    <p className="mb-4 flex items-center gap-1.5 pl-3 text-[12.5px] font-semibold" data-prueba="estado-nube">
      <span className={`inline-block h-2 w-2 rounded-full ${mal ? 'bg-naranja' : 'bg-[#7ee2a8]'}`} />
      <span className={mal ? 'text-naranja' : 'text-white/85'}>{e.enCurso && !mal ? 'Actualizando…' : textoEstadoNube(e, Date.now())}</span>
    </p>
  );
}
