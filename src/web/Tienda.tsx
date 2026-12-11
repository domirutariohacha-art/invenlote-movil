// La página pública de una tienda: productos con foto y precio, el pedido y «pedir para recoger en la tienda».
// Nunca muestra costos, ganancias ni cuánto queda de cada producto (solo «Agotado»).
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { clienteActual, entrarConGoogle, traerFicha, misPedidosDeCuenta, pedir, salirCliente, slugDeLaDireccion, terminarVueltaGoogle, traerFotos, traerTienda, verPedido, type ClienteWeb, type ProductoWeb, type TiendaWeb } from './api';
import { cambiar, cuantos, guardarEnHistorial, limpiar, repetir, terminado, total, verCantidad, type Pedido, type PedidoGuardado } from './pedido';
import { IcoBolsaLista as IcoLista, IcoCarritoNuevo as IcoCarrito, IcoTiendaNueva as IcoTienda, IcoWhatsapp } from '../componentes/iconosNuevos';
import vendedor from './imagenes/vendedor.webp';
import { ESTADO_PEDIDO, enlaceWhatsapp, textoPedidoCliente, type EstadoPedidoWeb, type FichaWeb } from '../nucleo/paginaWeb';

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
  const [hecho, setHecho] = useState<Hecho | null>(() => leer(`hecho:${slug}`, null));
  const [menuCats, setMenuCats] = useState(false);
  const [cliente, setCliente] = useState<ClienteWeb | null>(null);
  const [verSesion, setVerSesion] = useState(false);
  const [errorSesion, setErrorSesion] = useState('');
  // al abrir: si volvió de Google se abre su sesión; con sesión, sus pedidos de la cuenta se juntan con los del teléfono
  useEffect(() => {
    void (async () => {
      const fallo = await terminarVueltaGoogle().catch((e) => String(e));
      if (fallo) { setErrorSesion(fallo); setVerSesion(true); }
      setCliente(await clienteActual().catch(() => null));
    })();
  }, []);
  useEffect(() => {
    if (!cliente) return;
    void misPedidosDeCuenta(slug).then((l) => setHistorial((h) => l.reduceRight((acc, x) => (acc.some((y) => y.id === x.id) ? acc
      : guardarEnHistorial(acc, { id: x.id, numero: x.numero, total: x.total, fecha: x.creado, estado: x.estado,
        lineas: Object.fromEntries(x.lineas.map((ln) => [ln.producto_id, Number(ln.cantidad)])) })), h)
      .sort((a, b) => b.fecha.localeCompare(a.fecha)))).catch(() => {});
  }, [cliente, slug]);
  async function salir() { await salirCliente().catch(() => {}); setCliente(null); }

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
    if ((u.searchParams.get('p') ?? null) === ficha) return;
    if (ficha) { u.searchParams.set('p', ficha); history.pushState(null, '', u.pathname + u.search + u.hash); window.scrollTo({ top: 0 }); }
    else { u.searchParams.delete('p'); history.replaceState(null, '', u.pathname + u.search + u.hash); }
  }, [ficha]);
  useEffect(() => {
    if (viendo && location.hash !== '#pedido') { history.pushState(null, '', location.pathname + location.search + '#pedido'); window.scrollTo({ top: 0 }); }
    if (!viendo && location.hash === '#pedido') history.replaceState(null, '', location.pathname + location.search);
  }, [viendo]);
  useEffect(() => {
    const atras = () => { setFicha(new URLSearchParams(location.search).get('p')); setViendo(location.hash === '#pedido'); };
    window.addEventListener('popstate', atras);
    return () => window.removeEventListener('popstate', atras);
  }, []);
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
        <div className="flex items-center gap-2.5">
          {t.logo ? <img src={t.logo} alt="" className="h-11 w-auto max-w-[180px] rounded-m object-contain" /> : <Cubo tam={36} />}
          <h1 className="font-titulo text-[20px] font-bold text-azul-profundo">{t.nombre}</h1>
        </div>
        <section className="flex flex-col items-center gap-3 rounded-m bg-white p-6 text-center shadow-[0_2px_8px_rgba(0,0,0,.06)]" aria-live="polite">
          <p className="text-[14px] text-suave">Pedido para recoger en la tienda</p>
          <h2 className="font-titulo text-[26px] font-bold">Pedido No. {hecho.numero}</h2>
          <p className={`text-[17px] font-semibold ${estado === 'LISTO' ? 'text-exito' : estado === 'CANCELADO' ? 'text-error' : 'text-azul'}`} data-prueba="estado-pedido">
            {ESTADO_PEDIDO[estado]}</p>
          <p className="font-titulo text-[20px] font-semibold">{plata(hecho.total)}</p>
          <p className="text-[14px] text-suave">{estado === 'LISTO' ? 'Ya puede pasar a recogerlo. Paga en la tienda.' : estado === 'NUEVO' || estado === 'VISTO' ? 'Le avisamos aquí cuando esté listo. Paga cuando lo recoja.' : ''}</p>
          {t.whatsapp && estado !== 'ENTREGADO' && estado !== 'CANCELADO' && (
            <a href={enlaceWhatsapp(t.whatsapp, hecho.texto)} target="_blank" rel="noreferrer"
              className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-m bg-azul px-5 font-titulo text-[15px] font-semibold text-white">
              <IcoWhatsapp tam={22} /> Avisar a la tienda por WhatsApp</a>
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
  const enPortada = !cat && !buscar.trim();
  const irCategoria = (id: string | null) => { setCat(id); setBuscar(''); setMenuCats(false); window.scrollTo({ top: 0 }); };
  // los productos de cada categoría para los carruseles de la portada (lo que hay primero)
  const deCategoria = (id: string) => (t.productos.filter((p) => p.categoria_id === id)
    .sort((a, b) => Number(b.hay) - Number(a.hay) || a.nombre.localeCompare(b.nombre)));
  const tarjeta = (p: ProductoWeb, enFila = false) => (
    <Tarjeta key={p.id} p={p} foto={fotos.de(p)} cant={pedido[p.id] ?? 0} enFila={enFila} alVer={() => setFicha(p.id)}
      alCambiar={(c) => setPedido((x) => cambiar(x, p.id, p.unidad, c))} />
  );
  return (
    <div className="min-h-full pb-24 sm:pb-0">
      {t.mensaje && <p className="bg-fondo px-4 py-1.5 text-center text-[13px] font-semibold text-azul-profundo">{t.mensaje}</p>}
      {/* encabezado de dos pisos (como Farmatodo): logo, buscador, sesión y carrito; abajo la barra azul con el menú */}
      <header className="sticky top-0 z-20 bg-white shadow-[0_1px_0_#E3E7EC]">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-5 gap-y-2 px-4 py-2.5 sm:flex-nowrap">
          <button className="flex min-w-0 flex-1 items-center gap-2.5 text-left sm:flex-none" onClick={() => irCategoria(null)}>
            {t.logo ? <img src={t.logo} alt="" className="h-10 w-auto max-w-[120px] shrink-0 rounded-m object-contain sm:h-11 sm:max-w-[180px]" /> : <Cubo tam={34} />}
            <h1 className="truncate font-titulo text-[17px] font-bold text-azul-profundo">{t.nombre}</h1>
          </button>
          <div className="flex shrink-0 items-center gap-0.5 sm:order-last sm:ml-auto sm:gap-3">
            <BotonSesion cliente={cliente} alEntrar={() => setVerSesion(true)} alMisPedidos={() => setVerHistorial(true)} alSalir={() => void salir()} />
            <BotonPedido n={n} suma={suma} className="" alAbrir={() => setViendo(true)} />
          </div>
          <form className="order-last flex w-full sm:order-none sm:mx-auto sm:max-w-xl sm:flex-1" role="search"
            onSubmit={(e) => { e.preventDefault(); (document.activeElement as HTMLElement | null)?.blur(); }}>
            <input value={buscar} onChange={(e) => { setBuscar(e.target.value); setCat(null); }} placeholder="Busque aquí su producto" aria-label="Buscar un producto"
              type="search" className="h-11 min-w-0 flex-1 rounded-l-m border border-r-0 border-borde bg-fondo px-4 text-[16px] outline-none focus:bg-white focus:outline-2 focus:outline-azul" />
            <button type="submit" aria-label="Buscar" className="grid h-11 w-12 shrink-0 place-items-center rounded-r-m bg-azul-profundo text-white"><IcoLupa /></button>
          </form>
        </div>
        <nav className="bg-azul-profundo text-white" aria-label="Menú de la tienda">
          <div className="relative mx-auto flex max-w-6xl items-center gap-1 overflow-x-auto px-2 [scrollbar-width:none] sm:overflow-visible">
            {t.categorias.length > 0 && (
              <button onClick={() => setMenuCats((v) => !v)} aria-expanded={menuCats}
                className="flex min-h-11 shrink-0 items-center gap-2 px-3 font-titulo text-[14px] font-semibold">
                <IcoMenu /> Categorías <span className={`transition-transform ${menuCats ? 'rotate-180' : ''}`}><IcoAbajo /></span></button>
            )}
            <button onClick={() => irCategoria(null)} className={`min-h-11 shrink-0 px-3 text-[14px] ${enPortada ? 'font-semibold underline underline-offset-[6px]' : 'text-white/85'}`}>Inicio</button>
            {historial.length > 0 && <button onClick={() => setVerHistorial(true)} className="min-h-11 shrink-0 px-3 text-[14px] text-white/85">Volver a comprar</button>}
            {t.whatsapp && (
              <a href={enlaceWhatsapp(t.whatsapp, `Hola, ${t.nombre}. Tengo una pregunta:`)} target="_blank" rel="noreferrer"
                className="ml-auto flex min-h-11 shrink-0 items-center gap-2 px-3 text-[14px] text-white/85"><IcoWhatsapp tam={18} /> Escríbanos</a>
            )}
          </div>
        </nav>
        <div className="relative mx-auto max-w-6xl">
            {menuCats && (
              <div className="absolute inset-x-0 top-0 z-30 max-h-[70vh] overflow-y-auto bg-white text-texto shadow-[0_8px_24px_rgba(0,0,0,.18)] sm:right-auto sm:left-2 sm:w-[300px] sm:rounded-b-m"
                role="menu" aria-label="Categorías">
                {[{ id: null as string | null, nombre: 'Todos los productos', foto: null as string | null, n: t.productos.length },
                  ...t.categorias.map((c) => ({ id: c.id as string | null, nombre: c.nombre, foto: c.foto, n: porCategoria.get(c.id) ?? 0 }))].map((c) => (
                  <button key={c.id ?? 'todos'} role="menuitem" onClick={() => irCategoria(c.id)}
                    className={`flex min-h-12 w-full items-center gap-3 border-b border-linea px-4 text-left text-[14px] hover:bg-fondo ${cat === c.id ? 'font-semibold text-azul' : ''}`}>
                    {c.foto ? <img src={c.foto} alt="" className="h-8 w-8 rounded-full object-cover" /> : <span className="grid h-8 w-8 place-items-center text-azul"><IcoMenu /></span>}
                    <span className="flex-1 truncate">{c.nombre}</span><span className="text-[12.5px] text-suave">{c.n}</span>
                  </button>
                ))}
              </div>
            )}
        </div>
      </header>
      {menuCats && <div className="fixed inset-0 z-10" onClick={() => setMenuCats(false)} aria-hidden />}

      {!ficha && !viendo && (
      <section id="inicio" className="bg-white" aria-label="Así se pide">
        <ol className="mx-auto grid max-w-6xl gap-x-6 gap-y-3 px-4 py-4 sm:grid-cols-3">
          <Paso n={1} icono={<IcoCarrito tam={26} />} titulo="Arme su pedido" nota="Toque el + en lo que necesita." />
          <Paso n={2} icono={<IcoWhatsapp tam={26} />} titulo="Pídalo con su WhatsApp" nota="Escriba su nombre y su número. Por ahí le avisamos cuando esté listo." />
          <Paso n={3} icono={<IcoTienda tam={26} />} titulo="Recójalo y pague en la tienda"
            nota={[t.direccion, t.ciudad].filter(Boolean).join(' · ') || 'Sin costo de envío.'} />
        </ol>
      </section>
      )}

      {!viendo && !ficha && !buscar.trim() && t.categorias.length > 0 && (
        <section className="mx-auto max-w-6xl px-4 pt-4" aria-label="Categorías">
          <h2 className="font-titulo text-[18px] font-bold text-azul-profundo">Explore por <span className="text-azul">categoría</span></h2>
          <FilaConFlechas etiqueta="Categorías">
            <Circulo nombre="Todos" foto={null} activo={!cat} onClick={() => irCategoria(null)} />
            {t.categorias.filter((c) => (porCategoria.get(c.id) ?? 0) > 0).map((c) =>
              <Circulo key={c.id} nombre={c.nombre} foto={c.foto} activo={cat === c.id} onClick={() => irCategoria(c.id)} />)}
          </FilaConFlechas>
        </section>
      )}
      {viendo ? (
        <MiPedido t={t} pedido={pedido} porId={porId} suma={suma} slug={slug} cuenta={cliente} fotoDe={fotos.de}
          alCambiar={(id, c) => setPedido((x) => cambiar(x, id, porId.get(id)!.unidad, c))}
          alQuitar={(id) => setPedido((x) => { const y = { ...x }; delete y[id]; return y; })}
          alVaciar={() => setPedido({})}
          alCerrar={() => setViendo(false)}
          alPedir={(h) => {
            setHecho(h); setPedido({}); setViendo(false); window.scrollTo(0, 0);
            setHistorial((l) => guardarEnHistorial(l, { id: h.id, numero: h.numero, total: h.total, fecha: new Date().toISOString(), estado: h.estado, lineas: h.lineas ?? {} }));
          }} />
      ) : ficha && porId.get(ficha) ? (
        <Ficha t={t} slug={slug} p={porId.get(ficha)!} foto={fotos.de(porId.get(ficha)!)} cant={pedido[ficha] ?? 0}
          categoria={t.categorias.find((c) => c.id === porId.get(ficha)!.categoria_id)?.nombre ?? null}
          alCambiar={(c) => setPedido((x) => cambiar(x, ficha, porId.get(ficha)!.unidad, c))}
          alCerrar={() => setFicha(null)} alVerPedido={() => { setFicha(null); setViendo(true); }}
          juntos={t.productos.filter((x) => x.id !== ficha && x.hay && x.categoria_id === porId.get(ficha)!.categoria_id).slice(0, 6)}
          tarjetaDe={(x) => tarjeta(x, true)} alAgregarVarios={(ids) => setPedido((x) => ids.reduce((acc, id) => cambiar(acc, id, porId.get(id)!.unidad, 1), x))}
          alInicio={() => { setFicha(null); irCategoria(null); }}
          alCategoria={(id) => { setFicha(null); irCategoria(id); }} />
      ) : enPortada && t.categorias.length > 0 ? (
        // portada: un carrusel por categoría, como Farmatodo
        <main className="mx-auto flex max-w-6xl flex-col gap-4 px-4 pt-5">
          {t.categorias.map((c) => {
            const l = deCategoria(c.id);
            if (!l.length) return null;
            return (
              <section key={c.id} className="rounded-m bg-white px-4 pt-4 pb-3 sm:px-5" aria-label={c.nombre}>
                <div className="flex items-end justify-between gap-3 border-b border-linea">
                  <h2 className="-mb-px border-b-[3px] border-azul pb-2 font-titulo text-[19px] font-semibold">{c.nombre}</h2>
                  <button onClick={() => irCategoria(c.id)} className="mb-2 flex items-center gap-1 text-[14px] font-semibold text-azul">Ver más <IcoFlecha /></button>
                </div>
                <FilaConFlechas etiqueta={`Productos de ${c.nombre}`}>{l.slice(0, 14).map((p) => tarjeta(p, true))}</FilaConFlechas>
              </section>
            );
          })}
        </main>
      ) : (
        <main className="mx-auto max-w-6xl px-4 pt-4">
          <p className="mb-2 text-[13px] text-suave">
            <button onClick={() => irCategoria(null)} className="text-azul hover:underline">Inicio</button>
            {' / '}<span>{buscar.trim() ? 'Búsqueda' : nombreCat ?? 'Todos los productos'}</span>
          </p>
          <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
            <h2 className="font-titulo text-[20px] font-semibold">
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
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5" aria-label="Productos">
            {lista.map((p) => tarjeta(p))}
          </ul>
        </main>
      )}
      <Pie t={t} />

      {verSesion && (
        <Sesion t={t} cliente={cliente} error={errorSesion} alCerrar={() => { setVerSesion(false); setErrorSesion(''); }}
          alEntrar={async () => {
            setErrorSesion('');
            try { await entrarConGoogle(); setCliente(await clienteActual()); setVerSesion(false); } catch (e) { setErrorSesion(e instanceof Error ? e.message : String(e)); }
          }} />
      )}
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
      {n > 0 && !viendo && !verHistorial && (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-linea bg-white px-4 py-3 shadow-[0_-2px_10px_rgba(0,0,0,.08)] sm:hidden">
          <button onClick={() => setViendo(true)}
            className="mx-auto flex min-h-13 w-full max-w-lg items-center justify-between rounded-m bg-naranja px-5 py-3 font-titulo text-[16px] font-semibold text-texto">
            <span>Ver mi pedido ({n})</span><span>{plata(suma)}</span>
          </button>
        </div>
      )}
    </div>
  );
}


function Tarjeta({ p, foto, cant, alCambiar, alVer, enFila = false }: { p: ProductoWeb; foto: string | null; cant: number; alCambiar: (c: 1 | -1) => void; alVer: () => void; enFila?: boolean }) {
  const Caja = enFila ? 'div' : 'li';
  // el − n + se queda abierto mientras lo usa y a los 3 segundos vuelve a ser el círculo con el número
  const [abierto, setAbierto] = useState(false);
  const reloj = useRef<number | undefined>(undefined);
  const tocar = () => { setAbierto(true); window.clearTimeout(reloj.current); reloj.current = window.setTimeout(() => setAbierto(false), 3000); };
  useEffect(() => () => window.clearTimeout(reloj.current), []);
  return (
    <Caja className={`relative flex flex-col bg-white ${enFila ? 'w-[160px] shrink-0 sm:w-[190px]' : 'rounded-m border border-linea p-1 transition-shadow hover:shadow-[0_2px_8px_rgba(0,0,0,.08)]'}`}
      data-foto={p.con_foto ? p.id : undefined}>
      <div className="relative">
        <button onClick={alVer} aria-label={`Ver ${p.nombre}`} className={`grid aspect-square w-full place-items-center p-3 ${p.hay ? '' : 'opacity-40'}`}>
          {foto ? <img src={foto} alt="" className="h-full w-full object-contain" loading="lazy" /> : <Cubo tam={44} gris />}
        </button>
        {!p.hay ? <span className="absolute top-2 left-2 text-[13px] font-semibold text-error">Agotado</span>
          : cant === 0 ? (
            <button onClick={() => { alCambiar(1); tocar(); }} aria-label={`Agregar ${p.nombre}`}
              className="absolute top-1.5 right-1.5 grid h-9 w-9 place-items-center rounded-full bg-azul text-white shadow-[0_2px_6px_rgba(0,0,0,.2)] hover:bg-azul-profundo">
              <IcoMas /></button>
          ) : abierto ? (
            <span className="absolute top-1.5 right-1.5 left-1.5 flex h-9 items-center justify-between rounded-full bg-azul text-white shadow-[0_2px_6px_rgba(0,0,0,.2)]">
              <button onClick={() => { alCambiar(-1); tocar(); }} aria-label={`Uno menos de ${p.nombre}`} className="grid h-9 w-10 place-items-center text-[20px] font-bold">−</button>
              <b className="text-[14px]">{verCantidad(cant, p.unidad)}</b>
              <button onClick={() => { alCambiar(1); tocar(); }} aria-label={`Uno más de ${p.nombre}`} className="grid h-9 w-10 place-items-center text-[20px] font-bold">+</button>
            </span>
          ) : (
            <button onClick={tocar} aria-label={`Cambiar cuánto de ${p.nombre}: lleva ${verCantidad(cant, p.unidad)}`}
              className="absolute top-1.5 right-1.5 grid h-9 min-w-9 place-items-center rounded-full bg-azul px-1.5 text-[14px] font-bold text-white shadow-[0_2px_6px_rgba(0,0,0,.2)] hover:bg-azul-profundo">
              {verCantidad(cant, p.unidad).replace(/ (lb|kg)$/, '')}</button>
          )}
      </div>
      <div className="flex flex-1 flex-col px-2 pt-1 pb-2">
        <button onClick={alVer} className="line-clamp-2 min-h-10 text-left text-[14px] leading-tight hover:text-azul hover:underline">{p.nombre}</button>
        <p className="mt-1 font-titulo text-[19px] font-bold text-azul-profundo">{plata(p.precio)}</p>
        <p className="text-[12.5px] text-suave">{UNI[p.unidad] ? `Precio por ${UNI[p.unidad] === 'lb' ? 'libra' : 'kilo'}` : 'Precio por unidad'}</p>
      </div>
    </Caja>
  );
}

/** «Inicia sesión» (o el nombre del cliente) en el encabezado. */
function BotonSesion({ cliente, alEntrar, alMisPedidos, alSalir }: { cliente: ClienteWeb | null; alEntrar: () => void; alMisPedidos: () => void; alSalir: () => void }) {
  const [abierto, setAbierto] = useState(false);
  if (!cliente) {
    return (
      <button onClick={alEntrar} className="flex min-h-11 items-center gap-1.5 rounded-m px-2 text-[14px] font-semibold text-azul-profundo" aria-label="Inicia sesión">
        <IcoPersona /><span className="hidden md:inline">Inicia sesión</span></button>
    );
  }
  return (
    <div className="relative">
      <button onClick={() => setAbierto((v) => !v)} aria-expanded={abierto} aria-label={`Mi cuenta: ${cliente.nombre}`} className="flex min-h-11 items-center gap-1.5 rounded-m px-2 text-[14px] font-semibold text-azul-profundo">
        <IcoPersona /><span className="hidden max-w-32 truncate md:inline">Hola, {cliente.nombre.split(' ')[0]}</span></button>
      {abierto && (
        <div className="absolute top-full right-0 z-30 w-56 overflow-hidden rounded-m border border-linea bg-white shadow-[0_8px_24px_rgba(0,0,0,.15)]" role="menu">
          <p className="border-b border-linea px-4 py-2.5 text-[13px] text-suave">{cliente.correo}</p>
          <button role="menuitem" onClick={() => { setAbierto(false); alMisPedidos(); }} className="flex min-h-11 w-full items-center gap-2 px-4 text-left text-[14px] hover:bg-fondo"><IcoLista tam={20} /> Mis pedidos</button>
          <button role="menuitem" onClick={() => { setAbierto(false); alSalir(); }} className="flex min-h-11 w-full items-center px-4 text-left text-[14px] text-error hover:bg-fondo">Cerrar sesión</button>
        </div>
      )}
    </div>
  );
}

/** Entrar con Google: opcional, para tener los pedidos en cualquier teléfono y no escribir el nombre cada vez. */
function Sesion({ t, cliente, error, alCerrar, alEntrar }: { t: TiendaWeb; cliente: ClienteWeb | null; error: string; alCerrar: () => void; alEntrar: () => Promise<void> }) {
  const [yendo, setYendo] = useState(false);
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') alCerrar(); };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [alCerrar]);
  return (
    <div className="fixed inset-0 z-40 grid bg-[rgba(15,23,42,.55)] sm:place-items-center sm:p-5" onClick={alCerrar}>
      <section role="dialog" aria-modal="true" aria-label="Inicia sesión" onClick={(e) => e.stopPropagation()}
        className="relative flex min-h-full w-full flex-col overflow-y-auto bg-white sm:min-h-[540px] sm:max-w-[860px] sm:flex-row sm:overflow-hidden sm:rounded-m sm:shadow-[0_24px_60px_rgba(0,0,0,.35)]">
        <button onClick={alCerrar} aria-label="Cerrar"
          className="absolute top-3 right-3 z-[2] grid h-10 w-10 place-items-center rounded-m text-white hover:bg-white/15 sm:text-suave sm:hover:bg-fondo sm:hover:text-texto"><IcoCerrar /></button>

        {/* la marca de la tienda */}
        <aside className="relative flex shrink-0 flex-col overflow-hidden bg-azul px-6 pt-6 text-white sm:w-[340px] sm:px-8 sm:pt-8">
          <span aria-hidden className="pointer-events-none absolute top-8 right-7 h-[60px] w-[110px] bg-[radial-gradient(rgba(255,255,255,.18)_1.5px,transparent_1.5px)] bg-[length:16px_16px]" />
          <p className="flex min-h-[30px] items-center gap-2.5 font-titulo text-[18px] font-bold">
            {t.logo ? <img src={t.logo} alt="" className="h-[30px] max-w-[150px] rounded-[5px] bg-white object-contain px-1 py-0.5" />
              : <span aria-hidden className="grid h-[30px] w-[30px] place-items-center rounded-[5px] bg-white text-[16px] font-extrabold text-azul">{t.nombre.trim()[0]?.toUpperCase()}</span>}
            {t.nombre}
          </p>
          <h2 className="mt-4 mb-1.5 max-w-[280px] font-titulo text-[18px] leading-snug font-bold sm:mt-6 sm:mb-2 sm:text-[20px]">Pida sin filas y recójalo en la tienda.</h2>
          <p className="max-w-[280px] text-[14px] leading-relaxed text-[#DCE6F2]">Sus pedidos quedan guardados, así que la próxima vez solo tiene que elegir y confirmar.</p>
          <img src={vendedor} alt="" className="mt-auto block h-[170px] w-auto self-center pt-3 sm:-mr-2 sm:h-[330px] sm:self-end" />
        </aside>

        <div className="flex min-w-0 flex-1 flex-col justify-start px-6 pt-6 pb-8 sm:justify-center sm:px-9 sm:pt-10 sm:pb-5">
          <h3 className="font-titulo text-[24px] leading-tight font-bold">{cliente ? `Hola, ${cliente.nombre.split(' ')[0]}` : 'Inicie sesión'}</h3>
          <p className="mt-1.5 text-[14px] leading-relaxed text-suave">En {t.nombre} sus pedidos quedan guardados en su cuenta, en cualquier teléfono, y no tiene que escribir su nombre cada vez. Sin cuenta también puede pedir.</p>
          {!cliente && (
            <button onClick={() => { setYendo(true); void alEntrar().finally(() => setYendo(false)); }} disabled={yendo}
              className="mt-5 flex h-11 w-full items-center justify-center gap-2.5 rounded-m border border-borde bg-white font-titulo text-[15px] font-semibold text-texto hover:border-[#9AA7B6] hover:bg-fondo disabled:opacity-60">
              <LogoGoogle /> {yendo ? 'Abriendo Google…' : 'Continuar con Google'}</button>
          )}
          {error && <p role="alert" className="mt-3 text-[14px] font-semibold text-error">{error}</p>}
          <p className="my-4 flex items-center gap-3 text-[12.5px] text-suave before:h-px before:flex-1 before:bg-borde after:h-px after:flex-1 after:bg-borde">o</p>
          <button onClick={alCerrar} className="min-h-10 w-full rounded-m font-titulo text-[14.5px] font-semibold text-azul hover:underline">
            {cliente ? 'Seguir comprando' : 'Seguir sin cuenta'}</button>
          <p className="mt-2 text-center text-[12.5px] leading-relaxed text-suave">Solo usamos su nombre y su correo para sus pedidos en esta tienda.</p>
        </div>
      </section>
    </div>
  );
}

const LogoGoogle = () => (
  <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden>
    <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
    <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
    <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
    <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
  </svg>
);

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

/** Categoría en círculo (como Farmatodo), más pequeña: foto redonda y el nombre debajo. */
function Circulo({ nombre, foto, activo, onClick }: { nombre: string; foto: string | null; activo: boolean; onClick: () => void }) {
  return (
    <button onClick={onClick} aria-pressed={activo} className="flex w-[78px] shrink-0 flex-col items-center gap-1.5 text-center sm:w-[92px]">
      <span className={`grid h-[64px] w-[64px] place-items-center overflow-hidden rounded-full border-2 bg-white sm:h-[76px] sm:w-[76px] ${activo ? 'border-azul' : 'border-linea'}`}>
        {foto ? <img src={foto} alt="" className="h-full w-full object-cover" loading="lazy" />
          : <svg width="26" height="26" viewBox="0 0 22 22" fill="#005198" aria-hidden><rect x="2" y="2" width="8" height="8" rx="1.5" /><rect x="12" y="2" width="8" height="8" rx="1.5" /><rect x="2" y="12" width="8" height="8" rx="1.5" /><rect x="12" y="12" width="8" height="8" rx="1.5" /></svg>}
      </span>
      <span className={`line-clamp-2 text-[13px] leading-tight ${activo ? 'font-semibold text-azul' : ''}`}>{nombre}</span>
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
  const flecha = 'absolute top-[38%] z-[1] hidden h-10 w-10 -translate-y-1/2 place-items-center rounded-full border border-linea bg-white text-azul shadow-[0_2px_8px_rgba(0,0,0,.15)] sm:grid';
  return (
    <div className="relative mt-3">
      <div ref={fila} onScroll={medir} role="group" aria-label={etiqueta}
        className="-mx-1 flex gap-3 overflow-x-auto scroll-smooth px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">{children}</div>
      {lados.izq && <button className={`${flecha} -left-3`} onClick={() => correr(-1)} aria-label="Ver anteriores"><IcoFlecha izq /></button>}
      {lados.der && <button className={`${flecha} -right-3`} onClick={() => correr(1)} aria-label="Ver más"><IcoFlecha /></button>}
    </div>
  );
}

const linea = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
const IcoMenu = () => <svg width="20" height="20" viewBox="0 0 24 24" {...linea} aria-hidden><path d="M4 6h16M4 12h16M4 18h16" /></svg>;
const IcoAbajo = () => <svg width="16" height="16" viewBox="0 0 24 24" {...linea} aria-hidden><path d="m6 9 6 6 6-6" /></svg>;
const IcoPersona = () => <svg width="24" height="24" viewBox="0 0 24 24" {...linea} aria-hidden><circle cx="12" cy="8" r="4" /><path d="M4.5 20a7.5 7.5 0 0 1 15 0" /></svg>;
const IcoLupa = () => <svg width="20" height="20" viewBox="0 0 24 24" {...linea} aria-hidden><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>;
const IcoMas = () => <svg width="18" height="18" viewBox="0 0 24 24" {...linea} aria-hidden><path d="M12 5v14M5 12h14" /></svg>;
const IcoCerrar = () => <svg width="22" height="22" viewBox="0 0 24 24" {...linea} aria-hidden><path d="M6 6l12 12M18 6 6 18" /></svg>;
const IcoCompartir = () => <svg width="20" height="20" viewBox="0 0 24 24" {...linea} aria-hidden><circle cx="18" cy="5.5" r="2.5" /><circle cx="6" cy="12" r="2.5" /><circle cx="18" cy="18.5" r="2.5" /><path d="m8.2 10.8 7.6-4.1M8.2 13.2l7.6 4.1" /></svg>;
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

function MiPedido({ t, pedido, porId, suma, slug, cuenta, fotoDe, alCambiar, alQuitar, alVaciar, alCerrar, alPedir }: {
  t: TiendaWeb; pedido: Pedido; porId: Map<string, ProductoWeb>; suma: number; slug: string; cuenta: ClienteWeb | null;
  fotoDe: (p: ProductoWeb) => string | null;
  alCambiar: (id: string, c: 1 | -1) => void; alQuitar: (id: string) => void; alVaciar: () => void; alCerrar: () => void; alPedir: (h: Hecho) => void;
}) {
  const [cliente, setCliente] = useState(() => { const c = leer('cliente', { nombre: '', celular: '' }); return { ...c, nombre: c.nombre || cuenta?.nombre || '' }; });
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

  const dondeRecoge = [t.direccion, t.ciudad].filter(Boolean).join(' · ');
  return (
    <main className="mx-auto max-w-6xl px-4 pt-4" aria-label="Mi pedido">
      <p className="mb-4 text-[13px] text-suave">
        <button onClick={alCerrar} className="text-azul hover:underline">Inicio</button>{' / '}<span className="text-texto">Mi pedido</span>
      </p>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
        <section className="min-w-0 self-start rounded-m bg-white" aria-label="Productos del pedido">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-linea px-5 py-4">
            <h2 className="font-titulo text-[22px] font-semibold">Mi pedido <span className="font-texto text-[15px] font-normal text-suave">({lineas.length} producto{lineas.length === 1 ? '' : 's'})</span></h2>
            {lineas.length > 0 && <button onClick={alVaciar} className="min-h-10 text-[14px] text-suave underline hover:text-error">Vaciar pedido</button>}
          </div>
          <div className="flex items-center gap-3 border-b border-linea px-5 py-3">
            <span className="text-azul"><IcoTienda tam={30} /></span>
            <p className="text-[14px]"><b className="font-titulo text-[15px]">Para recoger en la tienda</b><br /><span className="text-suave">{dondeRecoge || 'Se paga allá, sin costo de envío'}</span></p>
          </div>
          {lineas.length === 0 && (
            <div className="flex flex-col items-center gap-3 px-5 py-12 text-center">
              <p className="text-suave">Su pedido está vacío.</p>
              <button onClick={alCerrar} className="min-h-11 rounded-m bg-azul px-5 font-titulo font-semibold text-white">Ver productos</button>
            </div>
          )}
          <ul className="divide-y divide-linea">
            {lineas.map(([id, c]) => {
              const p = porId.get(id)!;
              const foto = fotoDe(p);
              return (
                <li key={id} className="relative grid grid-cols-[64px_1fr] items-center gap-x-3 gap-y-2 px-5 py-4 pr-10 sm:grid-cols-[84px_1fr_auto_110px] sm:gap-x-5" data-foto={p.con_foto ? p.id : undefined}>
                  <span className="row-span-2 grid aspect-square place-items-center sm:row-span-1">{foto ? <img src={foto} alt="" className="h-full w-full object-contain" /> : <Cubo tam={36} gris />}</span>
                  <span className="min-w-0"><span className="block text-[15px] leading-snug">{p.nombre}</span>
                    <span className="text-[13px] text-suave">{plata(p.precio)} {UNI[p.unidad] ? `la ${UNI[p.unidad] === 'lb' ? 'libra' : 'kilo'}` : 'c/u'}</span></span>
                  <span className="col-start-2 flex items-center justify-between gap-3 sm:col-start-auto sm:justify-start">
                    <span className="flex items-center gap-2">
                      <button onClick={() => alCambiar(id, -1)} aria-label={`Uno menos de ${p.nombre}`} className="grid h-9 w-9 place-items-center rounded-full bg-azul text-[20px] font-bold text-white">−</button>
                      <b className="grid h-9 min-w-12 place-items-center rounded-m border border-linea px-1 text-[15px]">{verCantidad(c, p.unidad)}</b>
                      <button onClick={() => alCambiar(id, 1)} aria-label={`Uno más de ${p.nombre}`} className="grid h-9 w-9 place-items-center rounded-full bg-azul text-[20px] font-bold text-white">+</button>
                    </span>
                    <span className="font-titulo text-[17px] font-bold text-azul-profundo sm:hidden">{plata(c * p.precio)}</span>
                  </span>
                  <span className="hidden text-right font-titulo text-[19px] font-bold text-azul-profundo sm:block">{plata(c * p.precio)}</span>
                  <button onClick={() => alQuitar(id)} aria-label={`Quitar ${p.nombre} del pedido`} className="absolute top-2 right-2 grid h-9 w-9 place-items-center text-suave hover:text-error"><IcoCerrar /></button>
                </li>
              );
            })}
          </ul>
        </section>

        <aside className="flex flex-col gap-3 self-start rounded-m bg-white p-5 lg:sticky lg:top-36" aria-label="Resumen del pedido">
          <h2 className="text-center font-titulo text-[21px] font-semibold">Resumen del pedido</h2>
          <dl className="text-[15px]">
            <div className="flex justify-between border-b border-linea py-3"><dt>Costo de productos</dt><dd>{plata(suma)}</dd></div>
            <div className="flex justify-between border-b border-linea py-3"><dt>Recoger en la tienda</dt><dd className="font-semibold text-exito">Sin costo</dd></div>
            <div className="flex justify-between py-3 font-titulo text-[21px] font-bold"><dt>Total</dt><dd data-prueba="total-web">{plata(suma)}</dd></div>
          </dl>
          <Campo etiqueta="Su nombre" value={cliente.nombre} onChange={(v) => { setError(''); setCliente({ ...cliente, nombre: v }); }} autoComplete="name" />
          <Campo etiqueta="Su celular (WhatsApp)" value={cliente.celular} onChange={(v) => { setError(''); setCliente({ ...cliente, celular: v }); }} autoComplete="tel" inputMode="tel" />
          <Campo etiqueta="Nota para la tienda (opcional)" value={nota} onChange={(v) => setNota(v.slice(0, 200))} placeholder="Ej. paso a las 5" />
          {error && <p role="alert" className="rounded-m bg-[#F8E1E1] px-3 py-2 text-[14px] text-error">{error}</p>}
          <button onClick={() => void enviar()} disabled={enviando || lineas.length === 0}
            className="min-h-13 rounded-m bg-naranja px-5 py-3 font-titulo text-[16px] font-semibold text-texto disabled:opacity-50">
            {enviando ? 'Enviando…' : `Pedir para recoger · ${plata(suma)}`}</button>
          <p className="text-[13px] text-suave">Se paga en la tienda. El precio puede cambiar si cambia en la tienda.</p>
          <button onClick={alCerrar} className="min-h-11 rounded-m border border-azul font-titulo text-[15px] font-semibold text-azul">Seguir comprando</button>
        </aside>
      </div>
    </main>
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
      <div className={`mx-auto grid max-w-6xl gap-8 px-4 py-9 sm:grid-cols-2 ${alCategoria && t.categorias.length ? 'lg:grid-cols-3' : 'lg:grid-cols-2'}`}>
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-2.5">
            {t.logo ? <img src={t.logo} alt="" className="h-11 w-auto max-w-[180px] rounded-m bg-white object-contain p-0.5" /> : <Cubo tam={36} blanco />}
            <p className="font-titulo text-[18px] font-bold">{t.nombre}</p>
          </div>
          {(t.direccion || t.ciudad) && <p className="text-[14px] text-white/80">{[t.direccion, t.ciudad].filter(Boolean).join(' · ')}</p>}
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
          <p className="mb-2 font-titulo text-[15px] font-semibold tracking-[.04em] uppercase">¿Preguntas?</p>
          {t.whatsapp
            ? <a href={enlaceWhatsapp(t.whatsapp, `Hola, ${t.nombre}. Tengo una pregunta:`)} target="_blank" rel="noreferrer"
                className="inline-flex min-h-11 items-center gap-2 rounded-m border-2 border-white px-4 font-titulo text-[14px] font-semibold"><IcoWhatsapp tam={22} /> Escríbanos por WhatsApp</a>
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


/** La página de un producto (como Farmatodo): ruta, foto grande, caja de compra y «Cómpralos juntos». */
function Ficha({ t, slug, p, foto, cant, categoria, alCambiar, alCerrar, alVerPedido, juntos, alAgregarVarios, tarjetaDe, alInicio, alCategoria }: {
  t: TiendaWeb; slug: string; p: ProductoWeb; foto: string | null; cant: number; categoria: string | null;
  alCambiar: (c: 1 | -1) => void; alCerrar: () => void; alVerPedido: () => void;
  juntos: ProductoWeb[]; alAgregarVarios: (ids: string[]) => void; tarjetaDe: (p: ProductoWeb) => ReactNode;
  alInicio: () => void; alCategoria: (id: string) => void;
}) {
  const [copiado, setCopiado] = useState(false);
  const [agregados, setAgregados] = useState(false);
  const [detalle, setDetalle] = useState<FichaWeb | null>(null);
  const [vista, setVista] = useState(0);
  const [todaLaFicha, setTodaLaFicha] = useState(false);
  const enlace = `${location.origin}${location.pathname}?p=${p.id}`;
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') alCerrar(); };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [alCerrar]);
  useEffect(() => {
    setAgregados(false); setVista(0); setTodaLaFicha(false); setDetalle(null);
    let vivo = true;
    void traerFicha(slug, p.id).then((f) => { if (vivo) setDetalle(f); }).catch(() => {});
    return () => { vivo = false; };
  }, [slug, p.id]);
  async function compartir() {
    const texto = `${p.nombre} a ${plata(p.precio)}${UNI[p.unidad] ? ` la ${UNI[p.unidad] === 'lb' ? 'libra' : 'kilo'}` : ''} en ${t.nombre}`;
    try {
      if (navigator.share) return await navigator.share({ title: p.nombre, text: texto, url: enlace });
      await navigator.clipboard.writeText(`${texto}: ${enlace}`);
      setCopiado(true);
    } catch { /* lo canceló */ }
  }
  const unidad = UNI[p.unidad] ? (UNI[p.unidad] === 'lb' ? 'libra' : 'kilo') : 'unidad';
  const grupo = [p, ...juntos];
  const totalJuntos = grupo.reduce((s, x) => s + x.precio, 0);
  const fotos = [foto, ...(detalle?.fotos ?? [])].filter((x): x is string => !!x);
  const grande = fotos[Math.min(vista, fotos.length - 1)] ?? null;
  // la ficha técnica: lo que se sabe del producto y lo que escribió la tienda
  const filas: [string, string][] = [
    ...(detalle?.marca ? [['Marca', detalle.marca] as [string, string]] : []),
    ['Se vende por', unidad[0].toUpperCase() + unidad.slice(1)],
    ...(categoria ? [['Categoría', categoria] as [string, string]] : []),
    ...(detalle?.caracteristicas ?? []).map((c) => [c.nombre, c.valor] as [string, string]),
  ];
  const visibles = todaLaFicha ? filas : filas.slice(0, 4);
  const hayCaracteristicas = !!(detalle?.descripcion || detalle?.caracteristicas.length);

  return (
    <div className="bg-white">
      <main className="mx-auto max-w-6xl px-4 pt-4 pb-10" aria-label={p.nombre}>
        <p className="mb-5 text-[14px] text-suave">
          <button onClick={alInicio} className="text-azul hover:underline">Inicio</button>
          {categoria && p.categoria_id && <> / <button onClick={() => alCategoria(p.categoria_id!)} className="text-azul hover:underline">{categoria}</button></>}
          {' / '}<span className="text-texto">{p.nombre}</span>
        </p>
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_340px]">
          <div className="grid min-w-0 gap-8 md:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
            {/* fotos: las pequeñas al lado (abajo en el celular) y la grande */}
            <div className="flex min-w-0 flex-col-reverse gap-3 md:flex-row" data-foto={p.con_foto ? p.id : undefined}>
              {fotos.length > 1 && (
                <div className="flex gap-2 md:flex-col" role="group" aria-label="Fotos del producto">
                  {fotos.map((f, i) => (
                    <button key={i} onClick={() => setVista(i)} aria-label={`Foto ${i + 1} de ${fotos.length}`} aria-pressed={i === vista}
                      className={`grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-m border-2 bg-white p-1 ${i === vista ? 'border-azul' : 'border-linea hover:border-borde'}`}>
                      <img src={f} alt="" className="h-full w-full object-contain" /></button>
                  ))}
                </div>
              )}
              <div className="grid aspect-square min-w-0 flex-1 place-items-center">
                {grande ? <img src={grande} alt={p.nombre} className={`h-full w-full object-contain ${p.hay ? '' : 'opacity-50'}`} /> : <Cubo tam={90} gris />}
              </div>
            </div>

            <div className="flex min-w-0 flex-col gap-3">
              {detalle?.marca
                ? <p className="text-[15px] tracking-[.04em] text-suave uppercase underline underline-offset-4">{detalle.marca}</p>
                : categoria && p.categoria_id && <button onClick={() => alCategoria(p.categoria_id!)} className="self-start text-[14px] font-semibold tracking-[.04em] text-azul uppercase hover:underline">{categoria}</button>}
              <h2 className="font-titulo text-[25px] leading-tight font-bold">{p.nombre}</h2>
              {detalle?.descripcion && (
                <p className="text-[15px] leading-relaxed text-suave">
                  {detalle.descripcion.length > 160 ? <>{detalle.descripcion.slice(0, 160).trimEnd()}… <a href="#caracteristicas" className="text-azul underline">Ver más</a></> : detalle.descripcion}
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                <button onClick={() => void compartir()} className="flex min-h-10 items-center gap-2 rounded-m border border-azul px-3 text-[14px] font-semibold text-azul hover:bg-[#E8F1FA]">
                  {copiado ? 'Enlace copiado' : 'Compartir'} <IcoCompartir /></button>
                {t.whatsapp && (
                  <a href={enlaceWhatsapp(t.whatsapp, `Hola, ${t.nombre}. Una pregunta sobre ${p.nombre} (${plata(p.precio)}): `)} target="_blank" rel="noreferrer"
                    className="flex min-h-10 items-center gap-2 rounded-m border border-azul px-3 text-[14px] font-semibold text-azul hover:bg-[#E8F1FA]">Preguntar <IcoWhatsapp tam={18} /></a>
                )}
              </div>
              <div className="mt-2 rounded-m border border-linea p-3">
                <p className="mb-2 inline-block border-b-2 border-azul pb-1 font-titulo text-[16px] font-semibold">Ficha técnica:</p>
                <dl className="text-[14px]">
                  {visibles.map(([k, v], i) => (
                    <div key={k + i} className={`flex justify-between gap-4 px-2 py-2.5 ${i % 2 === 0 ? 'bg-fondo' : ''}`}><dt>{k}:</dt><dd className="text-right">{v}</dd></div>
                  ))}
                  <div className={`flex justify-between gap-4 px-2 py-2.5 ${visibles.length % 2 === 0 ? 'bg-fondo' : ''}`}><dt>Disponible:</dt>
                    <dd className={`font-semibold ${p.hay ? 'text-exito' : 'text-error'}`}>{p.hay ? 'Sí, en la tienda' : 'Agotado por ahora'}</dd></div>
                </dl>
                {filas.length > 4 && (
                  <button onClick={() => setTodaLaFicha((v) => !v)} aria-expanded={todaLaFicha}
                    className="mx-auto mt-1 flex min-h-10 items-center gap-1 text-[14px] text-azul">
                    {todaLaFicha ? 'Ver menos' : 'Ver más'} <span className={todaLaFicha ? 'rotate-180' : ''}><IcoAbajo /></span></button>
                )}
              </div>
            </div>
          </div>

          {/* caja de compra: se queda a la vista mientras baja (como Farmatodo) */}
          <aside className="flex flex-col gap-3 lg:sticky lg:top-36 lg:self-start" aria-label="Comprar">
            <div className="flex flex-col gap-3 rounded-m border border-linea bg-white p-5">
              <p className="font-titulo text-[30px] leading-none font-bold text-azul-profundo">{plata(p.precio)}</p>
              <p className="-mt-1 text-[14px] text-suave">Precio por {unidad}{UNI[p.unidad] && p.hay ? ` · se pide de media en media ${unidad}` : ''}</p>
              {!p.hay ? <p className="text-[16px] font-semibold text-error">Agotado por ahora</p>
                : cant === 0 ? (
                  <button onClick={() => alCambiar(1)} className="flex min-h-14 items-center justify-center rounded-m bg-azul font-titulo text-[17px] font-semibold text-white hover:bg-azul-profundo">
                    Agregar producto</button>
                ) : (
                  <>
                    <span className="flex min-h-14 items-center justify-between rounded-m bg-azul text-white">
                      <button onClick={() => alCambiar(-1)} aria-label={`Uno menos de ${p.nombre}`} className="grid h-14 w-16 place-items-center text-[28px] font-bold">−</button>
                      <b className="font-titulo text-[20px]">{verCantidad(cant, p.unidad)}</b>
                      <button onClick={() => alCambiar(1)} aria-label={`Uno más de ${p.nombre}`} className="grid h-14 w-16 place-items-center text-[28px] font-bold">+</button>
                    </span>
                    <button onClick={alVerPedido} className="min-h-10 font-titulo text-[15px] font-semibold text-azul">Ver mi pedido · {plata(cant * p.precio)}</button>
                  </>
                )}
              <p className="flex items-center gap-2 pt-1 text-[15px]"><span className="text-azul"><IcoTienda tam={22} /></span> Recoge en la tienda, <b className="font-semibold">sin costo</b></p>
              <p className="flex items-center gap-2 text-[15px]"><span className="text-azul"><IcoTienda tam={22} /></span> {p.hay ? 'Disponible en tienda' : 'Por ahora no hay en la tienda'}</p>
              <p className="flex items-center gap-2 text-[15px]"><IcoWhatsapp tam={22} /> Le avisamos por WhatsApp</p>
            </div>
            <button onClick={alCerrar} className="flex min-h-13 w-full items-center justify-between rounded-m border border-linea bg-white px-5 text-[15px] text-azul hover:bg-fondo">
              Seguir comprando <IcoFlecha /></button>
          </aside>
        </div>

        {hayCaracteristicas && (
          <section id="caracteristicas" className="mt-10 scroll-mt-36 border-t border-linea pt-6" aria-label="Características">
            <h3 className="mb-4 inline-block border-b-[3px] border-azul pb-1.5 font-titulo text-[20px] font-semibold">Características</h3>
            {detalle?.descripcion && <p className="max-w-3xl text-[15px] leading-relaxed whitespace-pre-line">{detalle.descripcion}</p>}
            {!!detalle?.caracteristicas.length && (
              <dl className="mt-4 grid max-w-3xl overflow-hidden rounded-m border border-linea text-[14px]">
                {detalle.caracteristicas.map((c, i) => (
                  <div key={i} className={`grid grid-cols-[minmax(120px,40%)_1fr] gap-4 px-4 py-2.5 ${i % 2 === 0 ? 'bg-fondo' : ''}`}>
                    <dt className="font-semibold">{c.nombre}</dt><dd>{c.valor}</dd></div>
                ))}
              </dl>
            )}
          </section>
        )}

        {juntos.length > 0 && (
          <section className="mt-10 border-t border-linea pt-6" aria-label="Cómpralos juntos">
            <h3 className="mb-1 inline-block border-b-[3px] border-azul pb-1.5 font-titulo text-[20px] font-semibold">Cómpralos juntos</h3>
            <div className="flex flex-col gap-4 md:flex-row md:items-center">
              <div className="min-w-0 flex-1"><FilaConFlechas etiqueta="Para comprar juntos">{juntos.map((x) => tarjetaDe(x))}</FilaConFlechas></div>
              <div className="flex shrink-0 flex-col items-center gap-2 md:w-60">
                <p className="text-[15px]">Precio total: <b className="font-titulo text-[20px]">{plata(totalJuntos)}</b></p>
                <button onClick={() => { alAgregarVarios(grupo.map((x) => x.id)); setAgregados(true); }} disabled={!p.hay}
                  className="min-h-12 w-full rounded-m border-2 border-azul px-3 font-titulo text-[15px] font-semibold text-azul hover:bg-[#E8F1FA] disabled:opacity-50">
                  {agregados ? 'Agregados al pedido' : `Agregar ${grupo.length} productos al pedido`}</button>
                <p className="text-center text-[12.5px] text-suave">Este producto y {juntos.length === 1 ? 'el de al lado' : `los ${juntos.length} de al lado`}</p>
              </div>
            </div>
          </section>
        )}
      </main>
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
