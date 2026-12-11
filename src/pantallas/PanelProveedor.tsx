// Panel del proveedor (el dueño del sistema): uso de la nube, las tiendas, suspender, topes y máximo de tiendas.
// Entra con su propio correo, aparte de la tienda. No muestra ventas ni datos de las tiendas.
import { useEffect, useState } from 'react';
import { Boton, Campo, Hoja, Mensaje, Tarjeta, TituloSeccion } from '../componentes/ui';
import { MB, avisosSistema, diasSinUso, nivel, porcentaje, tamano, topesRepartidos, type ResumenSistema, type TiendaDelSistema } from '../nucleo/proveedor';
import {
  conversacionesSoporte, copiarAlCatalogo, correoProveedor, crearCuentaProveedor, entrarProveedor, entrarProveedorConGoogle, esProveedor, mensajesSoporte, ponerMaxTiendas, ponerTope,
  responderSoporte, resumenSistema, salirProveedor, suspenderTienda, type ConversacionSoporte,
  reiniciosPendientes, reiniciarTienda, rechazarReinicio, type SolicitudReinicio,
} from '../plataforma/proveedor';
import { Conversacion } from '../componentes/Conversacion';
import { BotonGoogle } from '../componentes/BotonGoogle';
import { GoogleCancelado, hayGoogleAlCrear as hayGoogle } from '../plataforma/google';
import { IcoX } from '../componentes/iconos';
import { juntar, ultimoCreado, type MensajeSoporte } from '../nucleo/soporte';
import { fotoParaSoporte } from '../plataforma/soporte';
import { PRIORIDAD, usarAtras } from '../plataforma/atras';
import { fechaConHora } from '../nucleo/fechas';
import { ahora as ahoraIso, dia } from '../nucleo/tiempo';
import { Pagina } from './Mas';
import { mismoNombre } from '../nucleo/reinicio';
import { textoError, useApp } from './contexto';

const COLOR = { bien: 'bg-exito', aviso: 'bg-aviso', peligro: 'bg-error' } as const;
const TEXTO = { bien: 'text-exito', aviso: 'text-aviso', peligro: 'text-error' } as const;

function Barra({ pct, etiqueta }: { pct: number; etiqueta: string }) {
  const n = nivel(pct);
  return (
    <div>
      <div className="h-2.5 overflow-hidden rounded-full bg-fondo" role="meter" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={etiqueta}>
        <div className={`h-full ${COLOR[n]}`} style={{ width: `${Math.max(2, pct)}%` }} />
      </div>
    </div>
  );
}

