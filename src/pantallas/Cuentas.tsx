import { useEffect, useState } from 'react';
import { Boton, Campo, Hoja, Mensaje, Tarjeta, TituloSeccion } from '../componentes/ui';
import { CampoPesos, EscogerMedio, fechaCorta, textoVence } from '../componentes/formularios';
import { cuentasPorPagar, flujo, pagar, pagosDe, type Documento, type Flujo as DatosFlujo } from '../nucleo/cartera';
import { sumarDias, mesSiguiente } from '../nucleo/fechas';
import { turnoAbierto } from '../nucleo/turnos';
import { MEDIOS, nombreMedio, type Medio } from '../nucleo/ventas';
import { pesos } from '../nucleo/pesos';
import { ahora, dia } from '../nucleo/tiempo';
import { textoError, useApp } from './contexto';
import { Pagina } from './Mas';

const hoy = () => dia(ahora());

// ---------------------------------------------------------------- Cuentas por pagar

/** Menú › Cuentas › Cuentas por pagar: compras y gastos a crédito; arriba lo que vence primero. */
export function PorPagar() {
  const { db, usuario } = useApp();
  const [docs, setDocs] = useState<Documento[] | null>(null);
  const [pagando, setPagando] = useState<Documento | null>(null);
  const [error, setError] = useState('');
  const leer = () => cuentasPorPagar(db, usuario, hoy()).then(setDocs).catch((e) => setError(textoError(e)));
  useEffect(() => { void leer(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const total = docs?.reduce((s, d) => s + d.saldo, 0) ?? 0;
  const vencido = docs?.filter((d) => d.diasVencido > 0).reduce((s, d) => s + d.saldo, 0) ?? 0;

  return (
    <Pagina titulo="Cuentas por pagar">
      {error && <Mensaje tipo="error">{error}</Mensaje>}
      <Tarjeta>
        <div className="flex items-end justify-between">
          <span className="text-[14px] text-suave">La tienda debe</span>
          <span className="font-titulo text-[26px] font-bold leading-none" data-prueba="total-debe">{pesos(total)}</span>
        </div>
        {vencido > 0 && <p className="mt-2 text-[14px] font-semibold text-error">{pesos(vencido)} ya están vencidos</p>}
      </Tarjeta>
      <ul className="flex flex-col gap-2">
        {docs?.length === 0 && <li className="py-6 text-center text-[14px] text-suave">No se le debe nada a nadie.</li>}
        {docs?.map((d) => {
          const v = textoVence(-d.diasVencido);
          return (
            <li key={d.id}>
              <button onClick={() => setPagando(d)}
                className="flex min-h-14 w-full items-center gap-3 rounded-m bg-white px-4 py-2 text-left shadow-[0_1px_4px_rgba(0,0,0,.06)]">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{d.nombre}</span>
                  <span className="text-[13px] text-suave">{d.tipo === 'COMPRA' ? 'Compra' : 'Gasto'} del {fechaCorta(d.fecha)} · <b className={v.clase}>{v.texto}</b></span>
                </span>
                <span className="text-right">
                  <b className="block">{pesos(d.saldo)}</b>
                  {d.pagado > 0 && <span className="text-[12px] text-suave">de {pesos(d.total)}</span>}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {pagando && <HojaPago doc={pagando} alCerrar={() => setPagando(null)} alPagar={async () => { setPagando(null); await leer(); }} />}
    </Pagina>
  );
}

function HojaPago({ doc, alCerrar, alPagar }: { doc: Documento; alCerrar: () => void; alPagar: () => void }) {
  const { db, usuario, avisar } = useApp();
  const [valor, setValor] = useState(doc.saldo);
  const [medio, setMedio] = useState<Medio>('EFECTIVO');
  const [nota, setNota] = useState('');
  const [historial, setHistorial] = useState<Awaited<ReturnType<typeof pagosDe>>>([]);
  const [turno, setTurno] = useState<string | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    pagosDe(db, doc.id).then(setHistorial);
    turnoAbierto(db, usuario).then((t) => setTurno(t?.id ?? null));
  }, [db, usuario, doc.id]);

  const [guardando, setGuardando] = useState(false);
  async function guardar() {
    if (guardando) return;
    setError('');
    setGuardando(true);
    try {
      await pagar(db, usuario, turno, doc.tipo, doc.id, valor, medio as Exclude<Medio, 'FIADO'>, nota);
      avisar(valor === doc.saldo ? 'Cuenta pagada completa.' : `Abono de ${pesos(valor)} guardado.`);
      alPagar();
    } catch (e) { setError(textoError(e)); } finally { setGuardando(false); }
  }

  return (
    <Hoja titulo={doc.nombre} alCerrar={alCerrar}>
      <div className="flex flex-col gap-3">
        <dl className="grid grid-cols-2 gap-y-1 text-[14px]">
          <dt className="text-suave">Total</dt><dd className="text-right">{pesos(doc.total)}</dd>
          <dt className="text-suave">Ya pagado</dt><dd className="text-right">{pesos(doc.pagado)}</dd>
          <dt className="font-semibold">Se debe</dt><dd className="text-right font-titulo text-[18px] font-bold">{pesos(doc.saldo)}</dd>
          <dt className="text-suave">Vence</dt><dd className="text-right">{fechaCorta(doc.vence)}</dd>
        </dl>
        <CampoPesos etiqueta="¿Cuánto va a pagar?" valor={valor} alCambiar={setValor} />
        {valor !== doc.saldo && <button className="self-end text-[14px] font-semibold text-azul" onClick={() => setValor(doc.saldo)}>Pagar todo ({pesos(doc.saldo)})</button>}
        <EscogerMedio valor={medio} alCambiar={setMedio} etiqueta="¿Con qué paga?" />
        {medio === 'EFECTIVO' && <Mensaje tipo="info">{turno ? 'Sale de la caja de su turno.' : 'No tiene turno abierto: no se descuenta de la caja.'}</Mensaje>}
        <Campo etiqueta="Nota (opcional)" value={nota} onChange={(e) => setNota(e.target.value)} />
        {error && <Mensaje tipo="error">{error}</Mensaje>}
        <Boton variante="principal" ancho disabled={guardando} onClick={guardar}>{guardando ? 'Guardando…' : 'Guardar pago'}</Boton>
        {historial.length > 0 && (
          <div>
            <TituloSeccion>Pagos anteriores</TituloSeccion>
            <ul className="flex flex-col gap-1 text-[14px]">
              {historial.map((p, i) => (
                <li key={i} className="flex justify-between"><span className="text-suave">{fechaCorta(p.fecha)} · {nombreMedio(p.medio)}</span><span>{pesos(p.valor)}</span></li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </Hoja>
  );
}

// ---------------------------------------------------------------- Flujo de efectivo

type Rango = 'hoy' | 'semana' | 'mes' | 'anterior';
const RANGOS: { id: Rango; texto: string }[] = [
  { id: 'hoy', texto: 'Hoy' }, { id: 'semana', texto: '7 días' }, { id: 'mes', texto: 'Este mes' }, { id: 'anterior', texto: 'Mes pasado' },
];
function fechasDe(r: Rango): [string, string] {
  const h = hoy();
  const mes = h.slice(0, 7);
  if (r === 'hoy') return [h, h];
  if (r === 'semana') return [sumarDias(h, -6), h];
  if (r === 'mes') return [`${mes}-01`, h];
  const ant = mesSiguiente(mes, -1);
  return [`${ant}-01`, sumarDias(`${mes}-01`, -1)];
}

/** Menú › Cuentas › Flujo de efectivo: la plata que de verdad entró y salió, por actividad y por medio. */
export function Flujo() {
  const { db, usuario } = useApp();
  const [rango, setRango] = useState<Rango>('mes');
  const [f, setF] = useState<DatosFlujo | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    const [d, h] = fechasDe(rango);
    flujo(db, usuario, d, h).then(setF).catch((e) => setError(textoError(e)));
  }, [db, usuario, rango]);

  const [desde, hasta] = fechasDe(rango);
  const grupo = (a: 'OPERACION' | 'INVERSION', titulo: string) => {
    const lineas = f?.lineas.filter((l) => l.actividad === a) ?? [];
    if (lineas.length === 0) return null;
    const neto = lineas.reduce((s, l) => s + l.entra - l.sale, 0);
    return (
      <Tarjeta>
        <TituloSeccion>{titulo}</TituloSeccion>
        <ul className="flex flex-col gap-1.5 text-[14px]">
          {lineas.map((l) => (
            <li key={l.concepto} className="flex justify-between gap-2">
              <span className="text-suave">{l.concepto}</span>
              <span className={l.entra ? 'text-exito' : 'text-texto'}>{l.entra ? `+ ${pesos(l.entra)}` : `− ${pesos(l.sale)}`}</span>
            </li>
          ))}
          <li className="flex justify-between border-t border-linea pt-1.5 font-semibold"><span>Neto</span><span>{neto < 0 ? '− ' : ''}{pesos(Math.abs(neto))}</span></li>
        </ul>
      </Tarjeta>
    );
  };

  return (
    <Pagina titulo="Flujo de efectivo">
      <div className="grid grid-cols-4 gap-1.5" role="radiogroup" aria-label="Periodo">
        {RANGOS.map((r) => (
          <button key={r.id} role="radio" aria-checked={rango === r.id} onClick={() => setRango(r.id)}
            className={`min-h-11 rounded-m border-2 text-[13px] font-semibold ${rango === r.id ? 'border-azul bg-white text-azul' : 'border-transparent bg-white text-suave'}`}>
            {r.texto}
          </button>
        ))}
      </div>
      <p className="text-center text-[13px] text-suave">{desde === hasta ? fechaCorta(desde) : `${fechaCorta(desde)} al ${fechaCorta(hasta)}`}</p>
      {error && <Mensaje tipo="error">{error}</Mensaje>}
      {f && (
        <>
          <Tarjeta>
            <div className="grid grid-cols-3 text-center">
              <div><p className="text-[12.5px] text-suave">Entró</p><p className="font-titulo text-[17px] font-bold text-exito">{pesos(f.entra)}</p></div>
              <div><p className="text-[12.5px] text-suave">Salió</p><p className="font-titulo text-[17px] font-bold">{pesos(f.sale)}</p></div>
              <div><p className="text-[12.5px] text-suave">Quedó</p>
                <p className={`font-titulo text-[17px] font-bold ${f.neto < 0 ? 'text-error' : 'text-azul'}`} data-prueba="neto">{f.neto < 0 ? '− ' : ''}{pesos(Math.abs(f.neto))}</p></div>
            </div>
          </Tarjeta>
          {f.lineas.length === 0 && <p className="py-6 text-center text-[14px] text-suave">No se movió plata en este periodo.</p>}
          {grupo('OPERACION', 'Del día a día')}
          {grupo('INVERSION', 'Inversión')}
          {Object.keys(f.porMedio).length > 0 && (
            <Tarjeta>
              <TituloSeccion>Por medio de pago</TituloSeccion>
              <table className="w-full text-[14px]">
                <thead><tr className="text-[12.5px] text-suave"><th className="text-left font-normal">Medio</th><th className="text-right font-normal">Entró</th><th className="text-right font-normal">Salió</th></tr></thead>
                <tbody>
                  {MEDIOS.filter((m) => f.porMedio[m.medio]).map((m) => (
                    <tr key={m.medio}>
                      <td className="py-1"><span className="flex items-center gap-2"><img src={m.logo} alt="" className="h-5 w-8 object-contain" />{m.texto}</span></td>
                      <td className="text-right">{pesos(f.porMedio[m.medio]!.entra)}</td>
                      <td className="text-right">{pesos(f.porMedio[m.medio]!.sale)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Tarjeta>
          )}
          <p className="text-[12.5px] text-suave">El fiado y lo comprado a crédito no cuentan hasta que se cobra o se paga.</p>
        </>
      )}
    </Pagina>
  );
}
