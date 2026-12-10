import { useEffect, useMemo, useState } from 'react';
import { Cabecera } from '../componentes/Cabecera';
import { Barra, Boton, Campo, Hoja, Mensaje, Tarjeta, TituloSeccion } from '../componentes/ui';
import { AZUL, Barras } from '../componentes/graficas';
import { Calculadora } from '../componentes/Calculadora';
import { costoPorUnidad, enPacas, ganancia, nivelGanancia, revisarPrecio } from '../nucleo/precios';
import { estadoStock, minimoSugerido, pedidoSugerido, textoPedido, type LineaPedido } from '../nucleo/alertas';
import { compartirTexto } from '../plataforma/compartir';
import { fechaCorta } from '../componentes/formularios';
import { lotesDe, retirarVencido } from '../nucleo/lotes';
import { ritmoProducto, type RitmoProducto } from '../nucleo/finanzas';
import { diasEntre } from '../nucleo/fechas';
import { ahora, dia } from '../nucleo/tiempo';
import { IcoEscaner, IcoMas, IconoDR } from '../componentes/iconos';
import { FotoEditor } from '../componentes/FotoEditor';
import { leerCantidad } from '../nucleo/granel';
import { normalizar } from '../nucleo/catalogo';
import { Permiso, puede } from '../nucleo/permisos';
import { pesos, leerPesos, verPesos } from '../nucleo/pesos';
import {
  ajustarInventario, borrarProducto, guardarCategoria, guardarProducto, listarCategorias, listarProductos, registrarEntrada, registrarPerdida, stockDe,
  type Categoria, type ProductoConStock, type Unidad,
} from '../nucleo/productos';
import { escanear, hayEscaner } from '../plataforma/escaner';
import { buscarEnCatalogo, categoriaParecida } from '../plataforma/catalogoComun';
import { borrarBorradorProducto, formularioAbierto, guardarBorradorProducto, leerBorradorProducto, tomarPedido, usarPedido } from '../plataforma/borradores';
import { textoError, useApp } from './contexto';
import { sincronizarAhora } from './sincronizarAhora';

const UNIDADES: { u: Unidad; texto: string }[] = [{ u: 'UND', texto: 'Unidad' }, { u: 'LB', texto: 'Libra' }, { u: 'KG', texto: 'Kilo' }];
const stockTexto = (p: ProductoConStock) => {
  const base = `${String(p.stock).replace('.', ',')} ${p.unidad === 'UND' ? 'und' : p.unidad.toLowerCase()}`;
  const pacas = enPacas(p.stock, p.paca);
  return pacas ? `${base} (${pacas})` : base;
};

/** Foto del producto; si no tiene, la de su categoría; si tampoco, la caja de DomiRuta. */
export function FotoProducto({ foto: propia, respaldo, tam = 48, redonda = false, entera = false }:
  { foto: string | null; respaldo?: string | null; tam?: number; redonda?: boolean; entera?: boolean }) {
  const [mala, setMala] = useState(false);
  const foto = propia || respaldo || null;
  return (
    <span className={`grid shrink-0 place-items-center overflow-hidden ${redonda ? 'rounded-full' : 'rounded-m'} ${entera ? 'bg-white' : 'bg-fondo'}`} style={{ width: tam, height: tam }}>
      <img src={foto && !mala ? foto : 'img/caja.png'} alt="" onError={() => setMala(true)}
        className={foto && !mala ? `h-full w-full ${entera ? 'object-contain' : 'object-cover'}` : 'h-3/4 w-3/4 object-contain opacity-70'} />
    </span>
  );
}

