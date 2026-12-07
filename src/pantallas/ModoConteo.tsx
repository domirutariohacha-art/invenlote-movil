// Modo «Cuento cada cierto tiempo»: cierre de la noche, conteo de la semana y la semana (ventas, ganancia y si cuadra la plata).
import { useEffect, useMemo, useState } from 'react';
import { Boton, Campo, Hoja, Mensaje, Tarjeta, TituloSeccion } from '../componentes/ui';
import { Pagina } from './Mas';
import { FotoProducto } from './Productos';
import { textoError, useApp } from './contexto';
import { pesos, leerPesos } from '../nucleo/pesos';
import { normalizar } from '../nucleo/catalogo';
import { listarCategorias, listarProductos, type Categoria, type ProductoConStock } from '../nucleo/productos';
import {
  cerrarConteo, cerrarDia, datosCierre, ponerModo, resumenSemana, vendidoDelDia, type DatosCierre, type ModoTienda, type ResumenSemana,
} from '../nucleo/conteo';
import { Permiso, puede } from '../nucleo/permisos';

const num = (s: string) => Number(s.replace(',', '.')) || 0;
const cant = (n: number) => String(Math.round(n * 1000) / 1000).replace('.', ',');
const fechaLarga = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('es-CO', { weekday: 'short', day: 'numeric', month: 'short' });
const fechaCorta = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('es-CO', { day: 'numeric', month: 'short' }).replace('.', '');

function Fila({ a, b, fuerte, clase = '' }: { a: React.ReactNode; b: React.ReactNode; fuerte?: boolean; clase?: string }) {
  return <p className={`flex items-baseline justify-between gap-3 py-1 text-[14.5px] ${fuerte ? 'font-semibold' : ''}`}><span>{a}</span><span className={`text-right ${clase}`}>{b}</span></p>;
}

// ---------------------------------------------------------------- cómo vende la tienda

export function ModoDeVenta() {
  const { db, cambiarModo, modo, avisar } = useApp();
  const escoger = async (m: ModoTienda) => {
    await ponerModo(db, m);
    cambiarModo?.(m);
    avisar(m === 'CONTEO' ? 'Listo: la tienda cuenta cada cierto tiempo' : 'Listo: la tienda vende con el celular');
  };
  const op = (m: ModoTienda, t: string, d: string) => (
    <button role="radio" aria-checked={modo === m} onClick={() => void escoger(m)}
      className={`w-full rounded-m border-2 p-3 text-left ${modo === m ? 'border-azul' : 'border-linea'}`}>
      <span className={`block font-titulo text-[15px] font-semibold ${modo === m ? 'text-azul' : ''}`}>{t}</span>
      <span className="text-[13px] text-suave">{d}</span>
    </button>
  );
  return (
    <Pagina titulo="Cómo vende la tienda">
      <Tarjeta className="flex flex-col gap-2"><div role="radiogroup" aria-label="Cómo vende la tienda" className="flex flex-col gap-2">
        {op('VENTA', 'Vendo con el celular', 'Escaneo o busco cada producto al venderlo. La app sabe al instante qué se vendió.')}
        {op('CONTEO', 'Cuento cada cierto tiempo', 'No registro cada venta. Anoto la plata cada noche y cuento los productos una vez a la semana: la app calcula lo vendido y la ganancia.')}
      </div></Tarjeta>
      <p className="px-1 text-[13px] text-suave">Se escoge en cada celular. Aunque cuente, igual puede vender con el celular cuando quiera: el conteo lo tiene en cuenta.</p>
    </Pagina>
  );
}

// ---------------------------------------------------------------- cierre de la noche

