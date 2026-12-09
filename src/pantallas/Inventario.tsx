import { useEffect, useMemo, useState } from 'react';
import { Boton, Campo, Hoja, Mensaje, Tarjeta, TituloSeccion } from '../componentes/ui';
import { IconoDR } from '../componentes/iconos';
import { borrarCategoria, kardex, valorInventario, type LineaKardex, type ValorInventario } from '../nucleo/inventario';
import { guardarCategoria, listarCategorias, listarProductos, ponerCosto, ponerPrecio, type ProductoConStock, productosParaCostos, type Categoria, type ParaCosto, type TipoMovimiento } from '../nucleo/productos';
import { leerPesos } from '../nucleo/pesos';
import { ganancia, precioConPorcentaje, revisarPrecio, type MotivoPrecio } from '../nucleo/precios';
import { pesos } from '../nucleo/pesos';
import { Pagina } from './Mas';
import { FotoProducto } from './Productos';
import { FotoEditor } from '../componentes/FotoEditor';
import { Calculadora } from '../componentes/Calculadora';
import { textoError, useApp } from './contexto';
import { porVencer, retirarVencido, type PorVencer as PorVencerT } from '../nucleo/lotes';
import { Permiso, puede } from '../nucleo/permisos';
import { ahora, dia } from '../nucleo/tiempo';
import { fechaCorta } from '../componentes/formularios';

