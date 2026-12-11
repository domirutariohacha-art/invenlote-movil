// Configuración › Página web: la dueña enciende la página de su tienda, escoge la dirección y oculta productos.
import { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { Boton, Campo, Mensaje, Tarjeta, TituloSeccion } from '../componentes/ui';
import { Pagina } from './Mas';
import { textoError, useApp } from './contexto';
import { DIRECCION_WEB, direccionValida, enlacePagina, sugerirDireccion } from '../nucleo/paginaWeb';
import { guardarPagina, miPagina, ocultarEnWeb, type PaginaWeb as Config } from '../plataforma/paginaWeb';
import { compartirTexto } from '../plataforma/compartir';
import { FotoProducto } from './Productos';
import { IcoAgregarNegocio, IcoWhatsapp } from '../componentes/iconosNuevos';
import { IconoDR } from '../componentes/iconos';
import { escanear, hayEscaner } from '../plataforma/escaner';
import FichaProductoWeb from './FichaWeb';
import { guardarNegocio, leerNegocio, type Negocio } from '../nucleo/negocio';
import { achicarLogo } from '../plataforma/fotos';
import { sincronizarAhora } from './sincronizarAhora';

export default function PaginaWeb() {
  const { tienda, catalogo, avisar, db, usuario } = useApp();
  const [guardada, setGuardada] = useState<Config | null | undefined>(undefined);
  const [activa, setActiva] = useState(true);
  const [slug, setSlug] = useState(() => sugerirDireccion(tienda.tienda));
  const [whatsapp, setWhatsapp] = useState('');
  const [mensaje, setMensaje] = useState('');
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [qr, setQr] = useState('');
  const [buscar, setBuscar] = useState('');
  const [editando, setEditando] = useState<string | null>(null);

  useEffect(() => {
    miPagina().then((p) => {
      setGuardada(p);
      if (p) { setActiva(p.activa); setSlug(p.slug); setWhatsapp(p.whatsapp.replace(/^57(?=\d{10}$)/, '')); setMensaje(p.mensaje); }
    }).catch((e) => { setGuardada(null); setError(textoError(e)); });
  }, []);
  useEffect(() => {
    if (guardada?.activa) void QRCode.toDataURL(enlacePagina(guardada.slug), { margin: 1, width: 240, color: { dark: '#1F2933', light: '#FFFFFF' } }).then(setQr);
  }, [guardada]);

  async function guardar() {
    setError('');
    if (!direccionValida(slug)) return setError('La dirección lleva de 3 a 40 letras sin tildes, números o guiones (ej. tienda-la-florida)');
    setOcupado(true);
    try {
      await guardarPagina({ activa, slug, whatsapp, mensaje });
      const p = await miPagina();
      setGuardada(p);
      avisar(activa ? 'La página quedó publicada' : 'Se guardó (la página está apagada)');
    } catch (e) { setError(textoError(e)); } finally { setOcupado(false); }
  }

  async function mostrar(id: string, si: boolean) {
    if (!guardada) return;
    const antes = guardada;
    setGuardada({ ...guardada, ocultos: si ? guardada.ocultos.filter((x) => x !== id) : [...guardada.ocultos, id] });
    try { await ocultarEnWeb(id, !si); } catch (e) { setGuardada(antes); setError(textoError(e)); }
  }

  // se busca por nombre (sin importar tildes) o por código de barras (lector USB, cámara o escrito)
  const productos = useMemo(() => {
    const porCodigo = buscar.trim() ? catalogo.leerCodigo(buscar)?.producto : undefined;
    if (porCodigo) return [porCodigo];
    const sinTilde = (x: string) => x.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const t = sinTilde(buscar.trim());
    return catalogo.todos().filter((p) => p.activo && (!t || sinTilde(p.nombre).includes(t) || (p.codigo ?? '').startsWith(t)))
      .sort((a, b) => a.nombre.localeCompare(b.nombre));
  }, [catalogo, buscar]);
  const conCamara = hayEscaner() || (import.meta.env.DEV && location.search.includes('demo'));
  async function conLaCamara() {
    try { const c = await escanear(); if (c) setBuscar(c); } catch (e) { setError(textoError(e)); }
  }
  const ocultos = guardada?.ocultos ?? [];
  const enlace = guardada ? enlacePagina(guardada.slug) : '';

  return (
    <Pagina titulo="Página web">
      <Tarjeta className="flex flex-col gap-3">
        <TituloSeccion>La página de su tienda</TituloSeccion>
        <p className="text-[14px] text-suave">Sus clientes ven los productos con foto y precio, arman su pedido y lo recogen en la tienda. El pedido le llega aquí, a la caja. Nunca se ven los costos, las ganancias ni cuánto le queda de cada producto (solo «Agotado»).</p>
        <label className="flex min-h-12 items-center gap-3 text-[15px] font-semibold">
          <input type="checkbox" className="h-5 w-5 accent-azul" checked={activa} onChange={(e) => setActiva(e.target.checked)} />
          Recibir pedidos por la página
        </label>
        <div>
          <span className="mb-1 block text-[13px] font-semibold text-suave">Dirección de la página</span>
          <div className="flex items-stretch overflow-hidden rounded-m border border-borde bg-white focus-within:outline-2 focus-within:outline-azul">
            <span className="hidden items-center bg-fondo px-2 text-[13px] text-suave sm:flex">{DIRECCION_WEB.replace('https://', '')}</span>
            <input value={slug} onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))} aria-label="Dirección de la página"
              className="h-12 min-w-0 flex-1 px-3 text-[16px] outline-none" />
          </div>
        </div>
        <Campo etiqueta="WhatsApp de la tienda" value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} inputMode="tel"
          nota="Los clientes le escriben aquí después de pedir." />
        <Campo etiqueta="Horario o mensaje (opcional)" value={mensaje} onChange={(e) => setMensaje(e.target.value.slice(0, 200))}
          placeholder="Abierto todos los días de 6 a. m. a 9 p. m." />
        {error && <Mensaje tipo="error">{error}</Mensaje>}
        <Boton variante="principal" ancho disabled={ocupado || guardada === undefined} onClick={() => void guardar()}>
          {!guardada && <IcoAgregarNegocio tam={22} />}{guardada ? 'Guardar cambios' : 'Crear la página'}</Boton>
      </Tarjeta>

      {guardada?.activa && (
        <Tarjeta className="flex flex-col items-center gap-3 text-center">
          <TituloSeccion>Compártala con sus clientes</TituloSeccion>
          <a href={enlace} target="_blank" rel="noreferrer" className="font-semibold break-all text-azul underline">{enlace}</a>
          {qr && <img src={qr} alt="Código QR de la página" width={180} height={180} />}
          <p className="text-[13px] text-suave">Imprima el QR y péguelo en la tienda, o mande el enlace por WhatsApp.</p>
          <div className="grid w-full grid-cols-2 gap-2">
            <Boton variante="secundario" onClick={() => void navigator.clipboard?.writeText(enlace).then(() => avisar('Enlace copiado'))}>Copiar enlace</Boton>
            <Boton variante="secundario" onClick={() => void compartirTexto(tienda.tienda, `Haga su pedido en ${tienda.tienda} y recójalo en la tienda: ${enlace}`)}><IcoWhatsapp tam={22} /> Compartir</Boton>
          </div>
        </Tarjeta>
      )}

      {guardada && <MarcaEnLaPagina db={db} usuario={usuario} tiendaNombre={tienda.tienda} avisar={avisar} />}

      {guardada && (
        <Tarjeta className="flex flex-col gap-3">
          <TituloSeccion>Productos en la página</TituloSeccion>
          <p className="text-[14px] text-suave">Se muestran todos los productos activos. Quite la marca a los que no quiera mostrar. Con «Ficha» les pone marca, descripción, características y más fotos. {ocultos.length > 0 && <b>{ocultos.length} oculto{ocultos.length === 1 ? '' : 's'}.</b>}</p>
          <div className="flex gap-2">
            <div className="relative flex-1">
              <span className="pointer-events-none absolute top-3 left-3 text-suave"><IconoDR nombre="lupa" tam={22} /></span>
              <input value={buscar} onChange={(e) => setBuscar(e.target.value)} placeholder="Buscar por nombre o escanear el código"
                aria-label="Buscar producto en la página" onFocus={(e) => e.target.select()}
                className="h-12 w-full rounded-m border border-borde bg-white pr-3 pl-11 text-[16px] outline-none focus:outline-2 focus:outline-azul" />
            </div>
            {conCamara && (
              <button onClick={() => void conLaCamara()} aria-label="Escanear con la cámara"
                className="grid h-12 w-12 place-items-center rounded-m bg-azul text-white"><IconoDR nombre="codigo" tam={24} /></button>
            )}
          </div>
          {buscar.trim() && productos.length === 0 && <p className="text-[14px] text-suave">Ningún producto con «{buscar.trim()}».</p>}
          <ul className="flex flex-col divide-y divide-linea">
            {productos.slice(0, 200).map((p) => {
              const si = !ocultos.includes(p.id);
              return (
                <li key={p.id} className="flex items-center gap-2">
                  <label className="flex min-h-14 flex-1 items-center gap-3 py-1">
                    <input type="checkbox" className="h-5 w-5 accent-azul" checked={si} onChange={(e) => void mostrar(p.id, e.target.checked)}
                      aria-label={`Mostrar ${p.nombre} en la página`} />
                    <FotoProducto foto={p.foto} respaldo={p.fotoCategoria} tam={40} />
                    <span className={`flex-1 text-[14px] ${si ? '' : 'text-suave line-through'}`}>{p.nombre}</span>
                  </label>
                  <button onClick={() => setEditando(p.id)} aria-label={`Ficha de ${p.nombre} en la página`}
                    className="min-h-11 shrink-0 rounded-m border border-azul px-3 text-[14px] font-semibold text-azul">Ficha</button>
                </li>
              );
            })}
          </ul>
          {productos.length > 200 && <p className="text-[13px] text-suave">Busque para ver los demás.</p>}
        </Tarjeta>
      )}
      {editando && (() => {
        const p = catalogo.todos().find((x) => x.id === editando);
        return p ? <FichaProductoWeb producto={p} alCerrar={() => setEditando(null)} alGuardar={(t) => { setEditando(null); avisar(t); }} /> : null;
      })()}
    </Pagina>
  );
}