export function CierreDia() {
  const { db, usuario, avisar } = useApp();
  const [d, setD] = useState<DatosCierre | null>(null);
  const [f, setF] = useState({ contado: '', baseQueda: '50000', transferencias: '', fiado: '', nota: '' });
  const [confirmar, setConfirmar] = useState(false);
  const [hecho, setHecho] = useState<{ total: number; guardar: number } | null>(null);
  const [error, setError] = useState('');
  const leer = () => datosCierre(db, usuario).then(setD).catch((e) => setError(textoError(e)));
  useEffect(() => { void leer(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const c = { contado: leerPesos(f.contado), transferencias: leerPesos(f.transferencias), fiado: leerPesos(f.fiado), baseQueda: leerPesos(f.baseQueda), nota: f.nota };
  const v = d ? vendidoDelDia(d, c) : null;
  const plata = (k: keyof typeof f) => ({ value: f[k] ? pesos(leerPesos(f[k])) : '', inputMode: 'numeric' as const, onChange: (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value }) });

  async function cerrar() {
    setError('');
    try {
      const r = await cerrarDia(db, usuario, c);
      setHecho({ total: r.total, guardar: v!.guardar });
      setConfirmar(false);
      setF({ contado: '', baseQueda: f.baseQueda, transferencias: '', fiado: '', nota: '' });
      avisar('Día cerrado');
      await leer();
    } catch (e) { setError(textoError(e)); setConfirmar(false); }
  }

  return (
    <Pagina titulo={`Cierre de la noche · ${fechaLarga(new Date().toISOString().slice(0, 10))}`}>
      {hecho && (
        <Tarjeta className="border-l-4 border-exito">
          <p className="font-semibold text-exito">Día cerrado. Se vendió {pesos(hecho.total)}.</p>
          <p className="text-[13px] text-suave">Guarde aparte {pesos(hecho.guardar)}. La caja de mañana ya quedó abierta con la base.</p>
        </Tarjeta>
      )}
      {error && <Mensaje tipo="error">{error}</Mensaje>}
      {d && <>
        <Tarjeta className="flex flex-col gap-2">
          <TituloSeccion>Cajón</TituloSeccion>
          <Fila a="Con cuánto se abrió (base)" b={pesos(d.base)} fuerte />
          {d.salidas > 0 && <Fila a="Salió del cajón (ya anotado)" b={`−${pesos(d.salidas)}`} />}
          {d.registradas > 0 && <Fila a="Vendido con el celular hoy" b={pesos(d.registradas)} />}
          <Campo etiqueta="¿Cuánto hay ahora en el cajón? (billetes y monedas)" {...plata('contado')} />
          <Campo etiqueta="Base que queda para mañana" {...plata('baseQueda')} nota="Lo demás se guarda aparte." />
        </Tarjeta>
        <Tarjeta className="flex flex-col gap-2">
          <TituloSeccion>Lo que no está en el cajón</TituloSeccion>
          <Campo etiqueta="Transferencias de hoy (Nequi, Daviplata…)" {...plata('transferencias')} />
          <Campo etiqueta="Fiado hoy a clientes (sin anotar en la app)" {...plata('fiado')} />
          <Campo etiqueta="Nota (opcional)" value={f.nota} onChange={(e) => setF({ ...f, nota: e.target.value })} />
        </Tarjeta>
        {f.contado && v && (
          <Tarjeta className="flex flex-col">
            <TituloSeccion>Lo que entró hoy</TituloSeccion>
            <Fila a="Efectivo" b={pesos(v.efectivo)} clase={v.efectivo < 0 ? 'text-error font-semibold' : ''} />
            {v.efectivo < 0 && <p className="text-[13px] text-error">Falta plata en el cajón: hay menos de lo que debería haber.</p>}
            {c.transferencias > 0 && <Fila a="Transferencias" b={pesos(c.transferencias)} />}
            {c.fiado > 0 && <Fila a="Fiado" b={pesos(c.fiado)} />}
            {d.registradas > 0 && <Fila a="Con el celular" b={pesos(d.registradas)} />}
            <div className="my-1 border-t border-linea" />
            <p className="flex items-baseline justify-between"><span className="font-semibold">Vendido hoy</span><span className="font-titulo text-[26px] font-bold" data-prueba="vendido-hoy">{pesos(v.total)}</span></p>
            <p className="text-[13px] text-suave">Para guardar aparte: {pesos(Math.max(0, v.guardar))} (queda {pesos(c.baseQueda)} de base).</p>
          </Tarjeta>
        )}
        <Boton variante="principal" ancho disabled={!f.contado} onClick={() => setConfirmar(true)}>Cerrar el día</Boton>
      </>}
      {confirmar && v && (
        <Hoja titulo="¿Cerrar el día?" alCerrar={() => setConfirmar(false)}>
          <div className="flex flex-col gap-3">
            <p className="text-[14px]">Se vendió <b>{pesos(v.total)}</b>. Queda {pesos(c.baseQueda)} de base para mañana y se guardan {pesos(Math.max(0, v.guardar))}.</p>
            <Boton variante="principal" ancho onClick={() => void cerrar()}>Sí, cerrar el día</Boton>
            <Boton variante="texto" ancho onClick={() => setConfirmar(false)}>Volver</Boton>
          </div>
        </Hoja>
      )}
    </Pagina>
  );
}

// ---------------------------------------------------------------- conteo de la semana

interface Contado { paq: string; sue: string; perdido: boolean }
const CLAVE = 'conteo_semana';
const leerConteo = (): Record<string, Contado> => { try { return JSON.parse(localStorage.getItem(CLAVE) ?? '{}') as Record<string, Contado>; } catch { return {}; } };

export function ConteoSemana() {
  const { db, usuario, irA, recargarCatalogo, avisar } = useApp();
  const [lista, setLista] = useState<ProductoConStock[]>([]);
  const [cats, setCats] = useState<Categoria[]>([]);
  const [c, setC] = useState<Record<string, Contado>>(leerConteo);
  const [ver, setVer] = useState<'faltan' | 'contados' | string>('faltan');
  const [texto, setTexto] = useState('');
  const [terminar, setTerminar] = useState(false);
  // lo que se acaba de contar sigue a la vista (para escoger si se vendió o se perdió) hasta cambiar de filtro
  const [tocados, setTocados] = useState<Set<string>>(new Set());
  const [error, setError] = useState('');
  useEffect(() => { void (async () => { setLista(await listarProductos(db, usuario, true)); setCats(await listarCategorias(db)); })(); }, [db, usuario]);
  useEffect(() => { try { localStorage.setItem(CLAVE, JSON.stringify(c)); } catch { /* sin almacenamiento */ } }, [c]);

  const total = (p: ProductoConStock, x?: Contado) => (x ? num(x.paq) * (p.paca && p.paca > 1 ? p.paca : 1) + (p.paca && p.paca > 1 ? num(x.sue) : 0) : 0);
  const contado = (p: ProductoConStock) => { const x = c[p.id]; return !!x && (x.paq.trim() !== '' || x.sue.trim() !== ''); };
  const nContados = lista.filter(contado).length;
  const visibles = useMemo(() => {
    const ws = normalizar(texto).split(/\s+/).filter(Boolean);
    return lista.filter((p) => (ver === 'faltan' ? !contado(p) || tocados.has(p.id) : ver === 'contados' ? contado(p) : p.categoriaId === ver)
      && ws.every((w) => normalizar(p.nombre).includes(w))).slice(0, 80);
  }, [lista, c, ver, texto, tocados]); // eslint-disable-line react-hooks/exhaustive-deps
  const poner = (id: string, k: Partial<Contado>) => { setTocados((t) => (t.has(id) ? t : new Set(t).add(id))); setC((x) => ({ ...x, [id]: { ...{ paq: '', sue: '', perdido: false }, ...x[id], ...k } })); };
  const resumen = useMemo(() => {
    let vendido = 0, perdidos = 0, sobran = 0;
    for (const p of lista) {
      if (!contado(p)) continue;
      const dif = total(p, c[p.id]) - p.stock;
      if (dif < 0 && c[p.id].perdido) perdidos++; else if (dif < 0) vendido += -dif * p.precioVenta; else if (dif > 0) sobran++;
    }
    return { vendido: Math.round(vendido), perdidos, sobran };
  }, [lista, c]); // eslint-disable-line react-hooks/exhaustive-deps

  async function cerrar() {
    setError('');
    try {
      await cerrarConteo(db, usuario, lista.filter(contado).map((p) => ({ productoId: p.id, contado: total(p, c[p.id]), perdido: !!c[p.id].perdido })));
      try { localStorage.removeItem(CLAVE); } catch { /* nada */ }
      await recargarCatalogo();
      avisar('Conteo guardado');
      irA('semana');
    } catch (e) { setError(textoError(e)); setTerminar(false); }
  }

  const chip = (k: string, t: string) => (
    <button key={k} onClick={() => { setVer(k); setTocados(new Set()); }} className={`min-h-10 shrink-0 rounded-m border-2 px-3 text-[13px] font-semibold ${ver === k ? 'border-azul text-azul' : 'border-linea text-suave'}`}>{t}</button>
  );
  return (
    <Pagina titulo="Conteo de la semana">
      <Tarjeta>
        <p className="flex justify-between text-[15px]"><span><b>{nContados} de {lista.length}</b> contados</span><span className="text-[13px] text-suave">se guarda solo</span></p>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-linea"><div className="h-full bg-exito" style={{ width: `${lista.length ? (nContados / lista.length) * 100 : 0}%` }} /></div>
        <p className="mt-2 text-[13px] text-suave">Cuente con la tienda cerrada. Escriba lo que hay de verdad: en paquetes y sueltos si viene en paca.</p>
      </Tarjeta>
      <input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Buscar producto" aria-label="Buscar producto"
        className="h-12 w-full rounded-m border border-borde bg-white px-3 text-[16px]" />
      <div className="flex gap-2 overflow-x-auto pb-1">
        {chip('faltan', `Faltan (${lista.length - nContados})`)}{chip('contados', `Contados (${nContados})`)}
        {cats.map((k) => chip(k.id, k.nombre))}
      </div>
      {error && <Mensaje tipo="error">{error}</Mensaje>}
      <ul className="flex flex-col gap-2">
        {visibles.map((p) => {
          const x = c[p.id];
          const enPaca = !!(p.paca && p.paca > 1);
          const hecho = contado(p);
          const dif = hecho ? Math.round((total(p, x) - p.stock) * 1000) / 1000 : 0;
          return (
            <li key={p.id} className="rounded-m bg-white p-3 shadow-[0_1px_4px_rgba(0,0,0,.06)]" data-prueba="contar">
              <div className="flex items-center gap-3">
                <FotoProducto foto={p.foto} respaldo={p.fotoCategoria} tam={44} />
                <span className="min-w-0 flex-1"><span className="block font-semibold leading-tight">{p.nombre}</span>
                  <span className="text-[13px] text-suave">La app dice {cant(p.stock)}{enPaca ? ` · paca de ${p.paca}` : ''}</span></span>
              </div>
              <div className="mt-2 grid grid-cols-3 gap-2">
                <label className="text-[12px] font-semibold text-suave">{enPaca ? 'Pacas' : p.unidad === 'UND' ? 'Unidades' : p.unidad === 'LB' ? 'Libras' : 'Kilos'}
                  <input inputMode="decimal" value={x?.paq ?? ''} onChange={(e) => poner(p.id, { paq: e.target.value })} aria-label={`${enPaca ? 'Pacas' : 'Cantidad'} de ${p.nombre}`}
                    className="mt-0.5 h-11 w-full rounded-m border border-borde bg-white px-2 text-right text-[16px] font-semibold text-texto" /></label>
                {enPaca && <label className="text-[12px] font-semibold text-suave">Sueltas
                  <input inputMode="decimal" value={x?.sue ?? ''} onChange={(e) => poner(p.id, { sue: e.target.value })} aria-label={`Sueltas de ${p.nombre}`}
                    className="mt-0.5 h-11 w-full rounded-m border border-borde bg-white px-2 text-right text-[16px] font-semibold text-texto" /></label>}
                {enPaca && <div className="text-[12px] font-semibold text-suave">Total<p className="mt-0.5 grid h-11 place-items-center rounded-m bg-fondo text-[16px] text-texto">{hecho ? cant(total(p, x)) : '—'}</p></div>}
              </div>
              {hecho && dif === 0 && <p className="mt-2 text-[13px] font-semibold text-exito">Igual: no se vendió ninguno</p>}
              {hecho && dif > 0 && <p className="mt-2 text-[13px] font-semibold text-aviso">Sobran {cant(dif)}: ¿llegó mercancía sin registrar? Se ajusta a {cant(total(p, x))}.</p>}
              {hecho && dif < 0 && (
                <div className="mt-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[14px]">Faltan <b>{cant(-dif)}</b></span>
                    <span className="flex gap-1.5" role="radiogroup" aria-label={`Qué pasó con ${p.nombre}`}>
                      {([[false, 'Se vendieron'], [true, 'Se perdieron']] as const).map(([k, t]) => (
                        <button key={t} role="radio" aria-checked={!!x?.perdido === k} onClick={() => poner(p.id, { perdido: k })}
                          className={`min-h-10 rounded-m border-2 px-2 text-[12.5px] font-semibold ${!!x?.perdido === k ? 'border-azul text-azul' : 'border-linea text-suave'}`}>{t}</button>
                      ))}
                    </span>
                  </div>
                  {!x?.perdido && <p className="text-[13px] text-suave">{cant(-dif)} × {pesos(p.precioVenta)} = <b>{pesos(Math.round(-dif * p.precioVenta))}</b> vendidos</p>}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {visibles.length === 80 && <p className="text-center text-[13px] text-suave">Busque o escoja una categoría para ver más.</p>}
      <Boton variante="principal" ancho disabled={nContados === 0} onClick={() => setTerminar(true)}>Terminar conteo y ver la semana</Boton>
      {terminar && (
        <Hoja titulo="¿Terminar el conteo?" alCerrar={() => setTerminar(false)}>
          <div className="flex flex-col gap-3">
            <p className="text-[14px]">Contados: <b>{nContados}</b> de {lista.length}. Los que no contó quedan como están.</p>
            <p className="text-[14px]">Vendido según el conteo: <b>{pesos(resumen.vendido)}</b>{resumen.perdidos ? ` · ${resumen.perdidos} con pérdida` : ''}{resumen.sobran ? ` · ${resumen.sobran} con mercancía de más` : ''}.</p>
            <Boton variante="principal" ancho onClick={() => void cerrar()}>Sí, terminar</Boton>
            <Boton variante="texto" ancho onClick={() => setTerminar(false)}>Seguir contando</Boton>
          </div>
        </Hoja>
      )}
    </Pagina>
  );
}

// ---------------------------------------------------------------- la semana

export function Semana() {
  const { db, usuario, irA } = useApp();
  const [s, setS] = useState<ResumenSemana | null>(null);
  const [atras, setAtras] = useState(0);
  const [error, setError] = useState('');
  useEffect(() => { resumenSemana(db, usuario, atras).then(setS).catch((e) => setError(textoError(e))); }, [db, usuario, atras]);
  const dif = s ? s.entroCierres - s.vendido : 0;
  return (
    <Pagina titulo={s ? `Semana · ${fechaCorta(s.desde)} al ${fechaCorta(s.hasta)}` : 'Semana'}>
      <div className="flex items-center gap-2">
        <button className="grid h-11 w-11 place-items-center rounded-m border-2 border-linea bg-white text-[20px] font-bold text-azul" aria-label="Semana anterior" onClick={() => setAtras(atras + 1)}>‹</button>
        <span className="flex-1 text-center text-[14px] font-semibold">{atras === 0 ? 'Esta semana' : atras === 1 ? 'La semana pasada' : `Hace ${atras} semanas`}</span>
        <button className="grid h-11 w-11 place-items-center rounded-m border-2 border-linea bg-white text-[20px] font-bold text-azul disabled:opacity-30" aria-label="Semana siguiente" disabled={atras === 0} onClick={() => setAtras(atras - 1)}>›</button>
      </div>
      {error && <Mensaje tipo="error">{error}</Mensaje>}
      {s && <>
        <Tarjeta className="flex flex-col">
          <TituloSeccion>Se vendió</TituloSeccion>
          <p className="font-titulo text-[28px] font-bold" data-prueba="vendido-semana">{pesos(s.vendido)}</p>
          <div className="my-1 border-t border-linea" />
          <Fila a="Para reponer la mercancía" b={pesos(s.costoVendido)} fuerte />
          <Fila a="Ganancia de lo vendido" b={pesos(s.ganancia)} clase="font-semibold text-exito" />
          <Fila a="Gastos" b={`−${pesos(s.gastos)}`} clase="text-error" />
          {s.perdido > 0 && <Fila a="Se perdió o dañó" b={`−${pesos(s.perdido)}`} clase="text-error" />}
          <div className="my-1 border-t border-linea" />
          <p className="flex items-baseline justify-between"><span className="font-semibold">Ganancia libre</span>
            <span className={`font-titulo text-[26px] font-bold ${s.gananciaLibre < 0 ? 'text-error' : 'text-exito'}`}>{pesos(s.gananciaLibre)}</span></p>
          {s.sinCosto > 0 && (
            <p className="mt-1 text-[13px] text-aviso">Hay {pesos(s.sinCosto)} vendidos de productos sin costo: la ganancia sale incompleta.{' '}
              <button className="font-semibold underline" onClick={() => irA('costos')}>Poner costos</button></p>
          )}
        </Tarjeta>
        <Tarjeta className="flex flex-col">
          <TituloSeccion>¿Cuadra con la plata?</TituloSeccion>
          <Fila a="Debió entrar (lo vendido)" b={pesos(s.vendido)} />
          <Fila a={`Entró (${s.cierres} cierre${s.cierres === 1 ? '' : 's'} de la noche)`} b={pesos(s.entroCierres)} />
          <Fila a="Diferencia" b={`${dif > 0 ? '+' : ''}${pesos(dif)}`} fuerte clase={dif < 0 ? 'text-aviso' : 'text-exito'} />
          <p className="text-[13px] text-suave">{s.cierres === 0 ? 'Todavía no hay cierres de la noche en esta semana.'
            : dif < 0 ? 'Entró menos de lo vendido. Revise: fiado sin anotar, algo dañado o un error de conteo.'
            : dif > 0 ? 'Entró más de lo que dice el conteo: puede faltar contar productos.' : 'Cuadra.'}</p>
        </Tarjeta>
        <Tarjeta className="flex flex-col">
          <TituloSeccion>Plata metida en mercancía</TituloSeccion>
          {s.mercanciaAntes != null && <Fila a="Al empezar la semana" b={pesos(s.mercanciaAntes)} />}
          <Fila a={atras === 0 ? 'Hoy' : 'Al final de la semana'} b={pesos(s.mercanciaHoy)} fuerte />
          {s.mercanciaAntes != null && (
            <p className="text-[13px] text-suave">{s.mercanciaHoy >= s.mercanciaAntes ? 'Se mantuvo o creció: bien.' : 'Bajó: se está sacando plata de la mercancía.'}</p>
          )}
        </Tarjeta>
        {s.masVendidos.length > 0 && (
          <Tarjeta className="flex flex-col">
            <TituloSeccion>Lo que más se vendió</TituloSeccion>
            {s.masVendidos.map((m) => <Fila key={m.nombre} a={m.nombre} b={`${cant(m.cantidad)}${m.ganancia != null ? ` · gana ${pesos(m.ganancia)}` : ''}`} />)}
          </Tarjeta>
        )}
      </>}
      {puede(usuario, Permiso.EDITAR_PRODUCTOS) && <Boton variante="secundario" ancho onClick={() => irA('conteo')}>Ir al conteo</Boton>}
    </Pagina>
  );
}
