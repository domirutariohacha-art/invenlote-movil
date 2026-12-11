// La página pública de una tienda: productos con foto y precio, el pedido y «pedir para recoger en la tienda».
// Nunca muestra costos, ganancias ni cuánto queda de cada producto (solo «Agotado»).
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { pedir, slugDeLaDireccion, traerFotos, traerTienda, verPedido, type ProductoWeb, type TiendaWeb } from './api';
import { cambiar, cuantos, limpiar, total, verCantidad, type Pedido } from './pedido';
import { ESTADO_PEDIDO, enlaceWhatsapp, textoPedidoCliente, type EstadoPedidoWeb } from '../nucleo/paginaWeb';

const plata = (n: number) => `$ ${Math.round(n).toLocaleString('es-CO')}`;
const UNI: Record<string, string> = { UND: '', LB: 'lb', KG: 'kg' };
const leer = <T,>(k: string, d: T): T => { try { const v = localStorage.getItem(k); return v ? (JSON.parse(v) as T) : d; } catch { return d; } };
const guardar = (k: string, v: unknown) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch { /* nada */ } };
const nuevoId = () => (crypto.randomUUID ? crypto.randomUUID() : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) =>
  (Number(c) ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (Number(c) / 4)))).toString(16)));

interface Hecho { id: string; numero: number; total: number; texto: string; estado: string }