export default function PanelProveedor() {
  const [correo, setCorreo] = useState<string | null | undefined>(undefined);
  const [soy, setSoy] = useState<boolean | null>(null);
  const [r, setR] = useState<ResumenSistema | null>(null);
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);

  async function leer() {
    setError('');
    const c = await correoProveedor();
    setCorreo(c);
    if (!c) return;
    try {
      const es = await esProveedor();
      setSoy(es);
      if (es) setR(await resumenSistema());
    } catch (e) { setError(textoError(e)); }
  }
  useEffect(() => { void leer(); }, []);

  if (correo === undefined) return <Pagina titulo="Panel de proveedor"><p className="text-suave">Cargando…</p></Pagina>;
  if (!correo) return <Pagina titulo="Panel de proveedor"><EntrarProveedor alEntrar={leer} /></Pagina>;

  const salir = async () => { await salirProveedor(); setR(null); setSoy(null); setCorreo(null); };
  if (soy === false) {
    return (
      <Pagina titulo="Panel de proveedor">
        <Tarjeta className="flex flex-col gap-2">
          <p className="text-[15px]">Entró como <b>{correo}</b>, pero esta cuenta todavía no está marcada como proveedor de InvenLote.</p>
          <p className="text-[14px] text-suave">Eso se marca una sola vez en Supabase, para esta cuenta. Después vuelva a abrir el panel.</p>
          {error && <Mensaje tipo="error">{error}</Mensaje>}
          <Boton variante="secundario" ancho onClick={() => void leer()}>Revisar otra vez</Boton>
          <Boton variante="texto" ancho onClick={salir}>Salir del panel</Boton>
        </Tarjeta>
      </Pagina>
    );
  }

  const ahora = Date.now();
  const pct = r ? porcentaje(r.usado, r.limite_mb * MB) : 0;
  const avisos = r ? avisosSistema(r, ahora) : [];
  const topes = r ? topesRepartidos(r) : null;
  async function hacer(f: () => Promise<void>) {
    setOcupado(true);
    setError('');
    try { await f(); setR(await resumenSistema()); } catch (e) { setError(textoError(e)); } finally { setOcupado(false); }
  }

  return (
    <Pagina titulo="Panel de proveedor">
      <p className="text-[13px] text-suave">Proveedor: {correo}</p>
      {error && <Mensaje tipo="error">{error}</Mensaje>}
      {!r ? <p className="text-suave">Cargando…</p> : (
        <>
          <Tarjeta className="flex flex-col gap-2">
            <TituloSeccion>Espacio en la nube</TituloSeccion>
            <div className="flex items-end justify-between">
              <span className={`font-titulo text-[26px] font-bold ${TEXTO[nivel(pct)]}`} data-prueba="uso-nube">{pct} %</span>
              <span className="text-[14px] text-suave">{tamano(r.usado)} de {r.limite_mb} MB (plan gratis)</span>
            </div>
            <Barra pct={pct} etiqueta="Espacio usado de la nube" />
            <p className="text-[13px] text-suave">Aviso al 70 % y al 85 %. Incluye lo que ocupa Supabase por dentro (unos 20 a 30 MB).</p>
          </Tarjeta>

          <MensajesSoporte />

          <SolicitudesReinicio />

          {avisos.length > 0 && (
            <Tarjeta className="flex flex-col gap-1.5">
              <TituloSeccion>Avisos</TituloSeccion>
              {avisos.map((a, i) => <p key={i} className="text-[14px] font-semibold text-aviso">{a}</p>)}
            </Tarjeta>
          )}

          <Tarjeta className="flex flex-col gap-2">
            <TituloSeccion>Tiendas ({r.tiendas.length} de {r.max_tiendas})</TituloSeccion>
            <MaxTiendas actual={r.max_tiendas} hay={r.tiendas.length} ocupado={ocupado} alGuardar={(n) => hacer(() => ponerMaxTiendas(n))} />
            {topes && <p className="text-[13px] text-suave">Los topes suman {topes.suma} MB de {r.limite_mb} MB{topes.libre < 0 ? ' — se repartió más de lo que hay' : ''}.</p>}
          </Tarjeta>

          {r.tiendas.map((t) => <FichaTienda key={t.id} t={t} ahora={ahora} ocupado={ocupado} hacer={hacer} />)}

          <Boton variante="secundario" ancho disabled={ocupado} onClick={() => void hacer(async () => {})}>Actualizar</Boton>
          <Boton variante="texto" ancho onClick={salir}>Salir del panel</Boton>
        </>
      )}
    </Pagina>
  );
}

