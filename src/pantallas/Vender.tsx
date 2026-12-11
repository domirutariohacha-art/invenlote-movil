import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AvisoSolicitudesFamilia, PagosFamilia } from '../componentes/PagosFamilia';
import { AvisoSinEnviar } from '../componentes/AvisoSinEnviar';
import { AvisoPedidosWeb } from '../componentes/PedidosWeb';
import type { PedidoWeb } from '../nucleo/paginaWeb';
import { usarEscritorio } from '../plataforma/pantalla';
import { Cabecera } from '../componentes/Cabecera';
import { Boton, Campo, Hoja, Mensaje, Tarjeta } from '../componentes/ui';
import { IcoChev, IcoEspera, IcoMas, IcoMenos, IcoX, IconoDR } from '../componentes/iconos';
import { FotoProducto, FormProducto } from './Productos';
import { usarPresion } from '../componentes/presion';
import { buscarProducto, listarCategorias, type Categoria, type ProductoConStock } from '../nucleo/productos';
import { Carrito } from '../nucleo/carrito';
import { pesos, leerPesos, verPesos } from '../nucleo/pesos';
import { enPacas } from '../nucleo/precios';
import { granelPorCantidad, leerCantidad } from '../nucleo/granel';
import type { Producto } from '../nucleo/productos';
import { guardarCarritoActual, guardarEnEspera, leerCarritoActual, listarEnEspera, numeroQueSigue, primeroQueNoAlcanza, retomar, textoNoAlcanza } from '../nucleo/ventas';
import { Permiso, puede } from '../nucleo/permisos';
import { turnoAbierto, turnosAbiertosDeOtros, type Turno, type TurnoDeOtro } from '../nucleo/turnos';
import { hayEscaner } from '../plataforma/escaner';
import { EscanerSeguido } from './EscanerSeguido';
import { rapidosSinCodigo } from '../nucleo/reportes';
import { alertasTrasVenta, resumenAlertas } from '../nucleo/alertas';
import { textoError, useApp } from './contexto';
import Cobrar from './Cobrar';
import type { Ruta } from './contexto';

const UNIDAD: Record<string, string> = { UND: 'und', LB: 'lb', KG: 'kg' };
const cant = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(3).replace(/0+$/, '').replace('.', ','));

