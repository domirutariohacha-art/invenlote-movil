// Escaneo seguido: la cámara se abre una vez y cada producto que pasa entra a la venta (con pito y vibración).
import { useEffect, useRef, useState } from 'react';
import { Boton } from '../componentes/ui';
import { IcoX } from '../componentes/iconos';
import type { Carrito } from '../nucleo/carrito';
import type { Producto } from '../nucleo/productos';
import { Lector } from '../nucleo/lector';
import { pesos } from '../nucleo/pesos';
import { Permiso, puede } from '../nucleo/permisos';
import { type Recuadro, ZOOM_INICIAL, abrirEscaneoSeguido, ponerZoom, recuadroDe, abrirPermisos, avisarLectura, cambiarLinterna, hayEscaner, linternaDisponible, SinPermisoCamara } from '../plataforma/escaner';
import { PRIORIDAD, usarAtras } from '../plataforma/atras';
import { textoError, useApp } from './contexto';

type Ultimo = { bien: true; texto: string; n: number; productoId?: string } | { bien: false; texto: string; codigo?: string; n: number };

/** Cantidades rápidas para el último producto (se ponen de una, no se suman). */
const RAPIDAS = [2, 3, 6, 12];

export function EscanerSeguido({ carrito, alAgregar, alAgregarPaca, alGranel, alCambiar, alCobrar, alCerrar }: {
  carrito: Carrito;
  /** Cambiar el carrito (la cantidad del último producto) sin cerrar la cámara. */
  alCambiar: (f: (c: Carrito) => void) => string | null;
  /** Devuelve el aviso si no alcanza el inventario (y no lo agrega). */
  alAgregar: (p: Producto) => string | null;
  /** Se escaneó el código de la paca completa. */
  alAgregarPaca: (p: Producto) => string | null;
  /** Producto a granel: hay que preguntar cuánto, la cámara se cierra. */
  alGranel: (p: Producto) => void;
  alCobrar: () => void;
  alCerrar: () => void;
}) {
  const { catalogo, usuario, nuevoProductoConCodigo } = useApp();
  const [ultimo, setUltimo] = useState<Ultimo | null>(null);
  const [error, setError] = useState('');
  const [sinPermiso, setSinPermiso] = useState(false);
  const [activa, setActiva] = useState(false);
  const [intento, setIntento] = useState(0);
  const [linterna, setLinterna] = useState(false);
  const [hayLinterna, setHayLinterna] = useState(false);
  // en el celular cada código se confirma con dos lecturas; en las pruebas del navegador llega una sola
  const lector = useRef(new Lector(800, hayEscaner() ? 2 : 1));
  const [zoom, setZoom] = useState(ZOOM_INICIAL);
  const cerrarCamara = useRef<(() => Promise<void>) | null>(null);
  const cuenta = useRef(0);
  // el recuadro que sigue al código: se borra solo si deja de verse un momento
  const [caja, setCaja] = useState<{ r: Recuadro; bien: boolean | null; visible: boolean } | null>(null);
  const borrarCaja = useRef<ReturnType<typeof setTimeout> | null>(null);
  const resultado = useRef(new Map<string, boolean>()); // código → se encontró o no (para el color)
  // lo que cambia entre lecturas, a mano para que la cámara no tenga que reiniciarse
  const manos = useRef({ alAgregar, alAgregarPaca, alGranel, catalogo });
  manos.current = { alAgregar, alAgregarPaca, alGranel, catalogo };
  usarAtras(PRIORIDAD.ventana, alCerrar);

  useEffect(() => {
    let vivo = true;
    abrirEscaneoSeguido((codigo) => {
      if (!lector.current.aceptar(codigo, Date.now())) return;
      const leido = manos.current.catalogo.leerCodigo(codigo);
      const p = leido?.producto;
      cuenta.current++;
      resultado.current.set(codigo, !!p);
      if (!p) {
        avisarLectura(false);
        setUltimo({ bien: false, texto: `No hay ningún producto con el código ${codigo}`, codigo, n: cuenta.current });
      } else if (p.unidad !== 'UND') {
        avisarLectura(true);
        manos.current.alGranel(p);
      } else {
        // no se vende lo que no hay: suena el pito grave y sale en rojo
        const paca = !!(leido?.paca && p.paca);
        const problema = paca ? manos.current.alAgregarPaca(p) : manos.current.alAgregar(p);
        if (problema) {
          avisarLectura(false);
          resultado.current.set(codigo, false);
          setUltimo({ bien: false, texto: problema.replace(' Si llegó mercancía, regístrela primero.', ' (agotado)'), n: cuenta.current });
        } else {
          avisarLectura(true);
          setUltimo(paca ? { bien: true, texto: `Paca de ${p.paca} · ${p.nombre}`, n: cuenta.current }
            : { bien: true, texto: `${p.nombre} · ${pesos(p.precioVenta)}`, n: cuenta.current, productoId: p.id });
        }
      }
    }, (vistos) => {
      const v = vistos[0];
      if (!v) return;
      setCaja({ r: recuadroDe(v.esquinas), bien: resultado.current.get(v.codigo) ?? null, visible: true });
      if (borrarCaja.current) clearTimeout(borrarCaja.current);
      // se desvanece donde estaba (no salta)
      borrarCaja.current = setTimeout(() => setCaja((c) => (c ? { ...c, visible: false } : c)), 450);
    }).then(async (cerrar) => {
      if (!vivo) return void cerrar();
      cerrarCamara.current = cerrar;
      setActiva(true);
      setError('');
      setSinPermiso(false);
      setHayLinterna(await linternaDisponible().catch(() => false));
    }).catch((e) => { setSinPermiso(e instanceof SinPermisoCamara); setError(textoError(e)); });
    return () => { vivo = false; if (borrarCaja.current) clearTimeout(borrarCaja.current); void cerrarCamara.current?.(); cerrarCamara.current = null; setActiva(false); };
  }, [intento]);

  // volvió de la pantalla de permisos: se intenta abrir la cámara otra vez
  useEffect(() => {
    if (!sinPermiso) return;
    const alVolver = () => { if (document.visibilityState === 'visible') setIntento((n) => n + 1); };
    document.addEventListener('visibilitychange', alVolver);
    return () => document.removeEventListener('visibilitychange', alVolver);
  }, [sinPermiso]);

  const unidades = carrito.lineas.reduce((s, l) => s + (l.unidad === 'UND' ? l.cantidad : 1), 0);
  // la línea del último producto leído (no las pacas ni lo vendido por valor): a esa se le cambia la cantidad
  const iUltima = ultimo?.bien && ultimo.productoId ? carrito.lineas.findIndex((l) => l.productoId === ultimo.productoId && !l.porValor && !l.descuento) : -1;
  const lineaUltima = iUltima >= 0 ? carrito.lineas[iUltima] : null;
  const [aviso, setAviso] = useState('');
  useEffect(() => setAviso(''), [ultimo?.n]);
  const ponerCantidad = (n: number) => { if (iUltima >= 0 && n > 0) setAviso(alCambiar((c) => c.cambiarCantidad(iUltima, n)) ?? ''); };
  const recientes = [...carrito.lineas].reverse().slice(0, lineaUltima ? 3 : 4);
  const colorCaja = caja?.bien === false ? '#D64545' : caja?.bien ? '#2E9E5B' : '#FFFFFF';
  const MARGEN = 14; // aire alrededor del código, como en Google Lens
  return (
    <div className="escaner-panel fixed inset-0 z-50 flex flex-col" role="dialog" aria-label="Escaneo seguido">
      {/* arriba: la cámara se ve a través (en el navegador, fondo oscuro de muestra) */}
      <div className={`relative flex flex-1 flex-col ${hayEscaner() && activa ? '' : 'bg-[#1b2430]'}`} style={{ paddingTop: 'var(--sat)' }}>
        <div className="flex items-center justify-between p-3">
          <button onClick={alCerrar} aria-label="Cerrar cámara" className="grid h-12 w-12 place-items-center rounded-full bg-black/55 text-white"><IcoX /></button>
          <span className="rounded-full bg-black/55 px-3 py-1.5 text-[13px] font-semibold text-white">Pase los productos uno tras otro</span>
          {hayLinterna ? (
            <button onClick={async () => { await cambiarLinterna(); setLinterna(!linterna); }} aria-pressed={linterna} aria-label="Linterna"
              className={`grid h-12 w-12 place-items-center rounded-full text-[20px] ${linterna ? 'bg-naranja text-texto' : 'bg-black/55 text-white'}`}>
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M8 2h8l-1 6H9z" /><path d="M9 8h6v4l-1 10h-4L9 12z" /><path d="M12 13v3" /></svg>
            </button>
          ) : <span className="w-12" />}
        </div>
        {/* zoom: 1x, 1,5x o 2x (abre en 1,5x para tener el celular a un palmo y que enfoque bien) */}
        {activa && hayEscaner() && (
          <div className="flex justify-end px-3">
            <button onClick={async () => { const sig = zoom < 1.25 ? 1.5 : zoom < 1.75 ? 2 : 1; setZoom(await ponerZoom(sig).catch(() => zoom)); }}
              aria-label={`Zoom ${String(zoom).replace('.', ',')}x, tocar para cambiar`}
              className="grid h-11 min-w-11 place-items-center rounded-full bg-black/55 px-2 text-[14px] font-bold text-white">
              {String(Math.round(zoom * 10) / 10).replace('.', ',')}x
            </button>
          </div>
        )}
        {/* recuadro que persigue el código mientras la cámara lo ve */}
        {caja && (
          <div aria-hidden="true" data-prueba="caja-codigo" data-visible={caja.visible ? 'si' : 'no'}
            className="pointer-events-none fixed top-0 left-0 rounded-[18px] border-[3px] shadow-[0_0_0_1px_rgba(0,0,0,.25),0_2px_10px_rgba(0,0,0,.35)]"
            style={{
              width: caja.r.ancho + MARGEN * 2, height: caja.r.alto + MARGEN * 2, borderColor: colorCaja,
              transform: `translate(${caja.r.x - caja.r.ancho / 2 - MARGEN}px, ${caja.r.y - caja.r.alto / 2 - MARGEN}px) rotate(${caja.r.giro}deg)`,
              opacity: caja.visible ? 1 : 0,
              transition: 'transform 120ms linear, width 120ms linear, height 120ms linear, opacity 200ms ease, border-color 150ms ease',
            }} />
        )}
        {/* marco para apuntar el código (se apaga cuando ya hay un código a la vista) */}
        <div className={`relative mx-auto my-auto aspect-[2.2/1] w-[78%] max-w-sm transition-opacity ${caja?.visible ? 'opacity-25' : ''}`}>
          {['top-0 left-0 border-t-4 border-l-4', 'top-0 right-0 border-t-4 border-r-4', 'bottom-0 left-0 border-b-4 border-l-4', 'bottom-0 right-0 border-b-4 border-r-4'].map((c) => (
            <span key={c} className={`absolute h-8 w-8 rounded-[3px] border-white ${c}`} />
          ))}
          <span className="absolute top-1/2 right-3 left-3 h-0.5 bg-naranja/80" />
        </div>
        <div className="flex min-h-16 items-end justify-center p-3" aria-live="assertive">
          {error ? (
            <div className="flex flex-col items-center gap-2 rounded-m bg-error px-3 py-3 text-center text-[14px] font-semibold text-white">
              <p>{error}</p>
              {sinPermiso && (
                <div className="flex gap-2">
                  <button className="min-h-11 rounded-[4px] bg-white px-4 font-semibold text-error" onClick={() => setIntento((n) => n + 1)}>Intentar otra vez</button>
                  <button className="min-h-11 rounded-[4px] border-2 border-white px-4 font-semibold" onClick={() => void abrirPermisos()}>Dar permiso</button>
                </div>
              )}
            </div>
          )
            : ultimo && (
              <div key={ultimo.n} className={`flex max-w-full items-center gap-2 rounded-m px-3 py-2 text-[15px] font-semibold text-white ${ultimo.bien ? 'bg-exito' : 'bg-error'}`} data-prueba="ultimo-leido">
                <span className="truncate">{ultimo.bien ? '✓ ' : ''}{ultimo.texto}</span>
                {!ultimo.bien && ultimo.codigo && puede(usuario, Permiso.EDITAR_PRODUCTOS) && (
                  <button className="shrink-0 rounded-[4px] bg-white px-2 py-1 text-[13px] text-error"
                    onClick={() => { alCerrar(); nuevoProductoConCodigo(ultimo.codigo!); }}>Crear producto</button>
                )}
              </div>
            )}
        </div>
      </div>
      {/* abajo: la venta que se va armando */}
      <div className="rounded-t-[12px] bg-white px-3 pt-3 shadow-[0_-4px_16px_rgba(0,0,0,.2)]" style={{ paddingBottom: 'calc(var(--sab) + 12px)' }}>
        {lineaUltima && (
          <div className="mb-2 rounded-m bg-fondo p-2" data-prueba="cantidad-ultimo">
            <div className="flex items-center gap-2">
              <span className="min-w-0 flex-1 truncate text-[14px] font-semibold">{lineaUltima.nombre}</span>
              <button type="button" aria-label="Uno menos" disabled={lineaUltima.cantidad <= 1} onClick={() => ponerCantidad(lineaUltima.cantidad - 1)}
                className="grid h-11 w-11 place-items-center rounded-m border border-borde bg-white text-[22px] font-bold text-azul disabled:opacity-40">−</button>
              <span className="w-9 text-center font-titulo text-[22px] font-bold" aria-live="polite" data-prueba="cantidad-ultima">{lineaUltima.cantidad}</span>
              <button type="button" aria-label="Uno más" onClick={() => ponerCantidad(lineaUltima.cantidad + 1)}
                className="grid h-11 w-11 place-items-center rounded-m border border-borde bg-white text-[22px] font-bold text-azul">+</button>
            </div>
            {aviso && <p className="mt-1 text-[13px] font-semibold text-error" role="alert">{aviso}</p>}
            <div className="mt-1.5 flex items-center gap-1.5" aria-label="Cantidades rápidas">
              <span className="text-[13px] text-suave">Llevan:</span>
              {RAPIDAS.map((n) => (
                <button key={n} type="button" onClick={() => ponerCantidad(n)} aria-pressed={lineaUltima.cantidad === n}
                  className={`min-h-10 flex-1 rounded-m border text-[15px] font-semibold ${lineaUltima.cantidad === n ? 'border-azul bg-azul text-white' : 'border-linea bg-white'}`}>{n}</button>
              ))}
            </div>
          </div>
        )}
        <ul className="mb-2 flex flex-col gap-1 text-[14px]">
          {recientes.length === 0 && <li className="py-2 text-center text-suave">Todavía no ha pasado ningún producto.</li>}
          {recientes.map((l, i) => (
            <li key={`${l.productoId}-${i}`} className="flex justify-between gap-2">
              <span className="truncate"><b>{l.unidad === 'UND' ? l.cantidad : '•'}</b> {l.nombre}</span>
              <span className="shrink-0">{pesos(l.total)}</span>
            </li>
          ))}
          {carrito.lineas.length > recientes.length && <li className="text-[13px] text-suave">y {carrito.lineas.length - recientes.length} más…</li>}
        </ul>
        <div className="mb-2 flex items-end justify-between border-t border-linea pt-2">
          <span className="text-[14px] text-suave" data-prueba="unidades">{unidades} producto{unidades === 1 ? '' : 's'}</span>
          <span className="font-titulo text-[26px] font-bold leading-none" data-prueba="total-escaner">{pesos(carrito.total())}</span>
        </div>
        <div className="flex gap-2">
          <Boton variante="texto" onClick={alCerrar}>Cerrar cámara</Boton>
          <Boton variante="principal" className="flex-1" disabled={carrito.vacio()} onClick={alCobrar}>Cobrar {pesos(carrito.total())}</Boton>
        </div>
      </div>
    </div>
  );
}