function FichaTienda({ t, ahora, ocupado, hacer }: { t: TiendaDelSistema; ahora: number; ocupado: boolean; hacer: (f: () => Promise<void>) => Promise<void> }) {
  const [suspendiendo, setSuspendiendo] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [tope, setTope] = useState(String(t.tope_mb));
  const [copiados, setCopiados] = useState<number | null>(null);
  const pct = porcentaje(t.bytes, t.tope_mb * MB);
  const dias = diasSinUso(t.ultimo_uso, ahora);
  return (
    <Tarjeta className="flex flex-col gap-2" >
      <div className="flex items-start justify-between gap-2" data-prueba="tienda-sistema">
        <div className="min-w-0">
          <p className="truncate font-titulo text-[17px] font-bold">{t.nombre}</p>
          <p className="truncate text-[13px] text-suave">{t.correo ?? 'sin correo'} · {t.celulares} celular{t.celulares === 1 ? '' : 'es'}</p>
        </div>
        <span className={`shrink-0 text-[13px] font-semibold ${t.suspendida ? 'text-error' : 'text-exito'}`}>{t.suspendida ? 'Suspendida' : 'Activa'}</span>
      </div>
      {t.suspendida && t.motivo && <p className="text-[13px] text-error">Motivo: {t.motivo}</p>}
      <p className="text-[13px]">Último uso: <b>{dias === null ? 'todavía no' : dias === 0 ? 'hoy' : dias === 1 ? 'ayer' : `hace ${dias} días`}</b></p>
      <div className="flex items-end justify-between text-[13px]"><span>Espacio: <b>{tamano(t.bytes)}</b> de {t.tope_mb} MB</span><span className={TEXTO[nivel(pct)]}>{pct} %</span></div>
      <Barra pct={pct} etiqueta={`Espacio de ${t.nombre}`} />
      <div className="flex items-end gap-2">
        <label className="flex-1 text-[13px] font-semibold text-suave">Tope (MB)
          <input value={tope} onChange={(e) => setTope(e.target.value.replace(/\D/g, ''))} inputMode="numeric" aria-label={`Tope de ${t.nombre} en MB`}
            className="mt-1 h-11 w-full rounded-m border border-borde bg-white px-3 text-[16px] font-normal text-texto" />
        </label>
        <Boton variante="secundario" disabled={ocupado || !tope || Number(tope) === t.tope_mb} onClick={() => void hacer(() => ponerTope(t.id, Number(tope)))}>Guardar tope</Boton>
      </div>
      <Boton variante="secundario" ancho disabled={ocupado} onClick={() => {
        if (!window.confirm(`¿Copiar al catálogo común los productos de ${t.nombre}? Solo nombre, foto, categoría y paquete (sin precios ni cantidades). Hágalo solo con permiso de la dueña.`)) return;
        void hacer(async () => { const n = await copiarAlCatalogo(t.id); setCopiados(n); });
      }}>Copiar sus productos al catálogo común</Boton>
      {copiados !== null && <p className="text-[13px] font-semibold text-exito" role="status">✓ {copiados} productos quedaron en el catálogo común.</p>}
      {t.suspendida
        ? <Boton variante="secundario" ancho disabled={ocupado} onClick={() => void hacer(() => suspenderTienda(t.id, false))}>Reactivar tienda</Boton>
        : <Boton variante="texto" ancho className="text-error" disabled={ocupado} onClick={() => setSuspendiendo(true)}>Suspender tienda</Boton>}
      {suspendiendo && (
        <Hoja titulo={`¿Suspender ${t.nombre}?`} alCerrar={() => setSuspendiendo(false)}>
          <div className="flex flex-col gap-3">
            <p className="text-[14px]">Sus celulares dejan de sincronizar con la nube. Siguen vendiendo sin internet y todo queda guardado; se envía cuando la reactive. A la tienda le sale el motivo.</p>
            <Campo etiqueta="Motivo (lo ve la tienda)" value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ej.: falta el pago de diciembre" />
            <Boton variante="peligro" ancho onClick={() => { setSuspendiendo(false); void hacer(() => suspenderTienda(t.id, true, motivo)); }}>Sí, suspender</Boton>
            <Boton variante="texto" ancho onClick={() => setSuspendiendo(false)}>No</Boton>
          </div>
        </Hoja>
      )}
    </Tarjeta>
  );
}

function MaxTiendas({ actual, hay, ocupado, alGuardar }: { actual: number; hay: number; ocupado: boolean; alGuardar: (n: number) => void }) {
  const [n, setN] = useState(String(actual));
  useEffect(() => setN(String(actual)), [actual]);
  return (
    <div className="flex items-end gap-2">
      <label className="flex-1 text-[13px] font-semibold text-suave">Máximo de tiendas
        <input value={n} onChange={(e) => setN(e.target.value.replace(/\D/g, ''))} inputMode="numeric" aria-label="Máximo de tiendas"
          className="mt-1 h-11 w-full rounded-m border border-borde bg-white px-3 text-[16px] font-normal text-texto" />
      </label>
      <Boton variante="secundario" disabled={ocupado || !n || Number(n) === actual || Number(n) < 1} onClick={() => alGuardar(Number(n))}>Guardar</Boton>
      {Number(n) > 0 && Number(n) < hay && <span className="sr-only">Ya hay más tiendas que ese máximo: las que existen siguen, pero no se crean nuevas.</span>}
    </div>
  );
}