export default function Tienda() {
  const slug = useMemo(slugDeLaDireccion, []);
  const [t, setT] = useState<TiendaWeb | null | undefined>(undefined);
  const [error, setError] = useState('');
  const [pedido, setPedido] = useState<Pedido>(() => leer(`pedido:${slug}`, {}));
  const [cat, setCat] = useState<string | null>(null);
  const [buscar, setBuscar] = useState('');
  const [viendo, setViendo] = useState(false);
  const [hecho, setHecho] = useState<Hecho | null>(() => leer(`hecho:${slug}`, null));

  useEffect(() => {
    if (!slug) { setT(null); return; }
    traerTienda(slug).then((x) => {
      setT(x);
      if (x) {
        document.title = `${x.nombre} · Pedidos`;
        setPedido((p) => limpiar(p, (id) => !!x.productos.find((pr) => pr.id === id && pr.hay)));
      }
    }).catch((e) => { setError(e instanceof Error ? e.message : String(e)); setT(null); });
  }, [slug]);
  useEffect(() => guardar(`pedido:${slug}`, pedido), [slug, pedido]);
  useEffect(() => guardar(`hecho:${slug}`, hecho), [slug, hecho]);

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
      && (!q || p.nombre.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').includes(q)));
  }, [t, cat, buscar]);
  const suma = total(pedido, (id) => porId.get(id)?.precio);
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
      <main className="mx-auto flex min-h-full max-w-lg flex-col gap-4 px-4 py-8">
        <Encabezado t={t} />
        <section className="flex flex-col items-center gap-3 rounded-m bg-white p-6 text-center shadow-[0_2px_8px_rgba(0,0,0,.06)]" aria-live="polite">
          <p className="text-[14px] text-suave">Pedido para recoger en la tienda</p>
          <h2 className="font-titulo text-[26px] font-bold">Pedido No. {hecho.numero}</h2>
          <p className={`rounded-m px-3 py-1.5 text-[15px] font-semibold ${estado === 'LISTO' ? 'bg-[#E3F2E8] text-exito' : estado === 'CANCELADO' ? 'bg-[#F8E1E1] text-error' : 'bg-[#E8F1FA] text-azul'}`} data-prueba="estado-pedido">
            {ESTADO_PEDIDO[estado]}</p>
          <p className="font-titulo text-[20px] font-semibold">{plata(hecho.total)}</p>
          <p className="text-[14px] text-suave">{estado === 'LISTO' ? 'Ya puede pasar a recogerlo. Paga en la tienda.' : estado === 'NUEVO' || estado === 'VISTO' ? 'Le avisamos aquí cuando esté listo. Paga cuando lo recoja.' : ''}</p>
          {t.whatsapp && estado !== 'ENTREGADO' && estado !== 'CANCELADO' && (
            <a href={enlaceWhatsapp(t.whatsapp, hecho.texto)} target="_blank" rel="noreferrer"
              className="inline-flex min-h-12 w-full items-center justify-center rounded-m bg-azul px-5 font-titulo text-[15px] font-semibold text-white">
              Avisar a la tienda por WhatsApp</a>
          )}
          <button className="min-h-11 font-semibold text-azul" onClick={() => setHecho(null)}>Hacer otro pedido</button>
        </section>
      </main>
    );
  }

  return (
    <div className="min-h-full pb-28">
      <header className="bg-white">
        <div className="mx-auto max-w-6xl px-4 py-5"><Encabezado t={t} /></div>
      </header>
      <div className="sticky top-0 z-10 bg-fondo/95 backdrop-blur">
        <div className="mx-auto max-w-6xl px-4 pt-3 pb-2">
          <input value={buscar} onChange={(e) => setBuscar(e.target.value)} placeholder="Buscar un producto" aria-label="Buscar un producto"
            className="h-12 w-full rounded-m border border-borde bg-white px-4 text-[16px] outline-none focus:outline-2 focus:outline-azul" />
          <div className="-mx-4 mt-2 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]" role="group" aria-label="Categorías">
            <Chip activo={!cat} onClick={() => setCat(null)}>Todos</Chip>
            {t.categorias.map((c) => (
              <Chip key={c.id} activo={cat === c.id} onClick={() => setCat(c.id)}>
                {c.foto && <img src={c.foto} alt="" className="h-7 w-7 rounded-full object-cover" />}{c.nombre}
              </Chip>
            ))}
          </div>
        </div>
      </div>
      <main className="mx-auto max-w-6xl px-4 pt-2">
        {lista.length === 0 && <p className="py-10 text-center text-suave">No hay productos con «{buscar}».</p>}
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5" aria-label="Productos">
          {lista.map((p) => (
            <Tarjeta key={p.id} p={p} foto={fotos.de(p)} cant={pedido[p.id] ?? 0}
              alCambiar={(c) => setPedido((x) => cambiar(x, p.id, p.unidad, c))} />
          ))}
        </ul>
      </main>

      {n > 0 && !viendo && (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-linea bg-white px-4 py-3 shadow-[0_-2px_10px_rgba(0,0,0,.08)]">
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
          alPedir={(h) => { setHecho(h); setPedido({}); setViendo(false); window.scrollTo(0, 0); }} />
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
        {t.mensaje && <p className="text-[14px]">{t.mensaje}</p>}
        <p className="text-[13px] font-semibold text-azul">Pida aquí y recójalo en la tienda</p>
      </div>
    </div>
  );
}

function Tarjeta({ p, foto, cant, alCambiar }: { p: ProductoWeb; foto: string | null; cant: number; alCambiar: (c: 1 | -1) => void }) {
  const ref = useRef<HTMLLIElement>(null);
  useEffect(() => { if (ref.current) ref.current.dataset.id = p.id; }, [p.id]);
  return (
    <li ref={ref} className={`flex flex-col overflow-hidden rounded-m border bg-white ${cant > 0 ? 'border-azul' : 'border-linea'} ${p.hay ? '' : 'opacity-60'}`} data-foto={p.con_foto ? p.id : undefined}>
      <div className="grid aspect-square place-items-center bg-white p-2">
        {foto ? <img src={foto} alt="" className="h-full w-full object-contain" loading="lazy" /> : <Cubo tam={44} gris />}
      </div>
      <div className="flex flex-1 flex-col gap-1 px-3 pb-3">
        <p className="line-clamp-2 min-h-10 text-[14px] leading-tight font-semibold">{p.nombre}</p>
        <p className="font-titulo text-[17px] font-semibold text-azul">{plata(p.precio)}{UNI[p.unidad] && <span className="text-[13px]"> /{UNI[p.unidad]}</span>}</p>
        {!p.hay ? <p className="flex min-h-10 items-center text-[14px] font-semibold text-error">Agotado</p>
          : cant === 0 ? (
            <button onClick={() => alCambiar(1)} aria-label={`Agregar ${p.nombre}`}
              className="min-h-10 rounded-m border-2 border-azul font-titulo text-[14px] font-semibold text-azul">Agregar</button>
          ) : (
            <span className="flex min-h-10 items-center justify-between rounded-m bg-[#E8F1FA]">
              <button onClick={() => alCambiar(-1)} aria-label={`Uno menos de ${p.nombre}`} className="grid h-10 w-10 place-items-center text-[22px] font-bold text-azul">−</button>
              <b className="text-[15px]">{verCantidad(cant, p.unidad)}</b>
              <button onClick={() => alCambiar(1)} aria-label={`Uno más de ${p.nombre}`} className="grid h-10 w-10 place-items-center text-[22px] font-bold text-azul">+</button>
            </span>
          )}
      </div>
    </li>
  );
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
      alPedir({ id: r.id, numero: r.numero, total: r.total, texto, estado: 'NUEVO' });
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

function Chip({ activo, onClick, children }: { activo: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button onClick={onClick} aria-pressed={activo}
      className={`flex min-h-11 shrink-0 items-center gap-2 rounded-m border-2 px-3 text-[14px] font-semibold ${activo ? 'border-azul bg-[#E8F1FA] text-azul' : 'border-linea bg-white text-texto'}`}>
      {children}
    </button>
  );
}

function Centro({ children }: { children: ReactNode }) {
  return <main className="flex min-h-full flex-col items-center justify-center gap-3 p-6 text-center">{children}</main>;
}

function Cubo({ tam, gris }: { tam: number; gris?: boolean }) {
  return (
    <svg width={tam} height={tam * 1.15} viewBox="0 0 259.8 300" aria-hidden className={gris ? 'opacity-25' : ''}>
      <polygon fill="#F28C1B" points="0,75 129.9,0 259.8,75 129.9,150" />
      <polygon fill="#005198" points="0,75 129.9,150 129.9,300 0,225" />
      <polygon fill="#003A73" points="129.9,150 259.8,75 259.8,225 129.9,300" />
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
