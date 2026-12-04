import { useEffect, useMemo, useState } from 'react';
import { Barra, Boton, Campo, Mensaje, Tarjeta, TituloSeccion } from '../componentes/ui';
import { IcoX } from '../componentes/iconos';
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

interface LineaForm { productoId: string; nombre: string; cantidad: string; costo: string; vence: string; conFecha: boolean }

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
      await registrarCompra(db, usuario, { proveedorId, factura, forma,
        lineas: lineas.map((l) => ({ productoId: l.productoId, cantidad: num(l.cantidad), costoUnit: leerPesos(l.costo), vence: l.vence || null })) });
      await recargarCatalogo();
      avisar('Compra guardada. La mercancía ya entró al inventario.');
      alVolver();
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
          <input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Buscar producto para agregar" aria-label="Buscar producto"
            className="h-12 w-full rounded-m border border-borde bg-white px-3 text-[16px] outline-none focus:outline-2 focus:outline-azul" />
          {resultados.map((p) => (
            <button key={p.id} className="min-h-12 rounded-m border border-linea px-3 text-left"
              onClick={() => { setLineas([...lineas, { productoId: p.id, nombre: p.nombre, cantidad: '', costo: p.costo ? String(p.costo) : '', vence: '', conFecha: !!p.controlaVence }]); setTexto(''); }}>
              {p.nombre}
            </button>
          ))}
          {lineas.map((l, i) => (
            <div key={i} className="rounded-m border border-linea p-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="font-semibold">{l.nombre}</span>
                <button aria-label={`Quitar ${l.nombre}`} className="grid h-10 w-10 place-items-center text-suave"
                  onClick={() => setLineas(lineas.filter((_, j) => j !== i))}><IcoX tam={20} /></button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Campo etiqueta="Cantidad" value={l.cantidad} inputMode="decimal"
                  onChange={(e) => setLineas(lineas.map((x, j) => (j === i ? { ...x, cantidad: e.target.value } : x)))} />
                <Campo etiqueta="Costo c/u" value={l.costo ? pesos(leerPesos(l.costo)) : ''} inputMode="numeric"
                  onChange={(e) => setLineas(lineas.map((x, j) => (j === i ? { ...x, costo: e.target.value } : x)))} />
              </div>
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
    </div>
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