/** El logo y el nombre que salen arriba en la página (los mismos de los recibos: Configuración › Mi negocio). */
function MarcaEnLaPagina({ db, usuario, tiendaNombre, avisar }: {
  db: Parameters<typeof leerNegocio>[0]; usuario: Parameters<typeof guardarNegocio>[1]; tiendaNombre: string; avisar: (t: string) => void;
}) {
  const [n, setN] = useState<Negocio | null>(null);
  const [antes, setAntes] = useState<Negocio | null>(null);
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const archivo = useRef<HTMLInputElement>(null);
  useEffect(() => { void leerNegocio(db, tiendaNombre).then((x) => { setN(x); setAntes(x); }); }, [db, tiendaNombre]);
  if (!n) return null;
  const cambio = !!antes && (antes.nombre !== n.nombre || antes.logo !== n.logo);

  async function logo(f: File | undefined) {
    if (!f || !n) return;
    setError('');
    try { setN({ ...n, logo: await achicarLogo(f) }); } catch (e) { setError(textoError(e)); }
  }
  async function guardar() {
    if (!n) return;
    setError(''); setOcupado(true);
    try {
      await guardarNegocio(db, usuario, n);
      setAntes(n);
      try { await sincronizarAhora(db, undefined, usuario); avisar('Listo. La página ya muestra su logo y su nombre.'); }
      catch { avisar('Se guardó. La página lo muestra cuando el celular tenga internet y sincronice.'); }
    } catch (e) { setError(textoError(e)); } finally { setOcupado(false); }
  }

  return (
    <Tarjeta className="flex flex-col gap-3">
      <TituloSeccion>Su logo y su nombre</TituloSeccion>
      <p className="text-[14px] text-suave">Salen arriba en la página, en la pestaña del navegador y al guardar la página en el celular. Son los mismos de los recibos.</p>
      {/* así se ve arriba en la página */}
      <div className="overflow-hidden rounded-m border border-linea" aria-label="Así se ve arriba en la página">
        <div className="flex items-center gap-2.5 bg-white px-3 py-2.5">
          {n.logo ? <img src={n.logo} alt="Logo de la tienda" className="h-10 w-auto max-w-[160px] shrink-0 rounded-m object-contain" />
            : <span className="grid h-10 w-10 shrink-0 place-items-center rounded-m bg-fondo text-[11px] text-suave">Sin logo</span>}
          <span className="truncate font-titulo text-[17px] font-bold text-azul-profundo">{n.nombre || 'Nombre del negocio'}</span>
        </div>
        <div className="h-3 bg-azul-profundo" />
      </div>
      <div className="flex gap-2">
        <Boton variante="secundario" onClick={() => archivo.current?.click()}>{n.logo ? 'Cambiar logo' : 'Subir logo'}</Boton>
        {n.logo && <Boton variante="peligro" onClick={() => setN({ ...n, logo: null })}>Quitar logo</Boton>}
      </div>
      <input ref={archivo} type="file" accept="image/*" hidden aria-label="Escoger el logo" onChange={(e) => { void logo(e.target.files?.[0]); e.target.value = ''; }} />
      <Campo etiqueta="Nombre del negocio" value={n.nombre} onChange={(e) => { setError(''); setN({ ...n, nombre: e.target.value.slice(0, 60) }); }} />
      {error && <Mensaje tipo="error">{error}</Mensaje>}
      {cambio && <Boton variante="secundario" ancho disabled={ocupado} onClick={() => void guardar()}>{ocupado ? 'Guardando…' : 'Guardar logo y nombre'}</Boton>}
    </Tarjeta>
  );
}