function EntrarProveedor({ alEntrar }: { alEntrar: () => void }) {
  const { avisar } = useApp();
  const [correo, setCorreo] = useState('');
  const [clave, setClave] = useState('');
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const [ocupado, setOcupado] = useState(false);
  async function hacer(crear: boolean) {
    setError(''); setAviso(''); setOcupado(true);
    try {
      if (crear) {
        if (clave.length < 8) throw new Error('La contraseña debe tener mínimo 8 letras o números');
        const r = await crearCuentaProveedor(correo, clave);
        if (r === 'confirmar') { setAviso('Le llegó un correo para confirmar la cuenta. Ábralo, confirme y vuelva aquí a «Entrar».'); return; }
      } else {
        await entrarProveedor(correo, clave);
      }
      avisar('Entró al panel de proveedor');
      alEntrar();
    } catch (e) { setError(textoError(e)); } finally { setOcupado(false); }
  }
  return (
    <Tarjeta className="flex flex-col gap-3">
      <p className="text-[14px] text-suave">Solo para el dueño del sistema InvenLote. Es una cuenta aparte de la tienda: entrar aquí no cambia nada de la tienda de este celular.</p>
      {hayGoogle() && (
        <>
          <BotonGoogle ocupado={ocupado} onClick={async () => {
            setError(''); setOcupado(true);
            try { await entrarProveedorConGoogle(); avisar('Entró al panel de proveedor'); alEntrar(); }
            catch (e) { if (!(e instanceof GoogleCancelado)) setError(textoError(e)); } finally { setOcupado(false); }
          }}>Entrar con Google</BotonGoogle>
          <p className="text-center text-[13px] text-suave">— o con correo y contraseña —</p>
        </>
      )}
      <Campo etiqueta="Correo del proveedor" value={correo} onChange={(e) => setCorreo(e.target.value)} inputMode="email" autoComplete="username" />
      <Campo etiqueta="Contraseña" type="password" value={clave} onChange={(e) => setClave(e.target.value)} autoComplete="current-password" />
      {error && <Mensaje tipo="error">{error}</Mensaje>}
      {aviso && <Mensaje tipo="bien">{aviso}</Mensaje>}
      <Boton variante="principal" ancho disabled={ocupado || !correo.trim() || !clave} onClick={() => void hacer(false)}>Entrar</Boton>
      <Boton variante="texto" ancho disabled={ocupado || !correo.trim() || !clave} onClick={() => void hacer(true)}>Crear mi cuenta de proveedor</Boton>
    </Tarjeta>
  );
}

