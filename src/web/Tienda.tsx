// La página pública de una tienda: productos con foto y precio, el pedido y «pedir para recoger en la tienda».
// Nunca muestra costos, ganancias ni cuánto queda de cada producto (solo «Agotado»).
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { pedir, slugDeLaDireccion, traerFotos, traerTienda, verPedido, type ProductoWeb, type TiendaWeb } from './api';
import { cambiar, cuantos, guardarEnHistorial, limpiar, repetir, terminado, total, verCantidad, type Pedido, type PedidoGuardado } from './pedido';
import { ESTADO_PEDIDO, enlaceWhatsapp, textoPedidoCliente, type EstadoPedidoWeb } from '../nucleo/paginaWeb';

const plata = (n: number) => `$ ${Math.round(n).toLocaleString('es-CO')}`;
const UNI: Record<string, string> = { UND: '', LB: 'lb', KG: 'kg' };
const leer = <T,>(k: string, d: T): T => { try { const v = localStorage.getItem(k); return v ? (JSON.parse(v) as T) : d; } catch { return d; } };
const guardar = (k: string, v: unknown) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch { /* nada */ } };
const nuevoId = () => (crypto.randomUUID ? crypto.randomUUID() : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) =>
  (Number(c) ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (Number(c) / 4)))).toString(16)));

interface Hecho { id: string; numero: number; total: number; texto: string; estado: string; lineas?: Pedido }