export default function Vender({ irA }: { irA: (r: Ruta) => void }) {
  const { db, usuario, catalogo, avisar } = useApp();
  const [carrito, setCarrito] = useState(() => new Carrito());
  const [, setVersion] = useState(0); // para repintar cuando cambia el carrito
  const [texto, setTexto] = useState('');
  const [turno, setTurno] = useState<Turno | null | undefined>(undefined);
  const [granel, setGranel] = useState<Producto | null>(null);
  const [editando, setEditando] = useState<number | null>(null);
  const [cobrando, setCobrando] = useState(false);
  const [espera, setEspera] = useState<{ id: string; nombre: string }[] | null>(null);
  const [cancelando, setCancelando] = useState(false);
  const [error, setError] = useState('');
  const buscador = useRef<HTMLInputElement>(null);
  const [camara, setCamara] = useState(false);
  const [agotado, setAgotado] = useState<{ p: Producto; texto: string } | null>(null);
  const [alertas, setAlertas] = useState<{ agotados: number; seAcaban: number }>({ agotados: 0, seAcaban: 0 });
  useEffect(() => { resumenAlertas(db, usuario).then((r) => setAlertas({ agotados: r.agotados.length, seAcaban: r.seAcaban.length })).catch(() => {}); }, [db, usuario, catalogo]);
  const [rapidos, setRapidos] = useState<{ id: string; nombre: string }[]>([]);
  const [cats, setCats] = useState<Categoria[]>([]);
  const [grilla, setGrilla] = useState<Categoria | null>(null);
  const escritorio = usarEscritorio();
  const [ficha, setFicha] = useState<ProductoConStock | null>(null);
  useEffect(() => { listarCategorias(db).then((l) => setCats(l.filter((c) => (c.productos ?? 0) > 0))).catch(() => {}); }, [db, catalogo]);
  /** Mantener presionado un producto: se abre para cambiarle precio, foto o lo que haga falta. */
  async function abrirFicha(p: Producto) {
    try { setFicha(await buscarProducto(db, usuario, p.id)); } catch (e) { setError(textoError(e)); }
  }
  /** Agregar desde la cuadrícula (sin abrir el teclado). */
  function agregarDirecto(p: Producto) {
    if (queda(p) <= 0) return setAgotado({ p, texto: textoNoAlcanza(p.nombre, hayDe(p.id) ?? 0, p.unidad) });
    if (p.unidad !== 'UND') { setGrilla(null); setGranel(p); } else vender((c) => c.agregar(p), p);
  }
  useEffect(() => { rapidosSinCodigo(db, 10).then(setRapidos).catch(() => {}); }, [db, catalogo]);
  const conCamara = hayEscaner() || (import.meta.env.DEV && location.search.includes('demo')); // en pruebas se muestra igual

  /** Sin turno propio, la administradora vende en la caja que tenga abierta otra persona (si hay varias, escoge). */
  const [cajas, setCajas] = useState<TurnoDeOtro[]>([]);
  const [deOtra, setDeOtra] = useState<TurnoDeOtro | null>(null);
  async function buscarCaja() {
    const propio = await turnoAbierto(db, usuario);
    if (propio) { setDeOtra(null); setCajas([]); setTurno(propio); return; }
    const otras = await turnosAbiertosDeOtros(db, usuario);
    setCajas(otras);
    if (otras.length === 1) { setDeOtra(otras[0]); setTurno(otras[0]); return; }
    setDeOtra(null);
    setTurno(null);
  }
  useEffect(() => {
    void buscarCaja();
    leerCarritoActual(db).then(setCarrito); // si la app se cerró a mitad de una venta, se recupera
  }, [db, usuario]);

  /** Cuánto hay de un producto según este celular (sin contar lo que va en la venta). */
  const hayDe = (id: string) => (catalogo.deId(id) as ProductoConStock | undefined)?.stock;

  /**
   * Cambia la venta. Si con el cambio se pide más de lo que hay, no se hace y devuelve el aviso
   * («Solo quedan 3 de Aceite»). Quitar o bajar siempre se puede.
   */
  const aplicar = (f: (c: Carrito) => void): string | null => {
    const antes = Carrito.deJson(carrito.aJson());
    let problema: string | null = null;
    try {
      f(carrito);
      problema = primeroQueNoAlcanza(carrito, hayDe, antes);
    } catch (e) {
      problema = textoError(e);
    }
    if (problema) carrito.lineas = antes.lineas;
    setError(problema ?? '');
    setVersion((v) => v + 1);
    void guardarCarritoActual(db, carrito);
    return problema;
  };
  const cambio = async (f: (c: Carrito) => void) => { aplicar(f); };
  /** Agregar un producto: si no alcanza, sale la hoja de «No hay» (con el botón para registrar lo que llegó). */
  const vender = (f: (c: Carrito) => void, p: Producto) => {
    const problema = aplicar(f);
    if (problema && !/^Escoja|^La cantidad/.test(problema)) { setError(''); setAgotado({ p, texto: problema }); }
    return problema;
  };

  // en el computador los productos quedan a la vista, como en DomiRuta: «Todos» o los de la categoría escogida
  const enGrilla = escritorio ? grilla : null;
  const productosDe = (c: Categoria | null) => catalogo.todos().filter((p) => (c ? p.categoriaId === c.id : true) && p.activo).sort((a, b) => a.nombre.localeCompare(b.nombre));
  const [numero, setNumero] = useState('');
  useEffect(() => { if (escritorio && !cobrando) void numeroQueSigue(db).then(setNumero).catch(() => {}); }, [db, escritorio, cobrando]);
  useEffect(() => {
    if (!escritorio) return;
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'F2') { e.preventDefault(); if (!carrito.vacio()) setCobrando(true); }
      else if (e.key === 'F3') { e.preventDefault(); buscador.current?.focus(); }
      else if (e.key === 'F4') { e.preventDefault(); void listarEnEspera(db).then(setEspera); }
    };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  });

  const resultados = useMemo(() => (texto.trim() ? catalogo.buscar(texto, 20) : []), [texto, catalogo]);

  /** Lo que hay de un producto en este momento (lo que había menos lo que ya va en esta venta). */
  const queda = (p: Producto) => ((p as ProductoConStock).stock ?? Infinity) - carrito.lineas.filter((l) => l.productoId === p.id).reduce((s, l) => s + l.cantidad, 0);

  function escoger(p: Producto, paca = false) {
    setTexto('');
    // no se vende lo que no hay: sale el aviso (y quien puede, registra ahí mismo lo que llegó)
    if (queda(p) <= 0) return setAgotado({ p, texto: textoNoAlcanza(p.nombre, hayDe(p.id) ?? 0, p.unidad) });
    if (paca) {
      if (p.paca && queda(p) < p.paca) {
        return setAgotado({ p, texto: `Solo quedan ${String(queda(p)).replace('.', ',')} de ${p.nombre}: no alcanza para la paca de ${p.paca}.` });
      }
      vender((c) => c.agregarPaca(p), p);
    } else if (p.unidad !== 'UND') setGranel(p);
    else vender((c) => c.agregar(p), p);
    buscador.current?.focus();
  }

  // Un lector de códigos USB o Bluetooth escribe el código y Enter (el código de la paca vende la paca completa)
  function alEnter() {
    const leido = catalogo.leerCodigo(texto);
    if (leido) return escoger(leido.producto, leido.paca);
    if (resultados.length === 1) return escoger(resultados[0]);
    if (/^\d{6,}$/.test(texto.trim())) setError(`No hay ningún producto con el código ${texto.trim()}`);
  }

  /** Un pedido de la página web pasa a la venta (con el precio de hoy); si algo no alcanza, no se pasa nada. */
  function pasarPedidoWeb(ped: PedidoWeb): string | null {
    const prod = (l: PedidoWeb['lineas'][number]) => catalogo.deId(l.producto_id) ?? catalogo.todos().find((x) => x.nombre === l.nombre);
    const faltan = ped.lineas.filter((l) => !prod(l));
    if (faltan.length) return `Este celular no tiene ${faltan.map((l) => l.nombre).join(', ')}. Sincronice y vuelva a intentar.`;
    return aplicar((c) => { for (const l of ped.lineas) c.agregar(prod(l)!, l.cantidad); });
  }

  async function dejarEnEspera() {
    const nombre = window.prompt('¿A nombre de quién? (opcional)') ?? '';
    try {
      await guardarEnEspera(db, carrito, nombre);
      await cambio((c) => c.vaciar());
      avisar('Venta guardada en espera');
    } catch (e) {
      setError(textoError(e));
    }
  }

  if (turno === null && cajas.length > 1) {
    return (
      <>
        <Cabecera titulo="Vender" />
        <div className="p-4">
          <Tarjeta className="flex flex-col gap-3">
            <p className="font-titulo text-[16px] font-semibold">¿En qué caja entra la plata?</p>
            <p className="text-[14px] text-suave">Hay varias cajas abiertas. La venta queda a su nombre y se suma a la caja que escoja.</p>
            {cajas.map((c) => (
              <Boton key={c.id} variante="secundario" ancho onClick={() => { setDeOtra(c); setTurno(c); }}>Caja de {c.nombre}</Boton>
            ))}
          </Tarjeta>
        </div>
      </>
    );
  }
  if (turno === null) {
    return (
      <>
        <Cabecera titulo="Vender" />
        <div className="p-4">
          <Tarjeta className="flex flex-col gap-3">
            <p className="font-titulo text-[16px] font-semibold">Primero abra su turno</p>
            <p className="text-[14px] text-suave">Así al final del día se sabe cuánta plata debe haber en la caja.</p>
            {usuario.rol === 'ADMIN' && (
              <p className="text-[14px] text-suave">Si la cajera ya abrió la caja en su celular, sincronice este celular y la venta entrará en la caja de ella.</p>
            )}
            <Boton variante="principal" onClick={() => irA('turno')}>Ir a abrir el turno</Boton>
            {usuario.rol === 'ADMIN' && <Boton variante="texto" onClick={() => irA('nube')}>Sincronizar</Boton>}
          </Tarjeta>
        </div>
      </>
    );
  }

  return (
    <div className="flex min-h-full flex-col lg:grid lg:h-full lg:min-h-0 lg:grid-cols-[minmax(0,1fr)_340px] xl:grid-cols-[minmax(0,1fr)_400px] lg:grid-rows-[auto_minmax(0,1fr)]">
      <div className="contents lg:col-span-2 lg:block"><Cabecera titulo="Vender" /></div>
      {/* en el computador: a la izquierda buscar y los productos; a la derecha la venta */}
      <div className="contents lg:flex lg:min-h-0 lg:flex-col lg:overflow-y-auto lg:pb-6">
      <div className="flex flex-col gap-2 px-3 pt-3 empty:hidden lg:px-6"><AvisoSinEnviar /><AvisoPedidosWeb alPasar={pasarPedidoWeb} /><PagosFamilia /><AvisoSolicitudesFamilia /></div>
      {deOtra && (
        <p className="mx-3 mt-3 flex items-center gap-2 rounded-m bg-[#E8F1FA] px-3 py-2 text-[14px]" data-prueba="caja-de-otra">
          <span className="flex-1">La plata entra a la <b>caja de {deOtra.nombre}</b>. La venta queda a su nombre.</span>
          {cajas.length > 1 && <button className="min-h-10 font-semibold text-azul" onClick={() => { setDeOtra(null); setTurno(null); }}>Cambiar</button>}
        </p>
      )}
      <div className="sticky top-14 z-[5] bg-fondo px-3 pt-3 lg:top-0 lg:px-6 lg:pt-5 lg:pb-1">
        <div className="flex gap-2">
          <div className="relative flex-1">
            <span className="pointer-events-none absolute top-3 left-3 text-suave"><IconoDR nombre="lupa" tam={22} /></span>
            <input ref={buscador} value={texto} onChange={(e) => { setTexto(e.target.value); setError(''); }}
              onKeyDown={(e) => e.key === 'Enter' && alEnter()} placeholder={escritorio ? 'Escanee el código o escriba el nombre   (F3)' : 'Buscar o escribir el código'} aria-label="Buscar producto"
              className="h-12 w-full rounded-m border border-borde bg-white pr-3 pl-11 text-[16px] outline-none focus:outline-2 focus:outline-azul" />
          </div>
          {conCamara && (
            <button onClick={() => { setError(''); setCamara(true); }} aria-label="Escanear con la cámara"
              className="grid h-12 w-12 place-items-center rounded-m bg-azul text-white"><IconoDR nombre="codigo" tam={24} /></button>
          )}
        </div>
        {resultados.length > 0 && (
          <ul className="mt-2 max-h-72 overflow-y-auto rounded-m bg-white shadow-[0_2px_8px_rgba(0,0,0,.12)]">
            {resultados.map((p) => (
              <li key={p.id}>
                <BotonProducto alTocar={() => escoger(p)} alMantener={() => void abrirFicha(p)} className="flex min-h-14 w-full items-center gap-3 border-b border-linea px-2 py-1.5 text-left">
                  <FotoProducto foto={p.foto} respaldo={p.fotoCategoria} tam={40} />
                  <span className={`flex-1 ${queda(p) <= 0 ? 'text-suave' : ''}`}>{p.nombre}{queda(p) <= 0 && <b className="ml-2 text-[12px] text-error">Agotado</b>}</span>
                  <span className="font-semibold">{pesos(p.precioVenta)}{p.unidad !== 'UND' && <span className="text-[12px] text-suave">/{UNIDAD[p.unidad]}</span>}</span>
                </BotonProducto>
              </li>
            ))}
          </ul>
        )}
        {!texto.trim() && (cats.length > 0 || rapidos.length > 0) && (
          <div className="-mx-3 mt-2 flex gap-2 overflow-x-auto px-3 pb-1 lg:mx-0 lg:flex-wrap lg:overflow-visible lg:px-0">
            {/* categorías con su foto: se toca y salen sus productos en cuadros, como en la caja de DomiRuta */}
            {escritorio ? (
              <FilaCategorias>
                <CuadroCategoria nombre="Todos" foto={null} activo={!grilla} alTocar={() => setGrilla(null)} />
                {cats.map((c) => <CuadroCategoria key={c.id} nombre={c.nombre} foto={c.foto ?? null} activo={grilla?.id === c.id} alTocar={() => setGrilla(c)} />)}
              </FilaCategorias>
            ) : (
            <div className="flex shrink-0 gap-2" role="group" aria-label="Categorías">
              {cats.map((c) => (
                <button key={c.id} onClick={() => setGrilla(c)} aria-pressed={escritorio ? enGrilla?.id === c.id : undefined}
                  className={`flex min-h-12 shrink-0 items-center gap-2 rounded-m border-2 bg-white py-1 pr-3 pl-1 text-[14px] font-semibold text-azul ${escritorio && enGrilla?.id === c.id ? 'border-azul' : 'border-azul/30'}`}>
                  <FotoProducto foto={c.foto ?? null} tam={36} /> {c.nombre}
                </button>
              ))}
            </div>
            )}
            {cats.length > 0 && rapidos.length > 0 && <span className="w-px shrink-0 self-stretch bg-linea lg:hidden" />}
            <div className="flex shrink-0 gap-2 lg:hidden" role="group" aria-label="Productos sin código">
              {rapidos.map((r) => {
                const p = catalogo.todos().find((x) => x.id === r.id);
                return p && (
                  <BotonProducto key={r.id} alTocar={() => escoger(p)} alMantener={() => void abrirFicha(p)}
                    className={`flex min-h-12 shrink-0 items-center gap-2 rounded-m border border-linea bg-white py-1 pr-3 pl-1 text-[14px] font-semibold ${queda(p) <= 0 ? 'opacity-50' : ''}`}>
                    <FotoProducto foto={p.foto} respaldo={p.fotoCategoria} tam={36} /> {p.nombre}{queda(p) <= 0 && <span className="text-[12px] text-error">Agotado</span>}
                  </BotonProducto>
                );
              })}
            </div>
          </div>
        )}
        {!texto.trim() && (alertas.agotados > 0 || alertas.seAcaban > 0) && (
          <button onClick={() => irA('faltantes')} className="mt-2 flex min-h-10 w-full items-center gap-2 rounded-m bg-white px-3 text-left text-[13px] font-semibold text-aviso">
            {[alertas.seAcaban > 0 && `${alertas.seAcaban} se están acabando`, alertas.agotados > 0 && `${alertas.agotados} agotados`].filter(Boolean).join(' · ')}
            <span className="ml-auto text-azul">Ver ›</span>
          </button>
        )}
        {texto.trim() && resultados.length === 0 && <p className="mt-2 text-[14px] text-suave">Nada coincide con «{texto}».</p>}
        {error && <div className="mt-2"><Mensaje tipo="error">{error}</Mensaje></div>}
      </div>
      {escritorio && !texto.trim() && (
        <section className="mt-3 px-6" aria-label={`Productos de ${enGrilla?.nombre ?? 'todas las categorías'}`}>
          <p className="mb-2 text-[13px] text-suave">{enGrilla?.nombre ?? 'Todos'} · {productosDe(enGrilla).length} productos · clic para vender · clic derecho para editar</p>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(160px,1fr))] gap-3">
            {productosDe(enGrilla).map((p) => {
              const llevo = carrito.lineas.filter((l) => l.productoId === p.id).reduce((s, l) => s + (l.unidad === 'UND' ? l.cantidad : 1), 0);
              const hay = hayDe(p.id);
              const agotadoYa = queda(p) <= 0 && llevo === 0;
              return (
                <button key={p.id} onClick={() => agregarDirecto(p)} onContextMenu={(e) => { e.preventDefault(); void abrirFicha(p); }}
                  className={`relative flex flex-col overflow-hidden rounded-m border bg-white text-left shadow-[0_2px_8px_rgba(0,0,0,.05)] hover:border-azul ${llevo > 0 ? 'border-azul' : 'border-linea'} ${agotadoYa ? 'opacity-50' : ''}`}>
                  <span className="px-3 pt-2.5">
                    {agotadoYa
                      ? <span className="block font-titulo text-[16px] font-semibold text-error">Agotado</span>
                      : <span className="block font-titulo text-[17px] font-semibold text-azul">{pesos(p.precioVenta)}{p.unidad !== 'UND' && <span className="text-[13px]">/{UNIDAD[p.unidad]}</span>}</span>}
                    {hay !== undefined && <span className="block text-[12.5px] text-suave">{cant(Math.max(0, hay))} {UNIDAD[p.unidad]}</span>}
                  </span>
                  <span className="grid flex-1 place-items-center px-3 py-2"><FotoProducto foto={p.foto} respaldo={p.fotoCategoria} tam={92} entera /></span>
                  <span className="line-clamp-2 flex min-h-11 items-center justify-center bg-fondo px-2 py-1.5 text-center text-[13.5px] leading-tight font-semibold">{p.nombre}</span>
                  {llevo > 0 && <span className="absolute top-2 right-2 grid h-6 min-w-6 place-items-center rounded-[2px] bg-azul px-1 text-[12px] font-bold text-white" aria-label={`Lleva ${cant(llevo)}`}>{cant(llevo)}</span>}
                </button>
              );
            })}
          </div>
        </section>
      )}
      </div>

      <aside className="contents lg:flex lg:min-h-0 lg:flex-col lg:border-l lg:border-linea lg:bg-white" aria-label="Venta actual">
      {escritorio && (
        <div className="flex items-center justify-between gap-3 bg-azul px-5 py-3.5 text-white">
          <h2 className="font-titulo text-[18px] font-semibold">Venta No. {numero}</h2>
          <span className="truncate text-[13px] text-white/85">{deOtra ? `Caja de ${deOtra.nombre}` : `Atiende ${usuario.nombre}`}</span>
        </div>
      )}
      <ul className="flex flex-1 flex-col gap-2 p-3 lg:min-h-0 lg:overflow-y-auto">
        {/* cancelar la venta que se está armando: pequeño y a un lado, para no tocarlo por error */}
        {!escritorio && !carrito.vacio() && (
          <li className="-mb-1 flex justify-end">
            <button onClick={() => setCancelando(true)} className="flex min-h-9 items-center gap-1 px-1 text-[13px] font-semibold text-error">
              <IcoX tam={16} /> Cancelar venta
            </button>
          </li>
        )}
        {carrito.lineas.length === 0 && (escritorio
          ? <li className="flex flex-1 flex-col items-center justify-center gap-1 text-center">
              <b className="font-titulo text-[16px] font-semibold">La venta está vacía</b>
              <span className="text-[13.5px] text-suave">Escanee un producto o tóquelo para agregarlo</span>
            </li>
          : <li className="py-10 text-center text-[14px] text-suave">La venta está vacía. Busque o escanee un producto.</li>
        )}
        {escritorio && carrito.lineas.length > 0 && (
          <li className="grid grid-cols-[minmax(0,1fr)_118px_84px] gap-2 border-b border-linea px-1 pb-2 text-[12px] font-semibold tracking-[.04em] text-suave uppercase">
            <span>Producto</span><span className="text-center">Cant</span><span className="text-right">Subtotal</span>
          </li>
        )}
        {escritorio && carrito.lineas.map((l, i) => (
          <li key={i} className="grid grid-cols-[minmax(0,1fr)_118px_84px] items-center gap-2 border-b border-linea px-1 pb-2">
            <button className="min-w-0 text-left" onClick={() => setEditando(i)} title="Cambiar cantidad, precio o descuento">
              <span className="block truncate text-[14px] font-semibold">{l.nombre}</span>
              <span className="text-[12.5px] text-suave">{pesos(l.precioUnit)}{UNIDAD[l.unidad] !== 'und' && `/${UNIDAD[l.unidad]}`}{l.descuento > 0 && <> · desc. {pesos(l.descuento)}</>}</span>
            </button>
            {l.unidad === 'UND' && !l.porValor ? (
              <span className="flex items-center justify-center">
                <button aria-label={`Una menos de ${l.nombre}`} className="grid h-9 w-8 place-items-center text-azul"
                  onClick={() => void cambio((c) => (l.cantidad <= 1 ? c.quitar(i) : c.cambiarCantidad(i, l.cantidad - 1)))}><IcoMenos /></button>
                <CasillaCantidad valor={l.cantidad} nombre={l.nombre}
                  alCambiar={(n) => aplicar((c) => (n <= 0 ? c.quitar(i) : c.cambiarCantidad(i, n)))} />
                <button aria-label={`Una más de ${l.nombre}`} className="grid h-9 w-8 place-items-center text-azul"
                  onClick={() => void cambio((c) => c.cambiarCantidad(i, l.cantidad + 1))}><IcoMas /></button>
              </span>
            ) : <span className="text-center text-[14px]">{cant(l.cantidad)} {UNIDAD[l.unidad]}</span>}
            <span className="text-right font-semibold">{pesos(l.total)}</span>
          </li>
        ))}
        {!escritorio && carrito.lineas.map((l, i) => (
          <li key={i} className="flex items-center gap-2 rounded-m bg-white p-3 shadow-[0_1px_4px_rgba(0,0,0,.06)] lg:border lg:border-linea lg:shadow-none">
            <button className="min-w-0 flex-1 text-left" onClick={() => setEditando(i)}>
              <span className="block truncate font-semibold">{l.nombre}</span>
              <span className="text-[13px] text-suave">
                {cant(l.cantidad)} {UNIDAD[l.unidad]} × {pesos(l.precioUnit)}{l.descuento > 0 && <> · desc. {pesos(l.descuento)}</>}
              </span>
              {(() => { const p = catalogo.deId(l.productoId); const t = p && l.unidad === 'UND' ? enPacas(l.cantidad, p.paca) : null;
                return t ? <span className="block text-[12.5px] font-semibold text-azul" data-prueba="linea-paca">= {t} de {p!.paca}</span> : null; })()}
            </button>
            {l.unidad === 'UND' && !l.porValor && (
              <span className="flex items-center">
                <button aria-label={`Una menos de ${l.nombre}`} className="grid h-12 w-10 place-items-center text-azul"
                  onClick={() => void cambio((c) => (l.cantidad <= 1 ? c.quitar(i) : c.cambiarCantidad(i, l.cantidad - 1)))}><IcoMenos /></button>
                <button aria-label={`Una más de ${l.nombre}`} className="grid h-12 w-10 place-items-center text-azul"
                  onClick={() => void cambio((c) => c.cambiarCantidad(i, l.cantidad + 1))}><IcoMas /></button>
              </span>
            )}
            <span className="w-20 text-right font-semibold">{pesos(l.total)}</span>
          </li>
        ))}
      </ul>

      {escritorio ? (
        <div className="border-t border-linea bg-white p-4">
          <div className="mb-3 flex items-end justify-between">
            <span className="text-[14px] text-suave">{carrito.vacio() ? 'Sin productos' : `${carrito.lineas.length} producto${carrito.lineas.length === 1 ? '' : 's'}`}</span>
            <span className="text-right">
              <span className="block text-[13px] text-suave">Total</span>
              <span className="font-titulo text-[34px] font-bold leading-none" data-prueba="total">{pesos(carrito.total())}</span>
            </span>
          </div>
          <Boton variante="principal" ancho className="min-h-14 text-[17px]" disabled={carrito.vacio()} onClick={() => setCobrando(true)}>
            Cobrar <kbd className="ml-1 font-texto text-[13px] font-semibold">F2</kbd></Boton>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <Boton variante="secundario" onClick={async () => setEspera(await listarEnEspera(db))} aria-label="Ventas en espera (F4)">
              En espera <kbd className="ml-1 font-texto text-[12px] font-semibold">F4</kbd></Boton>
            <Boton variante="texto" disabled={carrito.vacio()} onClick={() => setCancelando(true)}>Cancelar venta</Boton>
          </div>
          <p className="mt-2 text-center text-[12.5px] text-suave">F3 buscar · Enter agrega lo escaneado</p>
        </div>
      ) : (
      <div className="sticky bottom-0 border-t border-linea bg-white p-3">
        <div className="mb-2 flex items-end justify-between">
          <span className="text-[14px] text-suave">Total</span>
          <span className="font-titulo text-[28px] font-bold leading-none" data-prueba="total">{pesos(carrito.total())}</span>
        </div>
        <div className="flex gap-2">
          <button onClick={async () => setEspera(await listarEnEspera(db))} aria-label="Ventas en espera"
            className="grid h-12 w-12 place-items-center rounded-m border border-borde text-azul"><IcoEspera /></button>
          <Boton variante="principal" className="flex-1" disabled={carrito.vacio()} onClick={() => setCobrando(true)}>Cobrar</Boton>
        </div>
      </div>
      )}
      </aside>

      {agotado && (
        <Hoja titulo="No alcanza el inventario" alCerrar={() => setAgotado(null)}>
          <p className="text-[15px]" data-prueba="no-alcanza">{agotado.texto}</p>
          <p className="mt-2 text-[14px] text-suave">
            {puede(usuario, Permiso.EDITAR_PRODUCTOS)
              ? 'Si hay en la bodega, registre lo que llegó y después véndalo.'
              : 'Si hay en la bodega, pídale a la administradora que registre lo que llegó.'}
          </p>
          <div className="mt-3 flex flex-col gap-2">
            {puede(usuario, Permiso.EDITAR_PRODUCTOS) && (
              <Boton variante="secundario" ancho onClick={() => { const a = agotado; setAgotado(null); setGrilla(null); void abrirFicha(a.p); }}>Registrar lo que llegó</Boton>
            )}
            <Boton variante="texto" ancho onClick={() => setAgotado(null)}>Entendido</Boton>
          </div>
        </Hoja>
      )}

      {grilla && !escritorio && (
        <Hoja titulo={grilla.nombre} alCerrar={() => setGrilla(null)}>
          <p className="mb-2 text-[13px] text-suave">Toque para vender · mantenga presionado para editar</p>
          <div className="grid grid-cols-3 gap-2" role="group" aria-label={`Productos de ${grilla.nombre}`}>
            {catalogo.todos().filter((p) => p.categoriaId === grilla.id && p.activo).sort((a, b) => a.nombre.localeCompare(b.nombre)).map((p) => {
              const llevo = carrito.lineas.filter((l) => l.productoId === p.id).reduce((s, l) => s + (l.unidad === 'UND' ? l.cantidad : 1), 0);
              return (
                <BotonProducto key={p.id} alTocar={() => agregarDirecto(p)} alMantener={() => { setGrilla(null); void abrirFicha(p); }}
                  className={`relative flex flex-col items-center gap-1 rounded-m border border-linea bg-white p-1.5 text-center ${queda(p) <= 0 && llevo === 0 ? 'opacity-50' : ''}`}>
                  <FotoProducto foto={p.foto} respaldo={p.fotoCategoria} tam={64} />
                  <span className="line-clamp-2 text-[12.5px] leading-tight font-semibold">{p.nombre}</span>
                  {queda(p) <= 0 && llevo === 0
                    ? <span className="text-[13px] font-semibold text-error">Agotado</span>
                    : <span className="text-[13px] text-azul">{pesos(p.precioVenta)}{p.unidad !== 'UND' && `/${UNIDAD[p.unidad]}`}</span>}
                  {llevo > 0 && <span className="absolute top-1 right-1 grid h-6 min-w-6 place-items-center rounded-full bg-naranja px-1 text-[12px] font-bold text-texto" aria-label={`Lleva ${cant(llevo)}`}>{cant(llevo)}</span>}
                </BotonProducto>
              );
            })}
          </div>
          <div className="sticky bottom-0 mt-3 flex items-center justify-between bg-white py-2">
            <span className="font-titulo text-[20px] font-bold">{pesos(carrito.total())}</span>
            <Boton variante="secundario" onClick={() => setGrilla(null)}>Listo</Boton>
          </div>
        </Hoja>
      )}

      {ficha && (
        <div className="fixed inset-0 z-40 overflow-y-auto bg-fondo" style={{ paddingTop: 'var(--sat)', paddingBottom: 'var(--sab)' }}>
          <FormProducto producto={ficha} alCerrar={() => setFicha(null)} />
        </div>
      )}

      {camara && (
        <EscanerSeguido carrito={carrito} alCerrar={() => setCamara(false)}
          alAgregar={(p) => aplicar((c) => c.agregar(p))}
          alAgregarPaca={(p) => aplicar((c) => c.agregarPaca(p))}
          alCambiar={(f) => aplicar(f)}
          alGranel={(p) => { setCamara(false); if (queda(p) <= 0) setAgotado({ p, texto: textoNoAlcanza(p.nombre, hayDe(p.id) ?? 0, p.unidad) }); else setGranel(p); }}
          alCobrar={() => { setCamara(false); setCobrando(true); }} />
      )}

      {granel && <HojaGranel p={granel} hay={queda(granel)} alCerrar={() => setGranel(null)}
        alAgregar={(modo, n) => {
          const problema = aplicar((c) => (modo === 'valor' ? c.agregarPorValor(granel, n) : c.agregar(granel, n)));
          if (!problema) setGranel(null);
          else setError('');
          return problema;
        }} />}

      {editando !== null && carrito.lineas[editando] && (
        <HojaLinea linea={carrito.lineas[editando]} alCerrar={() => setEditando(null)}
          alQuitar={() => { void cambio((c) => c.quitar(editando)); setEditando(null); }}
          alGuardar={(cantidad, descuento) => {
            const problema = aplicar((c) => {
              if (cantidad !== c.lineas[editando].cantidad) c.cambiarCantidad(editando, cantidad);
              c.descuento(editando, descuento);
            });
            if (!problema) setEditando(null);
            else setError('');
            return problema;
          }} />
      )}

      {cobrando && turno && (
        <Cobrar carrito={carrito} turnoId={turno.id} alCerrar={() => setCobrando(false)}
          alTerminar={async () => {
            const vendidos = carrito.lineas.map((l) => l.productoId);
            setCobrando(false);
            await cambio((c) => c.vaciar());
            // lo que quedó en su mínimo o se acabó con esta venta: se avisa de una
            const a = await alertasTrasVenta(db, usuario, vendidos).catch(() => []);
            if (a.length) avisar(a.join(' · '), 'error');
          }} />
      )}

      {cancelando && (() => {
        const unidades = carrito.lineas.reduce((s, l) => s + (l.unidad === 'UND' ? l.cantidad : 1), 0);
        return (
          <Hoja titulo="¿Cancelar esta venta?" alCerrar={() => setCancelando(false)}>
            <p className="text-[15px]">Se quita{unidades === 1 ? '' : 'n'} {cant(unidades)} producto{unidades === 1 ? '' : 's'} ({pesos(carrito.total())}). No se cobra nada y el inventario no cambia.</p>
            <div className="mt-3 flex flex-col gap-2">
              <Boton variante="peligro" ancho onClick={() => { void cambio((c) => c.vaciar()); setCancelando(false); avisar('Venta cancelada'); }}>Sí, cancelar la venta</Boton>
              <Boton variante="texto" ancho onClick={() => setCancelando(false)}>No, seguir vendiendo</Boton>
            </div>
          </Hoja>
        );
      })()}

      {espera && (
        <Hoja titulo="Ventas en espera" alCerrar={() => setEspera(null)}>
          <div className="flex flex-col gap-2">
            {espera.length === 0 && <p className="text-[14px] text-suave">No hay ventas en espera.</p>}
            {espera.map((e) => (
              <button key={e.id} className="min-h-12 rounded-m bg-white px-4 text-left font-semibold"
                onClick={async () => {
                  if (!carrito.vacio()) return setError('Termine o deje en espera la venta actual antes de retomar otra');
                  const c = await retomar(db, e.id);
                  setCarrito(c);
                  await guardarCarritoActual(db, c);
                  setEspera(null);
                }}>{e.nombre}</button>
            ))}
            <Boton variante="secundario" disabled={carrito.vacio()} onClick={() => { setEspera(null); void dejarEnEspera(); }}>
              Dejar la venta actual en espera
            </Boton>
          </div>
        </Hoja>
      )}
    </div>
  );
}

