import { useEffect, useMemo, useState } from 'react';
import { Barra, Boton, Campo, Hoja, Mensaje, Tarjeta, TituloSeccion } from '../componentes/ui';
import { IcoBuscar } from '../componentes/iconos';
import {
  abonar, buscarCliente, guardarCliente, listarClientes, movimientosCliente,
  type ClienteConSaldo, type MovimientoCliente,
} from '../nucleo/clientes';
import { normalizar } from '../nucleo/catalogo';
import { leerPesos, pesos } from '../nucleo/pesos';
import { MEDIOS_VISIBLES, type Medio } from '../nucleo/ventas';
import { turnoAbierto } from '../nucleo/turnos';
import { textoError, useApp } from './contexto';

/** Más › Clientes: quién debe, cuánto, abonos y cupo. */
export default function Clientes({ alVolver }: { alVolver?: () => void }) {
  const { db, abrirMenu } = useApp();
  const [lista, setLista] = useState<ClienteConSaldo[]>([]);
  const [texto, setTexto] = useState('');
  const [abierto, setAbierto] = useState<string | 'nuevo' | null>(null);
  const leer = () => listarClientes(db).then(setLista);
  useEffect(() => { void leer(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const visibles = useMemo(() => lista.filter((c) => normalizar(c.nombre).includes(normalizar(texto)) || c.celular?.includes(texto)), [lista, texto]);
  const total = lista.reduce((s, c) => s + Math.max(0, c.saldo), 0);

  if (abierto) return <FichaCliente id={abierto === 'nuevo' ? null : abierto} alVolver={async () => { setAbierto(null); await leer(); }} />;

  return (
    <div className="min-h-full bg-fondo">
      <Barra titulo="Cuentas por cobrar" alVolver={alVolver} alMenu={abrirMenu} />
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
        <ul className="flex flex-col gap-2">
          {visibles.map((c) => (
            <li key={c.id}>
              <button onClick={() => setAbierto(c.id)} className="flex min-h-14 w-full items-center gap-3 rounded-m bg-white px-4 text-left shadow-[0_1px_4px_rgba(0,0,0,.06)]">
                <span className="flex-1">
                  <span className={`block font-semibold ${c.activo ? '' : 'text-suave line-through'}`}>{c.nombre}</span>
                  <span className="text-[13px] text-suave">{c.cupo > 0 ? `Cupo ${pesos(c.cupo)}` : 'Sin cupo de fiado'}</span>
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
  const [d, setD] = useState({ nombre: '', celular: '', documento: '', cupo: '' });
  const [editando, setEditando] = useState(id === null);
  const [abonando, setAbonando] = useState<'abono' | 'correccion' | null>(null);
  const [error, setError] = useState('');

  const leer = async (cid: string) => {
    const x = await buscarCliente(db, cid);
    setC(x);
    setD({ nombre: x.nombre, celular: x.celular ?? '', documento: x.documento ?? '', cupo: String(x.cupo) });
    setMovs(await movimientosCliente(db, cid));
  };
  useEffect(() => { if (id) void leer(id); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  async function guardar() {
    setError('');
    try {
      const x = await guardarCliente(db, usuario, { id: c?.id, nombre: d.nombre, celular: d.celular, documento: d.documento, cupo: leerPesos(d.cupo) });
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
            {error && <Mensaje tipo="error">{error}</Mensaje>}
            <Boton variante="principal" ancho onClick={guardar}>Guardar</Boton>
          </Tarjeta>
        )}
        {c && (
          <Tarjeta>
            <TituloSeccion>Movimientos</TituloSeccion>
            {movs.length === 0 && <p className="text-[14px] text-suave">Sin fiados ni abonos.</p>}
            {movs.map((m, i) => (
              <p key={i} className="flex justify-between gap-2 border-b border-linea py-2 text-[14px] last:border-0">
                <span>
                  <span className={m.tipo === 'FIADO' ? 'font-semibold text-aviso' : 'font-semibold text-exito'}>{m.tipo === 'FIADO' ? 'Fiado' : m.valor < 0 ? 'Corrección' : 'Abono'}</span>
                  <span className="text-suave"> · {new Date(m.fecha).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', timeZone: 'America/Bogota' })} · {m.detalle}</span>
                </span>
                <b>{pesos(m.valor)}</b>
              </p>
            ))}
            {ponerCupo && movs.some((m) => m.tipo === 'ABONO' && m.valor > 0) && (
              <Boton variante="texto" onClick={() => setAbonando('correccion')}>Corregir un abono</Boton>
            )}
          </Tarjeta>
        )}
      </div>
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
  const [error, setError] = useState('');

  async function guardar() {
    setError('');
    try {
      const turno = await turnoAbierto(db, usuario);
      if (!correccion && medio === 'EFECTIVO' && !turno) throw new Error('Abra su turno para recibir plata en efectivo');
      await abonar(db, usuario, turno?.id ?? null, cliente.id, correccion ? -valor : valor, medio, nota);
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
        <Campo etiqueta={correccion ? 'Por qué se corrige' : 'Nota (opcional)'} value={nota} onChange={(e) => setNota(e.target.value)} />
        {correccion && <p className="text-[13px] text-suave">Se resta del total abonado (por ejemplo, un abono que se anotó dos veces).</p>}
        {error && <Mensaje tipo="error">{error}</Mensaje>}
        <Boton variante="principal" ancho disabled={!valor} onClick={guardar}>{correccion ? 'Guardar corrección' : 'Recibir abono'}</Boton>
      </div>
    </Hoja>
  );
}

/** Para escoger a quién se le fía desde Cobrar (y crear uno rápido). */
export function EscogerCliente({ alEscoger, alCerrar }: { alEscoger: (c: ClienteConSaldo) => void; alCerrar: () => void }) {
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
    <Hoja titulo="¿A quién se le fía?" alCerrar={alCerrar}>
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
