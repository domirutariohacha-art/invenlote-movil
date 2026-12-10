import { cerrarOtrosEquipos, tengoCuentaAbierta } from '../plataforma/equipo';
import { useEffect, useState, type ReactNode } from 'react';
import { IcoMas, IcoMenos } from '../componentes/iconos';
import { turnoAbierto, turnosAbiertosDeOtros } from '../nucleo/turnos';
import { porQueNoCorregir, paraDevolver, devolver } from '../nucleo/devoluciones';
import { ProgresoNube } from '../componentes/ProgresoNube';
import { Barra, Boton, Campo, Hoja, Mensaje, Tarjeta, TituloSeccion } from '../componentes/ui';
import { Permiso, PERMISOS_QUE_SE_DAN, puede, textoPermiso, type Rol } from '../nucleo/permisos';
import { pendientes, ultimaSincronizacion } from '../nucleo/sincronizar';
import { ganancia, historialVentas, lineasDeVenta, masVendidos, ventasPorDia, ventasPorMedio, type VentaHistorial } from '../nucleo/reportes';
import { diaCorto, fechaConHora, horaCorta, sumarDias } from '../nucleo/fechas';
import { IcoBuscar } from '../componentes/iconos';
import { anularVenta, MEDIOS, type Medio } from '../nucleo/ventas';
import { cambiarActivo, cambiarPermisos, cambiarPin, crearUsuario, idDueno, listarUsuarios, type Usuario } from '../nucleo/usuarios';
import { pesos } from '../nucleo/pesos';
import { ahora, dia } from '../nucleo/tiempo';
import { nubeTienda } from '../plataforma/nube';
import { HojaComprobante } from './Documentos';
import { textoError, useApp } from './contexto';
import { sincronizarAhora } from './sincronizarAhora';
import QRCode from 'qrcode';

/** Pantalla con barra azul: con flecha si se abrió desde otra, con menú (☰) si se abrió desde el menú. */
export function Pagina({ titulo, alVolver, children }: { titulo: string; alVolver?: () => void; children: ReactNode }) {
  const { abrirMenu } = useApp();
  return (
    <div className="min-h-full bg-fondo">
      <Barra titulo={titulo} alVolver={alVolver} alMenu={abrirMenu} />
      <div className="flex flex-col gap-3 p-3">{children}</div>
    </div>
  );
}

const hora = (iso: string) => new Date(iso).toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Bogota' });