/** Valores que más se piden, para no tener que escribirlos. */
const VALORES_RAPIDOS = [1000, 2000, 3000, 5000];
const CANTIDADES_RAPIDAS: Record<string, string[]> = { LB: ['¼', '½', '1', '2'], KG: ['¼', '½', '1', '2'] };
const NOMBRE_MEDIDA: Record<string, string> = { LB: 'la libra', KG: 'el kilo', UND: 'la unidad' };

function HojaGranel({ p, hay, alCerrar, alAgregar }: { p: Producto; hay: number; alCerrar: () => void; alAgregar: (modo: 'valor' | 'cantidad', n: number) => string | null }) {
  const [modo, setModo] = useState<'valor' | 'cantidad'>('valor');
  const [valor, setValor] = useState('');
  const [problema, setProblema] = useState<string | null>(null);
  const n = modo === 'valor' ? leerPesos(valor) : leerCantidad(valor);
  const cobra = modo === 'cantidad' && n > 0 && p.precioVenta > 0 ? granelPorCantidad(n, p.precioVenta).total : 0;
  const chip = 'min-h-11 flex-1 rounded-m border-2 border-borde bg-white text-[15px] font-semibold text-texto';
  return (
    <Hoja titulo={p.nombre} alCerrar={alCerrar}>
      <p className="mb-3 text-[14px] text-suave">{pesos(p.precioVenta)} {NOMBRE_MEDIDA[p.unidad]} · quedan {cant(Math.max(0, hay))} {UNIDAD[p.unidad]}</p>
      <div className="mb-3 grid grid-cols-2 gap-2" role="radiogroup" aria-label="Cómo lo pide">
        {(['valor', 'cantidad'] as const).map((m) => (
          <button key={m} role="radio" aria-checked={modo === m} onClick={() => { setModo(m); setValor(''); setProblema(null); }}
            className={`min-h-12 rounded-m border-2 font-semibold ${modo === m ? 'border-azul text-azul' : 'border-borde text-suave'}`}>
            {m === 'valor' ? 'Por valor ($)' : `Por cantidad (${UNIDAD[p.unidad]})`}
          </button>
        ))}
      </div>
      <div className="mb-3 flex gap-2" data-prueba="granel-rapido">
        {modo === 'valor'
          ? VALORES_RAPIDOS.map((v) => <button key={v} type="button" className={chip} onClick={() => { setValor(String(v)); setProblema(null); }}>{pesos(v)}</button>)
          : (CANTIDADES_RAPIDAS[p.unidad] ?? []).map((c) => <button key={c} type="button" className={chip} aria-label={`${c} ${UNIDAD[p.unidad]}`}
              onClick={() => { setValor(c); setProblema(null); }}>{c} {UNIDAD[p.unidad]}</button>)}
      </div>
      <Campo etiqueta={modo === 'valor' ? 'Valor que pide' : 'Cantidad (puede escribir 1/2 o 1,5)'} value={modo === 'valor' ? verPesos(valor) : valor} autoFocus
        inputMode={modo === 'valor' ? 'numeric' : 'decimal'} onChange={(e) => { setValor(e.target.value); setProblema(null); }}
        nota={modo === 'valor' && n > 0 ? `Son ${cant(Math.round((n / p.precioVenta) * 1000) / 1000)} ${UNIDAD[p.unidad]}`
          : cobra > 0 ? `Se cobra ${pesos(cobra)}` : modo === 'cantidad' && valor.trim() && !(n > 0) ? 'No se entiende la cantidad' : undefined} />
      {problema && <div className="mt-3"><Mensaje tipo="error">{problema}</Mensaje></div>}
      <Boton variante="principal" ancho className="mt-4" disabled={!(n > 0)} onClick={() => setProblema(alAgregar(modo, n))}>Agregar</Boton>
    </Hoja>
  );
}

