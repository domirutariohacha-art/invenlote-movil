// El celular de la familia (el hijo, el papá…): una sola pantalla para registrar lo que se lleva de la tienda.
// Escanea o busca, escoge cómo queda (lo paga, se lo fían o es para la casa) y listo: entra a la caja abierta.
// No ve costos, ventas, reportes ni la plata de la caja. Sin internet guarda y envía después.
import { useEffect, useMemo, useState } from 'react';
import { Boton, Logo, Mensaje, Tarjeta, TituloSeccion } from '../componentes/ui';
import { IcoEscaner, IcoMas, IcoMenos, IcoX } from '../componentes/iconos';
import type { Db } from '../nucleo/db';
import { Catalogo } from '../nucleo/catalogo';
import type { Producto } from '../nucleo/productos';
import type { FormaFamilia } from '../nucleo/clientes';
import type { Medio } from '../nucleo/ventas';
import { pesos } from '../nucleo/pesos';
import { colaFamilia, datosFamilia, productosFamilia, quitarDeCola, TEXTO_FORMA, type EnCola, type PedidoFamilia } from '../nucleo/modoFamilia';
import { bajarProductosFamilia, cancelarPedidoFamilia, enviarColaFamilia, familiaYo, olvidarCelularFamilia, pedirFamilia, type Yo } from '../plataforma/modoFamilia';
import { escanear, hayEscaner } from '../plataforma/escaner';
import { mensajeNube } from '../plataforma/nube';
import { FotoProducto } from './Productos';

const MEDIOS_FAMILIA: { medio: Medio; texto: string }[] = [
  { medio: 'EFECTIVO', texto: 'Efectivo' }, { medio: 'NEQUI', texto: 'Nequi' }, { medio: 'DAVIPLATA', texto: 'Daviplata' }, { medio: 'TRANSFERENCIA', texto: 'Transferencia' },
];
const ESTADO: Record<PedidoFamilia['estado'], { texto: string; clase: string }> = {
  PENDIENTE: { texto: 'Esperando a la caja', clase: 'text-aviso' },
  TOMADO: { texto: 'La caja lo está registrando', clase: 'text-aviso' },
  HECHO: { texto: 'Listo', clase: 'text-exito' },
  RECHAZADO: { texto: 'No quedó', clase: 'text-error' },
};
const hora = (iso: string) => new Date(iso).toLocaleString('es-CO', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'America/Bogota' });

interface Linea { p: Producto; cantidad: number }