/** Inventario › Categorías: crear, cambiar el nombre y borrar (como Categorías en DomiRuta). */
export function Categorias() {
  const { db, usuario, avisar } = useApp();
  const [lista, setLista] = useState<Categoria[]>([]);
  const [editando, setEditando] = useState<Categoria | 'nueva' | null>(null);
  const leer = () => listarCategorias(db).then(setLista);
  useEffect(() => { void leer(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function borrar(c: Categoria) {
    if (!window.confirm(`¿Borrar la categoría «${c.nombre}»?`)) return;
    try {
      await borrarCategoria(db, usuario, c.id);
      avisar('Categoría borrada');
      await leer();
    } catch (e) {
      avisar(textoError(e), 'error');
    }
  }

  return (
    <Pagina titulo="Categorías">
      <Boton variante="secundario" onClick={() => setEditando('nueva')}><IconoDR nombre="categorias" tam={20} /> Nueva categoría</Boton>
      <ul className="flex flex-col gap-2">
        {lista.length === 0 && <li className="py-8 text-center text-[14px] text-suave">Todavía no hay categorías.</li>}
        {lista.map((c) => (
          <li key={c.id} className="flex min-h-14 items-center gap-1 rounded-m bg-white pl-2 shadow-[0_1px_4px_rgba(0,0,0,.06)]">
            <FotoProducto foto={c.foto ?? null} tam={44} />
            <span className="flex-1 pl-2">
              <span className="block font-semibold">{c.nombre}</span>
              <span className="text-[13px] text-suave">{c.productos} producto{c.productos === 1 ? '' : 's'}</span>
            </span>
            <button aria-label={`Editar ${c.nombre}`} onClick={() => setEditando(c)} className="grid h-12 w-12 place-items-center text-azul">
              <IconoDR nombre="editar" tam={22} />
            </button>
            <button aria-label={`Borrar ${c.nombre}`} onClick={() => borrar(c)} className="grid h-12 w-12 place-items-center text-error">
              <IconoDR nombre="basura" tam={22} />
            </button>
          </li>
        ))}
      </ul>
      {editando && <HojaCategoria c={editando === 'nueva' ? null : editando} alCerrar={async (ok) => { setEditando(null); if (ok) await leer(); }} />}
    </Pagina>
  );
}

function HojaCategoria({ c, alCerrar }: { c: Categoria | null; alCerrar: (ok?: boolean) => void }) {
  const { db, usuario, avisar } = useApp();
  const [nombre, setNombre] = useState(c?.nombre ?? '');
  const [foto, setFoto] = useState(c?.foto ?? '');
  const [error, setError] = useState('');
  async function guardar() {
    try {
      await guardarCategoria(db, usuario, { id: c?.id, nombre, foto: foto || null });
      avisar(c ? 'Categoría guardada' : 'Categoría creada');
      alCerrar(true);
    } catch (e) {
      setError(textoError(e));
    }
  }
  return (
    <Hoja titulo={c ? 'Editar categoría' : 'Nueva categoría'} alCerrar={() => alCerrar()}>
      <div className="flex flex-col gap-3">
        <div className="flex items-center gap-3">
          <FotoProducto foto={foto || null} tam={88} />
          <FotoEditor foto={foto} alCambiar={setFoto} alError={setError} />
        </div>
        <p className="text-[13px] text-suave">Los productos de esta categoría que no tengan foto propia mostrarán esta.</p>
        <Campo etiqueta="Nombre" value={nombre} autoFocus onChange={(e) => setNombre(e.target.value)} />
        {error && <Mensaje tipo="error">{error}</Mensaje>}
        <Boton variante="principal" ancho onClick={guardar}>Guardar</Boton>
      </div>
    </Hoja>
  );
}

const TIPOS: Record<TipoMovimiento, string> = {
  INICIAL: 'Inventario inicial', ENTRADA: 'Entrada', VENTA: 'Venta', ANULACION: 'Venta anulada', AJUSTE: 'Ajuste por conteo', PERDIDA: 'Pérdida (dañado o vencido)',
};

/** Inventario › Movimientos (kárdex): todo lo que entró y salió de un producto, con el saldo. */
export function Kardex() {
  const { db, catalogo } = useApp();
  const [texto, setTexto] = useState('');
  const [prodId, setProdId] = useState<string | null>(null);
  const [lineas, setLineas] = useState<LineaKardex[]>([]);
  const resultados = useMemo(() => (texto.trim() ? catalogo.buscar(texto, 10) : []), [texto, catalogo]);
  const prod = prodId ? catalogo.todos().find((p) => p.id === prodId) : undefined;
  useEffect(() => { if (prodId) kardex(db, prodId).then(setLineas); }, [db, prodId]);

  return (
    <Pagina titulo="Movimientos (kárdex)">
      <div className="relative">
        <span className="pointer-events-none absolute top-3 left-3 text-suave"><IconoDR nombre="lupa" tam={22} /></span>
        <input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Buscar el producto" aria-label="Buscar producto"
          className="h-12 w-full rounded-m border border-borde bg-white pr-3 pl-11 text-[16px] outline-none focus:outline-2 focus:outline-azul" />
      </div>
      {resultados.map((p) => (
        <button key={p.id} onClick={() => { setProdId(p.id); setTexto(''); }}
          className="flex min-h-12 items-center gap-3 rounded-m bg-white px-3 text-left">
          <FotoProducto foto={p.foto} respaldo={p.fotoCategoria} tam={36} />{p.nombre}
        </button>
      ))}
      {prod ? (
        <Tarjeta>
          <div className="mb-2 flex items-center gap-3">
            <FotoProducto foto={prod.foto} respaldo={prod.fotoCategoria} tam={44} />
            <span className="flex-1 font-titulo text-[16px] font-semibold">{prod.nombre}</span>
          </div>
          {lineas.length === 0 && <p className="text-[14px] text-suave">Sin movimientos.</p>}
          {lineas.map((l, i) => (
            <div key={i} className="flex items-center justify-between gap-2 border-b border-linea py-2 text-[14px] last:border-0">
              <span className="min-w-0">
                <span className="block font-semibold">{TIPOS[l.tipo]}{l.venta && <span className="font-normal text-suave"> · {l.venta}</span>}</span>
                <span className="block truncate text-[12.5px] text-suave">
                  {new Date(l.fecha).toLocaleString('es-CO', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Bogota' })}
                  {l.usuario && ` · ${l.usuario}`}{l.motivo && ` · ${l.motivo}`}
                </span>
              </span>
              <span className="text-right">
                <span className={`block font-semibold ${l.cantidad > 0 ? 'text-exito' : 'text-error'}`}>{l.cantidad > 0 ? '+' : ''}{String(l.cantidad).replace('.', ',')}</span>
                <span className="block text-[12.5px] text-suave">quedan {String(l.saldo).replace('.', ',')}</span>
              </span>
            </div>
          ))}
        </Tarjeta>
      ) : !texto && <p className="py-6 text-center text-[14px] text-suave">Busque un producto para ver sus entradas, ventas y ajustes.</p>}
    </Pagina>
  );
}

/** Inventario › Valor del inventario (solo la administradora): cuánta plata hay en mercancía. */
export function Valor() {
  const { db, usuario } = useApp();
  const [v, setV] = useState<ValorInventario | null>(null);
  const [error, setError] = useState('');
  useEffect(() => { valorInventario(db, usuario).then(setV).catch((e) => setError(textoError(e))); }, [db, usuario]);
  return (
    <Pagina titulo="Valor del inventario">
      {error && <Mensaje tipo="error">{error}</Mensaje>}
      {v && (
        <>
          <Tarjeta>
            <TituloSeccion>Lo que costó la mercancía</TituloSeccion>
            <p className="font-titulo text-[30px] font-bold">{pesos(v.costo)}</p>
            <p className="text-[14px] text-suave">{v.productos} productos con existencias</p>
          </Tarjeta>
          <Tarjeta>
            <TituloSeccion>Si se vendiera toda</TituloSeccion>
            <p className="font-titulo text-[30px] font-bold">{pesos(v.venta)}</p>
            <p className="text-[14px]">Ganancia esperada: <b className="text-exito">{pesos(v.venta - v.costo)}</b></p>
          </Tarjeta>
          {v.sinCosto > 0 && <Mensaje tipo="aviso">{v.sinCosto} producto{v.sinCosto === 1 ? ' no tiene' : 's no tienen'} precio de compra y no suma{v.sinCosto === 1 ? '' : 'n'} al costo.</Mensaje>}
        </>
      )}
    </Pagina>
  );
}

/** Inventario › Por vencer: lo que vence en los próximos 30 días (o ya venció), lo más urgente arriba. */
export function PorVencer() {
  const { db, usuario, recargarCatalogo, avisar } = useApp();
  const [lista, setLista] = useState<PorVencerT[] | null>(null);
  const hoy = dia(ahora());
  const leer = () => porVencer(db, hoy, 30).then(setLista);
  useEffect(() => { void leer(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const editar = puede(usuario, Permiso.EDITAR_PRODUCTOS);
  const u = (x: string) => (x === 'UND' ? 'und' : x.toLowerCase());

  async function retirar(p: PorVencerT) {
    try {
      const q = await retirarVencido(db, usuario, p.productoId, p.loteId);
      avisar(`Se retiraron ${String(q).replace('.', ',')} ${u(p.unidad)} de ${p.nombre} (cuentan como pérdida)`);
      await recargarCatalogo();
      await leer();
    } catch (e) { avisar(textoError(e), 'error'); }
  }

  return (
    <Pagina titulo="Por vencer">
      <p className="text-[13px] text-suave">Lo que vence en los próximos 30 días. Al vender sale primero lo que vence primero; lo vencido se retira y cuenta como pérdida.</p>
      <ul className="flex flex-col gap-2">
        {lista?.length === 0 && <li className="py-8 text-center text-[14px] text-suave">Nada vence en los próximos 30 días.</li>}
        {lista?.map((p) => {
          const clase = p.dias <= 7 ? 'text-error' : 'text-aviso';
          return (
            <li key={p.loteId} className="flex min-h-14 items-center gap-3 rounded-m bg-white px-4 py-2 shadow-[0_1px_4px_rgba(0,0,0,.06)]">
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{p.nombre}</span>
                <span className="text-[13px] text-suave">{String(p.quedan).replace('.', ',')} {u(p.unidad)} · {fechaCorta(p.vence)} · <b className={clase}>
                  {p.dias < 0 ? `Vencido hace ${-p.dias} día${p.dias === -1 ? '' : 's'}` : p.dias === 0 ? 'Vence hoy' : `Vence en ${p.dias} día${p.dias === 1 ? '' : 's'}`}</b></span>
              </span>
              {p.dias < 0 && editar && <Boton variante="peligro" className="px-2" onClick={() => void retirar(p)}>Retirar</Boton>}
            </li>
          );
        })}
      </ul>
    </Pagina>
  );
}

/** Inventario › Calculadora de precios: probar costos, precios y porcentajes sin tocar ningún producto. */
export function CalculadoraPrecios() {
  return (
    <Pagina titulo="Calculadora de precios">
      <p className="text-[13px] text-suave">Ejemplo: llegaron 24 kilos de arroz y costaron $ 85.000. Pruebe con el precio de venta o con el porcentaje que quiere ganar.</p>
      <Tarjeta><Calculadora /></Tarjeta>
    </Pagina>
  );
}

/** Inventario › Poner costos: los que no tienen costo (o lo tienen aproximado), los que más se venden primero.
 *  Se escribe el costo real, o se pone uno aproximado (≈) desde el precio de venta; la primera compra real lo reemplaza. */
export function PonerCostos() {
  const { db, usuario, recargarCatalogo } = useApp();
  const [datos, setDatos] = useState<{ lista: ParaCosto[]; reales: number; total: number } | null>(null);
  const [ver, setVer] = useState<'sin' | 'aprox' | 'todos'>('sin');
  const [texto, setTexto] = useState<Record<string, string>>({});
  const [listos, setListos] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const leer = () => productosParaCostos(db, usuario, dia(ahora(new Date(Date.now() - 90 * 86400_000)))).then(setDatos).catch((e) => setError(textoError(e)));
  useEffect(() => { void leer(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // la lista no se reordena mientras se trabaja: lo que se acaba de poner sigue a la vista con su ✓
  const lista = useMemo(() => (datos?.lista ?? []).filter((p) => listos[p.id] || (ver === 'todos' ? true : ver === 'sin' ? p.costo == null : !!p.costoAprox)), [datos, ver]); // eslint-disable-line react-hooks/exhaustive-deps

  async function poner(p: ParaCosto, costo: number, aprox: boolean) {
    setError('');
    try {
      await ponerCosto(db, usuario, p.id, costo, aprox);
      setListos({ ...listos, [p.id]: `${aprox ? '≈ ' : ''}${pesos(costo)}` });
      setDatos((d) => d && { ...d, reales: d.reales + (!aprox && (p.costo == null || p.costoAprox) ? 1 : 0) - (aprox && p.costo != null && !p.costoAprox ? 1 : 0),
        lista: d.lista.map((x) => (x.id === p.id ? { ...x, costo, costoAprox: aprox } : x)) });
      void recargarCatalogo();
    } catch (e) { setError(textoError(e)); }
  }
  const aprox = (precio: number, m: number) => Math.max(1, Math.round((precio * (1 - m / 100)) / 10) * 10);
  return (
    <Pagina titulo="Poner costos">
      {datos && (
        <Tarjeta>
          <p className="text-[15px]">Costos reales: <b>{datos.reales} de {datos.total}</b></p>
          <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-linea"><div className="h-full bg-exito" style={{ width: `${datos.total ? (datos.reales / datos.total) * 100 : 0}%` }} /></div>
          <p className="mt-2 text-[13px] text-suave">Escriba lo que costó cada unidad. Si no lo sabe, toque un ≈ (aproximado, sacado del precio de venta): la primera compra que registre pone el costo real.</p>
        </Tarjeta>
      )}
      <div className="flex gap-2" role="radiogroup" aria-label="Qué ver">
        {([['sin', 'Sin costo'], ['aprox', 'Aproximados ≈'], ['todos', 'Todos']] as const).map(([k, t]) => (
          <button key={k} role="radio" aria-checked={ver === k} onClick={() => { setVer(k); setListos({}); }}
            className={`min-h-10 flex-1 rounded-m border-2 text-[13px] font-semibold ${ver === k ? 'border-azul text-azul' : 'border-linea text-suave'}`}>{t}</button>
        ))}
      </div>
      {error && <Mensaje tipo="error">{error}</Mensaje>}
      {datos && lista.length === 0 && <p className="py-6 text-center text-[14px] text-suave">{ver === 'sin' ? 'Todos los productos tienen costo.' : 'No hay productos aquí.'}</p>}
      <ul className="flex flex-col gap-2">
        {lista.map((p) => (
          <li key={p.id} className="rounded-m bg-white p-3 shadow-[0_1px_4px_rgba(0,0,0,.06)]" data-prueba="poner-costo">
            <div className="flex items-center gap-3">
              <FotoProducto foto={p.foto} respaldo={p.fotoCategoria} tam={44} />
              <span className="min-w-0 flex-1">
                <span className="block font-semibold leading-tight">{p.nombre}</span>
                <span className="text-[13px] text-suave">Vende a {pesos(p.precioVenta)}{p.vendido > 0 ? ` · ${String(Math.round(p.vendido * 10) / 10).replace('.', ',')} vendidos en 90 días` : ''}</span>
              </span>
              {listos[p.id] ? <b className="text-exito">✓ {listos[p.id]}</b>
                : p.costo != null && <span className="text-[14px]">{p.costoAprox ? '≈ ' : ''}{pesos(p.costo)}</span>}
            </div>
            <div className="mt-2 flex gap-1.5">
              <input aria-label={`Costo de ${p.nombre}`} placeholder="Costo real" inputMode="numeric" value={texto[p.id] ? pesos(leerPesos(texto[p.id])) : ''}
                onChange={(e) => setTexto({ ...texto, [p.id]: e.target.value })}
                className="h-11 min-w-0 flex-1 rounded-m border border-borde bg-white px-2 text-right font-semibold" />
              <button disabled={!(leerPesos(texto[p.id] ?? '') > 0)} onClick={() => void poner(p, leerPesos(texto[p.id]), false)}
                className="min-h-11 rounded-m bg-azul px-4 text-[14px] font-semibold text-white disabled:opacity-40">Guardar</button>
            </div>
            {p.precioVenta > 0 && (
              <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                {[15, 20, 25].map((m) => (
                  <button key={m} onClick={() => void poner(p, aprox(p.precioVenta, m), true)}
                    className="min-h-10 rounded-m border border-linea bg-white px-1 text-[12px]">≈ {m} % · <b>{pesos(aprox(p.precioVenta, m))}</b></button>
                ))}
              </div>
            )}
          </li>
        ))}
      </ul>
    </Pagina>
  );
}

const MOTIVO: Record<MotivoPrecio, string> = { relleno: 'Precio de relleno', pierde: 'Pierde plata', poco: 'Gana poco' };

/** Inventario › Revisar precios: los de $100 (relleno), los que se venden por debajo del costo y los que ganan muy poco. */
export function RevisarPrecios() {
  const { db, usuario, recargarCatalogo } = useApp();
  const [lista, setLista] = useState<(ProductoConStock & { motivo: MotivoPrecio })[] | null>(null);
  const [ver, setVer] = useState<MotivoPrecio | 'todos'>('todos');
  const [texto, setTexto] = useState<Record<string, string>>({});
  const [listos, setListos] = useState<Record<string, number>>({});
  const [error, setError] = useState('');
  useEffect(() => {
    listarProductos(db, usuario, true).then((ps) => setLista(ps.flatMap((p) => { const m = revisarPrecio(p.precioVenta, p.costo); return m ? [{ ...p, motivo: m }] : []; })))
      .catch((e) => setError(textoError(e)));
  }, [db, usuario]);
  const visibles = (lista ?? []).filter((p) => ver === 'todos' || p.motivo === ver);
  const cuenta = (m: MotivoPrecio) => (lista ?? []).filter((p) => p.motivo === m).length;

  async function guardar(p: ProductoConStock, precio: number) {
    setError('');
    try {
      await ponerPrecio(db, usuario, p.id, precio);
      setListos({ ...listos, [p.id]: precio });
      void recargarCatalogo();
    } catch (e) { setError(textoError(e)); }
  }
  return (
    <Pagina titulo="Revisar precios">
      <Tarjeta>
        <p className="text-[15px]">{lista ? <><b>{lista.length}</b> productos para revisar</> : '…'}</p>
        <p className="mt-1 text-[13px] text-suave">Un precio de $100 casi siempre es de relleno: con él, la venta y la ganancia salen mal en los reportes y en la semana.</p>
      </Tarjeta>
      <div className="flex gap-2 overflow-x-auto pb-1" role="radiogroup" aria-label="Qué ver">
        {([['todos', `Todos (${lista?.length ?? 0})`], ['relleno', `Relleno (${cuenta('relleno')})`], ['pierde', `Pierden (${cuenta('pierde')})`], ['poco', `Ganan poco (${cuenta('poco')})`]] as const).map(([k, t]) => (
          <button key={k} role="radio" aria-checked={ver === k} onClick={() => setVer(k)}
            className={`min-h-10 shrink-0 rounded-m border-2 px-3 text-[13px] font-semibold ${ver === k ? 'border-azul text-azul' : 'border-linea text-suave'}`}>{t}</button>
        ))}
      </div>
      {error && <Mensaje tipo="error">{error}</Mensaje>}
      {lista && visibles.length === 0 && <p className="py-6 text-center text-[14px] text-suave">No hay productos aquí.</p>}
      <ul className="flex flex-col gap-2">
        {visibles.map((p) => {
          const g = p.costo != null ? ganancia(p.precioVenta, p.costo) : null;
          return (
            <li key={p.id} className="rounded-m bg-white p-3 shadow-[0_1px_4px_rgba(0,0,0,.06)]" data-prueba="revisar-precio">
              <div className="flex items-center gap-3">
                <FotoProducto foto={p.foto} respaldo={p.fotoCategoria} tam={44} />
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold leading-tight">{p.nombre}</span>
                  <span className="text-[13px] text-suave">Vende a {pesos(p.precioVenta)}{p.costo != null ? ` · cuesta ${p.costoAprox ? '≈ ' : ''}${pesos(p.costo)}` : ' · sin costo'}</span>
                </span>
                {listos[p.id] ? <b className="text-exito">✓ {pesos(listos[p.id])}</b>
                  : <span className={`text-right text-[12.5px] font-semibold ${p.motivo === 'poco' ? 'text-aviso' : 'text-error'}`}>{MOTIVO[p.motivo]}
                    {g && p.motivo !== 'relleno' && <span className="block font-normal">{g.pesos < 0 ? `pierde ${pesos(-g.pesos)}` : `gana ${g.sobreVenta} %`}</span>}</span>}
              </div>
              <div className="mt-2 flex gap-1.5">
                <input aria-label={`Precio de ${p.nombre}`} placeholder="Precio real" inputMode="numeric" value={texto[p.id] ? pesos(leerPesos(texto[p.id])) : ''}
                  onChange={(e) => setTexto({ ...texto, [p.id]: e.target.value })}
                  className="h-11 min-w-0 flex-1 rounded-m border border-borde bg-white px-2 text-right font-semibold" />
                <button disabled={!(leerPesos(texto[p.id] ?? '') > 0)} onClick={() => void guardar(p, leerPesos(texto[p.id]))}
                  className="min-h-11 rounded-m bg-azul px-4 text-[14px] font-semibold text-white disabled:opacity-40">Guardar</button>
              </div>
              {p.costo != null && p.costo > 0 && (
                <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                  {[20, 25, 30].map((m) => (
                    <button key={m} onClick={() => void guardar(p, precioConPorcentaje(p.costo!, m))}
                      className="min-h-10 rounded-m border border-linea bg-white px-1 text-[12px]">{m} % · <b>{pesos(precioConPorcentaje(p.costo!, m))}</b></button>
                  ))}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </Pagina>
  );
}