function HojaLinea({ linea, alCerrar, alGuardar, alQuitar }:
  { linea: Carrito['lineas'][number]; alCerrar: () => void; alGuardar: (c: number, d: number) => string | null; alQuitar: () => void }) {
  const [cantidad, setCantidad] = useState(cant(linea.cantidad));
  const [problema, setProblema] = useState<string | null>(null);
  const [descuento, setDescuento] = useState(linea.descuento ? String(linea.descuento) : '');
  const c = leerCantidad(cantidad);
  return (
    <Hoja titulo={linea.nombre} alCerrar={alCerrar}>
      <div className="flex flex-col gap-3">
        <Campo etiqueta={`Cantidad (${UNIDAD[linea.unidad]})`} value={cantidad} inputMode="decimal" onChange={(e) => setCantidad(e.target.value)} />
        <Campo etiqueta="Descuento en pesos" value={descuento} inputMode="numeric" onChange={(e) => setDescuento(e.target.value)} />
        {problema && <Mensaje tipo="error">{problema}</Mensaje>}
        <Boton variante="principal" ancho disabled={!(c > 0)} onClick={() => setProblema(alGuardar(c, leerPesos(descuento)))}>Guardar</Boton>
        <Boton variante="peligro" ancho onClick={alQuitar}>Quitar de la venta</Boton>
      </div>
    </Hoja>
  );
}