/** Los mensajes de las tiendas: cada conversación con cuántos sin leer. */
function MensajesSoporte() {
  const [lista, setLista] = useState<ConversacionSoporte[] | null>(null);
  const [abierta, setAbierta] = useState<ConversacionSoporte | null>(null);
  const [error, setError] = useState('');
  const leer = () => conversacionesSoporte().then((l) => { setLista(l); setError(''); }).catch((e) => setError(textoError(e)));
  useEffect(() => {
    void leer();
    const reloj = window.setInterval(() => void leer(), 60_000);
    return () => window.clearInterval(reloj);
  }, []);
  const hoy = dia(ahoraIso());
  const conMensajes = (lista ?? []).filter((c) => c.ultimo);
  const nuevos = conMensajes.reduce((s, c) => s + c.sin_leer, 0);
  return (
    <Tarjeta className="flex flex-col gap-2">
      <TituloSeccion>Mensajes de soporte{nuevos ? ` (${nuevos} nuevo${nuevos === 1 ? '' : 's'})` : ''}</TituloSeccion>
      {error && <Mensaje tipo="error">{error}</Mensaje>}
      {lista && conMensajes.length === 0 && <p className="text-[14px] text-suave">Ninguna tienda ha escrito todavía.</p>}
      {conMensajes.map((c) => (
        <button key={c.tienda_id} type="button" onClick={() => setAbierta(c)} data-prueba="conversacion-soporte"
          className="flex min-h-14 w-full items-center gap-3 border-b border-linea py-1.5 text-left last:border-0">
          <span className="min-w-0 flex-1">
            <span className="flex justify-between gap-2">
              <b className="truncate">{c.tienda}</b>
              <span className={`shrink-0 text-[12px] ${c.sin_leer ? 'font-semibold text-azul' : 'text-suave'}`}>{c.ultimo ? fechaConHora(c.ultimo, hoy) : ''}</span>
            </span>
            <span className="flex items-center justify-between gap-2">
              <span className="truncate text-[13px] text-suave">{c.ultimo_texto}</span>
              {c.sin_leer > 0 && <span className="grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-azul px-1.5 text-[11px] font-bold text-white">{c.sin_leer}</span>}
            </span>
          </span>
        </button>
      ))}
      {abierta && <ChatConTienda c={abierta} alCerrar={() => { setAbierta(null); void leer(); }} />}
    </Tarjeta>
  );
}

/** La conversación con una tienda, en pantalla completa. */
function ChatConTienda({ c, alCerrar }: { c: ConversacionSoporte; alCerrar: () => void }) {
  usarAtras(PRIORIDAD.ventana, alCerrar);
  const [lista, setLista] = useState<MensajeSoporte[]>([]);
  const [problema, setProblema] = useState('');
  useEffect(() => {
    let vivo = true;
    let actual: MensajeSoporte[] = [];
    const traer = async () => {
      try {
        const nuevos = await mensajesSoporte(c.tienda_id, ultimoCreado(actual));
        if (!vivo) return;
        actual = juntar(actual, nuevos);
        setLista(actual);
        setProblema('');
      } catch (e) { if (vivo) setProblema(textoError(e)); }
    };
    void traer();
    const reloj = window.setInterval(() => void traer(), 15_000);
    return () => { vivo = false; window.clearInterval(reloj); };
  }, [c.tienda_id]);

  async function enviar(texto: string, foto: string | null) {
    const m = await responderSoporte(c.tienda_id, texto, foto);
    setLista((l) => juntar(l, [m]));
  }
  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-fondo" role="dialog" aria-label={`Soporte de ${c.tienda}`} style={{ paddingTop: 'var(--sat)' }}>
      <div className="flex min-h-14 items-center gap-2 bg-azul px-2 text-white">
        <button type="button" onClick={alCerrar} aria-label="Cerrar la conversación" className="grid h-11 w-11 place-items-center"><IcoX /></button>
        <div className="min-w-0">
          <p className="truncate font-titulo text-[17px] font-semibold">{c.tienda}</p>
          <p className="text-[12px] text-white/75">Soporte · las fotos se borran a las 24 horas</p>
        </div>
      </div>
      {problema && <p className="bg-aviso-fondo px-3 py-1.5 text-[13px] font-semibold text-aviso">{problema}</p>}
      <Conversacion mensajes={lista} soyProveedor alEnviar={enviar} alElegirFoto={fotoParaSoporte} verDatos vacio="Cargando la conversación…" />
    </div>
  );
}