export default function Tienda() {
  const slug = useMemo(slugDeLaDireccion, []);
  const [t, setT] = useState<TiendaWeb | null | undefined>(undefined);
  const [error, setError] = useState('');
  const [pedido, setPedido] = useState<Pedido>(() => leer(`pedido:${slug}`, {}));
  const [cat, setCat] = useState<string | null>(null);
  const [buscar, setBuscar] = useState('');
  const [viendo, setViendo] = useState(false);
  const [ficha, setFicha] = useState<string | null>(() => new URLSearchParams(location.search).get('p')); // …/t/tienda?p=<producto>
  const [orden, setOrden] = useState<'nombre' | 'menor' | 'mayor'>('nombre');
  const [historial, setHistorial] = useState<PedidoGuardado[]>(() => leer(`mis-pedidos:${slug}`, []));
  const [verHistorial, setVerHistorial] = useState(false);
  const [avisoRepetir, setAvisoRepetir] = useState('');
  const [comoPedir, setComoPedir] = useState(() => leer(`como-pedir:${slug}`, true));
  const [hecho, setHecho] = useState<Hecho | null>(() => leer(`hecho:${slug}`, null));

  useEffect(() => {
    if (!slug) { setT(null); return; }
    traerTienda(slug).then((x) => {
      setT(x);
      if (x) {
        document.title = `${x.nombre} · Pedidos`;
        ponerIcono(x.logo);
        setPedido((p) => limpiar(p, (id) => !!x.productos.find((pr) => pr.id === id && pr.hay)));
      }
    }).catch((e) => { setError(e instanceof Error ? e.message : String(e)); setT(null); });
  }, [slug]);
  useEffect(() => guardar(`pedido:${slug}`, pedido), [slug, pedido]);
  useEffect(() => {
    const u = new URL(location.href);
    if (ficha) u.searchParams.set('p', ficha); else u.searchParams.delete('p');
    history.replaceState(null, '', u.pathname + u.search + u.hash);
  }, [ficha]);
  useEffect(() => guardar(`hecho:${slug}`, hecho), [slug, hecho]);
  useEffect(() => guardar(`mis-pedidos:${slug}`, historial), [slug, historial]);
  // el estado del pedido que se está mirando también queda en «Mis pedidos»
  useEffect(() => {
    if (hecho) setHistorial((l) => l.map((x) => (x.id === hecho.id && x.estado !== hecho.estado ? { ...x, estado: hecho.estado } : x)));
  }, [hecho]);

  // el cliente ve cuándo su pedido está listo (se revisa solo cada 20 segundos)
  useEffect(() => {
    if (!hecho || hecho.estado === 'ENTREGADO' || hecho.estado === 'CANCELADO') return;
    const revisar = () => void verPedido(slug, hecho.id).then((r) => { if (r && r.estado !== hecho.estado) setHecho({ ...hecho, estado: r.estado }); }).catch(() => {});
    revisar();
    const h = window.setInterval(revisar, 20_000);
    return () => window.clearInterval(h);
  }, [slug, hecho]);

  const fotos = useFotos(slug);
  const porId = useMemo(() => new Map((t?.productos ?? []).map((p) => [p.id, p])), [t]);
  const lista = useMemo(() => {
    const q = buscar.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    return (t?.productos ?? []).filter((p) => (cat ? p.categoria_id === cat : true)
      && (!q || p.nombre.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').includes(q)))
      .sort((a, b) => Number(b.hay) - Number(a.hay)
        || (orden === 'menor' ? a.precio - b.precio : orden === 'mayor' ? b.precio - a.precio : a.nombre.localeCompare(b.nombre)));
  }, [t, cat, buscar, orden]);
  const suma = total(pedido, (id) => porId.get(id)?.precio);
  const porCategoria = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of t?.productos ?? []) if (p.categoria_id) m.set(p.categoria_id, (m.get(p.categoria_id) ?? 0) + 1);
    return m;
  }, [t]);
  const n = cuantos(pedido);

  if (t === undefined) return <Centro><Cubo tam={56} /><p className="text-suave">Cargando la tienda…</p></Centro>;
  if (t === null) {
    return (
      <Centro>
        <Cubo tam={56} />
        <h1 className="font-titulo text-[22px] font-bold">{error ? 'No se pudo abrir la tienda' : 'Esta tienda no está recibiendo pedidos'}</h1>
        <p className="max-w-80 text-suave">{error || 'Revise que la dirección esté bien escrita, o pregunte en la tienda.'}</p>
      </Centro>
    );
  }

  if (hecho) {
    const estado = (hecho.estado in ESTADO_PEDIDO ? hecho.estado : 'NUEVO') as EstadoPedidoWeb;
    return (
      <>
      <main className="mx-auto flex max-w-lg flex-col gap-4 px-4 py-8">
        <Encabezado t={t} />
        <section className="flex flex-col items-center gap-3 rounded-m bg-white p-6 text-center shadow-[0_2px_8px_rgba(0,0,0,.06)]" aria-live="polite">
          <p className="text-[14px] text-suave">Pedido para recoger en la tienda</p>
          <h2 className="font-titulo text-[26px] font-bold">Pedido No. {hecho.numero}</h2>
          <p className={`text-[17px] font-semibold ${estado === 'LISTO' ? 'text-exito' : estado === 'CANCELADO' ? 'text-error' : 'text-azul'}`} data-prueba="estado-pedido">
            {ESTADO_PEDIDO[estado]}</p>
          <p className="font-titulo text-[20px] font-semibold">{plata(hecho.total)}</p>
          <p className="text-[14px] text-suave">{estado === 'LISTO' ? 'Ya puede pasar a recogerlo. Paga en la tienda.' : estado === 'NUEVO' || estado === 'VISTO' ? 'Le avisamos aquí cuando esté listo. Paga cuando lo recoja.' : ''}</p>
          {t.whatsapp && estado !== 'ENTREGADO' && estado !== 'CANCELADO' && (
            <a href={enlaceWhatsapp(t.whatsapp, hecho.texto)} target="_blank" rel="noreferrer"
              className="inline-flex min-h-12 w-full items-center justify-center rounded-m bg-azul px-5 font-titulo text-[15px] font-semibold text-white">
              Avisar a la tienda por WhatsApp</a>
          )}
          <button className="min-h-11 font-semibold text-azul" onClick={() => setHecho(null)}>Hacer otro pedido</button>
          {historial.length > 1 && <button className="min-h-11 text-[14px] font-semibold text-azul" onClick={() => { setHecho(null); setVerHistorial(true); }}>Ver mis pedidos</button>}
        </section>
      </main>
      <Pie t={t} />
      </>
    );
  }

  const nombreCat = cat ? t.categorias.find((c) => c.id === cat)?.nombre : null;
  return (
    <div className="min-h-full pb-24 sm:pb-0">
      {t.mensaje && <p className="bg-azul-profundo px-4 py-1.5 text-center text-[13px] font-semibold text-white">{t.mensaje}</p>}
      {/* barra fija, como en las tiendas grandes: logo, buscador y el pedido con su total siempre a la vista */}
      <header className="sticky top-0 z-20 border-b border-linea bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5 sm:flex-nowrap">
          <a href="#inicio" className="flex min-w-0 items-center gap-2.5" onClick={() => { setCat(null); setBuscar(''); }}>
            {t.logo ? <img src={t.logo} alt="" className="h-10 w-10 shrink-0 rounded-m object-contain" /> : <Cubo tam={34} />}
            <span className="truncate font-titulo text-[17px] font-bold text-azul-profundo">{t.nombre}</span>
          </a>
          <div className="ml-auto flex items-center gap-1 sm:order-last">
            {historial.length > 0 && (
              <button onClick={() => setVerHistorial(true)} className="flex min-h-11 items-center gap-1.5 rounded-m px-2 text-[14px] font-semibold text-azul" aria-label="Mis pedidos">
                <IcoLista /><span className="hidden md:inline">Mis pedidos</span></button>
            )}
            <BotonPedido n={n} suma={suma} className="" alAbrir={() => setViendo(true)} />
          </div>
          <label className="relative order-last w-full sm:order-none sm:mx-auto sm:max-w-xl sm:flex-1">
            <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-suave"><IcoLupa /></span>
            <input value={buscar} onChange={(e) => setBuscar(e.target.value)} placeholder="¿Qué está buscando?" aria-label="Buscar un producto"
              type="search" className="h-11 w-full rounded-m border border-borde bg-fondo pr-3 pl-11 text-[16px] outline-none focus:bg-white focus:outline-2 focus:outline-azul" />
          </label>
        </div>
      </header>

      <div id="inicio" className="bg-white">
        <div className="mx-auto max-w-6xl px-4 pt-4 pb-4"><Encabezado t={t} /></div>
        <ul className="mx-auto grid max-w-6xl grid-cols-3 gap-2 border-t border-linea px-4 py-3" aria-label="Cómo funciona">
          <Beneficio icono={<IcoTienda />} titulo="Recoge en la tienda" nota="Sin costo de envío" />
          <Beneficio icono={<IcoPlata />} titulo="Paga allá" nota="Cuando lo recoge" />
          <Beneficio icono={<IcoCampana />} titulo="Le avisamos" nota="Cuando esté listo" />
        </ul>
      </div>

      {comoPedir && !buscar.trim() && (
        <section className="mx-auto max-w-6xl px-4 pt-5" aria-label="Cómo pedir">
          <div className="rounded-m border border-linea bg-white p-4 sm:p-5">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="font-titulo text-[18px] font-bold text-azul-profundo">¿Primera vez? Así se pide</h2>
              <button onClick={() => { setComoPedir(false); guardar(`como-pedir:${slug}`, false); }} className="min-h-10 px-2 text-[14px] font-semibold text-azul">Entendido</button>
            </div>
            <ol className="grid gap-3 sm:grid-cols-3">
              <Paso n={1} icono={<IcoCarrito />} titulo="Arme su pedido" nota="Toque «Agregar» en lo que necesita." />
              <Paso n={2} icono={<IcoChat />} titulo="Pídalo" nota="Escriba su nombre y su celular. No necesita cuenta." />
              <Paso n={3} icono={<IcoTienda />} titulo="Recójalo y pague" nota="Le avisamos cuando esté listo. Paga en la tienda." />
            </ol>
          </div>
        </section>
      )}

      {!buscar.trim() && t.categorias.length > 0 && (
        <section className="mx-auto max-w-6xl px-4 pt-5 lg:hidden" aria-label="Categorías">
          <h2 className="font-titulo text-[20px] font-bold text-azul-profundo">Explore por <span className="text-azul">categoría</span></h2>
          <FilaConFlechas etiqueta="Categorías">
            <Circulo nombre="Todos" foto={null} cuantos={t.productos.length} activo={!cat} onClick={() => setCat(null)} />
            {t.categorias.map((c) => <Circulo key={c.id} nombre={c.nombre} foto={c.foto} cuantos={porCategoria.get(c.id) ?? 0} activo={cat === c.id} onClick={() => setCat(c.id)} />)}
          </FilaConFlechas>
        </section>
      )}

      <div className="mx-auto max-w-6xl lg:grid lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-6 lg:px-4 lg:pt-6">
      {t.categorias.length > 0 && (
        <nav aria-label="Categorías (menú)" className="hidden lg:block">
          <div className="sticky top-24 overflow-hidden rounded-m border border-linea bg-white">
            <p className="border-b border-linea px-4 py-3 font-titulo text-[13px] font-semibold tracking-[.06em] text-suave uppercase">Categorías</p>
            <ul className="max-h-[70vh] overflow-y-auto py-1">
              {[{ id: null as string | null, nombre: 'Todos los productos', n: t.productos.length }, ...t.categorias.map((c) => ({ id: c.id as string | null, nombre: c.nombre, n: porCategoria.get(c.id) ?? 0 }))].map((c) => (
                <li key={c.id ?? 'todos'}>
                  <button onClick={() => { setCat(c.id); setBuscar(''); }} aria-current={cat === c.id ? 'true' : undefined}
                    className={`flex min-h-10 w-full items-center justify-between gap-2 px-4 text-left text-[14px] hover:bg-fondo ${cat === c.id ? 'bg-[#E8F1FA] font-semibold text-azul' : ''}`}>
                    <span className="truncate">{c.nombre}</span><span className="text-[12.5px] text-suave">{c.n}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </nav>
      )}
      <main className="px-4 pt-3 lg:px-0 lg:pt-0">
        <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
          <h2 className="font-titulo text-[18px] font-semibold">
            {buscar.trim() ? `Resultados para «${buscar.trim()}»` : nombreCat ?? 'Todos los productos'}
            <span className="ml-2 font-texto text-[14px] font-normal text-suave">Mostrando {lista.length} producto{lista.length === 1 ? '' : 's'}</span>
          </h2>
          <label className="flex items-center gap-2 text-[13px] text-suave">Ordenar por
            <select value={orden} onChange={(e) => setOrden(e.target.value as typeof orden)} aria-label="Ordenar por"
              className="h-10 rounded-m border border-borde bg-white px-2 text-[14px] text-texto outline-none focus:outline-2 focus:outline-azul">
              <option value="nombre">Nombre (A a Z)</option>
              <option value="menor">Precio: menor a mayor</option>
              <option value="mayor">Precio: mayor a menor</option>
            </select>
          </label>
        </div>
        {lista.length === 0 && <p className="py-10 text-center text-suave">No hay productos con «{buscar}».</p>}
        <ul className={`grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 ${t.categorias.length ? 'lg:grid-cols-4' : 'lg:grid-cols-5'}`} aria-label="Productos">
          {lista.map((p) => (
            <Tarjeta key={p.id} p={p} foto={fotos.de(p)} cant={pedido[p.id] ?? 0} alVer={() => setFicha(p.id)}
              alCambiar={(c) => setPedido((x) => cambiar(x, p.id, p.unidad, c))} />
          ))}
        </ul>
      </main>
      </div>
      <Pie t={t} alCategoria={(id) => { setCat(id); setBuscar(''); document.getElementById('inicio')?.scrollIntoView(); }} />

      {verHistorial && (
        <MisPedidos slug={slug} lista={historial} porId={porId} aviso={avisoRepetir}
          alActualizar={(id, estado) => setHistorial((l) => l.map((x) => (x.id === id ? { ...x, estado } : x)))}
          alCerrar={() => { setVerHistorial(false); setAvisoRepetir(''); }}
          alRepetir={(g) => {
            const r = repetir(pedido, g.lineas, (id) => !!porId.get(id)?.hay);
            setPedido(r.pedido);
            if (r.faltan) setAvisoRepetir(`${r.faltan} producto${r.faltan === 1 ? '' : 's'} de ese pedido ya no ${r.faltan === 1 ? 'está' : 'están'} o se agotaron. Se agregó lo demás.`);
            else { setVerHistorial(false); setViendo(true); }
          }} />
      )}
      {ficha && porId.get(ficha) && (
        <Ficha t={t} p={porId.get(ficha)!} foto={fotos.de(porId.get(ficha)!)} cant={pedido[ficha] ?? 0}
          categoria={t.categorias.find((c) => c.id === porId.get(ficha)!.categoria_id)?.nombre ?? null}
          alCambiar={(c) => setPedido((x) => cambiar(x, ficha, porId.get(ficha)!.unidad, c))}
          alCerrar={() => setFicha(null)} alVerPedido={() => { setFicha(null); setViendo(true); }} />
      )}
      {n > 0 && !viendo && !ficha && !verHistorial && (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-linea bg-white px-4 py-3 shadow-[0_-2px_10px_rgba(0,0,0,.08)] sm:hidden">
          <button onClick={() => setViendo(true)}
            className="mx-auto flex min-h-13 w-full max-w-lg items-center justify-between rounded-m bg-naranja px-5 py-3 font-titulo text-[16px] font-semibold text-texto">
            <span>Ver mi pedido ({n})</span><span>{plata(suma)}</span>
          </button>
        </div>
      )}
      {viendo && (
        <MiPedido t={t} pedido={pedido} porId={porId} suma={suma} slug={slug}
          alCambiar={(id, c) => setPedido((x) => cambiar(x, id, porId.get(id)!.unidad, c))}
          alCerrar={() => setViendo(false)}
          alPedir={(h) => {
            setHecho(h); setPedido({}); setViendo(false); window.scrollTo(0, 0);
            setHistorial((l) => guardarEnHistorial(l, { id: h.id, numero: h.numero, total: h.total, fecha: new Date().toISOString(), estado: h.estado, lineas: h.lineas ?? {} }));
            setComoPedir(false); guardar(`como-pedir:${slug}`, false);
          }} />
      )}
    </div>
  );
}

function Encabezado({ t }: { t: TiendaWeb }) {
  return (
    <div className="flex items-center gap-4">
      {t.logo ? <img src={t.logo} alt="" className="h-16 w-16 rounded-m object-contain" /> : <Cubo tam={52} />}
      <div className="min-w-0">
        <h1 className="font-titulo text-[22px] leading-tight font-bold text-azul-profundo">{t.nombre}</h1>
        {(t.direccion || t.ciudad) && <p className="text-[14px] text-suave">{[t.direccion, t.ciudad].filter(Boolean).join(' · ')}</p>}
        <p className="text-[13px] font-semibold text-azul">Pida aquí y recójalo en la tienda</p>
      </div>
    </div>
  );
}

function Tarjeta({ p, foto, cant, alCambiar, alVer }: { p: ProductoWeb; foto: string | null; cant: number; alCambiar: (c: 1 | -1) => void; alVer: () => void }) {
  return (
    <li className={`flex flex-col overflow-hidden rounded-m border bg-white transition-shadow hover:shadow-[0_2px_8px_rgba(0,0,0,.08)] ${cant > 0 ? 'border-azul' : 'border-linea'}`}
      data-foto={p.con_foto ? p.id : undefined}>
      <button onClick={alVer} aria-label={`Ver ${p.nombre}`} className={`grid aspect-square place-items-center bg-white p-3 ${p.hay ? '' : 'opacity-50'}`}>
        {foto ? <img src={foto} alt="" className="h-full w-full object-contain" loading="lazy" /> : <Cubo tam={44} gris />}
      </button>
      <div className="flex flex-1 flex-col px-3 pb-3">
        <button onClick={alVer} className="line-clamp-2 min-h-10 text-left text-[14px] leading-tight hover:text-azul hover:underline">{p.nombre}</button>
        <p className="mt-1.5 mb-2.5 font-titulo text-[19px] font-bold">{plata(p.precio)}{UNI[p.unidad] && <span className="font-texto text-[13px] font-normal text-suave"> / {UNI[p.unidad]}</span>}</p>
        <div className="mt-auto">
          {!p.hay ? <p className="flex min-h-10 items-center justify-center text-[14px] font-semibold text-error">Agotado</p>
            : cant === 0 ? (
              <button onClick={() => alCambiar(1)} aria-label={`Agregar ${p.nombre}`}
                className="flex min-h-10 w-full items-center justify-center gap-1.5 rounded-m border-2 border-azul font-titulo text-[14px] font-semibold text-azul hover:bg-[#E8F1FA]">
                <IcoMas /> Agregar</button>
            ) : (
              <span className="flex min-h-10 items-center justify-between rounded-m bg-azul text-white">
                <button onClick={() => alCambiar(-1)} aria-label={`Uno menos de ${p.nombre}`} className="grid h-10 w-10 place-items-center text-[22px] font-bold">−</button>
                <b className="text-[15px]">{verCantidad(cant, p.unidad)}</b>
                <button onClick={() => alCambiar(1)} aria-label={`Uno más de ${p.nombre}`} className="grid h-10 w-10 place-items-center text-[22px] font-bold">+</button>
              </span>
            )}
        </div>
      </div>
    </li>
  );
}

/** El pedido en la barra de arriba: el carrito con cuántos productos y el total. */
function BotonPedido({ n, suma, className, alAbrir }: { n: number; suma: number; className: string; alAbrir: () => void }) {
  return (
    <button onClick={alAbrir} disabled={n === 0} aria-label={n ? `Ver mi pedido: ${n} productos, ${plata(suma)}` : 'Mi pedido está vacío'}
      className={`relative flex min-h-11 shrink-0 items-center gap-2 rounded-m px-2 font-titulo text-[15px] font-semibold text-azul disabled:text-suave ${className}`}>
      <span className="relative"><IcoCarrito />
        {n > 0 && <span className="absolute -top-2 -right-2.5 grid h-5 min-w-5 place-items-center rounded-full bg-naranja px-1 font-texto text-[11px] font-bold text-texto">{n}</span>}
      </span>
      <span>{plata(suma)}</span>
    </button>
  );
}

/** Categoría como en las tiendas grandes: foto redonda grande y el nombre debajo. */
function Circulo({ nombre, foto, cuantos, activo, onClick }: { nombre: string; foto: string | null; cuantos: number; activo: boolean; onClick: () => void }) {
  return (
    <button onClick={onClick} aria-pressed={activo} className="flex w-[104px] shrink-0 flex-col items-center gap-2 text-center sm:w-[124px]">
      <span className={`grid h-[88px] w-[88px] place-items-center overflow-hidden rounded-full border-[3px] bg-white sm:h-[108px] sm:w-[108px] ${activo ? 'border-azul' : 'border-linea'}`}>
        {foto ? <img src={foto} alt="" className="h-full w-full object-cover" />
          : <svg width="34" height="34" viewBox="0 0 22 22" fill="#005198" aria-hidden><rect x="2" y="2" width="8" height="8" rx="1.5" /><rect x="12" y="2" width="8" height="8" rx="1.5" /><rect x="2" y="12" width="8" height="8" rx="1.5" /><rect x="12" y="12" width="8" height="8" rx="1.5" /></svg>}
      </span>
      <span className={`line-clamp-2 text-[14px] leading-tight ${activo ? 'font-semibold text-azul' : ''}`}>{nombre}</span>
      <span className="-mt-1.5 text-[12.5px] text-suave">{cuantos} producto{cuantos === 1 ? '' : 's'}</span>
    </button>
  );
}

/** Una fila que se corre de lado: con flechas en el computador y con el dedo en el celular. */
function FilaConFlechas({ etiqueta, children }: { etiqueta: string; children: ReactNode }) {
  const fila = useRef<HTMLDivElement>(null);
  const [lados, setLados] = useState({ izq: false, der: false });
  const medir = () => { const f = fila.current; if (f) setLados({ izq: f.scrollLeft > 2, der: f.scrollLeft + f.clientWidth < f.scrollWidth - 2 }); };
  useEffect(() => {
    const f = fila.current;
    if (!f) return;
    medir();
    const obs = new ResizeObserver(medir);
    obs.observe(f);
    return () => obs.disconnect();
  }, []);
  const correr = (lado: 1 | -1) => fila.current?.scrollBy({ left: lado * fila.current.clientWidth * 0.8, behavior: 'smooth' });
  const flecha = 'absolute top-[44px] z-[1] hidden h-10 w-10 -translate-y-1/2 place-items-center rounded-full border border-linea bg-white text-azul shadow-[0_2px_8px_rgba(0,0,0,.15)] sm:top-[54px] sm:grid';
  return (
    <div className="relative mt-3">
      <div ref={fila} onScroll={medir} role="group" aria-label={etiqueta}
        className="-mx-4 flex gap-1 overflow-x-auto scroll-smooth px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">{children}</div>
      {lados.izq && <button className={`${flecha} -left-3`} onClick={() => correr(-1)} aria-label="Ver anteriores"><IcoFlecha izq /></button>}
      {lados.der && <button className={`${flecha} -right-3`} onClick={() => correr(1)} aria-label="Ver más"><IcoFlecha /></button>}
    </div>
  );
}

const linea = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
const IcoLupa = () => <svg width="20" height="20" viewBox="0 0 24 24" {...linea} aria-hidden><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>;
const IcoMas = () => <svg width="18" height="18" viewBox="0 0 24 24" {...linea} aria-hidden><path d="M12 5v14M5 12h14" /></svg>;
const IcoCarrito = () => <svg width="26" height="26" viewBox="0 0 24 24" {...linea} aria-hidden><path d="M3 4h2l2.4 11.2a1.5 1.5 0 0 0 1.5 1.2h8.3a1.5 1.5 0 0 0 1.5-1.1L20.5 8H6.2" /><circle cx="9.5" cy="20" r="1.3" /><circle cx="17" cy="20" r="1.3" /></svg>;
const IcoTienda = () => <svg width="26" height="26" viewBox="0 0 24 24" {...linea} aria-hidden><path d="M4 9.5 5.5 4h13L20 9.5" /><path d="M4 9.5a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0 2.7 2.7 0 0 0 5.3 0" /><path d="M5 12v8h14v-8M10 20v-5h4v5" /></svg>;
const IcoPlata = () => <svg width="26" height="26" viewBox="0 0 24 24" {...linea} aria-hidden><rect x="2.5" y="6" width="19" height="12" rx="2" /><circle cx="12" cy="12" r="2.6" /><path d="M6 9.5v5M18 9.5v5" /></svg>;
const IcoCampana = () => <svg width="26" height="26" viewBox="0 0 24 24" {...linea} aria-hidden><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z" /><path d="M10 20.5a2.2 2.2 0 0 0 4 0" /></svg>;
const IcoCerrar = () => <svg width="22" height="22" viewBox="0 0 24 24" {...linea} aria-hidden><path d="M6 6l12 12M18 6 6 18" /></svg>;
const IcoCompartir = () => <svg width="20" height="20" viewBox="0 0 24 24" {...linea} aria-hidden><circle cx="18" cy="5.5" r="2.5" /><circle cx="6" cy="12" r="2.5" /><circle cx="18" cy="18.5" r="2.5" /><path d="m8.2 10.8 7.6-4.1M8.2 13.2l7.6 4.1" /></svg>;
const IcoChat = () => <svg width="20" height="20" viewBox="0 0 24 24" {...linea} aria-hidden><path d="M4 19.5 5.3 16A7.5 7.5 0 1 1 8 18.7z" /></svg>;
const IcoLista = () => <svg width="24" height="24" viewBox="0 0 24 24" {...linea} aria-hidden><rect x="5" y="3.5" width="14" height="17" rx="2" /><path d="M9 8.5h6M9 12h6M9 15.5h3.5" /></svg>;
const IcoRepetir = () => <svg width="18" height="18" viewBox="0 0 24 24" {...linea} aria-hidden><path d="M4 12a8 8 0 0 1 13.7-5.6L20 8.5M20 4v4.5h-4.5M20 12a8 8 0 0 1-13.7 5.6L4 15.5M4 20v-4.5h4.5" /></svg>;
const IcoFlecha = ({ izq }: { izq?: boolean }) => <svg width="20" height="20" viewBox="0 0 24 24" {...linea} aria-hidden>{izq ? <path d="m15 5-7 7 7 7" /> : <path d="m9 5 7 7-7 7" />}</svg>;

/** El logo de la tienda en la pestaña del navegador y al guardar la página en el celular (si no tiene, el cubo). */
function ponerIcono(logo: string | null) {
  if (!logo) return;
  for (const rel of ['icon', 'apple-touch-icon']) {
    let l = document.querySelector<HTMLLinkElement>(`link[rel="${rel}"]`);
    if (!l) { l = document.createElement('link'); l.rel = rel; document.head.appendChild(l); }
    l.href = logo;
  }
}

function MiPedido({ t, pedido, porId, suma, slug, alCambiar, alCerrar, alPedir }: {
  t: TiendaWeb; pedido: Pedido; porId: Map<string, ProductoWeb>; suma: number; slug: string;
  alCambiar: (id: string, c: 1 | -1) => void; alCerrar: () => void; alPedir: (h: Hecho) => void;
}) {
  const [cliente, setCliente] = useState(() => leer('cliente', { nombre: '', celular: '' }));
  const [nota, setNota] = useState('');
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);
  const idPedido = useRef(nuevoId()); // el mismo id si se reintenta (así no se duplica)
  const lineas = Object.entries(pedido).filter(([id]) => porId.has(id));

  async function enviar() {
    setError('');
    if (cliente.nombre.trim().length < 2) return setError('Escriba su nombre');
    if (cliente.celular.replace(/\D/g, '').length < 10) return setError('Escriba su número de celular (10 números)');
    setEnviando(true);
    try {
      guardar('cliente', cliente);
      const r = await pedir(slug, { id: idPedido.current, cliente: cliente.nombre.trim(), celular: cliente.celular, nota: nota.trim(),
        lineas: lineas.map(([producto_id, cantidad]) => ({ producto_id, cantidad })) });
      const texto = textoPedidoCliente({ numero: r.numero, cliente: cliente.nombre.trim(), nota: nota.trim(), total: r.total,
        lineas: lineas.map(([id, c]) => { const p = porId.get(id)!; return { nombre: p.nombre, unidad: p.unidad, cantidad: c, total: Math.round(c * p.precio) }; }) });
      alPedir({ id: r.id, numero: r.numero, total: r.total, texto, estado: 'NUEVO', lineas: Object.fromEntries(lineas) });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally { setEnviando(false); }
  }

  return (
    <div className="fixed inset-0 z-30 flex items-end justify-center bg-black/40 sm:items-center" onClick={alCerrar}>
      <section role="dialog" aria-label="Mi pedido" onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92vh] w-full max-w-lg flex-col overflow-y-auto rounded-t-[12px] bg-fondo sm:rounded-m">
        <div className="sticky top-0 flex items-center justify-between bg-white px-4 py-3">
          <h2 className="font-titulo text-[18px] font-semibold">Mi pedido</h2>
          <button onClick={alCerrar} className="min-h-10 px-2 font-semibold text-azul">Seguir comprando</button>
        </div>
        <ul className="flex flex-col divide-y divide-linea bg-white px-4">
          {lineas.map(([id, c]) => {
            const p = porId.get(id)!;
            return (
              <li key={id} className="flex min-h-14 items-center gap-2 py-2">
                <span className="min-w-0 flex-1"><span className="block truncate text-[14px] font-semibold">{p.nombre}</span>
                  <span className="text-[13px] text-suave">{plata(p.precio)}{UNI[p.unidad] && ` /${UNI[p.unidad]}`}</span></span>
                <button onClick={() => alCambiar(id, -1)} aria-label={`Uno menos de ${p.nombre}`} className="grid h-10 w-9 place-items-center text-[20px] font-bold text-azul">−</button>
                <b className="w-12 text-center text-[14px]">{verCantidad(c, p.unidad)}</b>
                <button onClick={() => alCambiar(id, 1)} aria-label={`Uno más de ${p.nombre}`} className="grid h-10 w-9 place-items-center text-[20px] font-bold text-azul">+</button>
                <span className="w-20 text-right text-[14px] font-semibold">{plata(c * p.precio)}</span>
              </li>
            );
          })}
        </ul>
        <p className="flex justify-between bg-white px-4 pt-2 pb-3 font-titulo text-[20px] font-bold"><span>Total</span><span data-prueba="total-web">{plata(suma)}</span></p>
        <div className="flex flex-col gap-3 p-4">
          <p className="text-[14px] text-suave">Se recoge en la tienda{t.direccion ? ` (${t.direccion})` : ''} y se paga allá. El precio puede cambiar si cambia en la tienda.</p>
          <Campo etiqueta="Su nombre" value={cliente.nombre} onChange={(v) => { setError(''); setCliente({ ...cliente, nombre: v }); }} autoComplete="name" />
          <Campo etiqueta="Su celular (WhatsApp)" value={cliente.celular} onChange={(v) => { setError(''); setCliente({ ...cliente, celular: v }); }} autoComplete="tel" inputMode="tel" />
          <Campo etiqueta="Nota para la tienda (opcional)" value={nota} onChange={(v) => setNota(v.slice(0, 200))} placeholder="Ej. paso a las 5" />
          {error && <p role="alert" className="rounded-m bg-[#F8E1E1] px-3 py-2 text-[14px] text-error">{error}</p>}
          <button onClick={() => void enviar()} disabled={enviando || lineas.length === 0}
            className="min-h-13 rounded-m bg-naranja px-5 py-3 font-titulo text-[16px] font-semibold text-texto disabled:opacity-50">
            {enviando ? 'Enviando…' : `Pedir para recoger · ${plata(suma)}`}</button>
        </div>
      </section>
    </div>
  );
}

function Campo({ etiqueta, value, onChange, ...p }: { etiqueta: string; value: string; onChange: (v: string) => void; autoComplete?: string; inputMode?: 'tel'; placeholder?: string }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[13px] font-semibold text-suave">{etiqueta}</span>
      <input {...p} value={value} onChange={(e) => onChange(e.target.value)}
        className="h-12 w-full rounded-m border border-borde bg-white px-3 text-[16px] outline-none focus:outline-2 focus:outline-azul" />
    </label>
  );
}

