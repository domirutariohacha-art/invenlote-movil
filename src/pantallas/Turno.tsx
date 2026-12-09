import { Fragment, useEffect, useState } from 'react';
import { PagosFamilia } from '../componentes/PagosFamilia';
import { Cabecera } from '../componentes/Cabecera';
import { Boton, Campo, Hoja, Mensaje, Tarjeta, TituloSeccion } from '../componentes/ui';
import { listarFamilia, registrarRetiro, type TipoRetiro } from '../nucleo/familia';
import { abrirTurno, cerrarTurno, resumenTurno, turnoAbierto, turnosAbiertosDeOtros, type ResumenTurno, type Turno as TurnoT, type TurnoDeOtro } from '../nucleo/turnos';
import { AvisoSinEnviar } from '../componentes/AvisoSinEnviar';
import { MEDIOS } from '../nucleo/ventas';
import { leerPesos, pesos } from '../nucleo/pesos';
import { textoError, useApp } from './contexto';
import { sincronizarAhora } from './sincronizarAhora';
import { fijosPorVencer, type FijoConFecha } from '../nucleo/gastos';
import { Permiso, puede } from '../nucleo/permisos';
import { textoVence } from '../componentes/formularios';
import { ahora, dia } from '../nucleo/tiempo';
import { porVencer, type PorVencer } from '../nucleo/lotes';
import { resumenAlertas } from '../nucleo/alertas';

const campoPesos = 'h-14 w-full rounded-m border border-borde bg-white px-3 text-right font-titulo text-[22px] font-semibold outline-none focus:outline-2 focus:outline-azul';