export default function ModoFamilia({ db, alSalir }: { db: Db; alSalir: () => void }) {
  const [quien, setQuien] = useState<{ tienda: string; nombre: string }>({ tienda: '', nombre: '' });
  const [yo, setYo] = useState<Yo | null>(null);
  const [sinAcceso, setSinAcceso] = useState<string | null>(null);
  const [catalogo, setCatalogo] = useState(() => new Catalogo());
  const [cola, setCola] = useState<(EnCola & { creado: string; error: string | null })[]>([]);
  const [texto, setTexto] = useState('');
  const [lineas, setLineas] = useState<Linea[]>([]);
  const [forma, setForma] = useState<FormaFamilia | null>(null);
  const [medio, setMedio] = useState<Medio>('EFECTIVO');
  const [error, setError] = useState('');
  const [resultado, setResultado] = useState<{ tipo: 'bien' | 'info' | 'error'; texto: string } | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function recargarLocal() {
    setCatalogo(new Catalogo(await productosFamilia(db)));
    setCola(await colaFamilia(db));
  }
  async function actualizar(conProductos = false) {
    try {
      if (conProductos) await bajarProductosFamilia(db);
      await enviarColaFamilia(db);
      const y = await familiaYo();
      setYo(y);
      setSinAcceso(null);
      if (forma && !y.opciones.includes(forma)) setForma(null);
    } catch (e) {
      const m = mensajeNube(e);
      if (/ya no está vinculad|ya no lo tiene/i.test(m)) setSinAcceso(m);
    }
    await recargarLocal();
  }
  useEffect(() => {
    void datosFamilia(db).then(setQuien);
    void recargarLocal().then(() => actualizar(true));
    const h = window.setInterval(() => void actualizar(false), 60_000);
    const productos = window.setInterval(() => void actualizar(true), 10 * 60_000);
    const alVolver = () => { if (document.visibilityState === 'visible') void actualizar(false); };
    document.addEventListener('visibilitychange', alVolver);
    return () => { window.clearInterval(h); window.clearInterval(productos); document.removeEventListener('visibilitychange', alVolver); };
  }, [db]); // eslint-disable-line react-hooks/exhaustive-deps

  const resultados = useMemo(() => (texto.trim() ? catalogo.buscar(texto, 12) : []), [texto, catalogo]);
  const total = lineas.reduce((s, l) => s + Math.round(l.cantidad * l.p.precioVenta), 0);
  const opciones = yo?.opciones ?? [];
  const formaEfectiva = forma ?? (opciones.length === 1 ? opciones[0] : null);

  function agregar(p: Producto, cuantos = 1) {
    setResultado(null);
    setTexto('');
    setLineas((ls) => {
      const i = ls.findIndex((l) => l.p.id === p.id);
      if (i >= 0) return ls.map((l, j) => (j === i ? { ...l, cantidad: l.cantidad + cuantos } : l));
      return [...ls, { p, cantidad: cuantos }];
    });
  }
  function porCodigo(c: string) {
    const x = catalogo.leerCodigo(c.replace(/\s+/g, ''));
    if (!x) { setError(`No se encontró el código ${c}. Búsquelo por el nombre.`); return; }
    setError('');
    agregar(x.producto, x.paca && x.producto.paca ? x.producto.paca : 1);
  }
  async function conCamara() {
    try { const c = await escanear(); if (c) porCodigo(c); } catch (e) { setError(mensajeNube(e)); }
  }
  const cambiar = (i: number, delta: number) => setLineas((ls) => ls.flatMap((l, j) => {
    if (j !== i) return [l];
    const paso = l.p.unidad === 'UND' ? 1 : 0.5;
    const n = Math.round((l.cantidad + delta * paso) * 1000) / 1000;
    return n > 0 ? [{ ...l, cantidad: n }] : [];
  }));

  async function listo() {
    setError('');
    if (!lineas.length) return setError('Agregue lo que se va a llevar');
    if (!formaEfectiva) return setError('Escoja cómo queda');
    if (formaEfectiva === 'FIADO' && yo && yo.cupo > 0 && yo.debe + yo.fiado_pendiente + total > yo.cupo) {
      return setError(`Se pasa del cupo de fiado: debe ${pesos(yo.debe + yo.fiado_pendiente)} y su cupo es ${pesos(yo.cupo)}. Hable con la dueña.`);
    }
    setEnviando(true);
    try {
      const r = await pedirFamilia(db, { lineas: lineas.map((l) => ({ producto_id: l.p.id, cantidad: l.cantidad })), forma: formaEfectiva,
        medio: formaEfectiva === 'PAGADO' ? medio : null, total, nombres: lineas.map((l) => l.p.nombre) });
      if (r.error) setResultado({ tipo: 'error', texto: `No quedó: ${r.error}` });
      else {
        setResultado(r.enviado
          ? { tipo: 'bien', texto: formaEfectiva === 'PAGADO' ? `Quedó registrado. Entréguele ${pesos(total)} a la cajera para que lo confirme.` : 'Quedó registrado. Ya puede llevárselo.' }
          : { tipo: 'info', texto: 'No hay internet: quedó guardado en el celular y se envía solo cuando vuelva.' });
        setLineas([]);
        setForma(null);
      }
      await actualizar(false);
    } finally { setEnviando(false); }
  }

  if (sinAcceso) {
    return (
      <main className="flex min-h-full flex-col gap-4 bg-fondo p-6 pb-seguro">
        <Logo tam={36} />
        <Mensaje tipo="error">{sinAcceso}</Mensaje>
        <Boton variante="principal" ancho onClick={async () => { await olvidarCelularFamilia(db); alSalir(); }}>Volver a entrar</Boton>
      </main>
    );
  }

  const enCola = cola.filter((c) => !c.error);
  return (
    <main className="flex min-h-full flex-col bg-fondo pb-seguro">
      <header className="bg-azul px-4 pt-4 pb-5 text-white">
        <p className="text-[13px] text-white/80">{yo?.tienda ?? quien.tienda}</p>
        <h1 className="font-titulo text-[22px] font-semibold">Hola, {yo?.nombre ?? quien.nombre}</h1>
        {yo && (
          <p className="mt-1 text-[14px]" data-prueba="debe">
            Debe <b>{pesos(yo.debe + yo.fiado_pendiente)}</b>{yo.cupo > 0 && opciones.includes('FIADO') ? ` · le pueden fiar hasta ${pesos(yo.cupo)}` : ''}
          </p>
        )}
      </header>
      <div className="flex flex-col gap-3 p-3">
        {yo && !yo.caja_abierta && <Mensaje tipo="info">Ahora no hay caja abierta: lo que registre queda esperando hasta que abran.</Mensaje>}
        {enCola.length > 0 && <Mensaje tipo="info">{enCola.length} sin enviar todavía (sin internet). Se envía solo cuando vuelva.</Mensaje>}

        <Tarjeta className="flex flex-col gap-3">
          <TituloSeccion>¿Qué se lleva?</TituloSeccion>
          <div className="flex gap-2">
            <input value={texto} onChange={(e) => { setTexto(e.target.value); setError(''); }} placeholder="Buscar por nombre o código" aria-label="Buscar producto"
              onKeyDown={(e) => { if (e.key === 'Enter' && /^\d{6,}$/.test(texto.trim())) porCodigo(texto); }}
              className="h-12 w-full min-w-0 flex-1 rounded-m border border-borde bg-white px-3 text-[16px] outline-none focus:outline-2 focus:outline-azul" />
            {hayEscaner() && (
              <button onClick={conCamara} aria-label="Escanear" className="grid h-12 w-12 shrink-0 place-items-center rounded-m bg-azul text-white"><IcoEscaner /></button>
            )}
          </div>
          {resultados.length > 0 && (
            <ul className="flex flex-col gap-1" aria-label="Resultados">
              {resultados.map((p) => (
                <li key={p.id}>
                  <button onClick={() => agregar(p)} className="flex min-h-14 w-full items-center gap-3 rounded-m px-1 text-left hover:bg-fondo">
                    <FotoProducto foto={p.foto} tam={44} />
                    <span className="min-w-0 flex-1 font-semibold">{p.nombre}</span>
                    <span className="text-[14px] text-azul">{pesos(p.precioVenta)}{p.unidad !== 'UND' ? `/${p.unidad.toLowerCase()}` : ''}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {lineas.length > 0 && (
            <ul className="flex flex-col gap-2 border-t border-linea pt-2" aria-label="Lo que se lleva">
              {lineas.map((l, i) => (
                <li key={l.p.id} className="flex items-center gap-2" data-prueba="linea-familia">
                  <FotoProducto foto={l.p.foto} tam={40} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{l.p.nombre}</span>
                    <span className="text-[13px] text-suave">{String(l.cantidad).replace('.', ',')} {l.p.unidad === 'UND' ? 'und' : l.p.unidad.toLowerCase()} · {pesos(Math.round(l.cantidad * l.p.precioVenta))}</span>
                  </span>
                  <button aria-label={`Una menos de ${l.p.nombre}`} onClick={() => cambiar(i, -1)} className="grid h-10 w-10 place-items-center text-azul"><IcoMenos tam={20} /></button>
                  <button aria-label={`Una más de ${l.p.nombre}`} onClick={() => cambiar(i, 1)} className="grid h-10 w-10 place-items-center text-azul"><IcoMas tam={20} /></button>
                  <button aria-label={`Quitar ${l.p.nombre}`} onClick={() => setLineas(lineas.filter((_, j) => j !== i))} className="grid h-10 w-8 place-items-center text-suave"><IcoX tam={18} /></button>
                </li>
              ))}
              <li className="flex justify-between pt-1 text-[16px]"><span>Total</span><b data-prueba="total-familia">{pesos(total)}</b></li>
            </ul>
          )}
        </Tarjeta>

        {lineas.length > 0 && (
          <Tarjeta className="flex flex-col gap-3">
            <TituloSeccion>¿Cómo queda?</TituloSeccion>
            {opciones.length === 0 && <Mensaje tipo="info">{yo ? 'La dueña todavía no le dio ninguna opción.' : 'Conéctese a internet para ver sus opciones.'}</Mensaje>}
            <div className="grid gap-2" role="radiogroup" aria-label="Cómo queda">
              {opciones.map((f) => (
                <button key={f} role="radio" aria-checked={formaEfectiva === f} onClick={() => setForma(f)}
                  className={`min-h-12 rounded-m border-2 px-3 text-left font-semibold ${formaEfectiva === f ? 'border-azul text-azul' : 'border-linea bg-white'}`}>
                  {TEXTO_FORMA[f]}
                  <span className="block text-[12.5px] font-normal text-suave">
                    {f === 'PAGADO' ? 'Le paga a la cajera ahora; ella confirma que recibió la plata.' : f === 'FIADO' ? 'Queda como deuda a su nombre.' : 'Es para la casa: no es deuda.'}
                  </span>
                </button>
              ))}
            </div>
            {formaEfectiva === 'PAGADO' && (
              <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Cómo paga">
                {MEDIOS_FAMILIA.map((m) => (
                  <button key={m.medio} role="radio" aria-checked={medio === m.medio} onClick={() => setMedio(m.medio)}
                    className={`min-h-11 rounded-m border-2 px-3 text-[14px] font-semibold ${medio === m.medio ? 'border-azul text-azul' : 'border-linea bg-white'}`}>{m.texto}</button>
                ))}
              </div>
            )}
            {error && <Mensaje tipo="error">{error}</Mensaje>}
            <Boton variante="principal" ancho disabled={enviando || !formaEfectiva} onClick={listo}>
              {enviando ? 'Registrando…' : `Listo, me lo llevo · ${pesos(total)}`}</Boton>
          </Tarjeta>
        )}
        {lineas.length === 0 && error && <Mensaje tipo="error">{error}</Mensaje>}
        {resultado && <Mensaje tipo={resultado.tipo}>{resultado.texto}</Mensaje>}

        {(yo?.pedidos.length || cola.length) ? (
          <Tarjeta className="flex flex-col gap-2">
            <TituloSeccion>Lo último que registró</TituloSeccion>
            <ul className="flex flex-col gap-2" aria-label="Lo último que registró">
              {cola.map((c) => (
                <li key={c.id} className="border-b border-linea pb-2 text-[14px] last:border-0">
                  <span className="flex justify-between"><span className="truncate">{c.nombres.join(', ')}</span><b>{pesos(c.total)}</b></span>
                  <span className={`text-[13px] ${c.error ? 'text-error' : 'text-aviso'}`}>{TEXTO_FORMA[c.forma]} · {c.error ? `No quedó: ${c.error}` : 'Sin enviar (sin internet)'}</span>
                  <button className="mt-1 block min-h-9 text-[13px] font-semibold text-error" onClick={async () => { await quitarDeCola(db, c.id); await recargarLocal(); }}>
                    {c.error ? 'Quitar' : 'Cancelar'}</button>
                </li>
              ))}
              {(yo?.pedidos ?? []).map((p) => (
                <li key={p.id} className="border-b border-linea pb-2 text-[14px] last:border-0" data-prueba="pedido-familia">
                  <span className="flex justify-between gap-2"><span className="truncate">{p.lineas.map((l) => l.nombre).join(', ')}</span><b>{pesos(p.total)}</b></span>
                  <span className="text-[13px] text-suave">{hora(p.creado)} · {TEXTO_FORMA[p.forma]} · <span className={ESTADO[p.estado].clase}>{ESTADO[p.estado].texto}</span>
                    {p.estado === 'RECHAZADO' && p.nota ? `: ${p.nota}` : ''}</span>
                  {p.estado === 'PENDIENTE' && (
                    <button className="mt-1 block min-h-9 text-[13px] font-semibold text-error" onClick={async () => {
                      if (!window.confirm('¿Cancelar este registro? Es por si se equivocó.')) return;
                      try { await cancelarPedidoFamilia(p.id); } catch (e) { setResultado({ tipo: 'error', texto: mensajeNube(e) }); }
                      await actualizar(false);
                    }}>Cancelar (me equivoqué)</button>
                  )}
                </li>
              ))}
            </ul>
          </Tarjeta>
        ) : null}
        <Boton variante="texto" ancho onClick={() => void actualizar(true)}>Actualizar</Boton>
        <Boton variante="texto" ancho onClick={async () => {
          if (!window.confirm('¿Salir de su cuenta en este celular? Puede volver a entrar con su Google cuando quiera.')) return;
          await olvidarCelularFamilia(db);
          alSalir();
        }}>Salir de mi cuenta</Boton>
      </div>
    </main>
  );
}