/** Pie de página (azul profundo, como dice el manual): la tienda, cómo pedir y dónde escribir. */
function Pie({ t, alCategoria }: { t: TiendaWeb; alCategoria?: (id: string) => void }) {
  return (
    <footer className="mt-10 bg-azul-profundo text-white">
      <div className={`mx-auto grid max-w-6xl gap-8 px-4 py-9 sm:grid-cols-2 ${alCategoria && t.categorias.length ? 'lg:grid-cols-4' : 'lg:grid-cols-3'}`}>
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-2.5">
            {t.logo ? <img src={t.logo} alt="" className="h-11 w-11 rounded-m bg-white object-contain p-0.5" /> : <Cubo tam={36} blanco />}
            <p className="font-titulo text-[18px] font-bold">{t.nombre}</p>
          </div>
          {(t.direccion || t.ciudad) && <p className="text-[14px] text-white/80">{[t.direccion, t.ciudad].filter(Boolean).join(' · ')}</p>}
          {t.mensaje && <p className="text-[14px] text-white/80">{t.mensaje}</p>}
        </div>
        {alCategoria && t.categorias.length > 0 && (
          <nav aria-label="Categorías de la tienda">
            <p className="mb-2 font-titulo text-[15px] font-semibold tracking-[.04em] uppercase">Categorías</p>
            <ul className="flex flex-col gap-1">
              {t.categorias.map((c) => (
                <li key={c.id}><button onClick={() => alCategoria(c.id)} className="min-h-8 text-left text-[14px] text-white/85 underline-offset-2 hover:underline">{c.nombre}</button></li>
              ))}
            </ul>
          </nav>
        )}
        <div>
          <p className="mb-2 font-titulo text-[15px] font-semibold tracking-[.04em] uppercase">Cómo pedir</p>
          <ol className="flex flex-col gap-1.5 text-[14px] text-white/85">
            <li>1. Agregue los productos que necesita.</li>
            <li>2. Toque «Ver mi pedido» y escriba su nombre y su celular.</li>
            <li>3. Le avisamos cuando esté listo. Lo recoge y paga en la tienda.</li>
          </ol>
        </div>
        <div>
          <p className="mb-2 font-titulo text-[15px] font-semibold tracking-[.04em] uppercase">¿Preguntas?</p>
          {t.whatsapp
            ? <a href={enlaceWhatsapp(t.whatsapp, `Hola, ${t.nombre}. Tengo una pregunta:`)} target="_blank" rel="noreferrer"
                className="inline-flex min-h-11 items-center rounded-m border-2 border-white px-4 font-titulo text-[14px] font-semibold">Escríbanos por WhatsApp</a>
            : <p className="text-[14px] text-white/80">Pregunte en la tienda.</p>}
          <p className="mt-3 text-[13px] text-white/70">Los precios son los de la tienda hoy y pueden cambiar.</p>
        </div>
      </div>
      <div className="border-t border-white/15">
        <p className="mx-auto flex max-w-6xl items-center gap-2 px-4 py-3 text-[12.5px] text-white/70">
          <Cubo tam={14} blanco /> Página hecha con InvenLote
        </p>
      </div>
    </footer>
  );
}

