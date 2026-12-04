import { useState } from 'react';
import { IcoMenu, IconoDR } from '../componentes/iconos';
import { PRIORIDAD, usarAtras } from '../plataforma/atras';
import { Contexto, useApp, type Ruta } from './contexto';
import MenuLateral from './MenuLateral';
import Vender from './Vender';
import Productos from './Productos';
import Turno from './Turno';
import Clientes from './Clientes';
import Compras, { NuevaCompra, Proveedores } from './Compras';
import { Categorias, Kardex, Valor } from './Inventario';
import Gastos, { CategoriasGasto, GastosFijos, Presupuesto } from './Gastos';
import { Flujo, PorPagar } from './Cuentas';
import { ExportarExcel, ImportarProductos, MiNegocio } from './Documentos';
import { Celulares, Nube, Reportes, Usuarios, VentasHoy } from './Mas';

/** Abajo, lo que se usa a cada rato (máximo 4, como pide el manual); lo demás en el menú lateral. */
const ABAJO: { ruta: Ruta | 'menu'; texto: string }[] = [
  { ruta: 'vender', texto: 'Vender' },
  { ruta: 'productos', texto: 'Productos' },
  { ruta: 'turno', texto: 'Caja' },
  { ruta: 'menu', texto: 'Menú' },
];

export default function Principal() {
  const app = useApp();
  // si Android cerró la app, al volver queda en la misma parte donde estaba
  const [ruta, setRutaEstado] = useState<Ruta>(() => { try { return (localStorage.getItem('ruta') as Ruta) || 'vender'; } catch { return 'vender'; } });
  const setRuta = (r: Ruta) => { setRutaEstado(r); try { localStorage.setItem('ruta', r); } catch { /* sin almacenamiento */ } };
  const [menu, setMenu] = useState(false);
  const [codigoNuevo, setCodigoNuevo] = useState<string | null>(null);
  // desde cualquier otra parte, volver lleva a Vender; desde Vender, la app se va al fondo
  usarAtras(PRIORIDAD.pestana, () => setRuta('vender'), ruta !== 'vender');

  const ctx = { ...app, abrirMenu: () => setMenu(true), irA: (r: Ruta) => setRuta(r),
    nuevoProductoConCodigo: (c: string) => { setCodigoNuevo(c); setRuta('productos'); } };
  const icono = (r: Ruta | 'menu') => r === 'vender' ? <IconoDR nombre="carrito" />
    : r === 'productos' ? <IconoDR nombre="bodega" /> : r === 'turno' ? <IconoDR nombre="calendario" /> : <IcoMenu />;
  const activoAbajo = (r: Ruta | 'menu') => r === 'menu' ? menu
    : r === 'productos' ? ['productos', 'faltantes'].includes(ruta) && !menu : r === ruta && !menu;

  return (
    <Contexto.Provider value={ctx}>
      <div className="flex h-full flex-col">
        <div className="min-h-0 flex-1 overflow-y-auto" key={ruta}>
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
          {ruta === 'ventas' && <VentasHoy />}
          {ruta === 'reportes' && <Reportes />}
          {ruta === 'usuarios' && <Usuarios />}
          {ruta === 'celulares' && <Celulares />}
          {ruta === 'nube' && <Nube />}
          {ruta === 'negocio' && <MiNegocio />}
          {ruta === 'exportar' && <ExportarExcel />}
          {ruta === 'importar' && <ImportarProductos />}
        </div>
        <nav className="flex border-t border-linea bg-white" style={{ paddingBottom: 'var(--sab)' }} aria-label="Menú de abajo">
          {ABAJO.map(({ ruta: r, texto }) => (
            <button key={r} onClick={() => (r === 'menu' ? setMenu(true) : setRuta(r))} aria-current={activoAbajo(r) ? 'page' : undefined}
              className={`flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[12px] font-semibold ${activoAbajo(r) ? 'text-azul' : 'text-suave'}`}>
              {icono(r)}
              {texto}
            </button>
          ))}
        </nav>
      </div>
      {menu && <MenuLateral ruta={ruta} alCerrar={() => setMenu(false)} />}
    </Contexto.Provider>
  );
}
