import { CierreDia, ConteoSemana, ModoDeVenta, Semana } from './ModoConteo';
import { CatalogoComun } from './CatalogoComun';
import { leerModo, type ModoTienda } from '../nucleo/conteo';
import { BorradoresFlotantes } from '../componentes/BorradoresFlotantes';
import { useEffect, useState } from 'react';
import { AVISO_AL_ABRIR } from '../plataforma/reinicio';
import EmpezarDeCero from './EmpezarDeCero';
import { Permiso, puede, type Rol } from '../nucleo/permisos';
import type { Usuario } from '../nucleo/usuarios';
import { IcoMenu, IconoDR } from '../componentes/iconos';
import { PRIORIDAD, usarAtras } from '../plataforma/atras';
import { Contexto, useApp, type Ruta } from './contexto';
import MenuLateral, { ATAJOS } from './MenuLateral';
import { usarEscritorio } from '../plataforma/pantalla';
import Vender from './Vender';
import Productos from './Productos';
import Turno from './Turno';
import Clientes from './Clientes';
import Compras, { NuevaCompra, Proveedores } from './Compras';
import { CalculadoraPrecios, Categorias, Kardex, PonerCostos, PorVencer, RevisarPrecios, Valor } from './Inventario';
import Finanzas from './Finanzas';
import Gastos, { CategoriasGasto, GastosFijos, Presupuesto } from './Gastos';
import { Flujo, PorPagar } from './Cuentas';
import { ExportarExcel, ImportarProductos, MiNegocio } from './Documentos';
import { Celulares, Nube, Reportes, Usuarios, HistorialVentas } from './Mas';
import PaginaWeb from './PaginaWeb';
import PanelProveedor from './PanelProveedor';
import Soporte from './Soporte';

/** Quién puede entrar a cada parte (lo mismo que muestra el menú). */
function rutaPermitida(r: Ruta, u: Usuario, rolCelular: Rol): boolean {
  const cel = rolCelular === 'ADMIN', admin = u.rol === 'ADMIN' && cel;
  const p = (x: Permiso) => puede(u, x);
  switch (r) {
    case 'usuarios': case 'celulares': case 'pagina': return p(Permiso.ADMIN_USUARIOS) && cel;
    case 'reiniciar': return admin;
    case 'negocio': case 'exportar': case 'presupuesto': case 'gastoCategorias': return admin;
    case 'finanzas': case 'valor': case 'costos': case 'semana': return p(Permiso.VER_COSTOS) && cel;
    case 'conteo': return p(Permiso.EDITAR_PRODUCTOS);
    case 'modo': return admin;
    case 'compra': case 'compras': case 'proveedores': return p(Permiso.REGISTRAR_COMPRAS) && cel;
    case 'porPagar': case 'flujo': return p(Permiso.VER_CARTERA) && cel;
    case 'gastos': case 'gastosFijos': return p(Permiso.REGISTRAR_GASTOS);
    case 'categorias': case 'importar': case 'precios': case 'catalogo': return p(Permiso.EDITAR_PRODUCTOS);
    default: return true;
  }
}

/** Abajo, lo que se usa a cada rato (máximo 4, como pide el manual); lo demás en el menú lateral. */
const ABAJO: { ruta: Ruta | 'menu'; texto: string }[] = [
  { ruta: 'vender', texto: 'Vender' },
  { ruta: 'productos', texto: 'Productos' },
  { ruta: 'turno', texto: 'Caja' },
  { ruta: 'menu', texto: 'Menú' },
];
/** En el modo «Cuento cada cierto tiempo»: la plata de cada noche, el conteo y la semana. */
const ABAJO_CONTEO: { ruta: Ruta | 'menu'; texto: string }[] = [
  { ruta: 'cierreDia', texto: 'Cierre' },
  { ruta: 'conteo', texto: 'Conteo' },
  { ruta: 'semana', texto: 'Semana' },
  { ruta: 'menu', texto: 'Menú' },
];