/** Botón de producto: un toque lo vende, mantenerlo presionado lo abre para editar. */
function BotonProducto({ alTocar, alMantener, className, children }:
  { alTocar: () => void; alMantener: () => void; className: string; children: React.ReactNode }) {
  const presion = usarPresion(alTocar, alMantener);
  return <button type="button" {...presion} className={`select-none ${className}`} style={{ WebkitTouchCallout: 'none' }}>{children}</button>;
}

/** Categoría en el computador: cuadro con su foto redonda y el nombre abajo (como en la caja de DomiRuta). */
function CuadroCategoria({ nombre, foto, activo, alTocar }: { nombre: string; foto: string | null; activo: boolean; alTocar: () => void }) {
  return (
    <button onClick={alTocar} aria-pressed={activo}
      className={`flex h-[100px] w-[104px] shrink-0 flex-col items-center justify-center gap-1.5 rounded-m border-2 px-1 text-center ${activo ? 'border-azul bg-[#E8F1FA]' : 'border-linea bg-white hover:border-azul/40'}`}>
      {foto
        ? <FotoProducto foto={foto} tam={52} redonda />
        : <span className="grid h-[52px] w-[52px] place-items-center rounded-full bg-fondo text-azul" aria-hidden>
            <svg width="22" height="22" viewBox="0 0 22 22" fill="currentColor"><rect x="2" y="2" width="8" height="8" rx="1.5" /><rect x="12" y="2" width="8" height="8" rx="1.5" /><rect x="2" y="12" width="8" height="8" rx="1.5" /><rect x="12" y="12" width="8" height="8" rx="1.5" /></svg>
          </span>}
      <span className={`line-clamp-2 text-[13px] leading-tight font-semibold ${activo ? 'text-azul' : 'text-texto'}`}>{nombre}</span>
    </button>
  );
}