function Beneficio({ icono, titulo, nota }: { icono: ReactNode; titulo: string; nota: string }) {
  return (
    <li className="flex flex-col items-center gap-1 text-center sm:flex-row sm:justify-center sm:gap-2.5 sm:text-left">
      <span className="text-azul">{icono}</span>
      <span><b className="block font-titulo text-[13px] font-semibold sm:text-[14px]">{titulo}</b><span className="block text-[12px] text-suave sm:text-[13px]">{nota}</span></span>
    </li>
  );
}

/** La ficha de un producto: foto grande, precio, cantidad, compartirlo y preguntar por WhatsApp. */
function Ficha({ t, p, foto, cant, categoria, alCambiar, alCerrar, alVerPedido }: {
  t: TiendaWeb; p: ProductoWeb; foto: string | null; cant: number; categoria: string | null;
  alCambiar: (c: 1 | -1) => void; alCerrar: () => void; alVerPedido: () => void;
}) {
  const [copiado, setCopiado] = useState(false);
  const enlace = `${location.origin}${location.pathname}?p=${p.id}`;
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') alCerrar(); };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [alCerrar]);
  async function compartir() {
    const texto = `${p.nombre} a ${plata(p.precio)}${UNI[p.unidad] ? ` la ${UNI[p.unidad] === 'lb' ? 'libra' : 'kilo'}` : ''} en ${t.nombre}`;
    try {
      if (navigator.share) return await navigator.share({ title: p.nombre, text: texto, url: enlace });
      await navigator.clipboard.writeText(`${texto}: ${enlace}`);
      setCopiado(true);
    } catch { /* lo canceló */ }
  }
  return (
    <div className="fixed inset-0 z-30 flex items-end justify-center bg-black/40 sm:items-center sm:p-6" onClick={alCerrar}>
      <section role="dialog" aria-label={p.nombre} onClick={(e) => e.stopPropagation()}
        className="flex max-h-[94vh] w-full max-w-3xl flex-col overflow-y-auto rounded-t-[12px] bg-white sm:grid sm:grid-cols-2 sm:rounded-m">
        <div className="relative grid aspect-square place-items-center bg-white p-6 sm:border-r sm:border-linea" data-foto={p.con_foto ? p.id : undefined}>
          {foto ? <img src={foto} alt={p.nombre} className={`h-full w-full object-contain ${p.hay ? '' : 'opacity-50'}`} /> : <Cubo tam={90} gris />}
          <button onClick={alCerrar} aria-label="Cerrar" className="absolute top-2 right-2 grid h-11 w-11 place-items-center rounded-full bg-white text-texto sm:hidden"><IcoCerrar /></button>
        </div>
        <div className="flex flex-col gap-3 p-5">
          <div className="hidden justify-end sm:flex"><button onClick={alCerrar} aria-label="Cerrar" className="grid h-10 w-10 place-items-center text-suave"><IcoCerrar /></button></div>
          {categoria && <p className="text-[13px] font-semibold tracking-[.04em] text-suave uppercase">{categoria}</p>}
          <h2 className="font-titulo text-[22px] leading-tight font-semibold">{p.nombre}</h2>
          <p className="font-titulo text-[30px] font-bold">{plata(p.precio)}{UNI[p.unidad] && <span className="font-texto text-[15px] font-normal text-suave"> por {UNI[p.unidad] === 'lb' ? 'libra' : 'kilo'}</span>}</p>
          {UNI[p.unidad] && p.hay && <p className="text-[14px] text-suave">Se pide de media en media {UNI[p.unidad] === 'lb' ? 'libra' : 'kilo'}.</p>}
          {!p.hay ? <p className="text-[16px] font-semibold text-error">Agotado por ahora</p>
            : cant === 0 ? (
              <button onClick={() => alCambiar(1)} className="flex min-h-12 items-center justify-center gap-2 rounded-m bg-azul font-titulo text-[16px] font-semibold text-white">
                <IcoMas /> Agregar al pedido</button>
            ) : (
              <div className="flex flex-col gap-2">
                <span className="flex min-h-12 items-center justify-between rounded-m border-2 border-azul">
                  <button onClick={() => alCambiar(-1)} aria-label={`Uno menos de ${p.nombre}`} className="grid h-12 w-12 place-items-center text-[24px] font-bold text-azul">−</button>
                  <b className="text-[17px]">{verCantidad(cant, p.unidad)} · {plata(cant * p.precio)}</b>
                  <button onClick={() => alCambiar(1)} aria-label={`Uno más de ${p.nombre}`} className="grid h-12 w-12 place-items-center text-[24px] font-bold text-azul">+</button>
                </span>
                <button onClick={alVerPedido} className="min-h-11 font-titulo text-[15px] font-semibold text-azul">Ver mi pedido</button>
              </div>
            )}
          <div className="mt-1 grid grid-cols-2 gap-2 border-t border-linea pt-4">
            <button onClick={() => void compartir()} className="flex min-h-11 items-center justify-center gap-2 rounded-m border border-borde text-[14px] font-semibold text-azul">
              <IcoCompartir /> {copiado ? 'Enlace copiado' : 'Compartir'}</button>
            {t.whatsapp && (
              <a href={enlaceWhatsapp(t.whatsapp, `Hola, ${t.nombre}. Una pregunta sobre ${p.nombre} (${plata(p.precio)}): `)} target="_blank" rel="noreferrer"
                className="flex min-h-11 items-center justify-center gap-2 rounded-m border border-borde text-[14px] font-semibold text-azul"><IcoChat /> Preguntar</a>
            )}
          </div>
          <p className="text-[13px] text-suave">Se recoge y se paga en la tienda. El precio es el de hoy.</p>
        </div>
      </section>
    </div>
  );
}