/** Las tiendas que pidieron empezar de cero: el proveedor lo hace (o dice que no, con el motivo). */
function SolicitudesReinicio() {
  const [lista, setLista] = useState<SolicitudReinicio[]>([]);
  const [abierta, setAbierta] = useState<{ s: SolicitudReinicio; modo: 'hacer' | 'rechazar' } | null>(null);
  const [texto, setTexto] = useState('');
  const [error, setError] = useState('');
  const [hecho, setHecho] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const leer = () => reiniciosPendientes().then(setLista).catch(() => setLista([]));
  useEffect(() => { void leer(); }, []);
  if (!lista.length && !hecho) return null;
  const cerrar = () => { setAbierta(null); setTexto(''); setError(''); };

  async function confirmar() {
    if (!abierta) return;
    setError('');
    if (abierta.modo === 'hacer' && !mismoNombre(texto, abierta.s.tienda)) return setError(`Escriba el nombre tal cual: ${abierta.s.tienda}`);
    setOcupado(true);
    try {
      if (abierta.modo === 'hacer') {
        const c = await reiniciarTienda(abierta.s.id);
        setHecho(`${abierta.s.tienda} empezó de cero: se borraron ${c.ventas ?? 0} ventas y ${c.movimientos ?? 0} movimientos. Quedó una copia en la nube.`);
      } else {
        await rechazarReinicio(abierta.s.id, texto);
        setHecho(`Le dijo que no a ${abierta.s.tienda}.`);
      }
      cerrar();
      await leer();
    } catch (e) { setError(textoError(e)); } finally { setOcupado(false); }
  }

  return (
    <Tarjeta className="flex flex-col gap-3">
      <TituloSeccion>Piden empezar de cero{lista.length ? ` (${lista.length})` : ''}</TituloSeccion>
      {hecho && <Mensaje tipo="bien">{hecho}</Mensaje>}
      {lista.map((x) => (
        <div key={x.id} className="flex flex-col gap-2 border-t border-linea pt-3 first:border-0 first:pt-0">
          <p className="text-[15px]"><b>{x.tienda}</b> · lo pidió {x.pedido_por || 'la administradora'} el {new Date(x.pedido).toLocaleDateString('es-CO', { day: 'numeric', month: 'long' })}</p>
          <p className="text-[14px] text-suave">Se borrarían {x.ventas} ventas y {x.movimientos} movimientos de inventario, además de caja, compras, gastos y fiados. Se quedan {x.productos} productos con existencias en 0.</p>
          <div className="grid grid-cols-2 gap-2">
            <button onClick={() => { cerrar(); setAbierta({ s: x, modo: 'hacer' }); }} className="min-h-11 rounded-m bg-error px-3 font-titulo text-[14px] font-semibold text-white">Empezar de cero</button>
            <Boton variante="secundario" onClick={() => { cerrar(); setAbierta({ s: x, modo: 'rechazar' }); }}>No hacerlo</Boton>
          </div>
        </div>
      ))}
      {abierta && (
        <Hoja titulo={abierta.modo === 'hacer' ? `Empezar de cero: ${abierta.s.tienda}` : `No hacerlo: ${abierta.s.tienda}`} alCerrar={cerrar}>
          <div className="flex flex-col gap-3">
            {abierta.modo === 'hacer' ? (
              <>
                <p className="text-[15px]">Se borra lo de la práctica de <b>{abierta.s.tienda}</b> en la nube y en todos sus celulares. Antes, la nube guarda una copia.</p>
                <Campo etiqueta="Escriba el nombre de la tienda para confirmar" value={texto} onChange={(e) => { setError(''); setTexto(e.target.value); }} autoComplete="off" />
              </>
            ) : (
              <Campo etiqueta="¿Por qué? (lo ve la dueña)" value={texto} onChange={(e) => setTexto(e.target.value.slice(0, 200))} placeholder="Ej. primero hablemos por WhatsApp" />
            )}
            {error && <Mensaje tipo="error">{error}</Mensaje>}
            {abierta.modo === 'hacer'
              ? <button onClick={() => void confirmar()} disabled={ocupado || !texto.trim()} className="min-h-12 rounded-m bg-error px-4 font-titulo text-[16px] font-semibold text-white disabled:opacity-40">{ocupado ? 'Borrando…' : 'Borrar lo de la práctica'}</button>
              : <Boton variante="secundario" ancho disabled={ocupado} onClick={() => void confirmar()}>Decirle que no</Boton>}
          </div>
        </Hoja>
      )}
    </Tarjeta>
  );
}
