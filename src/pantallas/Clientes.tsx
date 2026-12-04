import { useEffect, useMemo, useState } from 'react';
import { Barra, Boton, Campo, Hoja, Mensaje, Tarjeta, TituloSeccion } from '../componentes/ui';
import { IcoBuscar } from '../componentes/iconos';
import {
  abonar, buscarCliente, clientesQueMasCompran, comprasCliente, guardarCliente, listarClientes, movimientosCliente, resumenCliente,
  type CompraCliente, type ResumenCliente,
  type ClienteConSaldo, type MovimientoCliente,
} from '../nucleo/clientes';
import { normalizar } from '../nucleo/catalogo';
import { leerPesos, pesos } from '../nucleo/pesos';
import { MEDIOS_VISIBLES, type Medio } from '../nucleo/ventas';
import { turnoAbierto } from '../nucleo/turnos';
import { textoError, useApp } from './contexto';
import { HojaComprobante, HojaCuenta } from './Documentos';
import { fechaConHora } from '../nucleo/fechas';
import { ahora, dia } from '../nucleo/tiempo';

/** Más › Clientes: quién debe, cuánto, abonos y cupo. */
export default function Clientes({ alVolver }: { alVolver?: () => void }) {
  const { db, abrirMenu } = useApp();
  const [lista, setLista] = useState<ClienteConSaldo[]>([]);
  const [texto, setTexto] = useState('');
  const [abierto, setAbierto] = useState<string | 'nuevo' | null>(null);
  const [orden, setOrden] = useState<'deben' | 'compran'>('deben');
  const [compras, setCompras] = useState<Map<string, { comprado: number; visitas: number }>>(new Map());
  const leer = async () => {
    setLista(await listarClientes(db));
    setCompras(new Map((await clientesQueMasCompran(db)).map((c) => [c.id, { comprado: c.comprado, visitas: c.visitas }])));
  };
  useEffect(() => { void leer(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const visibles = useMemo(() => {
    const l = lista.filter((c) => normalizar(c.nombre).includes(normalizar(texto)) || c.celular?.includes(texto));
    return orden === 'compran' ? [...l].sort((a, b) => (compras.get(b.id)?.comprado ?? 0) - (compras.get(a.id)?.comprado ?? 0)) : l;
  }, [lista, texto, orden, compras]);
  const total = lista.reduce((s, c) => s + Math.max(0, c.saldo), 0);

  if (abierto) return <FichaCliente id={abierto === 'nuevo' ? null : abierto} alVolver={async () => { setAbierto(null); await leer(); }} />;

  return (
    <div className="min-h-full bg-fondo">
      <Barra titulo="Clientes" alVolver={alVolver} alMenu={abrirMenu} />
      <div className="flex flex-col gap-3 p-3">
        <Tarjeta className="flex items-end justify-between">
          <span className="text-[14px] text-suave">Le deben a la tienda</span>
          <span className="font-titulo text-[24px] font-bold">{pesos(total)}</span>
        </Tarjeta>
        <div className="flex gap-2">
          <div className="relative flex-1">
            <span className="pointer-events-none absolute top-3 left-3 text-suave"><IcoBuscar /></span>
            <input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Buscar cliente" aria-label="Buscar cliente"
              className="h-12 w-full rounded-m border border-borde bg-white pr-3 pl-11 text-[16px] outline-none focus:outline-2 focus:outline-azul" />
          </div>
          <Boton variante="secundario" onClick={() => setAbierto('nuevo')}>Nuevo</Boton>
        </div>
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Ordenar">
          {([['deben', 'Los que deben'], ['compran', 'Los que más compran']] as const).map(([o, t]) => (
            <button key={o} role="radio" aria-checked={orden === o} onClick={() => setOrden(o)}
              className={`min-h-11 rounded-m border-2 text-[14px] font-semibold ${orden === o ? 'border-azul bg-white text-azul' : 'border-transparent bg-white text-suave'}`}>{t}</button>
          ))}
        </div>
        <ul className="flex flex-col gap-2">
          {visibles.map((c) => (
            <li key={c.id}>
              <button onClick={() => setAbierto(c.id)} className="flex min-h-14 w-full items-center gap-3 rounded-m bg-white px-4 text-left shadow-[0_1px_4px_rgba(0,0,0,.06)]">
                <span className="flex-1">
                  <span className={`block font-semibold ${c.activo ? '' : 'text-suave line-through'}`}>{c.nombre}{c.familia && <span className="ml-2 text-[12px] font-semibold text-azul">· familia</span>}</span>
                  <span className="text-[13px] text-suave">{orden === 'compran'
                    ? `Ha comprado ${pesos(compras.get(c.id)?.comprado ?? 0)} · ${compras.get(c.id)?.visitas ?? 0} vez/veces`
                    : c.cupo > 0 ? `Cupo ${pesos(c.cupo)}` : 'Sin cupo de fiado'}</span>
                </span>
                <span className={`font-semibold ${c.saldo > 0 ? (c.saldo >= c.cupo && c.cupo > 0 ? 'text-error' : 'text-aviso') : 'text-suave'}`}>
                  {c.saldo > 0 ? pesos(c.saldo) : 'Al día'}
                </span>
              </button>
            </li>
          ))}
          {visibles.length === 0 && <li className="py-8 text-center text-[14px] text-suave">{lista.length ? 'Nada coincide.' : 'Todavía no hay clientes.'}</li>}
        </ul>
      </div>
    </div>
  );
}

function FichaCliente({ id, alVolver }: { id: string | null; alVolver: () => void }) {
  const { db, usuario, tienda, avisar } = useApp();
  const ponerCupo = usuario.rol === 'ADMIN' && tienda.rol === 'ADMIN';
  const [c, setC] = useState<ClienteConSaldo | null>(null);
  const [movs, setMovs] = useState<MovimientoCliente[]>([]);
  const [resumen, setResumen] = useState<ResumenCliente | null>(null);
  const [lasCompras, setLasCompras] = useState<CompraCliente[]>([]);
  const [pestana, setPestana] = useState<'compras' | 'fiado'>('compras');
  const [limite, setLimite] = useState(50);
  const [recibo, setRecibo] = useState<string | null>(null);
  const [cuenta, setCuenta] = useState(false);
  const hoy = dia(ahora());
  const [d, setD] = useState({ nombre: '', celular: '', documento: '', cupo: '', familia: false });
  const [editando, setEditando] = useState(id === null);
  const [abonando, setAbonando] = useState<'abono' | 'correccion' | null>(null);
  const [error, setError] = useState('');

  const leer = async (cid: string) => {
    const x = await buscarCliente(db, cid);
    setC(x);
    setD({ nombre: x.nombre, celular: x.celular ?? '', documento: x.documento ?? '', cupo: String(x.cupo), familia: !!x.familia });
    setMovs(await movimientosCliente(db, cid));
    setResumen(await resumenCliente(db, cid, new Date(Date.now() - 5 * 3600_000).toISOString().slice(0, 7)));
    setLasCompras(await comprasCliente(db, cid, limite + 1));
  };
  useEffect(() => { if (id) void leer(id); }, [id, limite]); // eslint-disable-line react-hooks/exhaustive-deps

  async function guardar() {
    setError('');
    try {
      const x = await guardarCliente(db, usuario, { id: c?.id, nombre: d.nombre, celular: d.celular, documento: d.documento, cupo: leerPesos(d.cupo), familia: d.familia });
      avisar('Cliente guardado');
      setEditando(false);
      await leer(x.id);
    } catch (e) {
      setError(textoError(e));
    }
  }

  return (
    <div className="min-h-full bg-fondo">
      <Barra titulo={c?.nombre ?? 'Nuevo cliente'} alVolver={alVolver} />
      <div className="flex flex-col gap-3 p-3">
        {c && !editando && (
          <Tarjeta className="flex flex-col gap-2">
            <div className="flex items-end justify-between">
              <span className="text-[14px] text-suave">Debe</span>
              <span className={`font-titulo text-[28px] font-bold ${c.saldo > 0 ? 'text-aviso' : 'text-exito'}`}>{pesos(c.saldo)}</span>
            </div>
            <p className="text-[14px] text-suave">Cupo de fiado: {pesos(c.cupo)}{c.celular && ` · ${c.celular}`}</p>
            <div className="mt-1 flex gap-2">
              <Boton variante="principal" className="flex-1" disabled={c.saldo <= 0} onClick={() => setAbonando('abono')}>Recibir abono</Boton>
              <Boton variante="texto" onClick={() => setEditando(true)}>Editar</Boton>
            </div>
            {movs.length > 0 && <Boton variante="secundario" ancho onClick={() => setCuenta(true)}>Mandarle su cuenta</Boton>}
          </Tarjeta>
        )}
        {editando && (
          <Tarjeta className="flex flex-col gap-3">
            <Campo etiqueta="Nombre" value={d.nombre} onChange={(e) => setD({ ...d, nombre: e.target.value })} />
            <Campo etiqueta="Celular" value={d.celular} inputMode="tel" onChange={(e) => setD({ ...d, celular: e.target.value })} />
            <Campo etiqueta="Cédula (opcional)" value={d.documento} inputMode="numeric" onChange={(e) => setD({ ...d, documento: e.target.value })} />
            {ponerCupo
              ? <Campo etiqueta="Cupo de fiado" value={d.cupo ? pesos(leerPesos(d.cupo)) : ''} inputMode="numeric"
                  onChange={(e) => setD({ ...d, cupo: e.target.value })} nota="Hasta cuánto se le puede fiar. 0 = no se le fía." />
              : <p className="text-[13px] text-suave">El cupo de fiado lo pone la administradora desde su celular.</p>}
            {ponerCupo && (
              <label className="flex min-h-11 items-start gap-2">
                <input type="checkbox" checked={d.familia} onChange={(e) => setD({ ...d, familia: e.target.checked })} className="mt-0.5 h-5 w-5 accent-azul" />
                <span>Es de la familia de la dueña<span className="block text-[13px] text-suave">Sus compras, su fiado y la plata que saque de la caja se ven aparte en Finanzas.</span></span>
              </label>
            )}
            {error && <Mensaje tipo="error">{error}</Mensaje>}
            <Boton variante="principal" ancho onClick={guardar}>Guardar</Boton>
          </Tarjeta>
        )}
        {c && resumen && (
          <Tarjeta>
            <TituloSeccion>Lo que compra</TituloSeccion>
            <dl className="grid grid-cols-2 gap-y-1.5 text-[14px]">
              <dt className="text-suave">Ha comprado</dt><dd className="text-right font-titulo text-[18px] font-bold" data-prueba="comprado">{pesos(resumen.comprado)}</dd>
              <dt className="text-suave">Este mes</dt><dd className="text-right">{pesos(resumen.compradoMes)}</dd>
              <dt className="text-suave">Veces que ha venido</dt><dd className="text-right">{resumen.visitas}</dd>
              {resumen.ultima && <><dt className="text-suave">Última compra</dt><dd className="text-right">{fechaConHora(resumen.ultima, hoy)}</dd></>}
            </dl>
            {resumen.masCompra.length > 0 && (
              <>
                <p className="mt-3 mb-1 text-[13px] font-semibold text-suave">Lo que más lleva</p>
                <ol className="flex flex-col gap-1 text-[14px]">
                  {resumen.masCompra.map((m, i) => (
                    <li key={i} className="flex justify-between gap-2"><span className="truncate">{i + 1}. {m.nombre} <span className="text-suave">x{String(m.cantidad).replace('.', ',')}</span></span><span>{pesos(m.total)}</span></li>
                  ))}
                </ol>
              </>
            )}
          </Tarjeta>
        )}
        {c && (
          <div className="grid grid-cols-2 gap-2" role="tablist" aria-label="Historial">
            {([['compras', 'Compras'], ['fiado', 'Fiado y abonos']] as const).map(([k, t]) => (
              <button key={k} role="tab" aria-selected={pestana === k} onClick={() => setPestana(k)}
                className={`min-h-11 rounded-m border-2 text-[14px] font-semibold ${pestana === k ? 'border-azul bg-white text-azul' : 'border-transparent bg-white text-suave'}`}>{t}</button>
            ))}
          </div>
        )}
        {c && pestana === 'compras' && (
          <Tarjeta>
            {lasCompras.length === 0 && <p className="text-[14px] text-suave">Todavía no hay compras a su nombre. En Cobrar se escoge «¿A nombre de quién?».</p>}
            {lasCompras.slice(0, limite).map((x) => (
              <button key={x.id} type="button" onClick={() => setRecibo(x.id)} aria-label={`Ver recibo de la venta ${x.numero}`}
                className="block w-full border-b border-linea py-2 text-left text-[14px] last:border-0">
                <span className="flex justify-between gap-2">
                  <span className={x.anulada ? 'text-suave line-through' : 'font-semibold'}>
                    {fechaConHora(x.fecha, hoy)} · Venta {x.numero}
                  </span>
                  <b className={x.anulada ? 'text-suave line-through' : ''}>{pesos(x.total)}</b>
                </span>
                <span className="block text-[13px] text-suave">{x.productos}{x.fiado > 0 && !x.anulada && <b className="text-aviso"> · fiado {pesos(x.fiado)}</b>}{x.anulada && <b className="text-error"> · anulada</b>}</span>
              </button>
            ))}
            {lasCompras.length > limite && <Boton variante="texto" ancho onClick={() => setLimite(limite + 50)}>Ver compras más viejas</Boton>}
            {lasCompras.length > 0 && <p className="pt-1 text-[12.5px] text-suave">Toque una compra para ver su recibo.</p>}
          </Tarjeta>
        )}
        {c && pestana === 'fiado' && (
          <Tarjeta>
            <TituloSeccion>Fiado y abonos</TituloSeccion>
            {movs.length === 0 && <p className="text-[14px] text-suave">Sin fiados ni abonos.</p>}
            {movs.length > 0 && <p className="mb-1 text-[12.5px] text-suave">Como un extracto: cada línea dice cuánto quedó debiendo.</p>}
            {movs.map((m, i) => {
              const sube = m.tipo !== 'ABONO' || m.valor < 0;
              return (
                <div key={i} className="flex justify-between gap-2 border-b border-linea py-2 text-[14px] last:border-0" data-prueba="movimiento">
                  <span className="min-w-0">
                    <span className={m.tipo === 'ABONO' && m.valor > 0 ? 'font-semibold text-exito' : 'font-semibold text-aviso'}>{m.tipo === 'FIADO' ? 'Fiado' : m.tipo === 'PRESTAMO' ? 'Préstamo' : m.valor < 0 ? 'Corrección' : 'Abono'}</span>
                    <span className="text-suave"> · {fechaConHora(m.fecha, hoy)}</span>
                    <span className="block truncate text-[13px] text-suave">{m.detalle}</span>
                  </span>
                  <span className="shrink-0 text-right">
                    <b className="block">{sube ? '+' : '−'}{pesos(Math.abs(m.valor))}</b>
                    <span className="text-[13px] text-suave" data-prueba="queda">queda {pesos(m.saldo)}</span>
                  </span>
                </div>
              );
            })}
            {ponerCupo && movs.some((m) => m.tipo === 'ABONO' && m.valor > 0) && (
              <Boton variante="texto" onClick={() => setAbonando('correccion')}>Corregir un abono</Boton>
            )}
          </Tarjeta>
        )}
      </div>
      {recibo && <HojaComprobante ventaId={recibo} alCerrar={() => setRecibo(null)} />}
      {cuenta && c && <HojaCuenta clienteId={c.id} alCerrar={() => setCuenta(false)} />}
      {abonando && c && (
        <HojaAbono cliente={c} correccion={abonando === 'correccion'} alCerrar={async (hecho) => {
          setAbonando(null);
          if (hecho) { avisar(hecho); await leer(c.id); }
        }} />
      )}
    </div>
  );
}

function HojaAbono({ cliente, correccion, alCerrar }: { cliente: ClienteConSaldo; correccion: boolean; alCerrar: (hecho?: string) => void }) {
  const { db, usuario } = useApp();
  const [valor, setValor] = useState(0);
  const [medio, setMedio] = useState<Exclude<Medio, 'FIADO'>>('EFECTIVO');
  const [nota, setNota] = useState('');
  const [origen, setOrigen] = useState<'fuera' | 'caja'>('fuera');
  const [error, setError] = useState('');

  async function guardar() {
    setError('');
    try {
      const turno = await turnoAbierto(db, usuario);
      if (!correccion && medio === 'EFECTIVO' && !turno) throw new Error('Abra su turno para recibir plata en efectivo');
      await abonar(db, usuario, turno?.id ?? null, cliente.id, correccion ? -valor : valor, medio, nota, origen === 'caja');
      alCerrar(correccion ? 'Abono corregido' : `Abono de ${pesos(valor)} recibido`);
    } catch (e) {
      setError(textoError(e));
    }
  }

  return (
    <Hoja titulo={correccion ? 'Corregir un abono' : `Abono de ${cliente.nombre}`} alCerrar={() => alCerrar()}>
      <div className="flex flex-col gap-3">
        {!correccion && <p className="text-[14px] text-suave">Debe {pesos(cliente.saldo)}</p>}
        <input aria-label="Valor" value={valor ? pesos(valor) : ''} placeholder="$ 0" inputMode="numeric" onChange={(e) => setValor(leerPesos(e.target.value))}
          className="h-14 w-full rounded-m border border-borde bg-white px-3 text-right font-titulo text-[22px] font-semibold outline-none focus:outline-2 focus:outline-azul" />
        {!correccion && (
          <>
            <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Medio">
              {MEDIOS_VISIBLES.filter((m) => m.medio !== 'FIADO').map((m) => (
                <button key={m.medio} role="radio" aria-checked={medio === m.medio} aria-label={m.texto} onClick={() => setMedio(m.medio as Exclude<Medio, 'FIADO'>)}
                  className={`flex min-h-14 flex-col items-center justify-center gap-1 rounded-m border-2 bg-white px-1 ${medio === m.medio ? 'border-azul' : 'border-linea'}`}>
                  <img src={m.logo} alt="" className="h-6 w-full object-contain" />
                  <span className="text-[12px] font-semibold">{m.texto}</span>
                </button>
              ))}
            </div>
            <Boton variante="texto" onClick={() => setValor(cliente.saldo)}>Pagó todo ({pesos(cliente.saldo)})</Boton>
          </>
        )}
        {!correccion && cliente.familia && (
          <div>
            <span className="mb-1 block text-[13px] font-semibold text-suave">¿De dónde sale esta plata?</span>
            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="De dónde sale la plata">
              {([['fuera', 'De otro lado (sus negocios, su bolsillo)'], ['caja', 'De la caja de la tienda']] as const).map(([o, t]) => (
                <button key={o} role="radio" aria-checked={origen === o} onClick={() => setOrigen(o)}
                  className={`min-h-12 rounded-m border-2 px-2 text-[13px] font-semibold ${origen === o ? 'border-azul text-azul' : 'border-linea bg-white'}`}>{t}</button>
              ))}
            </div>
          </div>
        )}
        <Campo etiqueta={correccion ? 'Por qué se corrige' : 'Nota (opcional)'} value={nota} onChange={(e) => setNota(e.target.value)} />
        {correccion && <p className="text-[13px] text-suave">Se resta del total abonado (por ejemplo, un abono que se anotó dos veces).</p>}
        {error && <Mensaje tipo="error">{error}</Mensaje>}
        <Boton variante="principal" ancho disabled={!valor} onClick={guardar}>{correccion ? 'Guardar corrección' : 'Recibir abono'}</Boton>
      </div>
    </Hoja>
  );
}

/** Para escoger a quién se le fía desde Cobrar (y crear uno rápido). */
export function EscogerCliente({ alEscoger, alCerrar, titulo = '¿A quién se le fía?' }: { alEscoger: (c: ClienteConSaldo) => void; alCerrar: () => void; titulo?: string }) {
  const { db, usuario } = useApp();
  const [lista, setLista] = useState<ClienteConSaldo[]>([]);
  const [texto, setTexto] = useState('');
  const [error, setError] = useState('');
  useEffect(() => { listarClientes(db).then((l) => setLista(l.filter((c) => c.activo))); }, [db]);
  const visibles = lista.filter((c) => normalizar(c.nombre).includes(normalizar(texto)));

  async function crear() {
    try {
      alEscoger(await guardarCliente(db, usuario, { nombre: texto }));
    } catch (e) {
      setError(textoError(e));
    }
  }

  return (
    <Hoja titulo={titulo} alCerrar={alCerrar}>
      <input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Buscar o escribir el nombre" aria-label="Cliente" autoFocus
        className="mb-2 h-12 w-full rounded-m border border-borde bg-white px-3 text-[16px] outline-none focus:outline-2 focus:outline-azul" />
      <ul className="flex max-h-80 flex-col gap-2 overflow-y-auto">
        {visibles.map((c) => (
          <li key={c.id}>
            <button onClick={() => alEscoger(c)} className="flex min-h-12 w-full items-center justify-between rounded-m bg-white px-3 text-left">
              <span className="font-semibold">{c.nombre}</span>
              <span className="text-[13px] text-suave">{c.cupo > 0 ? `Disponible ${pesos(Math.max(0, c.cupo - c.saldo))}` : 'Sin cupo'}</span>
            </button>
          </li>
        ))}
      </ul>
      {texto.trim() && visibles.length === 0 && (
        <div className="mt-2 flex flex-col gap-2">
          <p className="text-[14px] text-suave">«{texto}» no está. Puede crearlo; la administradora le pone el cupo.</p>
          <Boton variante="secundario" onClick={crear}>Crear cliente «{texto.trim()}»</Boton>
        </div>
      )}
      {error && <Mensaje tipo="error">{error}</Mensaje>}
    </Hoja>
  );
}