export default function Principal() {
  const app = useApp();
  // si Android cerró la app, al volver queda en la misma parte donde estaba (solo la misma persona, y solo donde puede entrar)
  const permitida = (r: Ruta) => rutaPermitida(r, app.usuario, app.tienda.rol);
  const [ruta, setRutaEstado] = useState<Ruta>(() => {
    try {
      const g = JSON.parse(localStorage.getItem('ruta') ?? 'null') as { u: string; r: Ruta } | null;
      return g && g.u === app.usuario.id && permitida(g.r) ? g.r : 'vender';
    } catch { return 'vender'; }
  });
  const setRuta = (r: Ruta) => {
    const destino = permitida(r) ? r : 'vender';
    setRutaEstado(destino);
    try { localStorage.setItem('ruta', JSON.stringify({ u: app.usuario.id, r: destino })); } catch { /* sin almacenamiento */ }
  };
  const [menu, setMenu] = useState(false);
  const escritorio = usarEscritorio();
  // en el computador: F1 Vender, F6 Productos, F7 Caja, F8 Historial (se ven al lado de cada opción del menú)
  useEffect(() => {
    if (!escritorio) return;
    const tecla = (e: KeyboardEvent) => {
      const r = (Object.entries(ATAJOS) as [Ruta, string][]).find(([, k]) => k === e.key)?.[0];
      if (r && permitida(r)) { e.preventDefault(); setRuta(r); }
    };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [escritorio]); // eslint-disable-line react-hooks/exhaustive-deps
  const [modo, setModo] = useState<ModoTienda>(() => { try { return localStorage.getItem('modo_tienda') === 'CONTEO' ? 'CONTEO' : 'VENTA'; } catch { return 'VENTA'; } });
  useEffect(() => { void leerModo(app.db).then(setModo); }, [app.db]);
  // en el modo de contar, la pantalla de inicio es el cierre de la noche
  useEffect(() => { if (modo === 'CONTEO' && ruta === 'vender') setRuta(permitida('cierreDia') ? 'cierreDia' : 'vender'); }, [modo]); // eslint-disable-line react-hooks/exhaustive-deps
  const cambiarModo = (m: ModoTienda) => { setModo(m); try { localStorage.setItem('modo_tienda', m); } catch { /* nada */ } };
  const abajo = (modo === 'CONTEO' ? ABAJO_CONTEO : ABAJO).filter((b) => b.ruta === 'menu' || permitida(b.ruta));
  const [codigoNuevo, setCodigoNuevo] = useState<string | null>(null);
  // el aviso que dejó la sincronización antes de volver a abrir la app (por ejemplo, «la tienda empezó de cero»)
  useEffect(() => {
    try { const t = localStorage.getItem(AVISO_AL_ABRIR); if (t) { localStorage.removeItem(AVISO_AL_ABRIR); app.avisar(t); } } catch { /* nada */ }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // desde cualquier otra parte, volver lleva a Vender; desde Vender, la app se va al fondo
  usarAtras(PRIORIDAD.pestana, () => setRuta('vender'), ruta !== 'vender');

  const ctx = { ...app, modo, cambiarModo, abrirMenu: () => setMenu(true), irA: (r: Ruta) => setRuta(r),
    nuevoProductoConCodigo: (c: string) => { setCodigoNuevo(c); setRuta('productos'); } };
  const icono = (r: Ruta | 'menu') => r === 'vender' ? <IconoDR nombre="carrito" />
    : r === 'productos' ? <IconoDR nombre="bodega" /> : r === 'turno' || r === 'cierreDia' ? <IconoDR nombre="calendario" />
    : r === 'conteo' ? <IconoDR nombre="lote" /> : r === 'semana' ? <IconoDR nombre="notas" /> : <IcoMenu />;
  const activoAbajo = (r: Ruta | 'menu') => r === 'menu' ? menu
    : r === 'productos' ? ['productos', 'faltantes'].includes(ruta) && !menu : r === ruta && !menu;

  return (
    <Contexto.Provider value={ctx}>
      <div className="flex h-full flex-col lg:flex-row">
        {escritorio && <MenuLateral fijo ruta={ruta} alCerrar={() => undefined} />}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div className={`min-h-0 flex-1 overflow-y-auto ${ruta === 'vender' ? '' : 'contenido-escritorio'}`} key={ruta}>
          {ruta === 'vender' && <Vender irA={setRuta} />}
          {ruta === 'productos' && <Productos codigoNuevo={codigoNuevo} alUsarCodigo={() => setCodigoNuevo(null)} />}
          {ruta === 'faltantes' && <Productos soloFaltan />}
          {ruta === 'categorias' && <Categorias />}
          {ruta === 'kardex' && <Kardex />}
          {ruta === 'valor' && <Valor />}
          {ruta === 'compra' && <NuevaCompra alVolver={() => setRuta('compras')} />}
          {ruta === 'compras' && <Compras />}
          {ruta === 'proveedores' && <Proveedores />}
          {ruta === 'clientes' && <Clientes />}
          {ruta === 'porPagar' && <PorPagar />}
          {ruta === 'flujo' && <Flujo />}
          {ruta === 'gastos' && <Gastos />}
          {ruta === 'gastosFijos' && <GastosFijos />}
          {ruta === 'gastoCategorias' && <CategoriasGasto />}
          {ruta === 'presupuesto' && <Presupuesto />}
          {ruta === 'turno' && <Turno />}
          {ruta === 'ventas' && <HistorialVentas />}
          {ruta === 'reportes' && <Reportes />}
          {ruta === 'usuarios' && <Usuarios />}
          {ruta === 'celulares' && <Celulares />}
          {ruta === 'pagina' && <PaginaWeb />}
          {ruta === 'reiniciar' && <EmpezarDeCero />}
          {ruta === 'nube' && <Nube />}
          {ruta === 'negocio' && <MiNegocio />}
          {ruta === 'exportar' && <ExportarExcel />}
          {ruta === 'importar' && <ImportarProductos />}
          {ruta === 'vencer' && <PorVencer />}
          {ruta === 'costos' && <PonerCostos />}
          {ruta === 'precios' && <RevisarPrecios />}
          {ruta === 'catalogo' && <CatalogoComun />}
          {ruta === 'cierreDia' && <CierreDia />}
          {ruta === 'conteo' && <ConteoSemana />}
          {ruta === 'semana' && <Semana />}
          {ruta === 'modo' && <ModoDeVenta />}
          {ruta === 'finanzas' && <Finanzas />}
          {ruta === 'proveedor' && <PanelProveedor />}
          {ruta === 'soporte' && <Soporte />}
          {ruta === 'calculadora' && <CalculadoraPrecios />}
        </div>
        <nav className="flex border-t border-linea bg-white lg:hidden" style={{ paddingBottom: 'var(--sab)' }} aria-label="Menú de abajo">
          {abajo.map(({ ruta: r, texto }) => (
            <button key={r} onClick={() => (r === 'menu' ? setMenu(true) : setRuta(r))} aria-current={activoAbajo(r) ? 'page' : undefined}
              className={`flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[12px] font-semibold ${activoAbajo(r) ? 'text-azul' : 'text-suave'}`}>
              {icono(r)}
              {texto}
            </button>
          ))}
        </nav>
        </div>
      </div>
      {!menu && <BorradoresFlotantes irA={setRuta} />}
      {menu && !escritorio && <MenuLateral ruta={ruta} alCerrar={() => setMenu(false)} />}
    </Contexto.Provider>
  );
}
