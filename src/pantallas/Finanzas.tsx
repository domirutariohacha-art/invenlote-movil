import { useEffect, useState } from 'react';
import { Boton, Hoja, Mensaje, Tarjeta, TituloSeccion } from '../componentes/ui';
import { CampoPesos } from '../componentes/formularios';
import { ponerTopeFamilia, resumenFamilia, type ResumenFamilia } from '../nucleo/familia';
import { AZUL, Barras, NARANJA } from '../componentes/graficas';
import { SelectorMes, nombreMes } from '../componentes/formularios';
import {
  cambio, gananciaPorCategoria, gastosPorCategoria, porDia, porHora, porMes, resultadoMes, type Resultado,
} from '../nucleo/finanzas';
import { gananciaPorProducto, type GananciaProducto } from '../nucleo/reportes';
import { mesSiguiente, sumarDias } from '../nucleo/fechas';
import { pesos } from '../nucleo/pesos';
import { ahora, dia } from '../nucleo/tiempo';
import { textoError, useApp } from './contexto';
import { Pagina } from './Mas';

const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const mesCorto = (m: string) => MESES_CORTOS[Number(m.slice(5, 7)) - 1];
const hora12 = (h: number) => `${h % 12 || 12}${h < 12 ? 'am' : 'pm'}`;

interface Datos {
  r: Resultado; antes: Resultado;
  meses: Awaited<ReturnType<typeof porMes>>; dias: Awaited<ReturnType<typeof porDia>>; horas: Awaited<ReturnType<typeof porHora>>;
  familia: ResumenFamilia;
  productos: GananciaProducto[]; categorias: Awaited<ReturnType<typeof gananciaPorCategoria>>; gastos: Awaited<ReturnType<typeof gastosPorCategoria>>;
}