/** Abrir el turno con la base y cerrarlo contando el efectivo. Al cerrar, se envía a la nube si hay internet. */
export default function Turno() {
  const { db, usuario, avisar, irA } = useApp();
  const [fijos, setFijos] = useState<FijoConFecha[]>([]);
  const [vencen, setVencen] = useState<PorVencer[]>([]);
  const [sacando, setSacando] = useState(false);
  const [stock, setStock] = useState<{ agotados: number; seAcaban: number }>({ agotados: 0, seAcaban: 0 });
  const [turno, setTurno] = useState<TurnoT | null | undefined>(undefined);
  const [resumen, setResumen] = useState<ResumenTurno | null>(null);
  const [valor, setValor] = useState(0);
  const [nota, setNota] = useState('');
  const [error, setError] = useState('');
  const [cerrado, setCerrado] = useState<{ diferencia: number; enviado: string } | null>(null);
  const [deOtros, setDeOtros] = useState<TurnoDeOtro[]>([]);
  const [cerrandoOtro, setCerrandoOtro] = useState<TurnoDeOtro | null>(null);

  const leer = async () => {
    const t = await turnoAbierto(db, usuario);
    setTurno(t);
    setResumen(t ? await resumenTurno(db, t.id) : null);
    setDeOtros(await turnosAbiertosDeOtros(db, usuario));
  };
  useEffect(() => {
    void leer();
    porVencer(db, dia(ahora()), 7).then(setVencen).catch(() => {});
    resumenAlertas(db, usuario).then((r) => setStock({ agotados: r.agotados.length, seAcaban: r.seAcaban.length })).catch(() => {});
    if (puede(usuario, Permiso.REGISTRAR_GASTOS)) fijosPorVencer(db, dia(ahora())).then(setFijos).catch(() => {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function abrir() {
    setError('');
    try {
      await abrirTurno(db, usuario, valor);
      setValor(0);
      setCerrado(null);
      avisar('Turno abierto. Ya puede vender.');
      await leer();
    } catch (e) {
      setError(textoError(e));
    }
  }

  async function cerrar() {
    if (!turno) return;
    setError('');
    try {
      const r = await cerrarTurno(db, usuario, turno.id, valor, nota);
      let enviado = 'Se envió a la nube.';
      try {
        await sincronizarAhora(db, undefined, usuario);
      } catch (e) {
        enviado = `No se pudo enviar todavía (${textoError(e)}). Use «Más › Enviar» cuando haya internet.`;
      }
      setCerrado({ diferencia: r.diferencia, enviado });
      setValor(0);
      setNota('');
      await leer();
    } catch (e) {
      setError(textoError(e));
    }
  }

  if (turno === undefined) return <Cabecera titulo="Turno" />;

  return (
    <>
      <Cabecera titulo="Turno" />
      <div className="flex flex-col gap-3 p-3">
        <AvisoSinEnviar />
        <PagosFamilia />
        {(stock.agotados > 0 || stock.seAcaban > 0) && (
          <button onClick={() => irA('faltantes')} className="flex flex-col gap-0.5 rounded-m border-l-4 border-aviso bg-white px-4 py-3 text-left shadow-[0_1px_4px_rgba(0,0,0,.06)]">
            <span className="font-semibold">{[stock.seAcaban > 0 && `${stock.seAcaban} producto${stock.seAcaban === 1 ? '' : 's'} se están acabando`, stock.agotados > 0 && `${stock.agotados} agotado${stock.agotados === 1 ? '' : 's'}`].filter(Boolean).join(' · ')}</span>
            <span className="mt-1 text-[13px] font-semibold text-azul">Ver y armar el pedido ›</span>
          </button>
        )}
        {vencen.length > 0 && (
          <button onClick={() => irA('vencer')} className="flex flex-col gap-0.5 rounded-m border-l-4 border-error bg-white px-4 py-3 text-left shadow-[0_1px_4px_rgba(0,0,0,.06)]">
            <span className="font-semibold">{vencen.length === 1 ? 'Hay un producto que vence esta semana' : `Hay ${vencen.length} lotes que vencen esta semana`}</span>
            {vencen.slice(0, 3).map((v) => (
              <span key={v.loteId} className="text-[13px]"><span className="text-suave">{v.nombre} · {String(v.quedan).replace('.', ',')} · </span>
                <b className="text-error">{v.dias < 0 ? 'ya venció' : v.dias === 0 ? 'vence hoy' : `vence en ${v.dias} día${v.dias === 1 ? '' : 's'}`}</b></span>
            ))}
            <span className="mt-1 text-[13px] font-semibold text-azul">Ver lo que vence ›</span>
          </button>
        )}
        {fijos.length > 0 && (
          <button onClick={() => irA('gastosFijos')} className="flex flex-col gap-0.5 rounded-m border-l-4 border-aviso bg-white px-4 py-3 text-left shadow-[0_1px_4px_rgba(0,0,0,.06)]">
            <span className="font-semibold">{fijos.length === 1 ? 'Hay un gasto fijo por pagar' : `Hay ${fijos.length} gastos fijos por pagar`}</span>
            {fijos.slice(0, 3).map((f) => {
              const v = textoVence(f.diasPara);
              return <span key={f.id} className="text-[13px]"><span className="text-suave">{f.nombre} · {pesos(f.valor)} · </span><b className={v.clase}>{v.texto}</b></span>;
            })}
            <span className="mt-1 text-[13px] font-semibold text-azul">Ver gastos fijos ›</span>
          </button>
        )}
        {cerrado && (
          <Tarjeta className="flex flex-col gap-1">
            <p className="font-titulo text-[16px] font-semibold">Turno cerrado</p>
            <p className={`text-[15px] font-semibold ${cerrado.diferencia === 0 ? 'text-exito' : cerrado.diferencia < 0 ? 'text-error' : 'text-aviso'}`}>
              {cerrado.diferencia === 0 ? 'La caja cuadró exacto.' : cerrado.diferencia < 0
                ? `Faltan ${pesos(-cerrado.diferencia)} en la caja.` : `Sobran ${pesos(cerrado.diferencia)} en la caja.`}
            </p>
            <p className="text-[13px] text-suave">{cerrado.enviado}</p>
          </Tarjeta>
        )}

        {!turno ? (
          <Tarjeta className="flex flex-col gap-3">
            <TituloSeccion>Abrir turno</TituloSeccion>
            {deOtros.length > 0 && (
              <Mensaje tipo="info">No necesita abrir turno para vender: {deOtros.length === 1 ? `la venta entra a la caja de ${deOtros[0].nombre}` : 'escoge en qué caja abierta entra la venta'}. Abra uno solo si va a manejar una caja aparte.</Mensaje>
            )}
            <p className="text-[14px] text-suave">¿Con cuánta plata empieza la caja (la base para dar vueltas)?</p>
            <input aria-label="Base" value={valor ? pesos(valor) : ''} placeholder="$ 0" inputMode="numeric"
              onChange={(e) => setValor(leerPesos(e.target.value))} className={campoPesos} />
            {error && <Mensaje tipo="error">{error}</Mensaje>}
            <Boton variante="principal" ancho onClick={abrir}>Abrir turno</Boton>
          </Tarjeta>
        ) : resumen && (
          <>
            <Tarjeta>
              <TituloSeccion>Su turno</TituloSeccion>
              <dl className="grid grid-cols-2 gap-y-2 text-[15px]">
                <dt className="text-suave">Abierto</dt><dd className="text-right">{new Date(turno.abierto).toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit', timeZone: 'America/Bogota' })}</dd>
                <dt className="text-suave">Ventas</dt><dd className="text-right">{resumen.cantidadVentas}</dd>
                <dt className="text-suave">Total vendido</dt><dd className="text-right font-semibold">{pesos(resumen.ventas)}</dd>
                {MEDIOS.filter((m) => resumen.porMedio[m.medio]).map((m) => (
                  <Fragment key={m.medio}><dt className="pl-3 text-suave">{m.texto}</dt><dd className="text-right">{pesos(resumen.porMedio[m.medio]!)}</dd></Fragment>
                ))}
                {resumen.abonos > 0 && <><dt className="text-suave">Abonos de clientes</dt><dd className="text-right">{pesos(resumen.abonos)}</dd></>}
                {resumen.salidas > 0 && <><dt className="text-suave">Gastos, pagos y plata para la casa</dt><dd className="text-right">− {pesos(resumen.salidas)}</dd></>}
                <dt className="text-suave">Base</dt><dd className="text-right">{pesos(resumen.base)}</dd>
                <dt className="font-semibold">Efectivo que debe haber</dt><dd className="text-right font-titulo text-[18px] font-bold">{pesos(resumen.efectivoEsperado)}</dd>
              </dl>
              {resumen.anuladas > 0 && <p className="mt-2 text-[13px] text-suave">{resumen.anuladas} venta(s) anulada(s) no se cuentan.</p>}
            </Tarjeta>
            <Boton variante="texto" ancho onClick={() => setSacando(true)}>Sacar plata para la casa</Boton>
            <Tarjeta className="flex flex-col gap-3">
              <TituloSeccion>Cerrar turno</TituloSeccion>
              <p className="text-[14px] text-suave">Cuente la plata de la caja y escríbala.</p>
              <input aria-label="Efectivo contado" value={valor ? pesos(valor) : ''} placeholder="$ 0" inputMode="numeric"
                onChange={(e) => setValor(leerPesos(e.target.value))} className={campoPesos} />
              {valor > 0 && valor !== resumen.efectivoEsperado && (
                <Mensaje tipo="aviso">{valor < resumen.efectivoEsperado ? `Faltarían ${pesos(resumen.efectivoEsperado - valor)}` : `Sobrarían ${pesos(valor - resumen.efectivoEsperado)}`}</Mensaje>
              )}
              <input aria-label="Nota" value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Nota (opcional)"
                className="h-12 w-full rounded-m border border-borde bg-white px-3 text-[16px]" />
              {error && <Mensaje tipo="error">{error}</Mensaje>}
              <Boton variante="principal" ancho onClick={cerrar}>Cerrar turno y enviar</Boton>
            </Tarjeta>
          </>
        )}

        {deOtros.length > 0 && (
          <Tarjeta className="flex flex-col gap-2" >
            <TituloSeccion>Turnos abiertos de otras personas</TituloSeccion>
            <p className="text-[13px] text-suave">Si alguien perdió o cambió de celular, su turno queda abierto. Cuente la plata de ese turno y ciérrelo aquí.</p>
            <ul className="flex flex-col gap-2" aria-label="Turnos abiertos de otras personas">
              {deOtros.map((t) => (
                <li key={t.id} className="flex items-center gap-2 rounded-m border border-linea p-3" data-prueba="turno-de-otro">
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{t.nombre}</span>
                    <span className="block text-[13px] text-suave">Abierto el {new Date(t.abierto).toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Bogota' })}</span>
                  </span>
                  <Boton variante="secundario" onClick={() => setCerrandoOtro(t)}>Cerrar</Boton>
                </li>
              ))}
            </ul>
          </Tarjeta>
        )}
      </div>
      {cerrandoOtro && <HojaCerrarOtro turno={cerrandoOtro} alCerrar={async (hecho) => { setCerrandoOtro(null); if (hecho) { avisar(hecho); await leer(); } }} />}
      {sacando && turno && <HojaRetiro turnoId={turno.id} alCerrar={async (hecho) => { setSacando(false); if (hecho) { avisar(hecho); await leer(); } }} />}
    </>
  );
}

/** Alguien de la familia pide plata de la caja: queda como préstamo (se devuelve) o retiro (no se devuelve). */
function HojaRetiro({ turnoId, alCerrar }: { turnoId: string; alCerrar: (hecho?: string) => void }) {
  const { db, usuario } = useApp();
  const [familia, setFamilia] = useState<{ id: string; nombre: string }[] | null>(null);
  const [persona, setPersona] = useState('');
  const [valor, setValor] = useState(0);
  const [tipo, setTipo] = useState<TipoRetiro>('PRESTAMO');
  const [motivo, setMotivo] = useState('');
  const [error, setError] = useState('');
  useEffect(() => { listarFamilia(db).then(setFamilia); }, [db]);
  async function guardar() {
    setError('');
    try {
      await registrarRetiro(db, usuario, turnoId, persona, valor, tipo, motivo);
      const n = familia?.find((p) => p.id === persona)?.nombre;
      alCerrar(tipo === 'PRESTAMO' ? `${n} quedó debiendo ${pesos(valor)}` : `Retiro de ${pesos(valor)} para ${n} anotado`);
    } catch (e) { setError(textoError(e)); }
  }
  return (
    <Hoja titulo="Sacar plata para la casa" alCerrar={() => alCerrar()}>
      {familia === null ? null : familia.length === 0 ? (
        <p className="text-[15px]">Todavía no hay nadie marcado como de la familia. La administradora lo hace en Clientes y fiado › el cliente › Editar › «Es de la familia de la dueña».</p>
      ) : (
        <div className="flex flex-col gap-3">
          <div>
            <span className="mb-1 block text-[13px] font-semibold text-suave">¿Quién se la lleva?</span>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Quién se la lleva">
              {familia.map((p) => (
                <button key={p.id} role="radio" aria-checked={persona === p.id} onClick={() => setPersona(p.id)}
                  className={`min-h-11 rounded-m border-2 px-3 text-[14px] font-semibold ${persona === p.id ? 'border-azul text-azul' : 'border-linea bg-white'}`}>{p.nombre}</button>
              ))}
            </div>
          </div>
          <label className="block">
            <span className="mb-1 block text-[13px] font-semibold text-suave">¿Cuánta plata?</span>
            <input aria-label="Cuánta plata" value={valor ? pesos(valor) : ''} placeholder="$ 0" inputMode="numeric" onChange={(e) => setValor(leerPesos(e.target.value))} className={campoPesos} />
          </label>
          <Campo etiqueta="¿Para qué?" value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ej.: gasolina del carro" />
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Préstamo o retiro">
            {([['PRESTAMO', 'Préstamo', 'La devuelve después (queda debiendo)'], ['RETIRO', 'Retiro', 'Es de lo que la tienda le deja a la dueña']] as const).map(([k, t, d]) => (
              <button key={k} role="radio" aria-checked={tipo === k} onClick={() => setTipo(k)}
                className={`flex min-h-16 flex-col items-start justify-center rounded-m border-2 px-3 py-1 text-left ${tipo === k ? 'border-azul' : 'border-linea bg-white'}`}>
                <span className={`font-semibold ${tipo === k ? 'text-azul' : ''}`}>{t}</span><span className="text-[12px] text-suave">{d}</span>
              </button>
            ))}
          </div>
          {error && <Mensaje tipo="error">{error}</Mensaje>}
          <Boton variante="principal" ancho disabled={!persona || !valor} onClick={guardar}>Sacar {valor ? pesos(valor) : ''} de la caja</Boton>
        </div>
      )}
    </Hoja>
  );
}

/** La administradora cierra el turno que otra persona dejó abierto: ve cuánto debe haber, cuenta y cierra. */
function HojaCerrarOtro({ turno, alCerrar }: { turno: TurnoDeOtro; alCerrar: (hecho?: string) => void }) {
  const { db, usuario } = useApp();
  const [r, setR] = useState<ResumenTurno | null>(null);
  const [valor, setValor] = useState(0);
  const [nota, setNota] = useState('');
  const [error, setError] = useState('');
  useEffect(() => { resumenTurno(db, turno.id).then(setR).catch((e) => setError(textoError(e))); }, [db, turno.id]);
  async function cerrar() {
    setError('');
    try {
      const x = await cerrarTurno(db, usuario, turno.id, valor, `Lo cerró ${usuario.nombre}${nota.trim() ? `: ${nota.trim()}` : ''}`);
      try { await sincronizarAhora(db, undefined, usuario); } catch { /* se envía en la próxima */ }
      alCerrar(`Turno de ${turno.nombre} cerrado. ${x.diferencia === 0 ? 'La caja cuadró.' : x.diferencia < 0 ? `Faltaron ${pesos(-x.diferencia)}.` : `Sobraron ${pesos(x.diferencia)}.`}`);
    } catch (e) { setError(textoError(e)); }
  }
  return (
    <Hoja titulo={`Cerrar el turno de ${turno.nombre}`} alCerrar={() => alCerrar()}>
      <div className="flex flex-col gap-3">
        {r && (
          <dl className="grid grid-cols-2 gap-y-1 text-[15px]">
            <dt className="text-suave">Ventas</dt><dd className="text-right">{r.cantidadVentas} · {pesos(r.ventas)}</dd>
            <dt className="text-suave">Base</dt><dd className="text-right">{pesos(r.base)}</dd>
            <dt className="font-semibold">Efectivo que debe haber</dt><dd className="text-right font-semibold">{pesos(r.efectivoEsperado)}</dd>
          </dl>
        )}
        <label className="block">
          <span className="mb-1 block text-[13px] font-semibold text-suave">¿Cuánta plata hay de ese turno?</span>
          <input aria-label="Efectivo contado del turno" value={valor ? pesos(valor) : ''} placeholder="$ 0" inputMode="numeric"
            onChange={(e) => setValor(leerPesos(e.target.value))} className={campoPesos} />
        </label>
        <input aria-label="Nota del cierre" value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Nota (opcional): ej. perdió el celular"
          className="h-12 w-full rounded-m border border-borde bg-white px-3 text-[16px]" />
        {error && <Mensaje tipo="error">{error}</Mensaje>}
        <Boton variante="principal" ancho onClick={cerrar}>Cerrar el turno de {turno.nombre}</Boton>
      </div>
    </Hoja>
  );
}