export default function Productos({ soloFaltan: inicial = false, codigoNuevo, alUsarCodigo }:
  { soloFaltan?: boolean; codigoNuevo?: string | null; alUsarCodigo?: () => void }) {
  const { db, usuario, irA, catalogo } = useApp();
  const [lista, setLista] = useState<ProductoConStock[]>([]);
  const [cats, setCats] = useState<Categoria[]>([]);
  const [cat, setCat] = useState<string>('');
  const [texto, setTexto] = useState('');
  const [soloFaltan, setSoloFaltan] = useState(inicial);
  const [filtro, setFiltro] = useState<'' | 'agotados' | 'poco' | 'sincosto'>('');
  const [abierto, setAbierto] = useState<ProductoConStock | 'nuevo' | null>(codigoNuevo ? 'nuevo' : null);
  const [codigoInicial, setCodigoInicial] = useState(codigoNuevo ?? '');
  useEffect(() => { if (codigoNuevo) alUsarCodigo?.(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [aviso, setAviso] = useState('');
  const editar = puede(usuario, Permiso.EDITAR_PRODUCTOS);

  const leer = async () => { setLista(await listarProductos(db, usuario)); setCats(await listarCategorias(db)); };
  useEffect(() => { void leer(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => setSoloFaltan(inicial), [inicial]);
  // el botón flotante pidió seguir un producto a medias
  const seguir = usarPedido();
  useEffect(() => {
    if (!seguir || seguir.tipo !== 'producto') return;
    if (!seguir.productoId) { tomarPedido(); setAbierto('nuevo'); return; }
    const p = lista.find((x) => x.id === seguir.productoId);
    if (p) { tomarPedido(); setAbierto(p); }
  }, [seguir, lista]);

  const visibles = useMemo(() => {
    const ws = normalizar(texto).split(/\s+/).filter(Boolean);
    return lista.filter((p) => (!soloFaltan || estadoStock(p) !== 'bien') && (!cat || p.categoriaId === cat)
      && (filtro !== 'agotados' || (p.activo && p.stock <= 0))
      && (filtro !== 'poco' || ['poco', 'pierde'].includes(nivelGanancia(ganancia(p.precioVenta, p.costo ?? 0))))
      && (filtro !== 'sincosto' || !p.costo)
      && ws.every((w) => normalizar(p.nombre).includes(w) || p.codigo?.includes(w) || p.codigoPaca?.includes(w)));
  }, [lista, texto, soloFaltan, cat, filtro]);
  /** Escanea: si el producto existe lo abre; si no, abre «Nuevo producto» con el código ya puesto. */
  async function escanearAqui() {
    setAviso('');
    try {
      const c = (await escanear())?.replace(/\s+/g, '');
      if (!c) return;
      // también el código de la paca: abre el mismo producto (el inventario es uno solo, en unidades)
      const p = lista.find((x) => x.codigo === c || x.codigoPaca === c);
      if (p) setAbierto(p);
      else if (editar) { setCodigoInicial(c); setAbierto('nuevo'); }
      else setAviso(`No hay ningún producto con el código ${c}`);
    } catch (e) { setAviso(textoError(e)); }
  }
  const faltan = lista.filter((p) => p.activo && estadoStock(p) !== 'bien').length;
  const porRevisar = lista.filter((p) => p.activo && ['relleno', 'pierde'].includes(revisarPrecio(p.precioVenta, p.costo) ?? '')).length;
  const agotados = lista.filter((p) => p.activo && p.stock <= 0).length;
  const verGanancia = lista.some((p) => p.costo != null); // solo quien ve costos, en el celular de la administradora
  const [pedido, setPedido] = useState(false);

  if (abierto) {
    return <FormProducto producto={abierto === 'nuevo' ? null : abierto} codigo={codigoInicial} alCerrar={async () => { setAbierto(null); setCodigoInicial(''); await leer(); }} />;
  }

  const chip = (activo: boolean) => `min-h-10 shrink-0 rounded-m border-2 px-3 text-[14px] font-semibold ${activo ? 'border-azul bg-azul text-white' : 'border-linea bg-white text-texto'}`;
  return (
    <>
      <Cabecera titulo={soloFaltan ? 'Lo que se está acabando' : 'Productos'} />
      <div className="flex flex-col gap-3 p-3">
        <div className="flex gap-2">
          <div className="relative flex-1">
            <span className="pointer-events-none absolute top-3 left-3 text-suave"><IconoDR nombre="lupa" tam={22} /></span>
            <input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Buscar por nombre o código" aria-label="Buscar"
              className="h-12 w-full rounded-m border border-borde bg-white pr-3 pl-11 text-[16px] outline-none focus:outline-2 focus:outline-azul" />
          </div>
          {hayEscaner() && (
            <button onClick={escanearAqui} aria-label="Buscar con la cámara" className="grid h-12 w-12 shrink-0 place-items-center rounded-m bg-azul text-white">
              <IconoDR nombre="codigo" tam={24} />
            </button>
          )}
          {editar && <Boton variante="secundario" onClick={() => setAbierto('nuevo')} aria-label="Nuevo producto"><IcoMas tam={20} /> Nuevo</Boton>}
        </div>
        {aviso && <Mensaje tipo="error">{aviso}</Mensaje>}
        {editar && porRevisar > 0 && !soloFaltan && (
          <button onClick={() => irA('precios')} className="flex min-h-12 w-full items-center gap-2 rounded-m border-l-4 border-aviso bg-white px-3 text-left text-[14px] shadow-[0_1px_4px_rgba(0,0,0,.06)]" data-prueba="aviso-precios">
            <span className="flex-1"><b>{porRevisar}</b> producto{porRevisar === 1 ? '' : 's'} con el precio para revisar ($100 de relleno o vendiéndose por debajo del costo)</span>
            <span className="font-semibold text-azul">Revisar</span>
          </button>
        )}
        {editar && !soloFaltan && !texto && catalogo.todos().length < 40 && (
          <button onClick={() => irA('catalogo')} className="flex min-h-12 w-full items-center gap-2 rounded-m border-l-4 border-azul bg-white px-3 text-left text-[14px] shadow-[0_1px_4px_rgba(0,0,0,.06)]" data-prueba="ir-catalogo">
            <span className="flex-1">Agregue productos con nombre y foto desde el catálogo común</span>
            <span className="font-semibold text-azul">Ver</span>
          </button>
        )}
        {soloFaltan && faltan > 0 && <Boton variante="secundario" ancho onClick={() => setPedido(true)}>Armar pedido</Boton>}
        <div className="-mx-3 flex gap-2 overflow-x-auto px-3 pb-1" role="group" aria-label="Filtrar">
          <button className={chip(soloFaltan)} onClick={() => setSoloFaltan(!soloFaltan)}>
            Se acaban{faltan > 0 && ` (${faltan})`}
          </button>
          {agotados > 0 && <button className={chip(filtro === 'agotados')} onClick={() => setFiltro(filtro === 'agotados' ? '' : 'agotados')}>Agotados ({agotados})</button>}
          {verGanancia && <button className={chip(filtro === 'poco')} onClick={() => setFiltro(filtro === 'poco' ? '' : 'poco')}>Ganan poco</button>}
          {verGanancia && <button className={chip(filtro === 'sincosto')} onClick={() => setFiltro(filtro === 'sincosto' ? '' : 'sincosto')}>Sin costo</button>}
          <button className={chip(!cat)} onClick={() => setCat('')}>Todas</button>
          {cats.map((c) => <button key={c.id} className={chip(cat === c.id)} onClick={() => setCat(cat === c.id ? '' : c.id)}>{c.nombre}</button>)}
        </div>
        <ul className="flex flex-col gap-2">
          {visibles.map((p) => (
            <li key={p.id}>
              <button onClick={() => setAbierto(p)} className="flex min-h-16 w-full items-center gap-3 rounded-m bg-white p-2 pr-3 text-left shadow-[0_1px_4px_rgba(0,0,0,.06)]">
                <FotoProducto foto={p.foto} respaldo={p.fotoCategoria} />
                <span className="min-w-0 flex-1">
                  <span className={`block truncate font-semibold ${p.activo ? '' : 'text-suave line-through'}`}>{p.nombre}</span>
                  <span className={`text-[13px] ${estadoStock(p) === 'agotado' ? 'font-semibold text-error' : estadoStock(p) === 'poco' ? 'font-semibold text-aviso' : 'text-suave'}`}>
                    {estadoStock(p) === 'agotado' ? 'Agotado' : `Quedan ${stockTexto(p)}`}
                  </span>
                </span>
                <span className="text-right">
                  <span className="block font-semibold">{pesos(p.precioVenta)}</span>
                  {verGanancia && <GananciaChica precio={p.precioVenta} costo={p.costo} />}
                </span>
              </button>
            </li>
          ))}
          {pedido && <HojaPedido alCerrar={() => setPedido(false)} />}
          {visibles.length === 0 && <li className="py-8 text-center text-[14px] text-suave">
            {lista.length === 0 ? (editar ? 'Todavía no hay productos. Oprima «Nuevo».' : 'Todavía no hay productos.') : 'Nada coincide.'}
          </li>}
        </ul>
      </div>
    </>
  );
}

export function FormProducto({ producto, codigo: codigoInicial = '', alCerrar }: { producto: ProductoConStock | null; codigo?: string; alCerrar: () => void }) {
  const { db, usuario, tienda, recargarCatalogo, avisar } = useApp();
  const editar = puede(usuario, Permiso.EDITAR_PRODUCTOS);
  const verCosto = puede(usuario, Permiso.VER_COSTOS) && tienda.rol === 'ADMIN'; // el celular de la tendera no tiene costos
  const [cats, setCats] = useState<Categoria[]>([]);
  const inicial = useMemo(() => ({
    nombre: producto?.nombre ?? '', codigo: producto?.codigo ?? codigoInicial, categoriaId: producto?.categoriaId ?? '',
    unidad: producto?.unidad ?? ('UND' as Unidad), precio: producto ? String(producto.precioVenta) : '',
    costo: producto?.costo != null ? String(producto.costo) : '', minimo: producto ? String(producto.stockMinimo) : '',
    stock: '', activo: producto?.activo ?? true, entrada: '', contado: '', motivo: '', foto: producto?.foto ?? '',
    controla: producto?.controlaVence ?? false, venceInicial: '', costoEntrada: '', venceEntrada: '',
    paca: producto?.paca ? String(producto.paca) : '', codigoPaca: producto?.codigoPaca ?? '', fotoPaca: producto?.fotoPaca ?? '', precioPaca: producto?.precioPaca ? String(producto.precioPaca) : '',
    entradaPacas: false,
  }), []); // eslint-disable-line react-hooks/exhaustive-deps
  // lo que se dejó a medias (la app se cerró, una llamada, la cámara…) vuelve tal como estaba
  const guardado = useMemo(() => leerBorradorProducto(producto?.id ?? null), []); // eslint-disable-line react-hooks/exhaustive-deps
  const [d, setD] = useState(() => (guardado ? { ...inicial, ...(guardado.d as Partial<typeof inicial>) } : inicial));
  const [recuperado, setRecuperado] = useState(!!guardado);
  const [borrando, setBorrando] = useState(false);
  useEffect(() => formularioAbierto(), []);
  useEffect(() => {
    if (!editar) return;
    if (JSON.stringify(d) === JSON.stringify(inicial)) borrarBorradorProducto(producto?.id ?? null);
    else guardarBorradorProducto(producto?.id ?? null, d.nombre || producto?.nombre || '', d);
  }, [d]); // eslint-disable-line react-hooks/exhaustive-deps
  const [calculando, setCalculando] = useState(false);
  const [error, setError] = useState('');
  const [nuevaCat, setNuevaCat] = useState('');
  const [errorCat, setErrorCat] = useState('');
  const [delCatalogo, setDelCatalogo] = useState<'buscando' | 'si' | null>(null);
  useEffect(() => { listarCategorias(db).then(setCats); }, [db]);
  /** Producto nuevo con código: si está en el catálogo común, llegan solos el nombre, la foto, la categoría y el paquete. */
  async function delCatalogoComun(c: string) {
    if (producto || !c) return;
    setDelCatalogo('buscando');
    const k = await buscarEnCatalogo(c, db);
    if (!k) { setDelCatalogo(null); return; }
    const cs = await listarCategorias(db);
    // si la tienda no tiene esa categoría, queda lista para crearse al guardar (se puede cambiar)
    const cat = categoriaParecida(k.categoria, cs) || (k.categoria?.trim() ? '__nueva' : '');
    if (cat === '__nueva') setNuevaCat((n) => n || k.categoria!.trim());
    setD((x) => ({ ...x, nombre: x.nombre || k.nombre, codigo: k.codigo, foto: x.foto || k.foto || '', categoriaId: x.categoriaId || cat,
      paca: k.paca ? String(k.paca) : x.paca, codigoPaca: k.codigo_paca ?? x.codigoPaca }));
    setDelCatalogo('si');
  }
  useEffect(() => { if (codigoInicial) void delCatalogoComun(codigoInicial); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  /** Crea la categoría ahí mismo y la deja escogida. */
  async function crearCategoria(): Promise<string | null> {
    setErrorCat('');
    try {
      const c = await guardarCategoria(db, usuario, { nombre: nuevaCat });
      setCats(await listarCategorias(db));
      setD((x) => ({ ...x, categoriaId: c.id }));
      setNuevaCat('');
      return c.id;
    } catch (e) {
      setErrorCat(textoError(e));
      return null;
    }
  }
  const poner = (k: keyof typeof d) => (e: { target: { value: string } }) => setD({ ...d, [k]: e.target.value });
  const num = (s: string) => leerCantidad(s) || 0;
  /** Cómo se dice la cantidad según la medida: «cuántos», «cuántas libras», «cuántos kilos». */
  const cuantos = d.unidad === 'LB' ? 'cuántas libras' : d.unidad === 'KG' ? 'cuántos kilos' : 'cuántos';
  const cadaUno = d.unidad === 'LB' ? 'cada libra' : d.unidad === 'KG' ? 'cada kilo' : 'cada uno';

  async function guardar() {
    setError('');
    try {
      let categoriaId: string | null = d.categoriaId || null;
      if (d.categoriaId === '__nueva') {
        // escribió el nombre pero no tocó «Crear»: se crea al guardar
        if (!nuevaCat.trim()) { setErrorCat('Escriba el nombre de la categoría o escoja otra'); return; }
        categoriaId = await crearCategoria();
        if (!categoriaId) return;
      }
      const p = await guardarProducto(db, usuario, {
        id: producto?.id, nombre: d.nombre, codigo: d.codigo, categoriaId, unidad: d.unidad, precioVenta: leerPesos(d.precio),
        costo: d.costo ? leerPesos(d.costo) : null, stockMinimo: num(d.minimo), activo: d.activo, foto: d.foto || null, controlaVence: d.controla,
        paca: num(d.paca) > 1 ? num(d.paca) : null, codigoPaca: d.codigoPaca || null, fotoPaca: d.fotoPaca || null, precioPaca: d.precioPaca ? leerPesos(d.precioPaca) : null,
      }, producto ? 0 : num(d.stock), !producto && d.controla && num(d.stock) > 0 ? (d.venceInicial || null) : null);
      if (producto && d.contado.trim() !== '') {
        // el ajuste se calcula contra el stock de este celular: primero se trae lo último de la nube
        try {
          await sincronizarAhora(db);
        } catch {
          if (!window.confirm('No se pudo actualizar con la nube. El ajuste usará el inventario de este celular, que puede estar atrasado. ¿Seguir?')) return;
        }
        await ajustarInventario(db, usuario, p.id, num(d.contado), d.motivo || 'Conteo');
      } else if (producto && num(d.entrada) > 0) {
        if (d.controla && !d.venceEntrada) throw new Error('Escriba la fecha de vencimiento de lo que llegó');
        // con costo se saca el costo promedio (lo que había + lo que llegó); con fecha queda su lote
        const porPaca = d.entradaPacas && num(d.paca) > 1 ? num(d.paca) : 1; // llegaron pacas: se guardan en unidades
        await registrarEntrada(db, usuario, p.id, num(d.entrada) * porPaca, { costo: d.costoEntrada ? Math.round(leerPesos(d.costoEntrada) / porPaca) : null,
          vence: d.controla ? d.venceEntrada : null, motivo: 'Entrada de mercancía' });
      }
      await recargarCatalogo();
      borrarBorradorProducto(producto?.id ?? null);
      avisar(producto ? 'Producto guardado' : 'Producto creado');
      alCerrar();
    } catch (e) {
      setError(textoError(e));
    }
  }

  async function leerCodigo() {
    try {
      const c = (await escanear())?.replace(/\s+/g, '');
      if (c) { setD((x) => ({ ...x, codigo: c })); void delCatalogoComun(c); }
    } catch (e) {
      setError(textoError(e));
    }
  }

  return (
    <div className="min-h-full bg-fondo">
      <Barra titulo={producto ? (editar ? 'Editar producto' : producto.nombre) : 'Nuevo producto'} alVolver={alCerrar} />
      <fieldset disabled={!editar} className="flex flex-col gap-3 p-3">
        {recuperado && (
          <div className="flex items-center gap-2 rounded-m bg-[#E8F1FA] p-3 text-[14px]" role="status">
            <span className="flex-1">Se recuperó lo que había llenado{guardado ? ` (${new Date(guardado.guardado).toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit' })})` : ''}.</span>
            <button type="button" className="min-h-10 font-semibold text-error" onClick={() => { setD(inicial); setRecuperado(false); borrarBorradorProducto(producto?.id ?? null); }}>Descartar</button>
          </div>
        )}
        <Tarjeta className="flex flex-col gap-3">
          <div className="flex items-center gap-3">
            <FotoProducto foto={d.foto || null} respaldo={cats.find((c) => c.id === d.categoriaId)?.foto} tam={88} />
            {editar && <FotoEditor foto={d.foto} alCambiar={(foto) => setD((x) => ({ ...x, foto }))} alError={setError} />}
          </div>
          {delCatalogo === 'buscando' && <p className="text-[13px] text-suave">Buscando en el catálogo común…</p>}
          {delCatalogo === 'si' && <p className="text-[13px] font-semibold text-exito">✓ Nombre y foto del catálogo común. Revise y ponga su precio.</p>}
          <Campo etiqueta="Nombre" value={d.nombre} onChange={poner('nombre')} />
          <div className="flex items-end gap-2">
            <div className="flex-1"><Campo etiqueta="Código de barras (opcional)" value={d.codigo} onChange={poner('codigo')} inputMode="numeric" /></div>
            {hayEscaner() && editar && (
              <button onClick={leerCodigo} aria-label="Escanear código" className="grid h-12 w-12 place-items-center rounded-m bg-azul text-white"><IcoEscaner /></button>
            )}
          </div>
          <label className="block">
            <span className="mb-1 block text-[13px] font-semibold text-suave">Categoría</span>
            <select value={d.categoriaId} onChange={poner('categoriaId')} className="h-12 w-full rounded-m border border-borde bg-white px-3 text-[16px]">
              <option value="">Sin categoría</option>
              {cats.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
              <option value="__nueva">+ Categoría nueva…</option>
            </select>
          </label>
          {d.categoriaId === '__nueva' && (
            <div className="flex flex-col gap-1 rounded-m bg-fondo p-3">
              <div className="flex items-end gap-2">
                <div className="flex-1">
                  <Campo etiqueta="Nombre de la categoría nueva" value={nuevaCat} autoFocus error={errorCat || undefined}
                    onChange={(e) => { setNuevaCat(e.target.value); setErrorCat(''); }}
                    onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void crearCategoria(); } }} placeholder="Ej.: Granos" />
                </div>
                <Boton variante="secundario" className={errorCat ? 'mb-6' : ''} disabled={!nuevaCat.trim()} onClick={() => void crearCategoria()}>Crear</Boton>
              </div>
              <button className="self-start text-[14px] font-semibold text-azul" onClick={() => { setD({ ...d, categoriaId: '' }); setNuevaCat(''); setErrorCat(''); }}>
                Cancelar
              </button>
            </div>
          )}
          <div role="radiogroup" aria-label="Se vende por" className="grid grid-cols-3 gap-2">
            {UNIDADES.map(({ u, texto }) => (
              <button key={u} role="radio" aria-checked={d.unidad === u} onClick={() => setD({ ...d, unidad: u })}
                className={`min-h-12 rounded-m border-2 font-semibold ${d.unidad === u ? 'border-azul text-azul' : 'border-borde text-suave'}`}>{texto}</button>
            ))}
          </div>
        </Tarjeta>
        <Tarjeta className="flex flex-col gap-3">
          <Campo etiqueta={d.unidad === 'UND' ? 'Precio de venta' : `Precio de venta por ${d.unidad === 'LB' ? 'libra' : 'kilo'}`}
            value={verPesos(d.precio)} onChange={poner('precio')} inputMode="numeric" />
          {d.precio && leerPesos(d.precio) <= 100 && <Mensaje tipo="aviso">Un precio de {pesos(leerPesos(d.precio))} parece de relleno: escriba el precio real para que la ganancia salga bien.</Mensaje>}
          {verCosto && leerPesos(d.costo) > 0 && leerPesos(d.precio) > 100 && leerPesos(d.precio) < leerPesos(d.costo) && (
            <Mensaje tipo="error">Se vende por debajo del costo: pierde {pesos(leerPesos(d.costo) - leerPesos(d.precio))} en cada uno.</Mensaje>
          )}
          {verCosto && <Campo etiqueta={producto?.costoAprox && leerPesos(d.costo) === producto.costo ? 'Precio de compra (costo) ≈ aproximado' : 'Precio de compra (costo)'} value={verPesos(d.costo)} onChange={poner('costo')}
            inputMode="numeric" nota={leerPesos(d.costo) > 0 && leerPesos(d.precio) > 0
              ? `Ganancia: ${pesos(leerPesos(d.precio) - leerPesos(d.costo))} por ${d.unidad === 'UND' ? 'unidad' : d.unidad.toLowerCase()} · ${ganancia(leerPesos(d.precio), leerPesos(d.costo))?.sobreVenta ?? 0} %` : undefined} />}
          {editar && <Boton variante="texto" onClick={() => setCalculando(true)}>Calculadora de precio</Boton>}
        </Tarjeta>
        <Tarjeta className="flex flex-col gap-3">
          <Campo etiqueta="¿Viene en paca? ¿De cuántas unidades?" value={d.paca} onChange={poner('paca')} inputMode="numeric" placeholder="Ej.: 6, 12, 30"
            nota="El inventario se lleva por unidades; la paca sirve para registrar lo que llega y vender la paca completa." />
          {num(d.paca) > 1 && <>
            <div className="flex items-end gap-2">
              <div className="flex-1"><Campo etiqueta="Código de barras de la paca (opcional)" value={d.codigoPaca} onChange={poner('codigoPaca')} inputMode="numeric" /></div>
              {hayEscaner() && editar && (
                <button onClick={async () => { try { const c = await escanear(); if (c) setD((x) => ({ ...x, codigoPaca: c })); } catch (e) { setError(textoError(e)); } }}
                  aria-label="Escanear código de la paca" className="grid h-12 w-12 place-items-center rounded-m bg-azul text-white"><IcoEscaner /></button>
              )}
            </div>
            <Campo etiqueta="Precio de la paca completa (opcional)" value={verPesos(d.precioPaca)} onChange={poner('precioPaca')} inputMode="numeric"
              nota={leerPesos(d.precio) > 0 ? `${d.paca} sueltas valen ${pesos(Math.round(num(d.paca) * leerPesos(d.precio)))}. Vacío = se cobra por unidad.` : undefined} />
            <div className="flex flex-col gap-1" data-prueba="foto-paca">
              <span className="text-[14px] font-semibold">Foto de la paca (opcional)</span>
              <div className="flex items-center gap-3">
                <FotoProducto foto={d.fotoPaca || null} respaldo={d.foto || null} tam={72} />
                {editar && <FotoEditor foto={d.fotoPaca} de="de la paca" alCambiar={(fotoPaca) => setD((x) => ({ ...x, fotoPaca }))} alError={setError} />}
              </div>
              {!d.fotoPaca && <span className="text-[13px] text-suave">Sin foto de la paca se muestra la de la unidad.</span>}
            </div>
          </>}
        </Tarjeta>
        <Tarjeta className="flex flex-col gap-3">
          {producto
            ? <p className="text-[15px]">Quedan <b>{stockTexto(producto)}</b></p>
            : <Campo etiqueta={`¿${cuantos[0].toUpperCase() + cuantos.slice(1)} hay ahora?`} value={d.stock} onChange={poner('stock')} inputMode="decimal" />}
          {editar && (
            <label className="flex min-h-11 items-start gap-2">
              <input type="checkbox" checked={d.controla} onChange={(e) => setD({ ...d, controla: e.target.checked })} className="mt-0.5 h-5 w-5 accent-azul" />
              <span>Controlar vencimiento<span className="block text-[13px] text-suave">Cada llegada guarda su fecha; al vender sale primero lo que vence primero.</span></span>
            </label>
          )}
          {!producto && d.controla && num(d.stock) > 0 && <Campo etiqueta="¿Cuándo vence lo que hay?" type="date" value={d.venceInicial} onChange={poner('venceInicial')} />}
          {producto && editar && num(d.paca) > 1 && (
            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Cómo llegó">
              {([[false, 'Llegaron unidades'], [true, `Llegaron pacas de ${d.paca}`]] as const).map(([k, t]) => (
                <button key={t} role="radio" aria-checked={d.entradaPacas === k} onClick={() => setD({ ...d, entradaPacas: k })}
                  className={`min-h-11 rounded-m border-2 text-[13px] font-semibold ${d.entradaPacas === k ? 'border-azul text-azul' : 'border-linea'}`}>{t}</button>
              ))}
            </div>
          )}
          {producto && editar && <Campo etiqueta={d.entradaPacas ? 'Llegó mercancía: ¿cuántas pacas?' : `Llegó mercancía: ¿${cuantos} entraron?`} value={d.entrada} onChange={poner('entrada')} inputMode="decimal"
            nota={d.entradaPacas && num(d.entrada) > 0 ? `Son ${String(num(d.entrada) * num(d.paca)).replace('.', ',')} unidades.` : 'Si viene con factura de un proveedor, mejor regístrela en Compras.'} />}
          {producto && editar && num(d.entrada) > 0 && verCosto && (
            <Campo etiqueta={d.entradaPacas ? '¿A cuánto le costó cada paca? (opcional)' : `¿A cuánto le costó ${cadaUno}? (opcional)`} value={verPesos(d.costoEntrada)} onChange={poner('costoEntrada')}
              inputMode="numeric" nota={d.entradaPacas && leerPesos(d.costoEntrada) > 0 ? `Cada unidad sale a ${pesos(costoPorUnidad(leerPesos(d.costoEntrada), num(d.paca)))}. Se promedia con lo que ya había.` : 'Se promedia con lo que ya había para que la ganancia salga exacta.'} />
          )}
          {producto && editar && num(d.entrada) > 0 && d.controla && <Campo etiqueta="¿Cuándo vence lo que llegó?" type="date" value={d.venceEntrada} onChange={poner('venceEntrada')} />}
          {producto && editar && <>
            <Campo etiqueta={`Conteo: ¿${cuantos} hay de verdad?`} value={d.contado} onChange={poner('contado')} inputMode="decimal"
              nota="Deja el inventario en lo que contó (por pérdidas, daños o errores)." />
            {d.contado.trim() !== '' && <Campo etiqueta="Motivo del ajuste" value={d.motivo} onChange={poner('motivo')} placeholder="Ej.: se dañaron 2" />}
          </>}
          <Campo etiqueta="Avisar cuando queden" value={d.minimo} onChange={poner('minimo')} inputMode="decimal" nota="Deje 0 para no avisar." />
          {producto && (
            <label className="flex min-h-12 items-center gap-2">
              <input type="checkbox" checked={d.activo} onChange={(e) => setD({ ...d, activo: e.target.checked })} className="h-5 w-5 accent-azul" />
              Se sigue vendiendo
            </label>
          )}
        </Tarjeta>
        {producto && <ExtrasProducto producto={producto} controla={d.controla} verCosto={verCosto} editar={editar}
          minimo={num(d.minimo)} alSugerirMinimo={(m) => setD((x) => ({ ...x, minimo: String(m) }))} />}
        {calculando && (
          <Hoja titulo="Calculadora de precio" alCerrar={() => setCalculando(false)}>
            <Calculadora unidad={d.unidad === 'UND' ? 'und' : d.unidad.toLowerCase()} inicial={{ costo: leerPesos(d.costo) || null, precio: leerPesos(d.precio) || null, paca: num(d.paca) > 1 ? num(d.paca) : null }}
              alUsar={({ precio, costo }) => { setD((x) => ({ ...x, precio: String(precio), costo: verCosto ? String(costo) : x.costo })); setCalculando(false); }} />
          </Hoja>
        )}
        {error && <Mensaje tipo="error">{error}</Mensaje>}
        {editar && <Boton variante="principal" ancho onClick={guardar}>Guardar</Boton>}
        {producto && editar && <Boton variante="texto" ancho className="text-error" onClick={() => setBorrando(true)}>Borrar producto</Boton>}
      </fieldset>
      {borrando && producto && (
        <Hoja titulo={`¿Borrar «${producto.nombre}»?`} alCerrar={() => setBorrando(false)}>
          <div className="flex flex-col gap-3">
            <p className="text-[14px]">Ya no saldrá en la lista ni se podrá vender. Las ventas y compras pasadas se conservan.</p>
            {producto.stock > 0 && <Mensaje tipo="aviso">Todavía hay {stockTexto(producto)} en el inventario.</Mensaje>}
            <Boton variante="peligro" ancho onClick={async () => {
              try {
                await borrarProducto(db, usuario, producto.id);
                borrarBorradorProducto(producto.id);
                await recargarCatalogo();
                avisar('Producto borrado');
                alCerrar();
              } catch (e) { setError(textoError(e)); setBorrando(false); }
            }}>Sí, borrar</Boton>
            <Boton variante="texto" ancho onClick={() => setBorrando(false)}>No</Boton>
          </div>
        </Hoja>
      )}
    </div>
  );
}

/** Lotes con su vencimiento, «Se dañó / se perdió» y cómo se ha vendido el producto (gráfica de 12 semanas). */
function ExtrasProducto({ producto, controla, verCosto, editar, minimo, alSugerirMinimo }: { producto: ProductoConStock; controla: boolean; verCosto: boolean; editar: boolean;
  minimo: number; alSugerirMinimo: (m: number) => void }) {
  const { db, usuario, recargarCatalogo, avisar } = useApp();
  const [lotes, setLotes] = useState<Awaited<ReturnType<typeof lotesDe>> | null>(null);
  const [ritmo, setRitmo] = useState<RitmoProducto | null>(null);
  const [stock, setStock] = useState(producto.stock);
  const [perdida, setPerdida] = useState(false);
  const hoy = dia(ahora());
  const leer = async () => {
    const s = await stockDe(db, producto.id);
    setStock(s);
    setLotes(await lotesDe(db, producto.id));
    setRitmo(await ritmoProducto(db, producto.id, hoy, s, 12, verCosto));
  };
  useEffect(() => { void leer(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const u = producto.unidad === 'UND' ? 'und' : producto.unidad.toLowerCase();
  const n = (x: number) => String(x).replace('.', ',');

  async function retirar(loteId: string) {
    try {
      const q = await retirarVencido(db, usuario, producto.id, loteId);
      avisar(`Se retiraron ${n(q)} ${u} vencidos (cuentan como pérdida)`);
      await recargarCatalogo();
      await leer();
    } catch (e) { avisar(textoError(e), 'error'); }
  }

  return (
    <>
      {(controla || (lotes?.lotes.length ?? 0) > 0) && lotes && (
        <Tarjeta>
          <TituloSeccion>Vencimientos</TituloSeccion>
          {lotes.lotes.length === 0 && <p className="text-[14px] text-suave">Todavía no hay lotes con fecha. Al registrar lo que llega se pide la fecha.</p>}
          <ul className="flex flex-col gap-1.5 text-[14px]">
            {lotes.lotes.map((l) => {
              const dias = diasEntre(hoy, l.vence);
              const clase = dias < 0 ? 'text-error' : dias <= 7 ? 'text-error' : dias <= 30 ? 'text-aviso' : 'text-suave';
              return (
                <li key={l.id} className="flex items-center justify-between gap-2">
                  <span><b>{n(l.quedan)} {u}</b> · vence {fechaCorta(l.vence)} <b className={clase}>{dias < 0 ? '(vencido)' : dias === 0 ? '(hoy)' : `(en ${dias} día${dias === 1 ? '' : 's'})`}</b></span>
                  {dias < 0 && editar && <button className="min-h-10 shrink-0 font-semibold text-error" onClick={() => void retirar(l.id)}>Retirar</button>}
                </li>
              );
            })}
            {lotes.sinFecha > 0 && <li className="text-suave">{n(lotes.sinFecha)} {u} sin fecha registrada</li>}
          </ul>
        </Tarjeta>
      )}
      {editar && stock > 0 && <Boton variante="texto" ancho onClick={() => setPerdida(true)}>Se dañó / se venció / se perdió</Boton>}
      {ritmo && (
        <Tarjeta>
          <TituloSeccion>Cómo se vende</TituloSeccion>
          <Barras titulo={`Ventas de ${producto.nombre} por semana`} etiquetas={ritmo.semanas.map((s) => fechaCorta(s.desde).replace('.', ''))}
            series={[{ nombre: 'Unidades', color: AZUL }]} valores={[ritmo.semanas.map((s) => s.cantidad)]} formato={(x) => n(Math.round(x * 10) / 10)}
            valorTexto={(x) => `${n(x)} ${u}`} detalle={(i) => `Semana del ${fechaCorta(ritmo.semanas[i].desde)}`} marcarCada={3} alto={150} />
          <dl className="mt-1 grid grid-cols-2 gap-y-1 text-[14px]">
            <dt className="text-suave">Se venden por semana</dt><dd className="text-right font-semibold">{n(ritmo.porSemana)} {u}</dd>
            <dt className="text-suave">Lo que hay alcanza para</dt>
            <dd className={`text-right font-semibold ${ritmo.alcanzaDias !== null && ritmo.alcanzaDias <= 7 ? 'text-aviso' : ''}`}>
              {ritmo.alcanzaDias === null ? 'No se ha vendido' : `${ritmo.alcanzaDias} días`}
            </dd>
            {editar && minimo === 0 && minimoSugerido(ritmo.porSemana) > 0 && (
              <dd className="col-span-2 mt-1 rounded-m bg-fondo p-2 text-[13px]">
                No tiene aviso de «se está acabando». Se vende como {n(ritmo.porSemana)} {u} por semana:{' '}
                <button className="font-semibold text-azul" onClick={() => alSugerirMinimo(minimoSugerido(ritmo.porSemana))}>
                  avisar cuando queden {minimoSugerido(ritmo.porSemana)}</button> (luego toque Guardar).
              </dd>
            )}
            {verCosto && <><dt className="text-suave">Ganancia (12 semanas)</dt><dd className="text-right font-semibold">{ritmo.semanas.some((s) => s.ganancia === null && s.ventas > 0)
              ? 'Falta el costo' : pesos(ritmo.semanas.reduce((a, s) => a + (s.ganancia ?? 0), 0))}</dd></>}
          </dl>
        </Tarjeta>
      )}
      {perdida && <HojaPerdida producto={producto} stock={stock} alCerrar={async (hecho) => {
        setPerdida(false);
        if (hecho) { avisar(hecho); await recargarCatalogo(); await leer(); }
      }} />}
    </>
  );
}

function HojaPerdida({ producto, stock, alCerrar }: { producto: ProductoConStock; stock: number; alCerrar: (hecho?: string) => void }) {
  const { db, usuario } = useApp();
  const [cantidad, setCantidad] = useState('');
  const [motivo, setMotivo] = useState('Se dañó');
  const [error, setError] = useState('');
  const u = producto.unidad === 'UND' ? 'und' : producto.unidad.toLowerCase();
  async function guardar() {
    setError('');
    try {
      const q = leerCantidad(cantidad) || 0;
      await registrarPerdida(db, usuario, producto.id, q, motivo);
      alCerrar(`Salieron ${cantidad} ${u} por «${motivo.toLowerCase()}». Cuenta como pérdida.`);
    } catch (e) { setError(textoError(e)); }
  }
  return (
    <Hoja titulo="Se dañó, se venció o se perdió" alCerrar={() => alCerrar()}>
      <div className="flex flex-col gap-3">
        <p className="text-[14px] text-suave">Sale del inventario y su costo se cuenta como pérdida en las finanzas. Hay {String(stock).replace('.', ',')} {u}.</p>
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Qué pasó">
          {['Se dañó', 'Se venció', 'Se perdió', 'Consumo de la casa', ...(producto.unidad !== 'UND' ? ['Merma (se secó o se recortó)'] : [])].map((m) => (
            <button key={m} role="radio" aria-checked={motivo === m} onClick={() => setMotivo(m)}
              className={`min-h-11 rounded-m border-2 px-3 text-[14px] font-semibold ${motivo === m ? 'border-azul text-azul' : 'border-linea bg-white'}`}>{m}</button>
          ))}
        </div>
        <Campo etiqueta={`¿Cuánto salió? (${u})`} value={cantidad} onChange={(e) => setCantidad(e.target.value)} inputMode="decimal" />
        {error && <Mensaje tipo="error">{error}</Mensaje>}
        <Boton variante="principal" ancho onClick={guardar}>Sacar del inventario</Boton>
      </div>
    </Hoja>
  );
}

/** «Gana $ 900 · 26 %» debajo del precio, con color si deja poco o se pierde. */
function GananciaChica({ precio, costo }: { precio: number; costo: number | null }) {
  const g = ganancia(precio, costo ?? 0);
  const nivel = nivelGanancia(g);
  if (nivel === 'sin-costo') return <span className="block text-[12px] text-suave">sin costo</span>;
  const clase = nivel === 'pierde' ? 'text-error font-semibold' : nivel === 'poco' ? 'text-aviso font-semibold' : 'text-exito';
  return <span className={`block text-[12px] ${clase}`}>{nivel === 'pierde' ? `¡Pierde ${pesos(-g!.pesos)}!` : `Gana ${pesos(g!.pesos)} · ${g!.sobreVenta} %`}</span>;
}

/** Lo que hay que pedir para que alcance dos semanas (en pacas si viene en paca), para mandarlo por WhatsApp. */
function HojaPedido({ alCerrar }: { alCerrar: () => void }) {
  const { db, usuario, tienda } = useApp();
  const [lineas, setLineas] = useState<LineaPedido[] | null>(null);
  useEffect(() => { pedidoSugerido(db, usuario, dia(ahora())).then(setLineas); }, [db, usuario]);
  const num = (x: number) => String(x).replace('.', ',');
  return (
    <Hoja titulo="Pedido sugerido" alCerrar={alCerrar}>
      <p className="mb-2 text-[13px] text-suave">Para que alcance unas dos semanas, según lo que se vende. Revíselo antes de mandarlo.</p>
      {lineas === null ? <p className="text-suave">Calculando…</p> : lineas.length === 0 ? <p>No hay nada por pedir.</p> : (
        <>
          <ul className="flex flex-col gap-1 text-[14px]" data-prueba="pedido">
            {lineas.map((l) => (
              <li key={l.productoId} className="flex justify-between gap-2 border-b border-linea py-1.5">
                <span className="min-w-0 truncate">{l.nombre} <span className="text-suave">· hay {num(Math.max(l.hay, 0))}</span></span>
                <b className="shrink-0">{l.pacas ? `${l.pacas} paca${l.pacas === 1 ? '' : 's'} (${num(l.pedir)})` : num(l.pedir)}</b>
              </li>
            ))}
          </ul>
          <Boton variante="principal" ancho className="mt-3" onClick={() => void compartirTexto('Pedido', textoPedido(lineas, tienda.tienda)).catch(() => {})}>Mandar por WhatsApp</Boton>
        </>
      )}
    </Hoja>
  );
}