/** Caja › Finanzas: el resultado del mes, cómo va frente al anterior y gráficas (solo la administradora). */
export default function Finanzas() {
  const { db, usuario } = useApp();
  const [mes, setMes] = useState(dia(ahora()).slice(0, 7));
  const [datos, setDatos] = useState<Datos | null>(null);
  const [todos, setTodos] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const desde = `${mes}-01`, hasta = sumarDias(`${mesSiguiente(mes)}-01`, -1);
    (async () => {
      try {
        setDatos({
          r: await resultadoMes(db, usuario, mes), antes: await resultadoMes(db, usuario, mesSiguiente(mes, -1)),
          meses: await porMes(db, usuario, mes), dias: await porDia(db, usuario, mes), horas: await porHora(db, usuario, desde, hasta),
          productos: await gananciaPorProducto(db, usuario, desde, hasta), categorias: await gananciaPorCategoria(db, usuario, desde, hasta),
          gastos: await gastosPorCategoria(db, usuario, mes), familia: await resumenFamilia(db, usuario, mes, dia(ahora())),
        });
      } catch (e) { setError(textoError(e)); }
    })();
  }, [db, usuario, mes]);

  if (error) return <Pagina titulo="Finanzas"><Mensaje tipo="error">{error}</Mensaje></Pagina>;
  const d = datos;
  const fila = (t: string, v: number, signo: '' | '−' | '=' = '', fuerte = false) => (
    <div className={`flex justify-between gap-2 py-1 ${fuerte ? 'border-t border-linea pt-2 font-semibold' : ''}`}>
      <dt className={fuerte ? '' : 'text-suave'}>{signo && `${signo} `}{t}</dt><dd className="text-right">{pesos(v)}</dd>
    </div>
  );
  const variacion = (a: number, b: number) => {
    const c = cambio(a, b);
    if (c === null) return null;
    return <span className={`text-[13px] font-semibold ${c >= 0 ? 'text-exito' : 'text-error'}`}>{c >= 0 ? '↑' : '↓'} {Math.abs(c)} % frente a {nombreMes(mesSiguiente(mes, -1)).split(' ')[0]}</span>;
  };
  const visibles = d ? (todos ? d.productos : d.productos.slice(0, 10)) : [];

  return (
    <Pagina titulo="Finanzas">
      <SelectorMes mes={mes} alCambiar={setMes} />
      {!d ? <p className="py-8 text-center text-suave">Calculando…</p> : (
        <>
          <Tarjeta>
            <TituloSeccion>Resultado de {nombreMes(mes)}</TituloSeccion>
            <dl className="text-[15px]">
              {fila('Ventas', d.r.ventas)}
              {fila('Costo de lo vendido', d.r.costo, '−')}
              {fila('Ganancia bruta', d.r.gananciaBruta, '=', true)}
              {fila('Gastos (arriendo, servicios…)', d.r.gastos, '−')}
              {fila('Pérdidas (dañado o vencido)', d.r.perdidas, '−')}
            </dl>
            <div className="mt-2 flex items-end justify-between border-t-2 border-azul pt-2">
              <span className="font-semibold">Lo que ganó la tienda</span>
              <span className={`font-titulo text-[26px] font-bold ${d.r.neto < 0 ? 'text-error' : 'text-exito'}`} data-prueba="neto-mes">{pesos(d.r.neto)}</span>
            </div>
            {d.r.retirosFamilia > 0 && (
              <dl className="mt-1 text-[15px]">
                {fila('Plata que sacó la familia (retiros)', d.r.retirosFamilia, '−')}
                <div className="flex items-end justify-between border-t border-linea pt-2">
                  <dt className="font-semibold">Lo que le quedó a la tienda</dt>
                  <dd className={`font-titulo text-[20px] font-bold ${d.r.quedo < 0 ? 'text-error' : 'text-exito'}`} data-prueba="quedo-mes">{pesos(d.r.quedo)}</dd>
                </div>
              </dl>
            )}
            <p className="mt-1 flex flex-col gap-0.5">{variacion(d.r.ventas, d.antes.ventas) && <>Ventas: {variacion(d.r.ventas, d.antes.ventas)}</>}</p>
            {d.r.sinCosto > 0 && <p className="mt-1 text-[13px] font-semibold text-aviso">{pesos(d.r.sinCosto)} se vendieron sin costo registrado: no se sabe cuánto dejaron. Póngales el costo en Productos.</p>}
            {d.r.inversion > 0 && <p className="mt-1 text-[13px] text-suave">Además se invirtieron {pesos(d.r.inversion)} en equipos y muebles (no se restan como gasto del mes).</p>}
          </Tarjeta>

          {d.familia.personas.length > 0 && <Familia f={d.familia} alCambiarTope={async () => setDatos({ ...d, familia: await resumenFamilia(db, usuario, mes, dia(ahora())) })} />}

          <Tarjeta>
            <TituloSeccion>Ventas y ganancia por mes</TituloSeccion>
            <Barras titulo="Ventas y ganancia de los últimos 12 meses" etiquetas={d.meses.map((m) => mesCorto(m.mes))}
              series={[{ nombre: 'Ventas', color: AZUL }, { nombre: 'Ganancia', color: NARANJA }]}
              valores={[d.meses.map((m) => m.ventas), d.meses.map((m) => m.ganancia)]} detalle={(i) => nombreMes(d.meses[i].mes)} marcarCada={2} />
          </Tarjeta>

          <Tarjeta>
            <TituloSeccion>Ventas de cada día</TituloSeccion>
            <Barras titulo={`Ventas por día de ${nombreMes(mes)}`} etiquetas={d.dias.map((x) => String(Number(x.dia.slice(8))))}
              series={[{ nombre: 'Ventas', color: AZUL }]} valores={[d.dias.map((x) => x.ventas)]} marcarCada={5}
              detalle={(i) => new Date(`${d.dias[i].dia}T12:00:00`).toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'short' })} />
          </Tarjeta>

          <Tarjeta>
            <TituloSeccion>Horas en que más se vende</TituloSeccion>
            <Barras titulo="Ventas por hora del día" etiquetas={d.horas.map((h) => hora12(h.hora))} series={[{ nombre: 'Ventas', color: AZUL }]}
              valores={[d.horas.map((h) => h.ventas)]} marcarCada={3} alto={150}
              detalle={(i) => `De ${hora12(d.horas[i].hora)} a ${hora12(d.horas[i].hora + 1)} (${d.horas[i].cantidad} ventas)`} />
          </Tarjeta>

          <Tarjeta>
            <TituloSeccion>Lo que más deja</TituloSeccion>
            {d.productos.length === 0 && <p className="text-[14px] text-suave">Sin ventas este mes.</p>}
            <table className="w-full text-[14px]">
              {d.productos.length > 0 && <thead><tr className="text-[12px] text-suave"><th className="text-left font-normal">Producto</th><th className="text-right font-normal">Vendido</th><th className="text-right font-normal">Ganancia</th></tr></thead>}
              <tbody>
                {visibles.map((p) => (
                  <tr key={p.productoId} className="border-t border-linea">
                    <td className="max-w-0 truncate py-1.5 pr-2">{p.nombre}<span className="text-suave"> x{String(p.cantidad).replace('.', ',')}</span></td>
                    <td className="py-1.5 text-right">{pesos(p.ventas)}</td>
                    <td className="py-1.5 pl-2 text-right font-semibold">{p.ganancia === null
                      ? <span className="text-[12px] font-normal text-aviso">sin costo</span>
                      : <>{pesos(p.ganancia)} <span className="text-[12px] font-normal text-suave">{p.margen}%</span></>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {d.productos.length > 10 && <button className="mt-2 min-h-10 font-semibold text-azul" onClick={() => setTodos(!todos)}>{todos ? 'Ver menos' : `Ver los ${d.productos.length}`}</button>}
          </Tarjeta>

          {d.categorias.length > 0 && (
            <Tarjeta>
              <TituloSeccion>Ganancia por categoría</TituloSeccion>
              {d.categorias.map((c) => (
                <p key={c.categoria} className="flex justify-between gap-2 border-b border-linea py-1.5 text-[14px] last:border-0">
                  <span>{c.categoria} <span className="text-suave">· vendió {pesos(c.ventas)}</span></span><b>{pesos(c.ganancia)}</b>
                </p>
              ))}
            </Tarjeta>
          )}

          <Tarjeta>
            <TituloSeccion>En qué se fue la plata</TituloSeccion>
            {d.gastos.length === 0 && <p className="text-[14px] text-suave">No hay gastos anotados este mes.</p>}
            {d.gastos.map((g) => {
              const total = d.gastos.reduce((s, x) => s + x.valor, 0);
              return (
                <div key={g.categoria} className="py-1.5 text-[14px]">
                  <p className="flex justify-between"><span>{g.categoria}</span><b>{pesos(g.valor)}</b></p>
                  <span className="mt-1 block h-2 overflow-hidden rounded-full bg-linea"><span className="block h-full rounded-full bg-azul" style={{ width: `${(g.valor / total) * 100}%` }} /></span>
                </div>
              );
            })}
          </Tarjeta>
        </>
      )}
    </Pagina>
  );
}

/** La familia de la dueña: lo que compró, la plata que sacó y lo que debe, persona por persona, con el tope del mes. */
function Familia({ f, alCambiarTope }: { f: ResumenFamilia; alCambiarTope: () => void }) {
  const { db, usuario, avisar } = useApp();
  const [editando, setEditando] = useState(false);
  const [tope, setTope] = useState(f.tope);
  const [error, setError] = useState('');
  async function guardar() {
    try {
      await ponerTopeFamilia(db, usuario, tope);
      setEditando(false);
      avisar(tope ? `Tope de la familia: ${pesos(tope)} al mes` : 'Sin tope para la familia');
      alCambiarTope();
    } catch (e) { setError(textoError(e)); }
  }
  const usado = f.tope > 0 ? Math.min(100, Math.round((f.usado / f.tope) * 100)) : 0;
  return (
    <Tarjeta>
      <TituloSeccion>La familia</TituloSeccion>
      {f.avisos.map((a) => <p key={a} className="mb-1 text-[14px] font-semibold text-aviso">⚠ {a}</p>)}
      <div className="flex items-end justify-between">
        <span className="text-[14px] text-suave">Se llevó este mes</span>
        <span className="font-titulo text-[22px] font-bold" data-prueba="familia-usado">{pesos(f.usado)}</span>
      </div>
      {f.tope > 0 && (
        <>
          <span className="mt-1 block h-2 overflow-hidden rounded-full bg-linea" role="progressbar" aria-valuenow={usado} aria-label="Tope usado">
            <span className={`block h-full rounded-full ${usado >= 100 ? 'bg-error' : usado >= 80 ? 'bg-aviso' : 'bg-azul'}`} style={{ width: `${usado}%` }} />
          </span>
          <p className="mt-0.5 text-[12.5px] text-suave">de un tope de {pesos(f.tope)}</p>
        </>
      )}
      <table className="mt-3 w-full text-[13.5px]">
        <thead><tr className="text-[12px] text-suave"><th className="text-left font-normal">Persona</th><th className="text-right font-normal">Compró</th><th className="text-right font-normal">Plata</th><th className="text-right font-normal">Debe</th></tr></thead>
        <tbody>
          {f.personas.map((p) => (
            <tr key={p.id} className="border-t border-linea">
              <td className="py-1.5">{p.nombre}{p.diasSinAbonar !== null && p.diasSinAbonar > 30 && <span className="block text-[11.5px] text-aviso">{p.diasSinAbonar} días sin abonar</span>}</td>
              <td className="py-1.5 text-right">{pesos(p.compras)}</td>
              <td className="py-1.5 text-right">{pesos(p.retiros + p.prestamos)}</td>
              <td className={`py-1.5 text-right font-semibold ${p.debe > 0 ? 'text-aviso' : ''}`}>{pesos(p.debe)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-[12.5px] text-suave">«Plata» = lo que sacaron de la caja (retiros y préstamos). Lo que compraron fiado y los préstamos suman a lo que deben.</p>
      <Boton variante="texto" onClick={() => setEditando(true)}>{f.tope ? 'Cambiar el tope del mes' : 'Ponerle un tope al mes'}</Boton>
      {editando && (
        <Hoja titulo="Tope de la familia" alCerrar={() => setEditando(false)}>
          <div className="flex flex-col gap-3">
            <p className="text-[14px] text-suave">Cuánto puede sacar la familia de la tienda al mes, sumando compras y plata. La app avisa al llegar al 80 % y al pasarse. 0 = sin tope.</p>
            <CampoPesos etiqueta="Tope al mes" valor={tope} alCambiar={setTope} />
            {error && <Mensaje tipo="error">{error}</Mensaje>}
            <Boton variante="principal" ancho onClick={() => void guardar()}>Guardar</Boton>
          </div>
        </Hoja>
      )}
    </Tarjeta>
  );
}