export function Nube({ alVolver }: { alVolver?: () => void }) {
  const { db, tienda, usuario, recargarCatalogo } = useApp();
  const [faltan, setFaltan] = useState<number | null>(null);
  const [ultima, setUltima] = useState<string | null>(null);
  const [paso, setPaso] = useState('');
  const [resultado, setResultado] = useState<{ tipo: 'bien' | 'error'; texto: string } | null>(null);
  const leer = async () => { setFaltan(await pendientes(db)); setUltima(await ultimaSincronizacion(db)); };
  useEffect(() => { void leer(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function ir() {
    setResultado(null);
    try {
      const r = await sincronizarAhora(db, setPaso, usuario);
      await recargarCatalogo();
      const UNO: Record<string, string> = { productos: 'producto', ventas: 'venta', compras: 'compra', clientes: 'cliente', gastos: 'gasto', abonos: 'abono',
        categorías: 'categoría', usuarios: 'usuario', 'retiros y fiados': 'retiro o fiado', pagos: 'pago', 'turnos de caja': 'turno de caja' };
      const enviado = Object.entries(r.enviado).map(([k, n]) => `${n} ${n === 1 ? UNO[k] ?? k : k}`);
      setResultado({ tipo: 'bien', texto: `✓ Listo. ${enviado.length ? `Se envió: ${enviado.join(', ')}.` : 'No había nada nuevo por enviar.'} ${
        r.bajadas > 0 ? 'Se recibió lo nuevo de los otros celulares.' : 'No llegó nada nuevo.'}` });
    } catch (e) {
      setResultado({ tipo: 'error', texto: textoError(e) });
    } finally {
      setPaso('');
      await leer();
    }
  }

  return (
    <Pagina titulo="Sincronizar" alVolver={alVolver}>
      <Tarjeta className="flex flex-col gap-2">
        <p className="text-[15px]">{faltan === 0 ? 'Todo lo de este celular ya está en la nube.' : faltan === null ? '…' : <>Faltan por enviar <b>{faltan}</b> datos.</>}</p>
        <p className="text-[13px] text-suave">{ultima ? `Última vez: ${hora(ultima)}` : 'Todavía no se ha sincronizado.'}</p>
      </Tarjeta>
      {paso && (
        <div aria-live="polite"><Tarjeta className="py-4">
          <ProgresoNube modo={paso.startsWith('Paso 2') ? 'bajar' : 'subir'} progreso={null} tam={140}
            texto={paso.startsWith('Paso 2') ? 'Recibiendo lo de los otros celulares' : 'Enviando lo de este celular'} />
          <p className="mt-2 text-center text-[13px] text-suave">{paso.replace(/^Paso \d de 2 · /, '')}</p>
        </Tarjeta></div>
      )}
      {resultado && <Mensaje tipo={resultado.tipo}>{resultado.texto}</Mensaje>}
      <Boton variante="principal" ancho disabled={!!paso} onClick={ir}>{paso ? 'Sincronizando…' : 'Enviar y recibir ahora'}</Boton>
      <p className="text-[13px] text-suave">
        Hace dos cosas: <b>envía</b> lo de este celular (ventas, productos, compras…) y <b>recibe</b> lo de los otros celulares.
        {tienda.rol === 'ADMIN' ? '' : ' Al cerrar el turno se envía solo si hay internet.'}
      </p>
    </Pagina>
  );
}

type Periodo = 'hoy' | 'ayer' | 'semana' | 'mes' | 'fechas';
const PERIODOS: [Periodo, string][] = [['hoy', 'Hoy'], ['ayer', 'Ayer'], ['semana', '7 días'], ['mes', 'Este mes'], ['fechas', 'Fechas']];

/** Historial de ventas: por periodo, buscando por cliente, número o producto. */
export function HistorialVentas({ alVolver }: { alVolver?: () => void }) {
  const { db, usuario, tienda, recargarCatalogo, avisar } = useApp();
  const hoy = dia(ahora());
  const [periodo, setPeriodo] = useState<Periodo>('hoy');
  const [desde, setDesde] = useState(hoy);
  const [hasta, setHasta] = useState(hoy);
  const [buscar, setBuscar] = useState('');
  const [limite, setLimite] = useState(100);
  const [res, setRes] = useState<{ ventas: VentaHistorial[]; total: number; cantidad: number; hayMas: boolean } | null>(null);
  const [abierta, setAbierta] = useState<string | null>(null);
  const [lineas, setLineas] = useState<{ nombre: string; cantidad: number; total: number }[]>([]);
  const [recibo, setRecibo] = useState<string | null>(null);

  const rango = (): [string, string] => {
    if (periodo === 'hoy') return [hoy, hoy];
    if (periodo === 'ayer') return [sumarDias(hoy, -1), sumarDias(hoy, -1)];
    if (periodo === 'semana') return [sumarDias(hoy, -6), hoy];
    if (periodo === 'mes') return [`${hoy.slice(0, 7)}-01`, hoy];
    return desde <= hasta ? [desde, hasta] : [hasta, desde];
  };
  const [d1, d2] = rango();
  const leer = () => historialVentas(db, d1, d2, buscar, limite).then(setRes);
  useEffect(() => {
    const t = setTimeout(() => { void leer(); }, buscar ? 250 : 0);
    return () => clearTimeout(t);
  }, [d1, d2, buscar, limite]); // eslint-disable-line react-hooks/exhaustive-deps

  const [puede, setPuede] = useState<string | null>(null); // null = sí puede corregirla; si no, el porqué
  const [devolviendo, setDevolviendo] = useState<VentaHistorial | null>(null);
  async function abrir(id: string) {
    setAbierta(abierta === id ? null : id);
    setLineas(await lineasDeVenta(db, id));
    setPuede(await porQueNoCorregir(db, usuario, id).catch((e) => textoError(e)));
  }

  async function anular(v: VentaHistorial) {
    // de un turno ya cerrado: anular no saca plata de la caja de hoy (para devolverle la plata, mejor «Devolver productos»)
    const [tu] = await db.consultar<{ cerrado: string | null }>('select t.cerrado from ventas v join turnos t on t.id = v.turno_id where v.id = ?', [v.id]);
    if (tu?.cerrado && !window.confirm('Esa venta es de un turno ya cerrado: anularla no saca plata de la caja de hoy. Si le va a devolver la plata al cliente, use «Devolver productos». ¿Anular de todos modos?')) return;
    const motivo = window.prompt(`Anular la venta ${v.numero} de ${pesos(v.total)}. ¿Por qué?`);
    if (!motivo) return;
    try {
      await anularVenta(db, usuario, v.id, motivo);
      await recargarCatalogo();
      avisar('Venta anulada. Los productos volvieron al inventario.');
      await leer();
    } catch (e) {
      avisar(textoError(e), 'error');
    }
  }

  // agrupadas por día: «Hoy», «Ayer», «3 dic»
  const grupos: { dia: string; ventas: VentaHistorial[] }[] = [];
  for (const v of res?.ventas ?? []) {
    const d = dia(v.fecha);
    if (grupos.at(-1)?.dia !== d) grupos.push({ dia: d, ventas: [] });
    grupos.at(-1)!.ventas.push(v);
  }
  const unDia = d1 === d2;

  return (
    <Pagina titulo="Historial de ventas" alVolver={alVolver}>
      <div className="flex gap-1.5 overflow-x-auto pb-0.5" role="radiogroup" aria-label="Periodo">
        {PERIODOS.map(([k, t]) => (
          <button key={k} type="button" role="radio" aria-checked={periodo === k} onClick={() => { setPeriodo(k); setLimite(100); }}
            className={`min-h-10 shrink-0 rounded-m border px-3 text-[14px] font-semibold ${periodo === k ? 'border-azul bg-azul text-white' : 'border-linea bg-white'}`}>{t}</button>
        ))}
      </div>
      {periodo === 'fechas' && (
        <div className="grid grid-cols-2 gap-2">
          <label className="text-[13px] font-semibold text-suave">Desde
            <input type="date" value={desde} max={hoy} onChange={(e) => setDesde(e.target.value)} aria-label="Desde"
              className="mt-1 h-12 w-full rounded-m border border-borde bg-white px-2 text-[16px] font-normal text-texto" /></label>
          <label className="text-[13px] font-semibold text-suave">Hasta
            <input type="date" value={hasta} max={hoy} onChange={(e) => setHasta(e.target.value)} aria-label="Hasta"
              className="mt-1 h-12 w-full rounded-m border border-borde bg-white px-2 text-[16px] font-normal text-texto" /></label>
        </div>
      )}
      <div className="relative">
        <span className="pointer-events-none absolute top-3 left-3 text-suave"><IcoBuscar /></span>
        <input value={buscar} onChange={(e) => { setBuscar(e.target.value); setLimite(100); }} placeholder="Cliente, número o producto" aria-label="Buscar venta"
          className="h-12 w-full rounded-m border border-borde bg-white pr-3 pl-11 text-[16px] outline-none focus:outline-2 focus:outline-azul" />
      </div>
      <Tarjeta className="flex items-end justify-between">
        <span className="text-[14px] text-suave" data-prueba="cantidad-ventas">{res ? `${res.cantidad} venta${res.cantidad === 1 ? '' : 's'}${buscar ? ` encontrada${res.cantidad === 1 ? '' : 's'}` : ''}` : '…'}</span>
        <span className="font-titulo text-[22px] font-bold" data-prueba="total-historial">{pesos(res?.total ?? 0)}</span>
      </Tarjeta>
      {res && res.ventas.length === 0 && (
        <p className="py-8 text-center text-[14px] text-suave">{buscar ? 'No hay ventas que coincidan en esas fechas.' : unDia ? 'No hay ventas ese día.' : 'No hay ventas en esas fechas.'}</p>
      )}
      {grupos.map((gr) => (
        <section key={gr.dia} className="flex flex-col gap-2">
          {!unDia && <h3 className="mt-1 text-[13px] font-semibold text-suave">{diaCorto(gr.dia, hoy)}</h3>}
          <ul className="flex flex-col gap-2">
            {gr.ventas.map((v) => (
              <li key={v.id} className="rounded-m bg-white shadow-[0_1px_4px_rgba(0,0,0,.06)]">
                <button onClick={() => abrir(v.id)} aria-expanded={abierta === v.id} className="flex min-h-14 w-full items-center gap-3 px-3 py-2 text-left">
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{v.numero} · {horaCorta(v.fecha)}</span>
                    <span className="block truncate text-[13px] text-suave">
                      {v.cliente && <b className="text-texto">{v.cliente} · </b>}{v.productos || v.usuario}
                    </span>
                    {(v.fiado > 0 || v.anulada) && v.tipo !== 'DEVOLUCION' && (
                      <span className="text-[13px] font-semibold">
                        {v.anulada ? <span className="text-error">Anulada</span> : <span className="text-aviso">Fiado {pesos(v.fiado)}</span>}
                      </span>
                    )}
                    {v.tipo === 'DEVOLUCION' && <span className="text-[13px] font-semibold text-error" data-prueba="es-devolucion">Devolución de la venta {v.devuelveNumero}</span>}
                  </span>
                  <span className={`shrink-0 font-semibold ${v.anulada ? 'text-suave line-through' : ''}`}>{pesos(v.total)}</span>
                </button>
                {abierta === v.id && (
                  <div className="border-t border-linea px-3 pb-3 text-[14px]">
                    <p className="pt-2 text-[13px] text-suave">{fechaConHora(v.fecha, hoy)} · atendió {v.usuario || '—'}</p>
                    {lineas.map((l, i) => (
                      <p key={i} className="flex justify-between py-1"><span>{l.nombre} x{String(l.cantidad).replace('.', ',')}</span><span>{pesos(l.total)}</span></p>
                    ))}
                    <div className="mt-1 flex flex-wrap gap-1">
                      <Boton variante="texto" className="px-2" onClick={() => setRecibo(v.id)}>Ver recibo</Boton>
                      {puede === null && !v.anulada && v.tipo !== 'DEVOLUCION' && <Boton variante="secundario" className="px-2" onClick={() => setDevolviendo(v)}>Devolver productos</Boton>}
                      {puede === null && !v.anulada && v.tipo !== 'DEVOLUCION' && <Boton variante="peligro" className="px-2" onClick={() => anular(v)}>Anular venta</Boton>}
                    </div>
                    {puede && !v.anulada && v.tipo !== 'DEVOLUCION' && v.tipo !== 'CONTEO' && <p className="mt-1 text-[12.5px] text-suave">Para devolver o anular: {puede}</p>}
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}
      {res?.hayMas && <Boton variante="secundario" ancho onClick={() => setLimite(limite + 100)}>Ver más ventas</Boton>}
      {recibo && <HojaComprobante ventaId={recibo} alCerrar={() => setRecibo(null)} />}
      {devolviendo && <HojaDevolver venta={devolviendo} alCerrar={async (hecho) => {
        setDevolviendo(null);
        if (hecho) { avisar(hecho); await recargarCatalogo(); await leer(); setAbierta(null); }
      }} />}
    </Pagina>
  );
}

/** Devolver una parte (o todo) de una venta: qué productos, si vienen dañados y cómo se le devuelve la plata. */
function HojaDevolver({ venta, alCerrar }: { venta: VentaHistorial; alCerrar: (hecho?: string) => void }) {
  const { db, usuario } = useApp();
  const [info, setInfo] = useState<Awaited<ReturnType<typeof paraDevolver>> | null>(null);
  const [cant, setCant] = useState<Record<string, number>>({});
  const [danado, setDanado] = useState<Record<string, boolean>>({});
  const [medio, setMedio] = useState<Medio>('EFECTIVO');
  const [motivo, setMotivo] = useState('');
  const [cajas, setCajas] = useState<{ id: string; texto: string }[]>([]);
  const [caja, setCaja] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    void (async () => {
      const i = await paraDevolver(db, venta.id);
      setInfo(i);
      if (i.fiado > i.fiadoDevuelto) setMedio('FIADO');
      const propio = await turnoAbierto(db, usuario);
      const otras = await turnosAbiertosDeOtros(db, usuario);
      const l = [...(propio ? [{ id: propio.id, texto: 'Mi caja' }] : []), ...otras.map((o) => ({ id: o.id, texto: `Caja de ${o.nombre}` }))];
      setCajas(l);
      setCaja(l[0]?.id ?? '');
    })().catch((e) => setError(textoError(e)));
  }, [db, venta.id, usuario]);
  const total = info ? info.lineas.reduce((s, l) => s + Math.round((cant[l.productoId] ?? 0) * l.precioNeto), 0) : 0;
  const poner = (id: string, n: number, max: number) => setCant({ ...cant, [id]: Math.max(0, Math.min(max, Math.round(n * 1000) / 1000)) });
  async function hacer() {
    setError('');
    try {
      if (!caja) throw new Error('Abra la caja para devolver: la plata sale de la caja abierta');
      const r = await devolver(db, usuario, { ventaId: venta.id, turnoId: caja, medio, motivo,
        lineas: Object.entries(cant).map(([productoId, cantidad]) => ({ productoId, cantidad, danado: !!danado[productoId] })) });
      alCerrar(medio === 'FIADO' ? `Devuelto: se le bajaron ${pesos(r.total)} de la deuda.` : `Devuelto: entréguele ${pesos(r.total)} al cliente.`);
    } catch (e) { setError(textoError(e)); }
  }
  const puedeFiado = !!info && info.fiado - info.fiadoDevuelto > 0;
  return (
    <Hoja titulo={`Devolver de la venta ${venta.numero}`} alCerrar={() => alCerrar()}>
      {!info ? <p className="text-[14px] text-suave">Cargando…</p> : (
        <div className="flex flex-col gap-3">
          <ul className="flex flex-col gap-2" aria-label="Qué devuelven">
            {info.lineas.map((l) => {
              const max = Math.round((l.vendido - l.devuelto) * 1000) / 1000;
              const n = cant[l.productoId] ?? 0;
              const paso = l.unidad === 'UND' ? 1 : 0.5;
              return (
                <li key={l.productoId} className="rounded-m border border-linea p-2" data-prueba="linea-devolver">
                  <div className="flex items-center gap-2">
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold">{l.nombre}</span>
                      <span className="text-[13px] text-suave">{max > 0 ? `Puede devolver hasta ${String(max).replace('.', ',')} · ${pesos(Math.round(l.precioNeto))} c/u` : 'Ya se devolvió todo'}</span>
                    </span>
                    <button aria-label={`Una menos de ${l.nombre}`} disabled={n <= 0} onClick={() => poner(l.productoId, n - paso, max)} className="grid h-10 w-10 place-items-center text-azul disabled:opacity-40"><IcoMenos tam={20} /></button>
                    <span className="w-8 text-center font-semibold" data-prueba="cant-devolver">{String(n).replace('.', ',')}</span>
                    <button aria-label={`Una más de ${l.nombre}`} disabled={n >= max} onClick={() => poner(l.productoId, n + paso, max)} className="grid h-10 w-10 place-items-center text-azul disabled:opacity-40"><IcoMas tam={20} /></button>
                  </div>
                  {n > 0 && (
                    <label className="mt-1 flex min-h-10 items-center gap-2 text-[14px]">
                      <input type="checkbox" checked={!!danado[l.productoId]} onChange={(e) => setDanado({ ...danado, [l.productoId]: e.target.checked })} className="h-5 w-5 accent-azul" />
                      Vino dañado o vencido (no vuelve al inventario)
                    </label>
                  )}
                </li>
              );
            })}
          </ul>
          <div>
            <span className="mb-1 block text-[13px] font-semibold text-suave">¿Cómo se le devuelve?</span>
            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Cómo se le devuelve">
              {([['EFECTIVO', 'Efectivo de la caja'], ['NEQUI', 'Nequi'], ['TRANSFERENCIA', 'Transferencia'], ...(puedeFiado ? [['FIADO', 'Bajarle de la deuda']] : [])] as [Medio, string][]).map(([m, t]) => (
                <button key={m} role="radio" aria-checked={medio === m} onClick={() => setMedio(m)}
                  className={`min-h-11 rounded-m border-2 px-2 text-[14px] font-semibold ${medio === m ? 'border-azul text-azul' : 'border-linea bg-white'}`}>{t}</button>
              ))}
            </div>
          </div>
          {cajas.length > 1 && (
            <label className="block">
              <span className="mb-1 block text-[13px] font-semibold text-suave">Sale de</span>
              <select value={caja} onChange={(e) => setCaja(e.target.value)} className="h-12 w-full rounded-m border border-borde bg-white px-3 text-[16px]" aria-label="De qué caja sale">
                {cajas.map((c) => <option key={c.id} value={c.id}>{c.texto}</option>)}
              </select>
            </label>
          )}
          {cajas.length === 0 && <Mensaje tipo="aviso">No hay caja abierta: ábrala primero, porque la devolución sale de la caja de hoy.</Mensaje>}
          <Campo etiqueta="¿Por qué lo devuelven?" value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ej.: se equivocó de producto" />
          {error && <Mensaje tipo="error">{error}</Mensaje>}
          <Boton variante="principal" ancho disabled={total <= 0 || !motivo.trim() || !caja} onClick={() => void hacer()}>
            {medio === 'FIADO' ? `Bajarle ${pesos(total)} de la deuda` : `Devolver ${pesos(total)}`}</Boton>
        </div>
      )}
    </Hoja>
  );
}

export function Reportes({ alVolver }: { alVolver?: () => void }) {
  const { db, usuario, tienda } = useApp();
  const hoy = dia(ahora());
  const [rango, setRango] = useState<7 | 30>(7);
  const [datos, setDatos] = useState<{
    dias: { dia: string; total: number; cantidad: number }[]; medios: { medio: string; total: number }[];
    top: { nombre: string; cantidad: number; total: number }[]; gan: { ventas: number; costo: number; ganancia: number; sinCosto: number } | null;
  } | null>(null);

  useEffect(() => {
    const desde = dia(ahora(new Date(Date.now() - (rango - 1) * 86400_000)));
    (async () => setDatos({
      dias: await ventasPorDia(db, desde, hoy), medios: await ventasPorMedio(db, desde, hoy), top: await masVendidos(db, desde, hoy, 10),
      gan: puede(usuario, Permiso.VER_COSTOS) && tienda.rol === 'ADMIN' ? await ganancia(db, usuario, desde, hoy) : null,
    }))();
  }, [rango]); // eslint-disable-line react-hooks/exhaustive-deps

  const max = Math.max(1, ...(datos?.dias.map((d) => d.total) ?? [1]));
  const total = datos?.dias.reduce((s, d) => s + d.total, 0) ?? 0;
  return (
    <Pagina titulo="Reportes" alVolver={alVolver}>
      <div role="radiogroup" aria-label="Periodo" className="grid grid-cols-2 gap-2">
        {([7, 30] as const).map((r) => (
          <button key={r} role="radio" aria-checked={rango === r} onClick={() => setRango(r)}
            className={`min-h-12 rounded-m border-2 font-semibold ${rango === r ? 'border-azul text-azul' : 'border-borde text-suave'}`}>Últimos {r} días</button>
        ))}
      </div>
      {datos && (
        <>
          <Tarjeta>
            <TituloSeccion>Ventas</TituloSeccion>
            <p className="font-titulo text-[28px] font-bold">{pesos(total)}</p>
            {datos.gan && <p className="text-[14px]">Ganancia: <b className="text-exito">{pesos(datos.gan.ganancia)}</b> <span className="text-suave">(costo {pesos(datos.gan.costo)})</span></p>}
            {datos.gan && datos.gan.sinCosto > 0 && <p className="text-[13px] font-semibold text-aviso">{pesos(datos.gan.sinCosto)} se vendieron sin costo registrado: no se sabe cuánto dejaron.</p>}
            <div className="mt-3 flex h-36 items-end gap-1" role="img" aria-label="Ventas por día">
              {datos.dias.map((d) => (
                <div key={d.dia} className="flex flex-1 flex-col items-center justify-end gap-1" title={`${d.dia}: ${pesos(d.total)}`}>
                  <div className="w-full rounded-t-[2px] bg-azul" style={{ height: `${(d.total / max) * 100}%` }} />
                  {rango === 7 && <span className="text-[11px] text-suave">{d.dia.slice(8)}</span>}
                </div>
              ))}
              {datos.dias.length === 0 && <p className="w-full self-center text-center text-[14px] text-suave">Sin ventas en este periodo.</p>}
            </div>
          </Tarjeta>
          <Tarjeta>
            <TituloSeccion>Por medio de pago</TituloSeccion>
            {datos.medios.map((m) => (
              <p key={m.medio} className="flex justify-between border-b border-linea py-2 text-[15px] last:border-0">
                <span>{MEDIOS.find((x) => x.medio === m.medio)?.texto ?? m.medio}</span><b>{pesos(m.total)}</b>
              </p>
            ))}
          </Tarjeta>
          <Tarjeta>
            <TituloSeccion>Lo más vendido</TituloSeccion>
            {datos.top.map((p, i) => (
              <p key={i} className="flex justify-between gap-2 border-b border-linea py-2 text-[15px] last:border-0">
                <span className="truncate">{i + 1}. {p.nombre} <span className="text-suave">x{String(p.cantidad).replace('.', ',')}</span></span><b>{pesos(p.total)}</b>
              </p>
            ))}
          </Tarjeta>
        </>
      )}
    </Pagina>
  );
}

export function Usuarios({ alVolver }: { alVolver?: () => void }) {
  const { db, usuario, avisar } = useApp();
  const [lista, setLista] = useState<Usuario[]>([]);
  const [dueno, setDueno] = useState<string | null>(null);
  const [abierto, setAbierto] = useState<Usuario | 'nuevo' | null>(null);
  const leer = async () => { setLista(await listarUsuarios(db)); setDueno(await idDueno(db)); };
  useEffect(() => { void leer(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (abierto) {
    return <FormUsuario u={abierto === 'nuevo' ? null : abierto} esDueno={abierto !== 'nuevo' && abierto.id === dueno}
      alCerrar={async (texto) => { setAbierto(null); if (texto) avisar(texto); await leer(); }} />;
  }
  return (
    <Pagina titulo="Usuarios" alVolver={alVolver}>
      <Boton variante="secundario" onClick={() => setAbierto('nuevo')}>Nuevo usuario</Boton>
      <ul className="flex flex-col gap-2">
        {lista.map((u) => (
          <li key={u.id}>
            <button onClick={() => setAbierto(u)} className="flex min-h-14 w-full items-center justify-between rounded-m bg-white px-4 text-left shadow-[0_1px_4px_rgba(0,0,0,.06)]">
              <span><span className={`block font-semibold ${u.activo ? '' : 'text-suave line-through'}`}>{u.nombre}</span>
                <span className="text-[13px] text-suave">{u.usuario}{u.id === usuario.id && ' · usted'}</span></span>
              <span className="text-[13px]">{u.id === dueno ? <b className="text-azul">Dueño</b> : u.rol === 'ADMIN' ? 'Administrador' : 'Cajero'}</span>
            </button>
          </li>
        ))}
      </ul>
      <p className="text-[13px] text-suave">Los cambios llegan a los otros celulares cuando oprima «Sincronizar».</p>
    </Pagina>
  );
}

function FormUsuario({ u, esDueno, alCerrar }: { u: Usuario | null; esDueno: boolean; alCerrar: (texto?: string) => void }) {
  const { db, usuario } = useApp();
  const [d, setD] = useState({ nombre: u?.nombre ?? '', usuario: u?.usuario ?? '', rol: (u?.rol ?? 'CAJERO') as Rol, pin: '' });
  const [permisos, setPermisos] = useState<Permiso[]>(u?.permisos ?? []);
  const [error, setError] = useState('');

  async function guardar() {
    setError('');
    try {
      if (!u) {
        await crearUsuario(db, usuario, { ...d, permisos });
        return alCerrar(`Usuario «${d.usuario}» creado`);
      }
      if (d.pin) await cambiarPin(db, usuario, u.id, d.pin);
      if (u.rol === 'CAJERO' && JSON.stringify(permisos) !== JSON.stringify(u.permisos)) await cambiarPermisos(db, usuario, u.id, permisos);
      alCerrar('Cambios guardados');
    } catch (e) {
      setError(textoError(e));
    }
  }

  async function activar(activo: boolean) {
    try {
      await cambiarActivo(db, usuario, u!.id, activo);
      alCerrar(activo ? 'Usuario activado' : 'Usuario desactivado');
    } catch (e) {
      setError(textoError(e));
    }
  }

  return (
    <Pagina titulo={u ? u.nombre : 'Nuevo usuario'} alVolver={() => alCerrar()}>
      <Tarjeta className="flex flex-col gap-3">
        {!u && <>
          <Campo etiqueta="Nombre" value={d.nombre} onChange={(e) => setD({ ...d, nombre: e.target.value })} />
          <Campo etiqueta="Usuario" value={d.usuario} autoCapitalize="none" onChange={(e) => setD({ ...d, usuario: e.target.value })} />
          <div role="radiogroup" aria-label="Rol" className="grid grid-cols-2 gap-2">
            {(['CAJERO', 'ADMIN'] as const).map((r) => (
              <button key={r} role="radio" aria-checked={d.rol === r} onClick={() => setD({ ...d, rol: r })}
                className={`min-h-12 rounded-m border-2 font-semibold ${d.rol === r ? 'border-azul text-azul' : 'border-borde text-suave'}`}>{r === 'ADMIN' ? 'Administrador' : 'Cajero'}</button>
            ))}
          </div>
        </>}
        <Campo etiqueta={u ? 'PIN nuevo (déjelo vacío para no cambiarlo)' : 'PIN'} value={d.pin} type="password" inputMode="numeric" maxLength={6}
          onChange={(e) => setD({ ...d, pin: e.target.value.replace(/\D/g, '') })} />
      </Tarjeta>
      {d.rol === 'CAJERO' && (
        <Tarjeta>
          <TituloSeccion>Qué más puede hacer</TituloSeccion>
          <p className="mb-2 text-[13px] text-suave">Todo cajero vende, fía dentro del cupo y cierra su turno.</p>
          {PERMISOS_QUE_SE_DAN.map((p) => (
            <label key={p} className="flex min-h-12 items-center gap-3 text-[15px]">
              <input type="checkbox" className="h-5 w-5 accent-azul" checked={permisos.includes(p)}
                onChange={(e) => setPermisos(e.target.checked ? [...permisos, p] : permisos.filter((x) => x !== p))} />
              {textoPermiso(p)}
            </label>
          ))}
        </Tarjeta>
      )}
      {error && <Mensaje tipo="error">{error}</Mensaje>}
      <Boton variante="principal" ancho onClick={guardar}>{u ? 'Guardar cambios' : 'Crear usuario'}</Boton>
      {u && !esDueno && u.id !== usuario.id && (
        <Boton variante={u.activo ? 'peligro' : 'texto'} ancho onClick={() => activar(!u.activo)}>{u.activo ? 'Desactivar usuario' : 'Activar usuario'}</Boton>
      )}
      {esDueno && usuario.id !== u?.id && <p className="text-[13px] text-suave">Es la cuenta del dueño: solo él la puede cambiar.</p>}
    </Pagina>
  );
}

export function Celulares({ alVolver }: { alVolver?: () => void }) {
  const [lista, setLista] = useState<{ uid: string; rol: string; activo: boolean; nombre_celular: string }[]>([]);
  const [codigo, setCodigo] = useState<{ c: string; qr: string; rol: 'ADMIN' | 'CAJERO' } | null>(null);
  const [error, setError] = useState('');
  const leer = () => nubeTienda.misCelulares().then(setLista).catch((e) => setError(textoError(e)));
  useEffect(() => { void leer(); }, []);
  const [conCuenta, setConCuenta] = useState(false);
  const [cerrados, setCerrados] = useState(false);
  useEffect(() => { void tengoCuentaAbierta().then(setConCuenta).catch(() => {}); }, []);

  async function cerrarOtros() {
    if (!window.confirm('Se cierra su cuenta en todos los demás equipos donde haya entrado (computadores, otros celulares). Este equipo sigue abierto. ¿Seguir?')) return;
    setError('');
    try {
      await cerrarOtrosEquipos();
      setCerrados(true);
    } catch (e) {
      setError(textoError(e));
    }
  }

  async function generar(rol: 'ADMIN' | 'CAJERO') {
    setError('');
    if (rol === 'ADMIN' && !window.confirm('Un celular de administración puede ver costos, registrar compras y cambiar productos (según el permiso de cada persona). ¿Generar el código?')) return;
    try {
      const c = await nubeTienda.generarCodigo(rol);
      setCodigo({ c, rol, qr: await QRCode.toDataURL(c, { margin: 1, width: 240, color: { dark: '#1F2933', light: '#FFFFFF' } }) });
    } catch (e) {
      setError(textoError(e));
    }
  }

  async function quitar(uid: string, nombre: string) {
    if (!window.confirm(`¿Desvincular «${nombre}»? Ese celular ya no podrá enviar ni recibir.`)) return;
    try {
      await nubeTienda.desvincular(uid);
      await leer();
    } catch (e) {
      setError(textoError(e));
    }
  }

  return (
    <Pagina titulo="Celulares" alVolver={alVolver}>
      <Tarjeta className="flex flex-col items-center gap-3 text-center">
        <TituloSeccion>Vincular un celular</TituloSeccion>
        {codigo ? (
          <>
            <img src={codigo.qr} alt={`Código QR ${codigo.c}`} width={200} height={200} />
            <p className="font-titulo text-[34px] font-bold tracking-[.12em]">{codigo.c}</p>
            <p className="text-[14px] font-semibold text-azul">{codigo.rol === 'ADMIN' ? 'Celular de administración' : 'Celular de tendera'}</p>
            <p className="text-[13px] text-suave">En el otro equipo: InvenLote › «Me dieron un código de 8 números». Sirve una vez y dura 15 minutos. Si es el celular propio de una persona, mejor dele acceso con su correo (abajo): así entra con su Google en cualquier equipo.</p>
          </>
        ) : <p className="text-[14px] text-suave">Genere un código y escríbalo o escanéelo en el otro celular.</p>}
        <Boton variante="principal" ancho onClick={() => void generar('CAJERO')}>Código para celular de tendera</Boton>
        <Boton variante="secundario" ancho onClick={() => void generar('ADMIN')}>Código para celular de administración</Boton>
        <p className="text-[12px] text-suave">El de tendera solo vende y no ve costos. El de administración ve costos y registra compras, si la persona tiene el permiso.</p>
      </Tarjeta>
      <PersonasConCorreo />
      {conCuenta && (
        <Tarjeta className="flex flex-col gap-2">
          <TituloSeccion>Su cuenta en otros equipos</TituloSeccion>
          <p className="text-[14px] text-suave">Si entró con su cuenta en un computador prestado y lo dejó abierto, ciérrelo desde aquí. Si ese equipo ya envió todo, se borran los datos de la tienda que tenía guardados.</p>
          {cerrados
            ? <Mensaje tipo="bien">Listo. Los otros equipos se cierran en menos de una hora.</Mensaje>
            : <Boton variante="secundario" ancho onClick={() => void cerrarOtros()}>Cerrar mi cuenta en los otros equipos</Boton>}
        </Tarjeta>
      )}
      {error && <Mensaje tipo="error">{error}</Mensaje>}
      <ul className="flex flex-col gap-2">
        {lista.map((c) => (
          <li key={c.uid} className="flex min-h-14 items-center gap-3 rounded-m bg-white px-4">
            <span className="flex-1"><span className={`block font-semibold ${c.activo ? '' : 'text-suave line-through'}`}>{c.nombre_celular || 'Celular'}</span>
              <span className="text-[13px] text-suave">{c.rol === 'ADMIN' ? 'Administración' : 'Tendera'}</span></span>
            {c.activo && c.nombre_celular !== 'Celular de la administradora' && <Boton variante="peligro" onClick={() => quitar(c.uid, c.nombre_celular)}>Desvincular</Boton>}
          </li>
        ))}
      </ul>
    </Pagina>
  );
}

/** La administradora escribe el correo de quien trabaja con ella: esa persona entra con su Google en cualquier equipo, sin código. */
function PersonasConCorreo() {
  const [lista, setLista] = useState<{ correo: string; rol: 'ADMIN' | 'CAJERO'; nombre: string; ya_entro: boolean }[]>([]);
  const [correo, setCorreo] = useState('');
  const [nombre, setNombre] = useState('');
  const [rol, setRol] = useState<'ADMIN' | 'CAJERO'>('CAJERO');
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const leer = () => nubeTienda.accesosCorreo().then(setLista).catch((e) => setError(textoError(e)));
  useEffect(() => { void leer(); }, []);

  async function agregar() {
    setError('');
    if (rol === 'ADMIN' && !window.confirm('Con acceso de administración esa persona ve costos, registra compras y cambia productos. ¿Darle ese acceso?')) return;
    setOcupado(true);
    try {
      await nubeTienda.agregarAcceso(correo, rol, nombre);
      setCorreo(''); setNombre('');
      await leer();
    } catch (e) { setError(textoError(e)); } finally { setOcupado(false); }
  }

  async function quitar(c: string) {
    if (!window.confirm(`¿Quitarle el acceso a ${c}? Si ya había entrado, queda afuera en todos sus equipos.`)) return;
    try { await nubeTienda.quitarAcceso(c); await leer(); } catch (e) { setError(textoError(e)); }
  }

  return (
    <Tarjeta className="flex flex-col gap-3">
      <TituloSeccion>Personas que entran con su correo</TituloSeccion>
      <p className="text-[14px] text-suave">Escriba el correo de Google de quien trabaja con usted. Esa persona toca «Entrar con Google» en cualquier celular o computador y entra a la tienda, sin códigos.</p>
      {lista.length > 0 && (
        <ul className="flex flex-col divide-y divide-linea">
          {lista.map((a) => (
            <li key={a.correo} className="flex min-h-14 items-center gap-3 py-2">
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{a.nombre || a.correo}</span>
                <span className="block truncate text-[13px] text-suave">{a.nombre ? `${a.correo} · ` : ''}{a.rol === 'ADMIN' ? 'Administración' : 'Tendera'} · {a.ya_entro ? 'Ya entró' : 'Todavía no ha entrado'}</span>
              </span>
              <Boton variante="texto" onClick={() => void quitar(a.correo)}>Quitar</Boton>
            </li>
          ))}
        </ul>
      )}
      <Campo etiqueta="Correo" type="email" value={correo} onChange={(e) => setCorreo(e.target.value)} autoCapitalize="none" placeholder="nombre@gmail.com" />
      <Campo etiqueta="Nombre (opcional)" value={nombre} onChange={(e) => setNombre(e.target.value)} />
      <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Qué puede hacer">
        {([['CAJERO', 'Tendera'], ['ADMIN', 'Administración']] as const).map(([k, t]) => (
          <button key={k} type="button" role="radio" aria-checked={rol === k} onClick={() => setRol(k)}
            className={`min-h-11 rounded-m border-2 text-[14px] font-semibold ${rol === k ? 'border-azul text-azul' : 'border-linea bg-white text-suave'}`}>{t}</button>
        ))}
      </div>
      <Boton variante="secundario" ancho disabled={ocupado || !correo.includes('@')} onClick={() => void agregar()}>Dar acceso</Boton>
      {error && <Mensaje tipo="error">{error}</Mensaje>}
    </Tarjeta>
  );
}
