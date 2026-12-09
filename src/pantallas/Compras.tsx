import { useEffect, useMemo, useRef, useState } from 'react';
import { Barra, Boton, Campo, Hoja, Mensaje, Tarjeta, TituloSeccion } from '../componentes/ui';
import { IcoX, IconoDR } from '../componentes/iconos';
import { guardarCategoria, guardarProducto, listarCategorias, listarProductos, type Categoria, type Producto, type ProductoConStock } from '../nucleo/productos';
import { FotoProducto } from './Productos';
import { buscarEnCatalogo, categoriaParecida } from '../plataforma/catalogoComun';
import { avisarCambio, formularioAbierto } from '../plataforma/borradores';
import { costoPorUnidad, ganancia, nivelGanancia, precioConPorcentaje } from '../nucleo/precios';
import { Lector } from '../nucleo/lector';
import { abrirEscaneoSeguido, avisarLectura, hayEscaner } from '../plataforma/escaner';
import { PRIORIDAD, usarAtras } from '../plataforma/atras';
import {
  anularCompra, guardarProveedor, lineasDeCompra, listarCompras, listarProveedores, registrarCompra,
  type CompraEnLista, type FormaPago, type LineaCompra, type MedioCompra, type Proveedor,
} from '../nucleo/compras';
import { leerPesos, pesos } from '../nucleo/pesos';
import { convertirPeso, leerCantidad } from '../nucleo/granel';
import { ahora, dia } from '../nucleo/tiempo';
import { textoError, useApp } from './contexto';