function Paso({ n, icono, titulo, nota }: { n: number; icono: ReactNode; titulo: string; nota: string }) {
  return (
    <li className="flex items-start gap-3">
      <span className="grid h-11 w-11 shrink-0 place-items-center text-azul" aria-hidden>{icono}</span>
      <span><b className="block font-titulo text-[15px] font-semibold">{n}. {titulo}</b><span className="text-[14px] text-suave">{nota}</span></span>
    </li>
  );
}

/** «Mis pedidos»: los últimos pedidos que hizo en este teléfono, cómo van y «Pedir lo mismo otra vez». */
function MisPedidos({ slug, lista, porId, aviso, alActualizar, alCerrar, alRepetir }: {
  slug: string; lista: PedidoGuardado[]; porId: Map<string, ProductoWeb>; aviso: string;
  alActualizar: (id: string, estado: string) => void; alCerrar: () => void; alRepetir: (g: PedidoGuardado) => void;
}) {
  useEffect(() => { // se revisa cómo van los que no han terminado
    for (const g of lista) if (!terminado(g.estado)) void verPedido(slug, g.id).then((r) => { if (r && r.estado !== g.estado) alActualizar(g.id, r.estado); }).catch(() => {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const color = (e: string) => (e === 'LISTO' ? 'text-exito' : e === 'CANCELADO' ? 'text-error' : e === 'ENTREGADO' ? 'text-suave' : 'text-azul');
  return (
    <div className="fixed inset-0 z-30 flex items-end justify-center bg-black/40 sm:items-center" onClick={alCerrar}>
      <section role="dialog" aria-label="Mis pedidos" onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92vh] w-full max-w-lg flex-col overflow-y-auto rounded-t-[12px] bg-fondo sm:rounded-m">
        <div className="sticky top-0 flex items-center justify-between bg-white px-4 py-3">
          <h2 className="font-titulo text-[18px] font-semibold">Mis pedidos</h2>
          <button onClick={alCerrar} aria-label="Cerrar" className="grid h-10 w-10 place-items-center text-suave"><IcoCerrar /></button>
        </div>
        {aviso && <p role="status" className="mx-4 mt-3 text-[14px] font-semibold text-aviso">{aviso}</p>}
        <ul className="flex flex-col gap-3 p-4">
          {lista.map((g) => {
            const items = Object.entries(g.lineas).map(([id, c]) => { const p = porId.get(id); return p ? `${verCantidad(c, p.unidad)} ${p.nombre}` : null; }).filter(Boolean);
            const fecha = new Date(g.fecha);
            return (
              <li key={g.id} className="rounded-m border border-linea bg-white p-4">
                <div className="flex items-baseline justify-between gap-2">
                  <b className="font-titulo text-[16px]">Pedido No. {g.numero}</b>
                  <span className="font-titulo text-[16px] font-semibold">{plata(g.total)}</span>
                </div>
                <p className="text-[13px] text-suave">{fecha.toLocaleDateString('es-CO', { day: 'numeric', month: 'short' })} · {fecha.toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit' })} · <b className={color(g.estado)}>{ESTADO_PEDIDO[(g.estado in ESTADO_PEDIDO ? g.estado : 'NUEVO') as EstadoPedidoWeb]}</b></p>
                {items.length > 0 && <p className="mt-1.5 line-clamp-2 text-[14px]">{items.join(', ')}</p>}
                {Object.keys(g.lineas).length > 0 && (
                  <button onClick={() => alRepetir(g)} className="mt-3 flex min-h-11 w-full items-center justify-center gap-2 rounded-m border-2 border-azul font-titulo text-[14px] font-semibold text-azul">
                    <IcoRepetir /> Pedir lo mismo otra vez</button>
                )}
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}

function Centro({ children }: { children: ReactNode }) {
  return <main className="flex min-h-full flex-col items-center justify-center gap-3 p-6 text-center">{children}</main>;
}

function Cubo({ tam, gris, blanco }: { tam: number; gris?: boolean; blanco?: boolean }) {
  return (
    <svg width={tam} height={tam * 1.15} viewBox="0 0 259.8 300" aria-hidden className={gris ? 'opacity-25' : ''}>
      <polygon fill={blanco ? '#fff' : '#F28C1B'} points="0,75 129.9,0 259.8,75 129.9,150" />
      <polygon fill={blanco ? '#fff' : '#005198'} fillOpacity={blanco ? 0.8 : 1} points="0,75 129.9,150 129.9,300 0,225" />
      <polygon fill={blanco ? '#fff' : '#003A73'} fillOpacity={blanco ? 0.6 : 1} points="129.9,150 259.8,75 259.8,225 129.9,300" />
    </svg>
  );
}

/** Las fotos se piden de a poco: las de las tarjetas que se ven en la pantalla (de a 40). */
function useFotos(slug: string) {
  const [fotos, setFotos] = useState<Record<string, string>>({});
  const pedidas = useRef(new Set<string>());
  const cola = useRef(new Set<string>());
  const reloj = useRef<number>(undefined);
  useEffect(() => {
    const vaciar = () => {
      const ids = [...cola.current].slice(0, 40);
      ids.forEach((id) => cola.current.delete(id));
      if (!ids.length) return;
      void traerFotos(slug, ids).then((r) => setFotos((f) => ({ ...f, ...r }))).catch(() => ids.forEach((id) => pedidas.current.delete(id)));
      if (cola.current.size) reloj.current = window.setTimeout(vaciar, 150);
    };
    const obs = new IntersectionObserver((entradas) => {
      for (const e of entradas) {
        const id = (e.target as HTMLElement).dataset.foto;
        if (e.isIntersecting && id && !pedidas.current.has(id)) { pedidas.current.add(id); cola.current.add(id); }
      }
      window.clearTimeout(reloj.current);
      reloj.current = window.setTimeout(vaciar, 120);
    }, { rootMargin: '300px' });
    const mirar = () => document.querySelectorAll<HTMLElement>('[data-foto]').forEach((el) => obs.observe(el));
    mirar();
    const mo = new MutationObserver(mirar);
    mo.observe(document.body, { childList: true, subtree: true });
    return () => { obs.disconnect(); mo.disconnect(); window.clearTimeout(reloj.current); };
  }, [slug]);
  return { de: (p: ProductoWeb) => (p.con_foto ? fotos[p.id] ?? null : null) };
}
