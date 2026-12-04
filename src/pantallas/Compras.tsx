import { useEffect, useMemo, useRef, useState } from 'react';
import { Barra, Boton, Campo, Hoja, Mensaje, Tarjeta, TituloSeccion } from '../componentes/ui';
import { IcoX, IconoDR } from '../componentes/iconos';
import { guardarProducto, listarProductos, type Producto, type ProductoConStock } from '../nucleo/productos';
import { costoPorUnidad, ganancia, nivelGanancia, precioConPorcentaje } from '../nucleo/precios';
import { Lector } from '../nucleo/lector';
import { abrirEscaneoSeguido, avisarLectura, hayEscaner } from '../plataforma/escaner';
import { PRIORIDAD, usarAtras } from '../plataforma/atras';
import {
  guardarProveedor, listarCompras, listarProveedores, registrarCompra,
  type CompraEnLista, type FormaPago, type Proveedor,
} from '../nucleo/compras';
import { leerPesos, pesos } from '../nucleo/pesos';
import { ahora, dia } from '../nucleo/tiempo';
import { textoError, useApp } from './contexto';

/** Más › Compras: lo que se le compra a los proveedores (solo en el celular de la administradora). */
export default function Compras({ alVolver }: { alVolver?: () => void }) {
  const { db, usuario, abrirMenu } = useApp();
  const [lista, setLista] = useState<CompraEnLista[]>([]);
  const [nueva, setNueva] = useState(false);
  const [error, setError] = useState('');
  const leer = () => listarCompras(db, usuario, dia(ahora(new Date(Date.now() - 60 * 86400_000))), dia(ahora()))
    .then(setLista).catch((e) => setError(textoError(e)));
  useEffect(() => { void leer(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (nueva) return <NuevaCompra alVolver={async () => { setNueva(false); await leer(); }} />;
  return (
    <div className="min-h-full bg-fondo">
      <Barra titulo="Historial de compras" alVolver={alVolver} alMenu={abrirMenu} />
      <div className="flex flex-col gap-3 p-3">
        <Boton variante="principal" ancho onClick={() => setNueva(true)}>Registrar compra</Boton>
        {error && <Mensaje tipo="error">{error}</Mensaje>}
        <TituloSeccion>Últimos 60 días</TituloSeccion>
        <ul className="flex flex-col gap-2">
          {lista.length === 0 && <li className="py-6 text-center text-[14px] text-suave">No hay compras registradas.</li>}
          {lista.map((c) => (
            <li key={c.id} className="flex min-h-14 items-center gap-3 rounded-m bg-white px-4 py-2 shadow-[0_1px_4px_rgba(0,0,0,.06)]">
              <span className="flex-1">
                <span className="block font-semibold">{c.proveedor}{c.factura && <span className="font-normal text-suave"> · {c.factura}</span>}</span>
                <span className="text-[13px] text-suave">
                  {new Date(c.fecha).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', timeZone: 'America/Bogota' })} · {c.forma === 'CREDITO'
                    ? <b className="text-aviso">A crédito, vence {c.vence}</b> : 'De contado'}
                </span>
              </span>
              <b>{pesos(c.total)}</b>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

interface LineaForm { productoId: string; nombre: string; cantidad: string; costo: string; vence: string; conFecha: boolean;
  /** Unidades por paca del producto (null si no viene en paca) y si esta línea se escribe en pacas. */
  paca: number | null; porPaca: boolean }

export function NuevaCompra({ alVolver }: { alVolver: () => void }) {
  const { db, usuario, catalogo, recargarCatalogo, avisar } = useApp();
  const [proveedores, setProveedores] = useState<Proveedor[]>([]);
  const [proveedorId, setProveedorId] = useState('');
  const [nuevoProv, setNuevoProv] = useState(false);
  const [prov, setProv] = useState({ nombre: '', nit: '', celular: '', plazo: '' });
  const [factura, setFactura] = useState('');
  const [forma, setForma] = useState<FormaPago>('CONTADO');
  const [lineas, setLineas] = useState<LineaForm[]>([]);
  const [texto, setTexto] = useState('');
  const [error, setError] = useState('');
  useEffect(() => { listarProveedores(db).then(setProveedores); }, [db]);

  const resultados = useMemo(() => (texto.trim() ? catalogo.buscar(texto, 8) : []), [texto, catalogo]);
  const num = (s: string) => Number(s.replace(',', '.')) || 0;
  const total = lineas.reduce((s, l) => s + Math.round(num(l.cantidad) * leerPesos(l.costo)), 0);
  const [escaneando, setEscaneando] = useState(false);
  const [revisar, setRevisar] = useState<ProductoConStock[] | null>(null);

  /** Agrega el producto (o suma uno si ya estaba). Con el código de la paca, la línea va en pacas. */
  function agregarLinea(p: Producto, porPaca = false) {
    setLineas((ls) => {
      const i = ls.findIndex((l) => l.productoId === p.id && l.porPaca === porPaca);
      if (i >= 0) return ls.map((l, j) => (j === i ? { ...l, cantidad: String(num(l.cantidad) + 1) } : l));
      const paca = p.paca && p.paca > 1 ? p.paca : null;
      const enPaca = porPaca && !!paca;
      const costo = p.costo ? String(enPaca ? Math.round(p.costo * paca!) : p.costo) : '';
      return [...ls, { productoId: p.id, nombre: p.nombre, cantidad: porPaca ? '1' : '', costo, vence: '', conFecha: !!p.controlaVence, paca, porPaca: enPaca }];
    });
    setTexto('');
  }

  async function crearProveedor() {
    setError('');
    try {
      const p = await guardarProveedor(db, usuario, { nombre: prov.nombre, nit: prov.nit, celular: prov.celular, plazoDias: num(prov.plazo) });
      setProveedores(await listarProveedores(db));
      setProveedorId(p.id);
      setNuevoProv(false);
    } catch (e) {
      setError(textoError(e));
    }
  }

  async function guardar() {
    setError('');
    try {
      const sinFecha = lineas.find((l) => l.conFecha && !l.vence);
      if (sinFecha) throw new Error(`Escriba cuándo vence ${sinFecha.nombre}`);
      // en pacas: se guarda en unidades y el costo por unidad sale del costo de la paca
      await registrarCompra(db, usuario, { proveedorId, factura, forma,
        lineas: lineas.map((l) => {
          const k = l.porPaca && l.paca ? l.paca : 1;
          return { productoId: l.productoId, cantidad: num(l.cantidad) * k, costoUnit: leerPesos(l.costo) / k, vence: l.vence || null };
        }) });
      await recargarCatalogo();
      avisar('Compra guardada. La mercancía ya entró al inventario.');
      // ¿quedó alguno ganando poco o perdiendo con el costo nuevo? se ofrece cambiar el precio ahí mismo
      const ids = [...new Set(lineas.map((l) => l.productoId))];
      const bajos = (await listarProductos(db, usuario)).filter((p) => ids.includes(p.id)
        && ['poco', 'pierde'].includes(nivelGanancia(ganancia(p.precioVenta, p.costo ?? 0))));
      if (bajos.length) setRevisar(bajos); else alVolver();
    } catch (e) {
      setError(textoError(e));
    }
  }

  return (
    <div className="min-h-full bg-fondo">
      <Barra titulo="Registrar compra" alVolver={alVolver} />
      <div className="flex flex-col gap-3 p-3">
        <Tarjeta className="flex flex-col gap-3">
          <TituloSeccion>Proveedor</TituloSeccion>
          {!nuevoProv ? (
            <>
              <select value={proveedorId} onChange={(e) => (e.target.value === '__nuevo' ? setNuevoProv(true) : setProveedorId(e.target.value))}
                aria-label="Proveedor" className="h-12 w-full rounded-m border border-borde bg-white px-3 text-[16px]">
                <option value="">Escoja el proveedor…</option>
                {proveedores.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
                <option value="__nuevo">+ Proveedor nuevo…</option>
              </select>
              <Campo etiqueta="Número de factura (opcional)" value={factura} onChange={(e) => setFactura(e.target.value)} />
              <div role="radiogroup" aria-label="Forma de pago" className="grid grid-cols-2 gap-2">
                {(['CONTADO', 'CREDITO'] as const).map((f) => (
                  <button key={f} role="radio" aria-checked={forma === f} onClick={() => setForma(f)}
                    className={`min-h-12 rounded-m border-2 font-semibold ${forma === f ? 'border-azul text-azul' : 'border-borde text-suave'}`}>{f === 'CONTADO' ? 'De contado' : 'A crédito'}</button>
                ))}
              </div>
              {forma === 'CREDITO' && proveedorId && (
                <p className="text-[13px] text-suave">Vence en {proveedores.find((p) => p.id === proveedorId)?.plazoDias ?? 0} días (plazo del proveedor).</p>
              )}
            </>
          ) : (
            <>
              <Campo etiqueta="Nombre" value={prov.nombre} onChange={(e) => setProv({ ...prov, nombre: e.target.value })} />
              <Campo etiqueta="NIT (opcional)" value={prov.nit} onChange={(e) => setProv({ ...prov, nit: e.target.value })} />
              <Campo etiqueta="Celular (opcional)" value={prov.celular} inputMode="tel" onChange={(e) => setProv({ ...prov, celular: e.target.value })} />
              <Campo etiqueta="Plazo para pagar (días)" value={prov.plazo} inputMode="numeric" onChange={(e) => setProv({ ...prov, plazo: e.target.value })} />
              <div className="flex gap-2">
                <Boton variante="secundario" className="flex-1" onClick={crearProveedor}>Guardar proveedor</Boton>
                <Boton variante="texto" onClick={() => setNuevoProv(false)}>Cancelar</Boton>
              </div>
            </>
          )}
        </Tarjeta>

        <Tarjeta className="flex flex-col gap-3">
          <TituloSeccion>Productos</TituloSeccion>
          <div className="flex gap-2">
            <input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Buscar producto para agregar" aria-label="Buscar producto"
              onKeyDown={(e) => { if (e.key === 'Enter') { const x = catalogo.leerCodigo(texto); if (x) agregarLinea(x.producto, x.paca); } }}
              className="h-12 w-full flex-1 rounded-m border border-borde bg-white px-3 text-[16px] outline-none focus:outline-2 focus:outline-azul" />
            {(hayEscaner() || (import.meta.env.DEV && location.search.includes('demo'))) && (
              <button onClick={() => setEscaneando(true)} aria-label="Escanear lo que llegó" className="grid h-12 w-12 shrink-0 place-items-center rounded-m bg-azul text-white">
                <IconoDR nombre="codigo" tam={24} /></button>
            )}
          </div>
          {resultados.map((p) => (
            <button key={p.id} className="min-h-12 rounded-m border border-linea px-3 text-left" onClick={() => agregarLinea(p, !!p.paca)}>
              {p.nombre}{p.paca ? <span className="text-suave"> · paca de {p.paca}</span> : null}
            </button>
          ))}
          {lineas.map((l, i) => (
            <div key={i} className="rounded-m border border-linea p-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="font-semibold">{l.nombre}</span>
                <button aria-label={`Quitar ${l.nombre}`} className="grid h-10 w-10 place-items-center text-suave"
                  onClick={() => setLineas(lineas.filter((_, j) => j !== i))}><IcoX tam={20} /></button>
              </div>
              {l.paca && (
                <div className="mb-2 grid grid-cols-2 gap-2" role="radiogroup" aria-label={`Cómo llegó ${l.nombre}`}>
                  {([[true, `En pacas de ${l.paca}`], [false, 'Por unidades']] as const).map(([k, t]) => (
                    <button key={t} role="radio" aria-checked={l.porPaca === k} className={`min-h-10 rounded-m border-2 text-[13px] font-semibold ${l.porPaca === k ? 'border-azul text-azul' : 'border-linea'}`}
                      onClick={() => setLineas(lineas.map((x, j) => (j === i && x.porPaca !== k
                        ? { ...x, porPaca: k, costo: x.costo ? String(k ? Math.round(leerPesos(x.costo) * l.paca!) : Math.round(leerPesos(x.costo) / l.paca!)) : '' } : x)))}>{t}</button>
                  ))}
                </div>
              )}
              <div className="grid grid-cols-2 gap-2">
                <Campo etiqueta={l.porPaca ? 'Pacas' : 'Cantidad'} value={l.cantidad} inputMode="decimal"
                  onChange={(e) => setLineas(lineas.map((x, j) => (j === i ? { ...x, cantidad: e.target.value } : x)))} />
                <Campo etiqueta={l.porPaca ? 'Costo por paca' : 'Costo c/u'} value={l.costo ? pesos(leerPesos(l.costo)) : ''} inputMode="numeric"
                  onChange={(e) => setLineas(lineas.map((x, j) => (j === i ? { ...x, costo: e.target.value } : x)))} />
              </div>
              {l.porPaca && l.paca && num(l.cantidad) > 0 && (
                <p className="mt-1 text-[13px] text-suave">Son <b>{String(num(l.cantidad) * l.paca).replace('.', ',')} unidades</b>{leerPesos(l.costo) > 0 && <> a <b>{pesos(costoPorUnidad(leerPesos(l.costo), l.paca))}</b> cada una</>}.</p>
              )}
              {l.conFecha
                ? <div className="mt-2"><Campo etiqueta="¿Cuándo vence?" type="date" value={l.vence}
                    onChange={(e) => setLineas(lineas.map((x, j) => (j === i ? { ...x, vence: e.target.value } : x)))} /></div>
                : <button className="mt-1 min-h-10 text-[14px] font-semibold text-azul" onClick={() => setLineas(lineas.map((x, j) => (j === i ? { ...x, conFecha: true } : x)))}>
                    + Poner fecha de vencimiento</button>}
            </div>
          ))}
          <div className="flex items-end justify-between border-t border-linea pt-2">
            <span className="text-[14px] text-suave">Total de la compra</span>
            <span className="font-titulo text-[22px] font-bold">{pesos(total)}</span>
          </div>
        </Tarjeta>
        {error && <Mensaje tipo="error">{error}</Mensaje>}
        <Boton variante="principal" ancho disabled={!proveedorId || lineas.length === 0} onClick={guardar}>Guardar compra</Boton>
      </div>
      {escaneando && <EscanerCompra alLeer={(codigo) => {
        const x = catalogo.leerCodigo(codigo);
        if (!x) return { bien: false, texto: `No hay ningún producto con el código ${codigo}` };
        agregarLinea(x.producto, x.paca);
        return { bien: true, texto: `${x.paca ? `Paca de ${x.producto.paca} · ` : ''}${x.producto.nombre}` };
      }} lineas={lineas.length} alCerrar={() => setEscaneando(false)} />}
      {revisar && <RevisarPrecios productos={revisar} alTerminar={async () => { await recargarCatalogo(); alVolver(); }} />}
    </div>
  );
}

/** La cámara abierta para ir pasando lo que llegó (pacas o unidades), como en Vender. */
function EscanerCompra({ alLeer, lineas, alCerrar }: { alLeer: (c: string) => { bien: boolean; texto: string }; lineas: number; alCerrar: () => void }) {
  const [ultimo, setUltimo] = useState<{ bien: boolean; texto: string; n: number } | null>(null);
  const [error, setError] = useState('');
  const lector = useRef(new Lector(800, hayEscaner() ? 2 : 1));
  const leer = useRef(alLeer);
  leer.current = alLeer;
  usarAtras(PRIORIDAD.ventana, alCerrar);
  useEffect(() => {
    let cerrar: (() => Promise<void>) | null = null;
    let vivo = true;
    let n = 0;
    abrirEscaneoSeguido((c) => {
      if (!lector.current.aceptar(c, Date.now())) return;
      const r = leer.current(c);
      avisarLectura(r.bien);
      setUltimo({ ...r, n: ++n });
    }).then((f) => { if (!vivo) void f(); else cerrar = f; }).catch((e) => setError(textoError(e)));
    return () => { vivo = false; void cerrar?.(); };
  }, []);
  return (
    <div className="escaner-panel fixed inset-0 z-50 flex flex-col" role="dialog" aria-label="Escanear lo que llegó">
      <div className={`relative flex flex-1 flex-col ${hayEscaner() ? '' : 'bg-[#1b2430]'}`} style={{ paddingTop: 'var(--sat)' }}>
        <p className="m-3 self-center rounded-full bg-black/55 px-3 py-1.5 text-[13px] font-semibold text-white">Pase cada paca o producto que llegó</p>
        <div className="mx-auto my-auto aspect-[2.2/1] w-[78%] max-w-sm rounded-m border-4 border-white/90" />
        <div className="flex min-h-16 items-end justify-center p-3" aria-live="assertive">
          {error ? <p className="rounded-m bg-error px-3 py-2 text-[14px] font-semibold text-white">{error}</p>
            : ultimo && <p key={ultimo.n} className={`rounded-m px-3 py-2 text-[15px] font-semibold text-white ${ultimo.bien ? 'bg-exito' : 'bg-error'}`} data-prueba="leido-compra">{ultimo.bien ? '✓ ' : ''}{ultimo.texto}</p>}
        </div>
      </div>
      <div className="flex items-center justify-between gap-2 rounded-t-[12px] bg-white px-3 pt-3" style={{ paddingBottom: 'calc(var(--sab) + 12px)' }}>
        <span className="text-[14px] text-suave">{lineas} producto{lineas === 1 ? '' : 's'} en la compra</span>
        <Boton variante="principal" onClick={alCerrar}>Listo</Boton>
      </div>
    </div>
  );
}

/** Después de la compra: los que quedaron ganando poco o perdiendo con el costo nuevo, para subirles el precio ahí mismo. */
function RevisarPrecios({ productos, alTerminar }: { productos: ProductoConStock[]; alTerminar: () => void }) {
  const { db, usuario, avisar } = useApp();
  const [precios, setPrecios] = useState<Record<string, number>>(() => Object.fromEntries(productos.map((p) => [p.id, p.precioVenta])));
  const [error, setError] = useState('');
  async function guardar() {
    try {
      for (const p of productos) if (precios[p.id] !== p.precioVenta) await guardarProducto(db, usuario, { ...p, precioVenta: precios[p.id] });
      avisar('Precios actualizados');
      alTerminar();
    } catch (e) { setError(textoError(e)); }
  }
  return (
    <Hoja titulo="Revise estos precios" alCerrar={alTerminar}>
      <p className="mb-2 text-[14px] text-suave">Con lo que costó esta compra, estos productos quedaron ganando muy poco o perdiendo:</p>
      <ul className="flex flex-col gap-3">
        {productos.map((p) => {
          const g = ganancia(precios[p.id], p.costo ?? 0);
          return (
            <li key={p.id} className="rounded-m border border-linea p-3">
              <p className="font-semibold">{p.nombre}</p>
              <p className="text-[13px] text-suave">Ahora cuesta {pesos(p.costo ?? 0)} · <b className={g && g.pesos < 0 ? 'text-error' : g && g.sobreVenta < 10 ? 'text-aviso' : 'text-exito'}>
                {g ? (g.pesos < 0 ? `pierde ${pesos(-g.pesos)}` : `gana ${pesos(g.pesos)} (${g.sobreVenta} %)`) : ''}</b></p>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <input aria-label={`Precio de ${p.nombre}`} value={precios[p.id] ? pesos(precios[p.id]) : ''} inputMode="numeric"
                  onChange={(e) => setPrecios({ ...precios, [p.id]: leerPesos(e.target.value) })}
                  className="h-11 w-32 rounded-m border border-borde bg-white px-2 text-right font-semibold" />
                {[20, 25, 30].map((x) => (
                  <button key={x} className="min-h-10 rounded-m border border-linea bg-white px-2 text-[13px]" onClick={() => setPrecios({ ...precios, [p.id]: precioConPorcentaje(p.costo ?? 0, x) })}>
                    {x} % · {pesos(precioConPorcentaje(p.costo ?? 0, x))}</button>
                ))}
              </div>
            </li>
          );
        })}
      </ul>
      {error && <div className="mt-2"><Mensaje tipo="error">{error}</Mensaje></div>}
      <div className="mt-3 flex flex-col gap-2">
        <Boton variante="principal" ancho onClick={() => void guardar()}>Guardar precios</Boton>
        <Boton variante="texto" ancho onClick={alTerminar}>Dejarlos así</Boton>
      </div>
    </Hoja>
  );
}

/** Compras › Proveedores: lista, crear y editar (nombre, NIT, celular y plazo para pagar). */
export function Proveedores() {
  const { db, usuario, abrirMenu, avisar } = useApp();
  const [lista, setLista] = useState<Proveedor[]>([]);
  const [editando, setEditando] = useState<Proveedor | 'nuevo' | null>(null);
  const [d, setD] = useState({ nombre: '', nit: '', celular: '', plazo: '' });
  const [error, setError] = useState('');
  const leer = () => listarProveedores(db).then(setLista);
  useEffect(() => { void leer(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function abrir(p: Proveedor | 'nuevo') {
    setEditando(p);
    setError('');
    setD(p === 'nuevo' ? { nombre: '', nit: '', celular: '', plazo: '' } : { nombre: p.nombre, nit: p.nit ?? '', celular: p.celular ?? '', plazo: String(p.plazoDias) });
  }
  async function guardar() {
    try {
      await guardarProveedor(db, usuario, { id: editando === 'nuevo' ? undefined : editando!.id, nombre: d.nombre, nit: d.nit, celular: d.celular,
        plazoDias: Number(d.plazo) || 0 });
      avisar('Proveedor guardado');
      setEditando(null);
      await leer();
    } catch (e) {
      setError(textoError(e));
    }
  }

  return (
    <div className="min-h-full bg-fondo">
      <Barra titulo="Proveedores" alMenu={abrirMenu} alVolver={editando ? () => setEditando(null) : undefined} />
      <div className="flex flex-col gap-3 p-3">
        {!editando ? (
          <>
            <Boton variante="secundario" onClick={() => abrir('nuevo')}>Nuevo proveedor</Boton>
            <ul className="flex flex-col gap-2">
              {lista.length === 0 && <li className="py-8 text-center text-[14px] text-suave">Todavía no hay proveedores.</li>}
              {lista.map((p) => (
                <li key={p.id}>
                  <button onClick={() => abrir(p)} className="flex min-h-14 w-full items-center justify-between rounded-m bg-white px-4 text-left shadow-[0_1px_4px_rgba(0,0,0,.06)]">
                    <span><span className="block font-semibold">{p.nombre}</span>
                      <span className="text-[13px] text-suave">{[p.nit && `NIT ${p.nit}`, p.celular].filter(Boolean).join(' · ') || 'Sin datos de contacto'}</span></span>
                    <span className="text-[13px] text-suave">{p.plazoDias > 0 ? `${p.plazoDias} días` : 'De contado'}</span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <Tarjeta className="flex flex-col gap-3">
            <Campo etiqueta="Nombre" value={d.nombre} onChange={(e) => setD({ ...d, nombre: e.target.value })} />
            <Campo etiqueta="NIT (opcional)" value={d.nit} onChange={(e) => setD({ ...d, nit: e.target.value })} />
            <Campo etiqueta="Celular (opcional)" value={d.celular} inputMode="tel" onChange={(e) => setD({ ...d, celular: e.target.value })} />
            <Campo etiqueta="Plazo para pagar (días)" value={d.plazo} inputMode="numeric" onChange={(e) => setD({ ...d, plazo: e.target.value })} />
            {error && <Mensaje tipo="error">{error}</Mensaje>}
            <Boton variante="principal" ancho onClick={guardar}>Guardar</Boton>
          </Tarjeta>
        )}
      </div>
    </div>
  );
}
