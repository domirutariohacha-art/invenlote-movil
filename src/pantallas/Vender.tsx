import { useEffect, useMemo, useRef, useState } from 'react';
import { Cabecera } from '../componentes/Cabecera';
import { Boton, Campo, Hoja, Mensaje, Tarjeta } from '../componentes/ui';
import { IcoEspera, IcoMas, IcoMenos, IconoDR } from '../componentes/iconos';
import { FotoProducto, FormProducto } from './Productos';
import { usarPresion } from '../componentes/presion';
import { buscarProducto, listarCategorias, type Categoria, type ProductoConStock } from '../nucleo/productos';
import { Carrito } from '../nucleo/carrito';
import { pesos, leerPesos } from '../nucleo/pesos';
import type { Producto } from '../nucleo/productos';
import { guardarCarritoActual, guardarEnEspera, leerCarritoActual, listarEnEspera, retomar } from '../nucleo/ventas';
import { turnoAbierto, type Turno } from '../nucleo/turnos';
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
  const [error, setError] = useState('');
  const buscador = useRef<HTMLInputElement>(null);
  const [camara, setCamara] = useState(false);
  const [agotado, setAgotado] = useState<{ p: Producto; paca: boolean } | null>(null);
  const [alertas, setAlertas] = useState<{ agotados: number; seAcaban: number }>({ agotados: 0, seAcaban: 0 });
  useEffect(() => { resumenAlertas(db, usuario).then((r) => setAlertas({ agotados: r.agotados.length, seAcaban: r.seAcaban.length })).catch(() => {}); }, [db, usuario, catalogo]);
  const [rapidos, setRapidos] = useState<{ id: string; nombre: string }[]>([]);
  const [cats, setCats] = useState<Categoria[]>([]);
  const [grilla, setGrilla] = useState<Categoria | null>(null);
  const [ficha, setFicha] = useState<ProductoConStock | null>(null);
  useEffect(() => { listarCategorias(db).then((l) => setCats(l.filter((c) => (c.productos ?? 0) > 0))).catch(() => {}); }, [db, catalogo]);
  /** Mantener presionado un producto: se abre para cambiarle precio, foto o lo que haga falta. */
  async function abrirFicha(p: Producto) {
    try { setFicha(await buscarProducto(db, usuario, p.id)); } catch (e) { setError(textoError(e)); }
  }
  /** Agregar desde la cuadrícula (sin abrir el teclado). */
  function agregarDirecto(p: Producto) {
    if (p.unidad !== 'UND') { setGrilla(null); setGranel(p); } else void cambio((c) => c.agregar(p));
  }
  useEffect(() => { rapidosSinCodigo(db, 10).then(setRapidos).catch(() => {}); }, [db, catalogo]);
  const conCamara = hayEscaner() || (import.meta.env.DEV && location.search.includes('demo')); // en pruebas se muestra igual

  useEffect(() => {
    turnoAbierto(db, usuario).then(setTurno);
    leerCarritoActual(db).then(setCarrito); // si la app se cerró a mitad de una venta, se recupera
  }, [db, usuario]);

  const cambio = async (f: (c: Carrito) => void) => {
    try {
      f(carrito);
      setError('');
    } catch (e) {
      setError(textoError(e));
    }
    setVersion((v) => v + 1);
    await guardarCarritoActual(db, carrito);
  };

  const resultados = useMemo(() => (texto.trim() ? catalogo.buscar(texto, 20) : []), [texto, catalogo]);

  /** Lo que hay de un producto en este momento (lo que había menos lo que ya va en esta venta). */
  const queda = (p: Producto) => ((p as ProductoConStock).stock ?? Infinity) - carrito.lineas.filter((l) => l.productoId === p.id).reduce((s, l) => s + l.cantidad, 0);

  function escoger(p: Producto, paca = false, confirmado = false) {
    setTexto('');
    if (!confirmado && queda(p) <= 0) return setAgotado({ p, paca }); // no hay en el inventario: se pregunta
    if (paca) void cambio((c) => c.agregarPaca(p));
    else if (p.unidad !== 'UND') setGranel(p);
    else void cambio((c) => c.agregar(p));
    buscador.current?.focus();
  }

  // Un lector de códigos USB o Bluetooth escribe el código y Enter (el código de la paca vende la paca completa)
  function alEnter() {
    const leido = catalogo.leerCodigo(texto);
    if (leido) return escoger(leido.producto, leido.paca);
    if (resultados.length === 1) return escoger(resultados[0]);
    if (/^\d{6,}$/.test(texto.trim())) setError(`No hay ningún producto con el código ${texto.trim()}`);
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

  if (turno === null) {
    return (
      <>
        <Cabecera titulo="Vender" />
        <div className="p-4">
          <Tarjeta className="flex flex-col gap-3">
            <p className="font-titulo text-[16px] font-semibold">Primero abra su turno</p>
            <p className="text-[14px] text-suave">Así al final del día se sabe cuánta plata debe haber en la caja.</p>
            <Boton variante="principal" onClick={() => irA('turno')}>Ir a abrir el turno</Boton>
          </Tarjeta>
        </div>
      </>
    );
  }

  return (
    <div className="flex min-h-full flex-col">
      <Cabecera titulo="Vender" />
      <div className="sticky top-14 z-[5] bg-fondo px-3 pt-3">
        <div className="flex gap-2">
          <div className="relative flex-1">
            <span className="pointer-events-none absolute top-3 left-3 text-suave"><IconoDR nombre="lupa" tam={22} /></span>
            <input ref={buscador} value={texto} onChange={(e) => { setTexto(e.target.value); setError(''); }}
              onKeyDown={(e) => e.key === 'Enter' && alEnter()} placeholder="Buscar o escribir el código" aria-label="Buscar producto"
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
                  <span className="flex-1">{p.nombre}{queda(p) <= 0 && <b className="ml-2 text-[12px] text-error">Agotado</b>}</span>
                  <span className="font-semibold">{pesos(p.precioVenta)}{p.unidad !== 'UND' && <span className="text-[12px] text-suave">/{UNIDAD[p.unidad]}</span>}</span>
                </BotonProducto>
              </li>
            ))}
          </ul>
        )}
        {!texto.trim() && (cats.length > 0 || rapidos.length > 0) && (
          <div className="-mx-3 mt-2 flex gap-2 overflow-x-auto px-3 pb-1">
            {/* categorías con su foto: se toca y salen sus productos en cuadros, como en la caja de DomiRuta */}
            <div className="flex shrink-0 gap-2" role="group" aria-label="Categorías">
              {cats.map((c) => (
                <button key={c.id} onClick={() => setGrilla(c)}
                  className="flex min-h-12 shrink-0 items-center gap-2 rounded-m border-2 border-azul/30 bg-white py-1 pr-3 pl-1 text-[14px] font-semibold text-azul">
                  <FotoProducto foto={c.foto ?? null} tam={36} /> {c.nombre}
                </button>
              ))}
            </div>
            {cats.length > 0 && rapidos.length > 0 && <span className="w-px shrink-0 self-stretch bg-linea" />}
            <div className="flex shrink-0 gap-2" role="group" aria-label="Productos sin código">
              {rapidos.map((r) => {
                const p = catalogo.todos().find((x) => x.id === r.id);
                return p && (
                  <BotonProducto key={r.id} alTocar={() => escoger(p)} alMantener={() => void abrirFicha(p)}
                    className="flex min-h-12 shrink-0 items-center gap-2 rounded-m border border-linea bg-white py-1 pr-3 pl-1 text-[14px] font-semibold">
                    <FotoProducto foto={p.foto} respaldo={p.fotoCategoria} tam={36} /> {p.nombre}
                  </BotonProducto>
                );
              })}
            </div>
          </div>
        )}
        {!texto.trim() && (alertas.agotados > 0 || alertas.seAcaban > 0) && (
          <button onClick={() => irA('faltantes')} className="mt-2 flex min-h-10 w-full items-center gap-2 rounded-m bg-white px-3 text-left text-[13px] font-semibold text-aviso">
            ⚠ {[alertas.seAcaban > 0 && `${alertas.seAcaban} se están acabando`, alertas.agotados > 0 && `${alertas.agotados} agotados`].filter(Boolean).join(' · ')}
            <span className="ml-auto text-azul">Ver ›</span>
          </button>
        )}
        {texto.trim() && resultados.length === 0 && <p className="mt-2 text-[14px] text-suave">Nada coincide con «{texto}».</p>}
        {error && <div className="mt-2"><Mensaje tipo="error">{error}</Mensaje></div>}
      </div>

      <ul className="flex flex-1 flex-col gap-2 p-3">
        {carrito.lineas.length === 0 && (
          <li className="py-10 text-center text-[14px] text-suave">La venta está vacía. Busque o escanee un producto.</li>
        )}
        {carrito.lineas.map((l, i) => (
          <li key={i} className="flex items-center gap-2 rounded-m bg-white p-3 shadow-[0_1px_4px_rgba(0,0,0,.06)]">
            <button className="min-w-0 flex-1 text-left" onClick={() => setEditando(i)}>
              <span className="block truncate font-semibold">{l.nombre}</span>
              <span className="text-[13px] text-suave">
                {cant(l.cantidad)} {UNIDAD[l.unidad]} × {pesos(l.precioUnit)}{l.descuento > 0 && <> · desc. {pesos(l.descuento)}</>}
              </span>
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

      {agotado && (
        <Hoja titulo="No hay en el inventario" alCerrar={() => setAgotado(null)}>
          <p className="text-[15px]">Según la app no queda <b>{agotado.p.nombre}</b>. A veces hay en la bodega y no se ha registrado lo que llegó.</p>
          <div className="mt-3 flex flex-col gap-2">
            <Boton variante="secundario" ancho onClick={() => { const a = agotado; setAgotado(null); escoger(a.p, a.paca, true); }}>Vender igual</Boton>
            <Boton variante="texto" ancho onClick={() => setAgotado(null)}>No vender</Boton>
          </div>
        </Hoja>
      )}

      {grilla && (
        <Hoja titulo={grilla.nombre} alCerrar={() => setGrilla(null)}>
          <p className="mb-2 text-[13px] text-suave">Toque para vender · mantenga presionado para editar</p>
          <div className="grid grid-cols-3 gap-2" role="group" aria-label={`Productos de ${grilla.nombre}`}>
            {catalogo.todos().filter((p) => p.categoriaId === grilla.id && p.activo).sort((a, b) => a.nombre.localeCompare(b.nombre)).map((p) => {
              const llevo = carrito.lineas.filter((l) => l.productoId === p.id).reduce((s, l) => s + (l.unidad === 'UND' ? l.cantidad : 1), 0);
              return (
                <BotonProducto key={p.id} alTocar={() => agregarDirecto(p)} alMantener={() => { setGrilla(null); void abrirFicha(p); }}
                  className="relative flex flex-col items-center gap-1 rounded-m border border-linea bg-white p-1.5 text-center">
                  <FotoProducto foto={p.foto} respaldo={p.fotoCategoria} tam={64} />
                  <span className="line-clamp-2 text-[12.5px] leading-tight font-semibold">{p.nombre}</span>
                  <span className="text-[13px] text-azul">{pesos(p.precioVenta)}{p.unidad !== 'UND' && `/${UNIDAD[p.unidad]}`}</span>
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
          alAgregar={(p) => void cambio((c) => c.agregar(p))}
          alAgregarPaca={(p) => void cambio((c) => c.agregarPaca(p))}
          alCambiar={(f) => void cambio(f)}
          alGranel={(p) => { setCamara(false); setGranel(p); }}
          alCobrar={() => { setCamara(false); setCobrando(true); }} />
      )}

      {granel && <HojaGranel p={granel} alCerrar={() => setGranel(null)}
        alAgregar={(modo, n) => { void cambio((c) => (modo === 'valor' ? c.agregarPorValor(granel, n) : c.agregar(granel, n))); setGranel(null); }} />}

      {editando !== null && carrito.lineas[editando] && (
        <HojaLinea linea={carrito.lineas[editando]} alCerrar={() => setEditando(null)}
          alQuitar={() => { void cambio((c) => c.quitar(editando)); setEditando(null); }}
          alGuardar={(cantidad, descuento) => {
            void cambio((c) => {
              if (cantidad !== c.lineas[editando].cantidad) c.cambiarCantidad(editando, cantidad);
              c.descuento(editando, descuento);
            });
            setEditando(null);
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

function HojaGranel({ p, alCerrar, alAgregar }: { p: Producto; alCerrar: () => void; alAgregar: (modo: 'valor' | 'cantidad', n: number) => void }) {
  const [modo, setModo] = useState<'valor' | 'cantidad'>('valor');
  const [valor, setValor] = useState('');
  const n = modo === 'valor' ? leerPesos(valor) : Number(valor.replace(',', '.'));
  return (
    <Hoja titulo={p.nombre} alCerrar={alCerrar}>
      <p className="mb-3 text-[14px] text-suave">{pesos(p.precioVenta)} la {UNIDAD[p.unidad] === 'lb' ? 'libra' : 'unidad de ' + UNIDAD[p.unidad]}</p>
      <div className="mb-3 grid grid-cols-2 gap-2" role="radiogroup" aria-label="Cómo lo pide">
        {(['valor', 'cantidad'] as const).map((m) => (
          <button key={m} role="radio" aria-checked={modo === m} onClick={() => { setModo(m); setValor(''); }}
            className={`min-h-12 rounded-m border-2 font-semibold ${modo === m ? 'border-azul text-azul' : 'border-borde text-suave'}`}>
            {m === 'valor' ? 'Por valor ($)' : `Por cantidad (${UNIDAD[p.unidad]})`}
          </button>
        ))}
      </div>
      <Campo etiqueta={modo === 'valor' ? 'Valor que pide' : 'Cantidad'} value={valor} autoFocus
        inputMode={modo === 'valor' ? 'numeric' : 'decimal'} onChange={(e) => setValor(e.target.value)}
        nota={modo === 'valor' && n > 0 ? `Son ${cant(Math.round((n / p.precioVenta) * 1000) / 1000)} ${UNIDAD[p.unidad]}` : undefined} />
      <Boton variante="principal" ancho className="mt-4" disabled={!(n > 0)} onClick={() => alAgregar(modo, n)}>Agregar</Boton>
    </Hoja>
  );
}

function HojaLinea({ linea, alCerrar, alGuardar, alQuitar }:
  { linea: Carrito['lineas'][number]; alCerrar: () => void; alGuardar: (c: number, d: number) => void; alQuitar: () => void }) {
  const [cantidad, setCantidad] = useState(cant(linea.cantidad));
  const [descuento, setDescuento] = useState(linea.descuento ? String(linea.descuento) : '');
  const c = Number(cantidad.replace(',', '.'));
  return (
    <Hoja titulo={linea.nombre} alCerrar={alCerrar}>
      <div className="flex flex-col gap-3">
        <Campo etiqueta={`Cantidad (${UNIDAD[linea.unidad]})`} value={cantidad} inputMode="decimal" onChange={(e) => setCantidad(e.target.value)} />
        <Campo etiqueta="Descuento en pesos" value={descuento} inputMode="numeric" onChange={(e) => setDescuento(e.target.value)} />
        <Boton variante="principal" ancho disabled={!(c > 0)} onClick={() => alGuardar(c, leerPesos(descuento))}>Guardar</Boton>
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