/** Más › Compras: lo que se le compra a los proveedores (solo en el celular de administración). */
export default function Compras({ alVolver }: { alVolver?: () => void }) {
  const { db, usuario, abrirMenu } = useApp();
  const [lista, setLista] = useState<CompraEnLista[]>([]);
  const [nueva, setNueva] = useState<{ base?: { compra: CompraEnLista; lineas: LineaCompra[] } } | null>(null);
  const [ver, setVer] = useState<CompraEnLista | null>(null);
  const [error, setError] = useState('');
  const leer = () => listarCompras(db, usuario, dia(ahora(new Date(Date.now() - 60 * 86400_000))), dia(ahora()))
    .then(setLista).catch((e) => setError(textoError(e)));
  useEffect(() => { void leer(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (nueva) return <NuevaCompra base={nueva.base} alVolver={async () => { setNueva(null); setVer(null); await leer(); }} />;
  if (ver) return <DetalleCompra compra={ver} alVolver={async () => { setVer(null); await leer(); }}
    alCorregir={(lineas) => setNueva({ base: { compra: ver, lineas } })} />;
  const hayBorrador = !!leerBorrador();
  return (
    <div className="min-h-full bg-fondo">
      <Barra titulo="Historial de compras" alVolver={alVolver} alMenu={abrirMenu} />
      <div className="flex flex-col gap-3 p-3">
        <Boton variante="principal" ancho onClick={() => setNueva({})}>{hayBorrador ? 'Seguir la compra que dejó a medias' : 'Registrar compra'}</Boton>
        {error && <Mensaje tipo="error">{error}</Mensaje>}
        <TituloSeccion>Últimos 60 días</TituloSeccion>
        <ul className="flex flex-col gap-2">
          {lista.length === 0 && <li className="py-6 text-center text-[14px] text-suave">No hay compras registradas.</li>}
          {lista.map((c) => (
            <li key={c.id}>
              <button onClick={() => setVer(c)} className="flex min-h-14 w-full items-center gap-3 rounded-m bg-white px-4 py-2 text-left shadow-[0_1px_4px_rgba(0,0,0,.06)]">
                <span className="flex-1">
                  <span className={`block font-semibold ${c.anulada ? 'text-suave line-through' : ''}`}>{c.proveedor}{c.factura && <span className="font-normal text-suave"> · {c.factura}</span>}</span>
                  <span className="text-[13px] text-suave">
                    {fechaCorta(c.fecha)} · {c.anulada ? <b className="text-error">Anulada{c.motivoAnulacion && c.motivoAnulacion !== 'Anulada' ? ` (${c.motivoAnulacion})` : ''}</b>
                      : c.forma === 'CREDITO' ? <b className="text-aviso">A crédito, vence {c.vence}</b> : 'De contado'}
                    {c.yaContada && !c.anulada ? ' · ya estaba contado' : ''}
                  </span>
                </span>
                <b className={c.anulada ? 'text-suave line-through' : ''}>{pesos(c.total)}</b>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

const fechaCorta = (f: string) => new Date(f).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', timeZone: 'America/Bogota' });

/** Una compra guardada: lo que trajo, y desde aquí se corrige o se anula. */
function DetalleCompra({ compra, alVolver, alCorregir }: { compra: CompraEnLista; alVolver: () => void; alCorregir: (l: LineaCompra[]) => void }) {
  const { db, usuario, recargarCatalogo, avisar } = useApp();
  const [lineas, setLineas] = useState<LineaCompra[]>([]);
  const [anulando, setAnulando] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [error, setError] = useState('');
  useEffect(() => { lineasDeCompra(db, usuario, compra.id).then(setLineas).catch((e) => setError(textoError(e))); }, [db, usuario, compra.id]);
  async function anular() {
    setError('');
    try {
      await anularCompra(db, usuario, compra.id, motivo || 'Anulada');
      await recargarCatalogo();
      avisar('Compra anulada. El inventario quedó como antes de esa compra.');
      alVolver();
    } catch (e) { setError(textoError(e)); }
  }
  return (
    <div className="min-h-full bg-fondo">
      <Barra titulo={compra.factura ? `Compra ${compra.factura}` : 'Compra'} alVolver={alVolver} />
      <div className="flex flex-col gap-3 p-3">
        <Tarjeta className="flex flex-col gap-1">
          <p className="font-titulo text-[17px] font-bold">{compra.proveedor}</p>
          <p className="text-[13px] text-suave">{fechaCorta(compra.fecha)} · {compra.forma === 'CREDITO' ? `A crédito, vence ${compra.vence}` : `De contado${compra.medio === 'TRANSFERENCIA' ? ' por transferencia' : ''}`}
            {compra.yaContada ? ' · ya estaba contado' : ''}</p>
          {compra.anulada && <p className="text-[14px] font-semibold text-error">Anulada{compra.motivoAnulacion && compra.motivoAnulacion !== 'Anulada' ? `: ${compra.motivoAnulacion}` : ''}</p>}
          <ul className="mt-2 flex flex-col divide-y divide-linea">
            {lineas.map((l, i) => (
              <li key={i} className="flex justify-between gap-2 py-2 text-[14px]">
                <span>{l.nombre} · {String(l.cantidad).replace('.', ',')} und{l.vence ? <span className="text-suave"> · vence {l.vence}</span> : null}</span>
                <span className="shrink-0">{pesos(l.total)}</span>
              </li>
            ))}
          </ul>
          <div className="flex justify-between border-t border-linea pt-2 font-semibold"><span>Total</span><span>{pesos(compra.total)}</span></div>
        </Tarjeta>
        {error && <Mensaje tipo="error">{error}</Mensaje>}
        {!compra.anulada && <>
          <Boton variante="secundario" ancho disabled={lineas.length === 0} onClick={() => alCorregir(lineas)}>Corregir compra</Boton>
          <Boton variante="peligro" ancho onClick={() => setAnulando(true)}>Anular compra</Boton>
          <p className="text-[13px] text-suave">Anular resta del inventario lo que sumó esta compra y deja el costo como estaba. La compra queda en el historial marcada como anulada.</p>
        </>}
      </div>
      {anulando && (
        <Hoja titulo="¿Anular esta compra?" alCerrar={() => setAnulando(false)}>
          <div className="flex flex-col gap-3">
            <p className="text-[14px] text-suave">Se restan del inventario las unidades que sumó. Si ya se vendió parte, haga un conteo después para dejarlo exacto.</p>
            <Campo etiqueta="¿Por qué? (opcional)" value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ej.: se registró mal" />
            <Boton variante="peligro" ancho onClick={() => void anular()}>Sí, anular la compra</Boton>
            <Boton variante="texto" ancho onClick={() => setAnulando(false)}>No, dejarla</Boton>
          </div>
        </Hoja>
      )}
    </div>
  );
}

interface LineaForm { productoId: string; nombre: string; cantidad: string; costo: string; vence: string; conFecha: boolean;
  /** Unidades por paca del producto (null si no viene en paca) y si esta línea se escribe en pacas. */
  paca: number | null; porPaca: boolean;
  /** Cuántos quedaban antes de que llegara (opcional): lo que falta se vendió desde el último conteo. */
  quedaban?: string;
  /** El código de este producto en la factura del proveedor (se recuerda para la próxima compra). */
  codigoProv?: string;
  /** Productos por libra o kilo: en qué medida viene la factura (si es la otra, se convierte: 1 kilo = 2 libras). */
  medida?: 'LB' | 'KG' }

const PESO: Record<string, { una: string; varias: string }> = { LB: { una: 'libra', varias: 'libras' }, KG: { una: 'kilo', varias: 'kilos' } };

interface Borrador { proveedorId: string; factura: string; forma: FormaPago; medio: MedioCompra; yaContada: boolean; lineas: LineaForm[] }
const CLAVE_BORRADOR = 'borrador_compra';
function leerBorrador(): Borrador | null {
  try { const b = JSON.parse(localStorage.getItem(CLAVE_BORRADOR) ?? 'null') as Borrador | null; return b && b.lineas ? b : null; } catch { return null; }
}
function guardarBorrador(b: Borrador | null) {
  try { if (b && (b.lineas.length || b.factura || b.proveedorId)) localStorage.setItem(CLAVE_BORRADOR, JSON.stringify(b)); else localStorage.removeItem(CLAVE_BORRADOR); } catch { /* sin almacenamiento */ }
  avisarCambio();
}

export function NuevaCompra({ alVolver, base }: { alVolver: () => void; base?: { compra: CompraEnLista; lineas: LineaCompra[] } }) {
  const { db, usuario, catalogo, recargarCatalogo, avisar } = useApp();
  // corregir: arranca con la compra vieja; si no, con lo que se dejó a medias
  const inicio = useMemo<Borrador | null>(() => (base ? {
    proveedorId: base.compra.proveedorId, factura: base.compra.factura ?? '', forma: base.compra.forma, medio: base.compra.medio ?? 'EFECTIVO',
    yaContada: !!base.compra.yaContada,
    lineas: base.lineas.map((l) => ({ productoId: l.productoId, nombre: l.nombre, cantidad: String(l.cantidad), costo: String(l.costoUnit), vence: l.vence ?? '',
      conFecha: !!l.vence, paca: null, porPaca: false })),
  } : leerBorrador()), []); // eslint-disable-line react-hooks/exhaustive-deps
  const [proveedores, setProveedores] = useState<Proveedor[]>([]);
  const [proveedorId, setProveedorId] = useState(inicio?.proveedorId ?? '');
  const [nuevoProv, setNuevoProv] = useState(false);
  const [prov, setProv] = useState({ nombre: '', nit: '', celular: '', plazo: '' });
  const [factura, setFactura] = useState(inicio?.factura ?? '');
  const [forma, setForma] = useState<FormaPago>(inicio?.forma ?? 'CONTADO');
  const [medio, setMedio] = useState<MedioCompra>(inicio?.medio ?? 'EFECTIVO');
  const [yaContada, setYaContada] = useState(inicio?.yaContada ?? false);
  const [lineas, setLineas] = useState<LineaForm[]>(inicio?.lineas ?? []);
  const [texto, setTexto] = useState('');
  const [error, setError] = useState('');
  const [paso, setPaso] = useState<'llenar' | 'revisar'>('llenar');
  const [crear, setCrear] = useState<{ codigo: string } | null>(null);
  useEffect(() => formularioAbierto(), []);
  useEffect(() => { listarProveedores(db).then(setProveedores); }, [db]);
  // lo que se va llenando queda guardado: si sale de la pantalla, al volver sigue donde iba (no al corregir)
  useEffect(() => { if (!base) guardarBorrador({ proveedorId, factura, forma, medio, yaContada, lineas }); }, [base, proveedorId, factura, forma, medio, yaContada, lineas]);

  const resultados = useMemo(() => (texto.trim() ? catalogo.buscar(texto, 8) : []), [texto, catalogo]);
  const num = (s: string) => leerCantidad(s) || 0;
  const total = lineas.reduce((s, l) => s + Math.round(num(l.cantidad) * leerPesos(l.costo)), 0);
  const [escaneando, setEscaneando] = useState(false);
  const [revisar, setRevisar] = useState<ProductoConStock[] | null>(null);
  const prod = (id: string) => catalogo.deId(id) as ProductoConStock | undefined;
  /** Unidades y costo por unidad de una línea (en pacas se pasa a unidades). */
  const enUnidades = (l: LineaForm) => {
    const u = prod(l.productoId)?.unidad;
    const k = l.porPaca && l.paca ? l.paca : u && u !== 'UND' && l.medida && l.medida !== u ? convertirPeso(1, l.medida, u) : 1;
    return { cant: num(l.cantidad) * k, costo: leerPesos(l.costo) / k }; };
  const unidades = lineas.reduce((s, l) => s + enUnidades(l).cant, 0);
  const subieron = lineas.filter((l) => { const p = prod(l.productoId); const c = enUnidades(l).costo; return p?.costo != null && c > 0 && Math.round(c) > p.costo; }).length;
  const pierden = lineas.filter((l) => { const p = prod(l.productoId); const c = enUnidades(l).costo; return p && c > 0 && p.precioVenta > 0 && p.precioVenta < c; }).length;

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
  /** Producto que este proveedor llama con ese código en su factura (si ya se anotó en una compra anterior). */
  function delProveedor(codigo: string): Producto | undefined {
    const c = codigo.replace(/\s+/g, '');
    if (!proveedorId || !c) return undefined;
    return catalogo.todos().find((p) => p.codProveedor?.[proveedorId]?.c === c);
  }
  /** Un código escrito o escaneado: si no existe en la tienda, se crea el producto aquí mismo sin perder la compra. */
  function porCodigo(codigo: string): { bien: boolean; texto: string } {
    const c = codigo.replace(/\s+/g, '');
    const dp = delProveedor(c);
    if (dp) { const u = dp.codProveedor![proveedorId].u; agregarLinea(dp, u > 1); return { bien: true, texto: `Código del proveedor · ${dp.nombre}` }; }
    const x = catalogo.leerCodigo(c);
    if (x) { agregarLinea(x.producto, x.paca); return { bien: true, texto: `${x.paca ? `Paca de ${x.producto.paca} · ` : ''}${x.producto.nombre}` }; }
    setEscaneando(false);
    setCrear({ codigo: c });
    return { bien: false, texto: `Producto nuevo: ${c}` };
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

  function aRevisar() {
    setError('');
    const sinCant = lineas.find((l) => !(num(l.cantidad) > 0));
    if (sinCant) { setError(`Escriba cuántos llegaron de ${sinCant.nombre}`); return; }
    setPaso('revisar');
  }

  async function guardar() {
    setError('');
    try {
      await registrarCompra(db, usuario, { proveedorId, factura, forma, medio, yaContada, reemplaza: base?.compra.id ?? null,
        lineas: lineas.map((l) => { const u = enUnidades(l); return { productoId: l.productoId, cantidad: u.cant, costoUnit: u.costo, vence: l.vence || null,
          quedaban: !yaContada && l.quedaban?.trim() ? num(l.quedaban) : null,
          codigoProveedor: l.codigoProv?.trim() || null, unidadesProveedor: l.porPaca && l.paca ? l.paca : 1 }; }) });
      if (!base) guardarBorrador(null);
      await recargarCatalogo();
      avisar(base ? 'Compra corregida.' : yaContada ? 'Compra guardada. Se actualizaron los costos (no se sumaron unidades).' : 'Compra guardada. La mercancía ya entró al inventario.');
      // ¿quedó alguno ganando poco o perdiendo con el costo nuevo? se ofrece cambiar el precio ahí mismo
      const ids = [...new Set(lineas.map((l) => l.productoId))];
      const bajos = (await listarProductos(db, usuario)).filter((p) => ids.includes(p.id)
        && ['poco', 'pierde'].includes(nivelGanancia(ganancia(p.precioVenta, p.costo ?? 0))));
      if (bajos.length) setRevisar(bajos); else alVolver();
    } catch (e) {
      setError(textoError(e));
      setPaso('llenar');
    }
  }

  const nombreProv = proveedores.find((p) => p.id === proveedorId)?.nombre ?? '';
  if (paso === 'revisar' && !revisar) return (
    <div className="min-h-full bg-fondo">
      <Barra titulo="Revisar la compra" alVolver={() => setPaso('llenar')} />
      <div className="flex flex-col gap-3 p-3">
        <Tarjeta className="flex flex-col gap-1">
          <p className="font-titulo text-[17px] font-bold">{nombreProv}</p>
          <p className="text-[13px] text-suave">{factura ? `Factura ${factura} · ` : ''}hoy{base ? ' · reemplaza la compra anterior' : ''}</p>
          <ul className="mt-2 flex flex-col divide-y divide-linea">
            {lineas.map((l, i) => { const u = enUnidades(l); return (
              <li key={i} className="flex justify-between gap-2 py-2 text-[14px]">
                <span>{l.nombre} · {l.porPaca ? `${l.cantidad} pacas (${String(u.cant).replace('.', ',')} und)` : `${String(u.cant).replace('.', ',')} und`}</span>
                <span className="shrink-0">{pesos(Math.round(num(l.cantidad) * leerPesos(l.costo)))}</span>
              </li>); })}
          </ul>
          <div className="flex justify-between border-t border-linea pt-2 font-semibold"><span>Total</span><span>{pesos(total)}</span></div>
        </Tarjeta>
        <Tarjeta className="flex flex-col gap-1 text-[14px]">
          <p>{forma === 'CREDITO' ? 'A crédito con el proveedor' : `De contado · ${medio === 'TRANSFERENCIA' ? 'transferencia' : 'efectivo del cajón'}`}</p>
          {subieron > 0 && <p className="font-semibold text-aviso">↑ {subieron} producto{subieron === 1 ? '' : 's'} subió de costo</p>}
          {pierden > 0 && <p className="font-semibold text-error">{pierden} producto{pierden === 1 ? '' : 's'} queda{pierden === 1 ? '' : 'n'} vendiéndose por debajo del costo</p>}
        </Tarjeta>
        {!yaContada && lineas.some((l) => l.quedaban?.trim()) && (() => {
          const v = lineas.reduce((acc, l) => { const p = prod(l.productoId); if (!p || !l.quedaban?.trim()) return acc;
            const n = (p.stock ?? 0) - num(l.quedaban); return n > 0 ? acc + Math.round(n * p.precioVenta) : acc; }, 0);
          return v > 0 ? <Tarjeta><p className="text-[14px]">Con lo que quedaba antes de que llegara, se vendió <b>{pesos(v)}</b> desde el último conteo. Queda en «La semana» con su ganancia.</p></Tarjeta> : null;
        })()}
        <p className="px-1 text-[13px] text-suave">{yaContada ? 'Ya estaba contado: se guardan los costos, pero no se suman unidades al inventario.'
          : `Al guardar se suman ${String(unidades).replace('.', ',')} unidades al inventario.`} Si algo quedó mal, después se puede corregir o anular la compra.</p>
        {error && <Mensaje tipo="error">{error}</Mensaje>}
        <Boton variante="principal" ancho onClick={() => void guardar()}>{base ? 'Guardar corrección' : 'Guardar compra'}</Boton>
        <Boton variante="texto" ancho onClick={() => setPaso('llenar')}>Volver a editar</Boton>
      </div>
    </div>
  );

  return (
    <div className="min-h-full bg-fondo">
      <Barra titulo={base ? 'Corregir compra' : 'Registrar compra'} alVolver={alVolver} />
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
              {forma === 'CONTADO' && (
                <div role="radiogroup" aria-label="Con qué se pagó" className="grid grid-cols-2 gap-2">
                  {(['EFECTIVO', 'TRANSFERENCIA'] as const).map((m) => (
                    <button key={m} role="radio" aria-checked={medio === m} onClick={() => setMedio(m)}
                      className={`min-h-11 rounded-m border-2 text-[14px] font-semibold ${medio === m ? 'border-azul text-azul' : 'border-borde text-suave'}`}>{m === 'EFECTIVO' ? 'Efectivo del cajón' : 'Transferencia'}</button>
                  ))}
                </div>
              )}
              {forma === 'CREDITO' && proveedorId && (
                <p className="text-[13px] text-suave">Vence en {proveedores.find((p) => p.id === proveedorId)?.plazoDias ?? 0} días (plazo del proveedor).</p>
              )}
              <label className="flex min-h-11 items-start gap-2">
                <input type="checkbox" checked={yaContada} onChange={(e) => setYaContada(e.target.checked)} className="mt-0.5 h-5 w-5 accent-azul" />
                <span>Ya estaba contado<span className="block text-[13px] text-suave">Solo guarda costos y la factura; no suma unidades al inventario.</span></span>
              </label>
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

        {lineas.map((l, i) => {
          const p = prod(l.productoId);
          const u = enUnidades(l);
          const costoNuevo = u.costo > 0 ? Math.round(u.costo) : null;
          const g = p && costoNuevo ? ganancia(p.precioVenta, costoNuevo) : null;
          const poner = (c: Partial<LineaForm>) => setLineas(lineas.map((x, j) => (j === i ? { ...x, ...c } : x)));
          return (
            <div key={i} data-prueba="linea-compra"><Tarjeta className="flex flex-col gap-2">
              <div className="flex items-center gap-3">
                <FotoProducto foto={(l.porPaca && p?.fotoPaca) || (p?.foto ?? null)} respaldo={p?.fotoCategoria} tam={56} />
                <span className="min-w-0 flex-1 font-semibold">{l.nombre}</span>
                <button aria-label={`Quitar ${l.nombre}`} className="grid h-10 w-10 place-items-center text-suave"
                  onClick={() => setLineas(lineas.filter((_, j) => j !== i))}><IcoX tam={20} /></button>
              </div>
              {l.paca && (
                <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={`Cómo llegó ${l.nombre}`}>
                  {([[false, 'Unidades'], [true, `Paquetes de ${l.paca}`]] as const).map(([k, t]) => (
                    <button key={t} role="radio" aria-checked={l.porPaca === k} className={`min-h-10 rounded-m border-2 text-[13px] font-semibold ${l.porPaca === k ? 'border-azul text-azul' : 'border-linea'}`}
                      onClick={() => l.porPaca !== k && poner({ porPaca: k, costo: l.costo ? String(k ? Math.round(leerPesos(l.costo) * l.paca!) : Math.round(leerPesos(l.costo) / l.paca!)) : '' })}>{t}</button>
                  ))}
                </div>
              )}
              {p && p.unidad !== 'UND' && (() => {
                const m = l.medida ?? p.unidad;
                return <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={`En qué viene ${l.nombre}`}>
                  {(['LB', 'KG'] as const).map((k) => (
                    <button key={k} role="radio" aria-checked={m === k} className={`min-h-10 rounded-m border-2 text-[13px] font-semibold ${m === k ? 'border-azul text-azul' : 'border-linea'}`}
                      onClick={() => m !== k && poner({ medida: k, costo: l.costo ? String(Math.round(leerPesos(l.costo) * convertirPeso(1, k, m))) : '' })}>En {PESO[k].varias}</button>
                  ))}
                </div>;
              })()}
              <div className="grid grid-cols-2 gap-2">
                <Campo etiqueta={l.porPaca ? '¿Cuántos paquetes?' : p && p.unidad !== 'UND' ? `¿Cuántos ${PESO[l.medida ?? p.unidad].varias}?` : '¿Cuántos llegaron?'} value={l.cantidad} inputMode="decimal" onChange={(e) => poner({ cantidad: e.target.value })} />
                <Campo etiqueta={l.porPaca ? 'Costo de cada paquete' : p && p.unidad !== 'UND' ? `Costo de cada ${PESO[l.medida ?? p.unidad].una}` : 'Costo de cada uno'} value={l.costo ? pesos(leerPesos(l.costo)) : ''} inputMode="numeric"
                  onChange={(e) => poner({ costo: e.target.value })} />
              </div>
              {p && p.unidad !== 'UND' && l.medida && l.medida !== p.unidad && num(l.cantidad) > 0 && (
                <p className="text-[13px] text-suave">= <b>{String(Math.round(u.cant * 1000) / 1000).replace('.', ',')} {PESO[p.unidad].varias}</b>{leerPesos(l.costo) > 0 && <> · <b>{pesos(Math.round(u.costo))}</b> cada {PESO[p.unidad].una}</>}</p>
              )}
              {l.porPaca && l.paca && num(l.cantidad) > 0 && (
                <p className="text-[13px] text-suave">= <b>{String(u.cant).replace('.', ',')} unidades</b>{leerPesos(l.costo) > 0 && <> · <b>{pesos(costoPorUnidad(leerPesos(l.costo), l.paca))}</b> cada una</>}</p>
              )}
              <div className="flex flex-col gap-0.5 border-t border-linea pt-2 text-[14px]">
                {costoNuevo != null && (
                  <p className="flex justify-between"><span>Costo</span>
                    <span>{p?.costo != null && p.costo !== costoNuevo ? <>antes {pesos(p.costo)} → </> : null}
                      <b className={p?.costo != null && costoNuevo > p.costo ? 'text-aviso' : ''}>{pesos(costoNuevo)}{p?.costo != null && costoNuevo > p.costo ? ' ↑' : p?.costo != null && costoNuevo < p.costo ? ' ↓' : ''}</b></span></p>
                )}
                {p && p.precioVenta > 0 && (
                  <p className="flex justify-between"><span>Precio de venta {pesos(p.precioVenta)}</span>
                    {g && <b className={g.pesos < 0 ? 'text-error' : g.sobreVenta < 10 ? 'text-aviso' : 'text-exito'}>{g.pesos < 0 ? `pierde ${pesos(-g.pesos)}` : `gana ${pesos(g.pesos)} (${g.sobreVenta} %)`}</b>}</p>
                )}
                {p && !yaContada && (() => {
                  const quedaban = l.quedaban?.trim() ? num(l.quedaban) : null;
                  const base = quedaban ?? (p.stock ?? 0);
                  return <p className="flex justify-between"><span>Inventario</span><span>{quedaban != null ? 'quedaban' : 'hay'} {String(base).replace('.', ',')} → <b>quedarán {String(Math.round((base + u.cant) * 1000) / 1000).replace('.', ',')}</b></span></p>;
                })()}
              </div>
              {p && !yaContada && (() => {
                const quedaban = l.quedaban?.trim() ? num(l.quedaban) : null;
                const vend = quedaban != null ? Math.round(((p.stock ?? 0) - quedaban) * 1000) / 1000 : 0;
                return <>
                  <Campo etiqueta="¿Cuántos quedaban antes de que llegara? (opcional)" value={l.quedaban ?? ''} inputMode="decimal" onChange={(e) => poner({ quedaban: e.target.value })}
                    nota={quedaban == null ? 'Si lo escribe, la app calcula lo que se vendió desde el último conteo y su ganancia.' : undefined} />
                  {quedaban != null && vend > 0 && (
                    <p className="text-[13px]">Se vendieron <b>{String(vend).replace('.', ',')}</b> desde el último conteo: {pesos(Math.round(vend * p.precioVenta))}
                      {p.costo != null && <> · gana <b className="text-exito">{pesos(Math.round(vend * (p.precioVenta - p.costo)))}</b></>}</p>
                  )}
                  {quedaban != null && vend < 0 && <p className="text-[13px] text-aviso">Había más de lo que dice la app: se ajusta a {String(quedaban).replace('.', ',')}.</p>}
                </>;
              })()}
              {proveedorId && (() => {
                const guardado = p?.codProveedor?.[proveedorId]?.c;
                return <Campo etiqueta="Código en la factura del proveedor (opcional)" value={l.codigoProv ?? guardado ?? ''}
                  onChange={(e) => poner({ codigoProv: e.target.value })}
                  nota={guardado ? 'Ya está anotado: escriba este código en el buscador y se agrega solo.' : 'La próxima vez, escriba este código en el buscador y el producto se agrega solo.'} />;
              })()}
              {l.conFecha
                ? <Campo etiqueta="Vence (opcional)" type="date" value={l.vence} onChange={(e) => poner({ vence: e.target.value })} />
                : <button className="min-h-10 self-start text-[14px] font-semibold text-azul" onClick={() => poner({ conFecha: true })}>+ Poner fecha de vencimiento</button>}
            </Tarjeta></div>
          );
        })}

        <Tarjeta className="flex flex-col gap-2">
          <div className="flex gap-2">
            <input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Buscar o escribir el código" aria-label="Buscar producto"
              onKeyDown={(e) => { if (e.key === 'Enter' && (delProveedor(texto) || /^\d{4,}$/.test(texto.trim()))) porCodigo(texto); }}
              className="h-12 w-full flex-1 rounded-m border border-borde bg-white px-3 text-[16px] outline-none focus:outline-2 focus:outline-azul" />
            {(hayEscaner() || (import.meta.env.DEV && location.search.includes('demo'))) && (
              <button onClick={() => setEscaneando(true)} aria-label="Escanear lo que llegó" className="grid h-12 w-12 shrink-0 place-items-center rounded-m bg-azul text-white">
                <IconoDR nombre="codigo" tam={24} /></button>
            )}
          </div>
          {resultados.map((p) => (
            <button key={p.id} className="flex min-h-12 items-center gap-2 rounded-m border border-linea px-2 text-left" onClick={() => agregarLinea(p, !!p.paca)}>
              <FotoProducto foto={p.foto} respaldo={p.fotoCategoria} tam={36} />
              <span>{p.nombre}{p.paca ? <span className="text-suave"> · paquete de {p.paca}</span> : null}</span>
            </button>
          ))}
          <button className="min-h-11 text-[14px] font-semibold text-azul" onClick={() => setCrear({ codigo: /^\d{4,}$/.test(texto.trim()) ? texto.trim() : '' })}>
            + Crear un producto nuevo</button>
        </Tarjeta>

        <div className="flex items-end justify-between px-1">
          <span className="text-[14px] text-suave">{lineas.length} producto{lineas.length === 1 ? '' : 's'} · {String(unidades).replace('.', ',')} unidades</span>
          <span className="font-titulo text-[22px] font-bold">{pesos(total)}</span>
        </div>
        {error && <Mensaje tipo="error">{error}</Mensaje>}
        <Boton variante="principal" ancho disabled={!proveedorId || lineas.length === 0} onClick={aRevisar}>Revisar y guardar</Boton>
        {!base && (lineas.length > 0 || factura) && (
          <Boton variante="texto" ancho onClick={() => { if (window.confirm('¿Borrar todo lo que lleva de esta compra?')) { guardarBorrador(null); setLineas([]); setFactura(''); setYaContada(false); } }}>
            Descartar esta compra</Boton>
        )}
      </div>
      {escaneando && <EscanerCompra alLeer={porCodigo} lineas={lineas.length} alCerrar={() => setEscaneando(false)} />}
      {crear && <ProductoNuevoEnCompra codigo={crear.codigo} alCerrar={() => setCrear(null)}
        alCrear={async (p, enPaca) => { await recargarCatalogo(); agregarLinea(p, enPaca); setCrear(null); }} />}
      {revisar && <RevisarPrecios productos={revisar} alTerminar={async () => { await recargarCatalogo(); alVolver(); }} />}
    </div>
  );
}

/** Un producto que llegó y todavía no está en la tienda: se crea encima de la compra (no se pierde lo que ya se llenó).
 *  Si el código está en el catálogo común, llegan solos el nombre, la foto, la categoría y el paquete. */
function ProductoNuevoEnCompra({ codigo, alCerrar, alCrear }: { codigo: string; alCerrar: () => void; alCrear: (p: ProductoConStock, enPaca: boolean) => Promise<void> }) {
  const { db, usuario } = useApp();
  const [cats, setCats] = useState<Categoria[]>([]);
  const [d, setD] = useState({ nombre: '', codigo, codigoPaca: '', categoriaId: '', precio: '', paca: '', foto: '', esPaca: false });
  const [buscando, setBuscando] = useState(!!codigo);
  const [delCatalogo, setDelCatalogo] = useState(false);
  const [error, setError] = useState('');
  /** La categoría del catálogo que la tienda todavía no tiene: se crea al guardar si la deja escogida. */
  const [catNueva, setCatNueva] = useState('');
  useEffect(() => {
    let vivo = true;
    void (async () => {
      const cs = await listarCategorias(db);
      if (!vivo) return;
      setCats(cs);
      const k = codigo ? await buscarEnCatalogo(codigo, db) : null;
      if (!vivo) return;
      setBuscando(false);
      if (!k) return;
      setDelCatalogo(true);
      const cat = categoriaParecida(k.categoria, cs);
      if (!cat && k.categoria?.trim()) setCatNueva(k.categoria.trim());
      setD((x) => ({ ...x, nombre: k.nombre, codigo: k.codigo, codigoPaca: k.codigo_paca ?? '', categoriaId: cat || (k.categoria?.trim() ? '__nueva' : ''),
        paca: k.paca ? String(k.paca) : '', foto: k.foto ?? '', esPaca: k.es_paca }));
    })();
    return () => { vivo = false; };
  }, [db, codigo]);
  /** «El código es el del paquete»: el escaneado pasa a ser el del paquete (y al revés). */
  function delPaquete(si: boolean) {
    setD((x) => (si === x.esPaca ? x : si ? { ...x, esPaca: true, codigoPaca: x.codigo, codigo: '' } : { ...x, esPaca: false, codigo: x.codigoPaca, codigoPaca: '' }));
  }
  async function guardar() {
    setError('');
    try {
      const paca = Number(d.paca) > 1 ? Number(d.paca) : null;
      const categoriaId = d.categoriaId === '__nueva' ? (await guardarCategoria(db, usuario, { nombre: catNueva })).id : d.categoriaId || null;
      const p = await guardarProducto(db, usuario, { nombre: d.nombre, codigo: d.codigo || null, categoriaId, foto: d.foto || null,
        precioVenta: leerPesos(d.precio), paca, codigoPaca: paca ? d.codigoPaca || null : null });
      await alCrear(p, !!paca && d.esPaca);
    } catch (e) { setError(textoError(e)); }
  }
  return (
    <Hoja titulo="Producto nuevo" alCerrar={alCerrar}>
      <div className="flex flex-col gap-3">
        {buscando ? <p className="text-[14px] text-suave">Buscando en el catálogo común…</p>
          : delCatalogo ? <p className="text-[14px] font-semibold text-exito">✓ Encontrado en el catálogo común: revise y ponga su precio.</p>
          : <p className="text-[14px] text-suave">No está en la tienda. Créelo aquí y entra a la compra; lo que ya llenó no se pierde.</p>}
        <div className="flex items-center gap-3">
          <FotoProducto foto={d.foto || null} tam={64} />
          <div className="min-w-0 flex-1"><Campo etiqueta="Nombre" value={d.nombre} onChange={(e) => setD({ ...d, nombre: e.target.value })} /></div>
        </div>
        <label className="block">
          <span className="mb-1 block text-[13px] font-semibold text-suave">Categoría</span>
          <select value={d.categoriaId} onChange={(e) => setD({ ...d, categoriaId: e.target.value })} className="h-12 w-full rounded-m border border-borde bg-white px-3 text-[16px]">
            <option value="">Sin categoría</option>
            {cats.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
            {catNueva && <option value="__nueva">{catNueva} (nueva)</option>}
          </select>
        </label>
        <Campo etiqueta="Precio de venta (de una unidad)" value={d.precio ? pesos(leerPesos(d.precio)) : ''} inputMode="numeric" onChange={(e) => setD({ ...d, precio: e.target.value })} />
        <Campo etiqueta="Código de la unidad" value={d.codigo} inputMode="numeric" onChange={(e) => setD({ ...d, codigo: e.target.value })} />
        <Campo etiqueta="¿Viene en paquete? ¿De cuántas unidades? (opcional)" value={d.paca} inputMode="numeric" onChange={(e) => setD({ ...d, paca: e.target.value })} />
        {Number(d.paca) > 1 && <>
          <Campo etiqueta="Código del paquete (opcional)" value={d.codigoPaca} inputMode="numeric" onChange={(e) => setD({ ...d, codigoPaca: e.target.value })} />
          {codigo && !delCatalogo && (
            <label className="flex min-h-11 items-start gap-2">
              <input type="checkbox" checked={d.esPaca} onChange={(e) => delPaquete(e.target.checked)} className="mt-0.5 h-5 w-5 accent-azul" />
              <span>El código que escaneé es el del paquete<span className="block text-[13px] text-suave">El de la unidad se puede escribir arriba o después en el producto.</span></span>
            </label>
          )}
        </>}
        {error && <Mensaje tipo="error">{error}</Mensaje>}
        <Boton variante="principal" ancho disabled={buscando} onClick={() => void guardar()}>Crear y agregar a la compra</Boton>
        <Boton variante="texto" ancho onClick={alCerrar}>Cancelar</Boton>
      </div>
    </Hoja>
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