/** La cantidad de una línea en el computador: se escribe directo (Enter o al salir de la casilla); 0 la quita. */
function CasillaCantidad({ valor, nombre, alCambiar }: { valor: number; nombre: string; alCambiar: (n: number) => string | null }) {
  const [texto, setTexto] = useState(String(valor));
  useEffect(() => setTexto(String(valor)), [valor]);
  const aplicarTexto = () => {
    const n = Math.floor(Number(texto.replace(/\D/g, '') || '0'));
    if (n === valor) return setTexto(String(valor));
    if (alCambiar(n)) setTexto(String(valor)); // no alcanzó el inventario: vuelve a lo que había (el aviso sale arriba)
  };
  return (
    <input value={texto} inputMode="numeric" aria-label={`Cantidad de ${nombre}`}
      onChange={(e) => setTexto(e.target.value.replace(/\D/g, '').slice(0, 5))}
      onFocus={(e) => e.target.select()}
      onBlur={aplicarTexto}
      onKeyDown={(e) => {
        if (e.key === 'Enter') { e.preventDefault(); (e.target as HTMLInputElement).blur(); }
        else if (e.key === 'Escape') { setTexto(String(valor)); (e.target as HTMLInputElement).blur(); }
      }}
      className="h-9 w-11 rounded-[2px] border border-borde bg-white text-center font-semibold outline-none focus:outline-2 focus:outline-azul" />
  );
}

