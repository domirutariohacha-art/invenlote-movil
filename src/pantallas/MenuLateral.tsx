import { useEffect, useState } from 'react';
import { cambiarHuella, usaHuella } from '../nucleo/sesion';
import { hayHuella, pedirHuella } from '../plataforma/huella';
import { Logo } from '../componentes/ui';
import { IcoChev, IcoNube, IcoSalir, IcoUsuarios, IconoDR, type NombreIconoDR } from '../componentes/iconos';
import { Permiso, puede } from '../nucleo/permisos';
import { PRIORIDAD, usarAtras } from '../plataforma/atras';
import { useApp, type Ruta } from './contexto';

interface Opcion { ruta: Ruta; texto: string; ver: boolean }
interface Grupo { id: string; texto: string; icono?: NombreIconoDR; ruta?: Ruta; opciones?: Opcion[]; ver: boolean }

/**
 * Menú lateral azul, como la barra de DomiRuta: grupos TIENDA y AJUSTES, submenús que se abren
 * y la opción activa en blanco. Cada persona solo ve lo que su usuario puede hacer.
 */
export default function MenuLateral({ ruta, alCerrar }: { ruta: Ruta; alCerrar: () => void }) {
  const { usuario, tienda, irA, salir } = useApp();
  usarAtras(PRIORIDAD.ventana, alCerrar); // volver cierra el menú
  const admin = tienda.rol === 'ADMIN'; // celular de la administradora
  const p = (x: Permiso) => puede(usuario, x);

  const tiendaGrupos: Grupo[] = [
    { id: 'vender', texto: 'Vender', icono: 'carrito', ruta: 'vender', ver: true },
    { id: 'inventario', texto: 'Inventario', icono: 'bodega', ver: true, opciones: [
      { ruta: 'productos', texto: 'Productos', ver: true },
      { ruta: 'categorias', texto: 'Categorías', ver: p(Permiso.EDITAR_PRODUCTOS) },
      { ruta: 'faltantes', texto: 'Lo que se está acabando', ver: true },
      { ruta: 'kardex', texto: 'Movimientos (kárdex)', ver: true },
      { ruta: 'valor', texto: 'Valor del inventario', ver: p(Permiso.VER_COSTOS) && admin },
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
      { ruta: 'clientes', texto: 'Cuentas por cobrar (fiado)', ver: true },
      { ruta: 'porPagar', texto: 'Cuentas por pagar', ver: p(Permiso.VER_CARTERA) && admin },
      { ruta: 'flujo', texto: 'Flujo de efectivo', ver: p(Permiso.VER_CARTERA) && admin },
    ] },
    { id: 'caja', texto: 'Caja', icono: 'calendario', ver: true, opciones: [
      { ruta: 'turno', texto: 'Turno y cierre de caja', ver: true },
      { ruta: 'ventas', texto: 'Ventas del día', ver: true },
      { ruta: 'reportes', texto: 'Reportes', ver: true },
      { ruta: 'exportar', texto: 'Exportar a Excel', ver: usuario.rol === 'ADMIN' && admin },
    ] },
  ];
  const ajustes: Grupo[] = [
    { id: 'config', texto: 'Configuración', ver: p(Permiso.ADMIN_USUARIOS) && admin, opciones: [
      { ruta: 'negocio', texto: 'Mi negocio', ver: true },
      { ruta: 'usuarios', texto: 'Usuarios', ver: true },
      { ruta: 'celulares', texto: 'Celulares', ver: true },
    ] },
    { id: 'nube', texto: admin ? 'Actualizar' : 'Enviar', ruta: 'nube', ver: true },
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
      : g.id === 'nube' ? <IcoNube tam={22} /> : <IcoUsuarios tam={22} />;
    if (g.ruta) {
      return (
        <li key={g.id}>
          <button onClick={() => ir(g.ruta!)} aria-current={activo ? 'page' : undefined}
            className={`flex min-h-12 w-full items-center gap-3 rounded-m px-3 text-left text-[15px] font-semibold ${activo ? 'bg-white text-azul' : 'text-white'}`}>
            {icono}{g.texto}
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
                  className={`min-h-11 w-full rounded-m px-3 text-left text-[14px] ${o.ruta === ruta ? 'bg-white font-semibold text-azul' : 'text-white/90'}`}>
                  {o.texto}
                </button>
              </li>
            ))}
          </ul>
        )}
      </li>
    );
  };

  return (
    <div className="fixed inset-0 z-40 flex" onClick={alCerrar}>
      <nav aria-label="Menú principal" onClick={(e) => e.stopPropagation()}
        className="flex h-full w-[84%] max-w-80 flex-col overflow-y-auto bg-azul shadow-2xl"
        style={{ paddingTop: 'calc(var(--sat) + 20px)', paddingLeft: 'calc(var(--sal) + 12px)', paddingRight: 12, paddingBottom: 'calc(var(--sab) + 12px)' }}>
        <div className="mb-6 pl-3"><Logo tam={30} blanco /></div>
        <p className="mb-1 pl-3 text-[12px] font-semibold tracking-[.08em] text-white/70 uppercase">Tienda</p>
        <ul className="flex flex-col gap-0.5">{tiendaGrupos.map(pintar)}</ul>
        <p className="mt-5 mb-1 pl-3 text-[12px] font-semibold tracking-[.08em] text-white/70 uppercase">Ajustes</p>
        <ul className="flex flex-col gap-0.5">{ajustes.map(pintar)}</ul>
        <div className="mt-auto border-t border-white/20 pt-3 pl-3 text-white">
          <p className="text-[14px] font-semibold">{usuario.nombre}</p>
          <p className="text-[12.5px] text-white/70">{tienda.tienda} · {usuario.rol === 'ADMIN' ? 'Administrador' : 'Cajero'}</p>
          <BotonHuella />
          <button onClick={() => { alCerrar(); salir(); }} className="mt-2 flex min-h-11 items-center gap-2 text-[14px] font-semibold">
            <IcoSalir tam={20} /> Cambiar de persona
          </button>
        </div>
      </nav>
      <div className="flex-1 bg-black/40" />
    </div>
  );
}

/** Activar o quitar la entrada con huella de quien está usando la app (solo si el celular la tiene). */
function BotonHuella() {
  const { db, usuario, avisar } = useApp();
  const [hay, setHay] = useState(false);
  const [activa, setActiva] = useState(false);
  useEffect(() => {
    hayHuella().then(async (h) => { setHay(h); if (h) setActiva(await usaHuella(db, usuario.id)); });
  }, [db, usuario.id]);
  if (!hay) return null;
  async function cambiar() {
    if (!activa && !(await pedirHuella(usuario.nombre))) return avisar('No se pudo comprobar la huella', 'error');
    await cambiarHuella(db, usuario.id, !activa);
    setActiva(!activa);
    avisar(activa ? 'Ya no entrará con huella' : 'Listo: la próxima vez entra con la huella');
  }
  return (
    <button onClick={() => void cambiar()} className="mt-1 flex min-h-11 items-center gap-2 text-[14px] font-semibold" aria-pressed={activa}>
      <span aria-hidden="true">{activa ? '✓' : '○'}</span> Entrar con huella
    </button>
  );
}