/**
 * Las categorías en el computador van en una sola fila (así los productos quedan arriba, a la vista).
 * Si no caben, se corre de lado con las flechas o con la rueda del ratón.
 */
function FilaCategorias({ children }: { children: ReactNode }) {
  const fila = useRef<HTMLDivElement>(null);
  const [lados, setLados] = useState({ izq: false, der: false });
  const medir = () => {
    const f = fila.current;
    if (f) setLados({ izq: f.scrollLeft > 2, der: f.scrollLeft + f.clientWidth < f.scrollWidth - 2 });
  };
  useEffect(() => {
    const f = fila.current;
    if (!f) return;
    medir();
    // la rueda del ratón (arriba/abajo) corre la fila de lado
    const rueda = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX) || f.scrollWidth <= f.clientWidth) return;
      e.preventDefault();
      f.scrollLeft += e.deltaY;
    };
    f.addEventListener('wheel', rueda, { passive: false });
    const obs = new ResizeObserver(medir);
    obs.observe(f);
    return () => { f.removeEventListener('wheel', rueda); obs.disconnect(); };
  }, []);
  const correr = (lado: 1 | -1) => fila.current?.scrollBy({ left: lado * fila.current.clientWidth * 0.8, behavior: 'smooth' });
  const flecha = 'absolute top-1/2 z-[1] grid h-10 w-10 -translate-y-1/2 place-items-center rounded-full border border-linea bg-white text-azul shadow-[0_2px_8px_rgba(0,0,0,.15)]';
  return (
    <div className="relative w-full min-w-0">
      <div ref={fila} onScroll={medir} role="group" aria-label="Categorías"
        className="flex gap-2 overflow-x-auto scroll-smooth pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {children}
      </div>
      {lados.izq && <button className={`${flecha} -left-3`} onClick={() => correr(-1)} aria-label="Ver categorías anteriores"><span className="grid rotate-180"><IcoChev tam={20} /></span></button>}
      {lados.der && <button className={`${flecha} -right-3`} onClick={() => correr(1)} aria-label="Ver más categorías"><IcoChev tam={20} /></button>}
    </div>
  );
}
