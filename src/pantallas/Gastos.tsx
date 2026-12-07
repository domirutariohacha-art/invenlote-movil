import { useEffect, useState } from 'react';
import { Boton, Campo, Hoja, Mensaje, Tarjeta } from '../componentes/ui';
import { CampoPesos, EscogerForma, EscogerMedio, SelectorMes, fechaCorta, nombreMes, textoVence } from '../componentes/formularios';
import {
  anularGasto, guardarCategoriaGasto, guardarFijo, listarCategoriasGasto, listarFijos, listarGastos, pagarFijo, registrarGasto,
  type CategoriaGasto, type FijoConFecha, type FormaGasto, type GastoEnLista,
} from '../nucleo/gastos';
import { asignarPresupuesto, copiarMesAnterior, presupuesto, type Presupuesto as ItemPresupuesto } from '../nucleo/cartera';
import { listarProveedores, type Proveedor } from '../nucleo/compras';
import { sumarDias } from '../nucleo/fechas';
import { turnoAbierto } from '../nucleo/turnos';
import { nombreMedio, type Medio } from '../nucleo/ventas';
import { pesos } from '../nucleo/pesos';
import { ahora, dia } from '../nucleo/tiempo';
import { textoError, useApp } from './contexto';
import { Pagina } from './Mas';

const hoy = () => dia(ahora());
const mesDe = (d: string) => d.slice(0, 7);
const fila = 'flex min-h-14 w-full items-center gap-3 rounded-m bg-white px-4 py-2 text-left shadow-[0_1px_4px_rgba(0,0,0,.06)]';

/** Las categorías que casi toda tienda usa; se crean con un toque cuando no hay ninguna. */
const BASICAS: { nombre: string; inversion?: boolean }[] = [
  { nombre: 'Arriendo' }, { nombre: 'Servicios (luz, agua, gas, internet)' }, { nombre: 'Bolsas y empaques' },
  { nombre: 'Transporte' }, { nombre: 'Aseo' }, { nombre: 'Equipos y muebles', inversion: true },
];

function useCategorias() {
  const { db } = useApp();
  const [lista, setLista] = useState<CategoriaGasto[] | null>(null);
  const leer = () => listarCategoriasGasto(db).then(setLista);
  useEffect(() => { void leer(); }, [db]); // eslint-disable-line react-hooks/exhaustive-deps
  return [lista, leer] as const;
}

/** Cuando todavía no hay categorías: explica y ofrece crear las básicas. */
function SinCategorias({ alCrear }: { alCrear: () => void }) {
  const { db, usuario, tienda, irA } = useApp();
  const [error, setError] = useState('');
  async function crear() {
    try {
      for (const c of BASICAS) await guardarCategoriaGasto(db, usuario, c);
      alCrear();
    } catch (e) { setError(textoError(e)); }
  }
  if (!(usuario.rol === 'ADMIN' && tienda.rol === 'ADMIN')) {
    return <Tarjeta><p className="text-[15px]">Todavía no hay categorías de gastos. La administradora las crea en su celular; después toque Sincronizar.</p></Tarjeta>;
  }
  return (
    <Tarjeta className="flex flex-col gap-2">
      <p className="text-[15px]">Para anotar gastos primero se necesitan categorías (arriendo, servicios, bolsas…).</p>
      {error && <Mensaje tipo="error">{error}</Mensaje>}
      <Boton variante="secundario" ancho onClick={crear}>Crear las categorías básicas</Boton>
      <Boton variante="texto" ancho onClick={() => irA('gastoCategorias')}>Prefiero crearlas yo</Boton>
    </Tarjeta>
  );
}

// ---------------------------------------------------------------- Gastos

/** Menú › Gastos › Gastos: lo que se gastó en el mes, anotar uno nuevo y anular (administradora). */
export default function Gastos() {
  const { db, usuario, tienda } = useApp();
  const [mes, setMes] = useState(mesDe(hoy()));
  const [lista, setLista] = useState<GastoEnLista[]>([]);
  const [cats, leerCats] = useCategorias();
  const [nuevo, setNuevo] = useState(false);
  const [ver, setVer] = useState<GastoEnLista | null>(null);
  const [error, setError] = useState('');
  const leer = () => listarGastos(db, usuario, `${mes}-01`, `${mes}-31`).then(setLista).catch((e) => setError(textoError(e)));
  useEffect(() => { void leer(); }, [mes]); // eslint-disable-line react-hooks/exhaustive-deps

  const validos = lista.filter((g) => !g.anulado);
  const total = validos.reduce((s, g) => s + g.valor, 0);
  const porCategoria = Object.entries(validos.reduce<Record<string, number>>((a, g) => ({ ...a, [g.categoria]: (a[g.categoria] ?? 0) + g.valor }), {}))
    .sort((a, b) => b[1] - a[1]);
  const puedeAnular = usuario.rol === 'ADMIN' && tienda.rol === 'ADMIN';

  return (
    <Pagina titulo="Gastos">
      {cats?.length === 0 ? <SinCategorias alCrear={leerCats} /> : (
        <Boton variante="principal" ancho onClick={() => setNuevo(true)} disabled={!cats}>Anotar un gasto</Boton>
      )}
      {error && <Mensaje tipo="error">{error}</Mensaje>}
      <SelectorMes mes={mes} alCambiar={setMes} />
      <Tarjeta>
        <div className="flex items-end justify-between">
          <span className="text-[14px] text-suave">Gastado en el mes</span>
          <span className="font-titulo text-[26px] font-bold leading-none" data-prueba="total-gastos">{pesos(total)}</span>
        </div>
        {porCategoria.length > 0 && (
          <ul className="mt-3 flex flex-col gap-1 border-t border-linea pt-2 text-[14px]">
            {porCategoria.map(([c, v]) => <li key={c} className="flex justify-between"><span className="text-suave">{c}</span><span>{pesos(v)}</span></li>)}
          </ul>
        )}
      </Tarjeta>
      <ul className="flex flex-col gap-2">
        {lista.length === 0 && <li className="py-6 text-center text-[14px] text-suave">No hay gastos en este mes.</li>}
        {lista.map((g) => {
          const debe = g.forma === 'CREDITO' && !g.anulado ? g.valor - g.pagado : 0;
          return (
            <li key={g.id}>
              <button className={fila} onClick={() => setVer(g)}>
                <span className="min-w-0 flex-1">
                  <span className={`block truncate font-semibold ${g.anulado ? 'text-suave line-through' : ''}`}>{g.descripcion}</span>
                  <span className="text-[13px] text-suave">
                    {fechaCorta(g.fecha)} · {g.categoria} · {g.anulado ? <b className="text-error">Anulado</b>
                      : debe > 0 ? <b className="text-aviso">{tienda.rol === 'ADMIN' ? `Se deben ${pesos(debe)}` : 'A crédito'}</b> : nombreMedio(g.medio)}
                  </span>
                </span>
                <b className={g.anulado ? 'text-suave line-through' : ''}>{pesos(g.valor)}</b>
              </button>
            </li>
          );
        })}
      </ul>
      {nuevo && cats && <NuevoGasto categorias={cats.filter((c) => c.activo)} alCerrar={() => setNuevo(false)}
        alGuardar={async (fecha) => { setNuevo(false); setMes(mesDe(fecha)); await leer(); }} />}
      {ver && <VerGasto gasto={ver} puedeAnular={puedeAnular} alCerrar={() => setVer(null)} alAnular={async () => { setVer(null); await leer(); }} />}
    </Pagina>
  );
}

function NuevoGasto({ categorias, alCerrar, alGuardar }: { categorias: CategoriaGasto[]; alCerrar: () => void; alGuardar: (fecha: string) => void }) {
  const { db, usuario, tienda, avisar } = useApp();
  const [categoriaId, setCategoriaId] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [valor, setValor] = useState(0);
  const [medio, setMedio] = useState<Medio>('EFECTIVO');
  const [forma, setForma] = useState<FormaGasto>('CONTADO');
  const [vence, setVence] = useState(sumarDias(hoy(), 30));
  const [proveedorId, setProveedorId] = useState('');
  const [proveedores, setProveedores] = useState<Proveedor[]>([]);
  const [turnoId, setTurnoId] = useState<string | null | undefined>(undefined);
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  useEffect(() => {
    turnoAbierto(db, usuario).then((t) => setTurnoId(t?.id ?? null));
    if (tienda.rol === 'ADMIN') listarProveedores(db).then(setProveedores).catch(() => {});
  }, [db, usuario, tienda.rol]);

  const deCaja = forma === 'CONTADO' && medio === 'EFECTIVO';
  async function guardar() {
    setError('');
    setOcupado(true);
    try {
      const g = await registrarGasto(db, usuario, { categoriaId, descripcion, valor, medio, forma, vence: forma === 'CREDITO' ? vence : null,
        proveedorId: proveedorId || null, turnoId });
      avisar(deCaja && turnoId ? 'Gasto anotado. Se descontó de la caja de su turno.' : 'Gasto anotado.');
      alGuardar(g.fecha);
    } catch (e) { setError(textoError(e)); } finally { setOcupado(false); }
  }

  return (
    <Hoja titulo="Anotar un gasto" alCerrar={alCerrar}>
      <div className="flex flex-col gap-3">
        <div>
          <span className="mb-1 block text-[13px] font-semibold text-suave">Categoría</span>
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Categoría">
            {categorias.map((c) => (
              <button key={c.id} role="radio" aria-checked={categoriaId === c.id} onClick={() => setCategoriaId(c.id)}
                className={`min-h-11 rounded-m border-2 px-3 text-[14px] font-semibold ${categoriaId === c.id ? 'border-azul text-azul' : 'border-linea bg-white text-texto'}`}>
                {c.nombre}
              </button>
            ))}
          </div>
        </div>
        <Campo etiqueta="¿En qué se gastó?" value={descripcion} onChange={(e) => setDescripcion(e.target.value)} placeholder="Ej.: recibo de la luz" />
        <CampoPesos etiqueta="Valor" valor={valor} alCambiar={setValor} />
        <EscogerForma valor={forma} alCambiar={setForma} />
        {forma === 'CONTADO' ? <EscogerMedio valor={medio} alCambiar={setMedio} etiqueta="¿Con qué se pagó?" /> : (
          <>
            <Campo etiqueta="¿Hasta cuándo hay plazo?" type="date" value={vence} onChange={(e) => setVence(e.target.value)} />
            {proveedores.length > 0 && (
              <label className="block">
                <span className="mb-1 block text-[13px] font-semibold text-suave">¿A quién se le debe? (opcional)</span>
                <select value={proveedorId} onChange={(e) => setProveedorId(e.target.value)} aria-label="Proveedor"
                  className="h-12 w-full rounded-m border border-borde bg-white px-3 text-[16px]">
                  <option value="">—</option>
                  {proveedores.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
                </select>
              </label>
            )}
            <p className="text-[13px] text-suave">Queda en «Cuentas por pagar» hasta que se pague.</p>
          </>
        )}
        {deCaja && turnoId !== undefined && (
          <Mensaje tipo="info">{turnoId ? 'Esta plata sale de la caja de su turno.' : 'No tiene turno abierto: no se descuenta de la caja.'}</Mensaje>
        )}
        {error && <Mensaje tipo="error">{error}</Mensaje>}
        <Boton variante="principal" ancho disabled={ocupado} onClick={guardar}>{ocupado ? 'Guardando…' : 'Guardar gasto'}</Boton>
      </div>
    </Hoja>
  );
}

function VerGasto({ gasto: g, puedeAnular, alCerrar, alAnular }: { gasto: GastoEnLista; puedeAnular: boolean; alCerrar: () => void; alAnular: () => void }) {
  const { db, usuario, avisar } = useApp();
  const [anulando, setAnulando] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [error, setError] = useState('');
  async function anular() {
    setError('');
    try {
      await anularGasto(db, usuario, g.id, motivo);
      avisar('Gasto anulado.');
      alAnular();
    } catch (e) { setError(textoError(e)); }
  }
  return (
    <Hoja titulo={g.descripcion} alCerrar={alCerrar}>
      <dl className="grid grid-cols-2 gap-y-2 text-[15px]">
        <dt className="text-suave">Valor</dt><dd className="text-right font-titulo text-[18px] font-bold">{pesos(g.valor)}</dd>
        <dt className="text-suave">Categoría</dt><dd className="text-right">{g.categoria}</dd>
        <dt className="text-suave">Fecha</dt><dd className="text-right">{fechaCorta(g.fecha)}</dd>
        <dt className="text-suave">Forma</dt><dd className="text-right">{g.forma === 'CREDITO' ? `A crédito, vence ${fechaCorta(g.vence!)}` : nombreMedio(g.medio)}</dd>
        {g.forma === 'CREDITO' && <><dt className="text-suave">Pagado</dt><dd className="text-right">{pesos(g.pagado)}</dd></>}
        <dt className="text-suave">Lo anotó</dt><dd className="text-right">{g.usuario}</dd>
        {g.anulado && <><dt className="text-suave">Estado</dt><dd className="text-right font-semibold text-error">Anulado</dd></>}
      </dl>
      {puedeAnular && !g.anulado && (
        <div className="mt-4 flex flex-col gap-2">
          {!anulando ? <Boton variante="peligro" ancho onClick={() => setAnulando(true)}>Anular este gasto</Boton> : (
            <>
              <Campo etiqueta="¿Por qué se anula?" value={motivo} onChange={(e) => setMotivo(e.target.value)} />
              {error && <Mensaje tipo="error">{error}</Mensaje>}
              <Boton variante="secundario" ancho onClick={anular}>Confirmar anulación</Boton>
            </>
          )}
        </div>
      )}
    </Hoja>
  );
}

// ---------------------------------------------------------------- Gastos fijos

/** Menú › Gastos › Gastos fijos: lo que se paga cada mes (arriendo, servicios), con aviso cuando se acerca. */
export function GastosFijos() {
  const { db, usuario, tienda, avisar } = useApp();
  const arma = usuario.rol === 'ADMIN' && tienda.rol === 'ADMIN'; // solo la administradora agrega o cambia fijos
  const [pagandoAhora, setPagandoAhora] = useState(false);
  const [lista, setLista] = useState<FijoConFecha[]>([]);
  const [cats, leerCats] = useCategorias();
  const [editar, setEditar] = useState<Partial<FijoConFecha> | null>(null);
  const [pagando, setPagando] = useState<FijoConFecha | null>(null);
  const [error, setError] = useState('');
  const leer = () => listarFijos(db, hoy()).then(setLista);
  useEffect(() => { void leer(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function pagar(f: FijoConFecha) {
    if (pagandoAhora) return;
    setError('');
    setPagandoAhora(true);
    try {
      const t = await turnoAbierto(db, usuario);
      await pagarFijo(db, usuario, f.id, t?.id ?? null);
      avisar(`${f.nombre} de ${nombreMes(f.periodo).split(' ')[0]} quedó pagado.`);
      setPagando(null);
      await leer();
    } catch (e) { setError(textoError(e)); } finally { setPagandoAhora(false); }
  }

  const nombreCat = (id?: string) => cats?.find((c) => c.id === id)?.nombre ?? '';
  return (
    <Pagina titulo="Gastos fijos">
      {cats?.length === 0 ? <SinCategorias alCrear={leerCats} /> : arma && (
        <Boton variante="principal" ancho onClick={() => setEditar({ medio: 'EFECTIVO' })}>Agregar gasto fijo</Boton>
      )}
      <p className="text-[13px] text-suave">Lo que se paga todos los meses. Cuando falten 5 días o menos, sale el aviso en la Caja.</p>
      <ul className="flex flex-col gap-2">
        {lista.length === 0 && <li className="py-6 text-center text-[14px] text-suave">Todavía no hay gastos fijos.</li>}
        {lista.map((f) => {
          const v = textoVence(f.diasPara);
          return (
            <li key={f.id} className={`${fila} ${f.activo ? '' : 'opacity-60'}`}>
              <button className="min-w-0 flex-1 text-left" onClick={() => arma && setEditar(f)} aria-label={arma ? `Editar ${f.nombre}` : f.nombre}>
                <span className="block truncate font-semibold">{f.nombre}</span>
                <span className="text-[13px] text-suave">
                  {pesos(f.valor)} · día {f.dia} · {!f.activo ? 'Pausado' : f.pagadoEsteMes
                    ? <b className="text-exito">Al día</b> : <b className={v.clase}>{nombreMes(f.periodo).split(' ')[0]}: {v.texto.toLowerCase()}</b>}
                </span>
              </button>
              {f.activo && !f.pagadoEsteMes && <Boton variante="texto" className="px-3" onClick={() => setPagando(f)}>Pagar</Boton>}
            </li>
          );
        })}
      </ul>
      {pagando && (
        <Hoja titulo={`Pagar ${pagando.nombre}`} alCerrar={() => setPagando(null)}>
          <p className="text-[15px]">Se anota el pago de <b>{nombreMes(pagando.periodo)}</b>: <b>{pesos(pagando.valor)}</b> en «{nombreCat(pagando.categoriaId)}», pagado con {nombreMedio(pagando.medio)}.</p>
          {pagando.medio === 'EFECTIVO' && <p className="mt-1 text-[13px] text-suave">Si tiene turno abierto, sale de la caja.</p>}
          {error && <div className="mt-2"><Mensaje tipo="error">{error}</Mensaje></div>}
          <Boton variante="secundario" ancho className="mt-3" disabled={pagandoAhora} onClick={() => pagar(pagando)}>{pagandoAhora ? 'Guardando…' : 'Sí, ya lo pagué'}</Boton>
        </Hoja>
      )}
      {editar && cats && <EditarFijo fijo={editar} categorias={cats} alCerrar={() => setEditar(null)} alGuardar={async () => { setEditar(null); await leer(); }} />}
    </Pagina>
  );
}

function EditarFijo({ fijo, categorias, alCerrar, alGuardar }:
  { fijo: Partial<FijoConFecha>; categorias: CategoriaGasto[]; alCerrar: () => void; alGuardar: () => void }) {
  const { db, usuario } = useApp();
  const [f, setF] = useState({ nombre: fijo.nombre ?? '', categoriaId: fijo.categoriaId ?? '', valor: fijo.valor ?? 0,
    dia: fijo.dia ? String(fijo.dia) : '', medio: fijo.medio ?? 'EFECTIVO' as Medio, activo: fijo.activo ?? true });
  const [error, setError] = useState('');
  async function guardar() {
    setError('');
    try {
      await guardarFijo(db, usuario, { id: fijo.id, ...f, dia: Number(f.dia) });
      alGuardar();
    } catch (e) { setError(textoError(e)); }
  }
  return (
    <Hoja titulo={fijo.id ? 'Editar gasto fijo' : 'Nuevo gasto fijo'} alCerrar={alCerrar}>
      <div className="flex flex-col gap-3">
        <Campo etiqueta="Nombre" value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value })} placeholder="Ej.: arriendo del local" />
        <label className="block">
          <span className="mb-1 block text-[13px] font-semibold text-suave">Categoría</span>
          <select value={f.categoriaId} onChange={(e) => setF({ ...f, categoriaId: e.target.value })} aria-label="Categoría"
            className="h-12 w-full rounded-m border border-borde bg-white px-3 text-[16px]">
            <option value="">Escoja…</option>
            {categorias.filter((c) => c.activo || c.id === f.categoriaId).map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
          </select>
        </label>
        <CampoPesos etiqueta="Valor de cada mes" valor={f.valor} alCambiar={(valor) => setF({ ...f, valor })} />
        <Campo etiqueta="Día del mes en que se paga" inputMode="numeric" value={f.dia} onChange={(e) => setF({ ...f, dia: e.target.value.replace(/\D/g, '').slice(0, 2) })}
          nota="Si el mes es más corto, se toma el último día." />
        <EscogerMedio valor={f.medio} alCambiar={(medio) => setF({ ...f, medio })} etiqueta="¿Con qué se paga normalmente?" />
        {fijo.id && (
          <label className="flex min-h-11 items-center gap-3 text-[15px]">
            <input type="checkbox" className="h-5 w-5 accent-azul" checked={f.activo} onChange={(e) => setF({ ...f, activo: e.target.checked })} />
            Activo (desmarque para pausarlo)
          </label>
        )}
        {error && <Mensaje tipo="error">{error}</Mensaje>}
        <Boton variante="principal" ancho onClick={guardar}>Guardar</Boton>
      </div>
    </Hoja>
  );
}

// ---------------------------------------------------------------- Categorías de gastos

export function CategoriasGasto() {
  const { db, usuario } = useApp();
  const [cats, leer] = useCategorias();
  const [editar, setEditar] = useState<Partial<CategoriaGasto> | null>(null);
  const [error, setError] = useState('');
  async function guardar() {
    if (!editar) return;
    setError('');
    try {
      await guardarCategoriaGasto(db, usuario, { id: editar.id, nombre: editar.nombre ?? '', inversion: editar.inversion, activo: editar.activo });
      setEditar(null);
      await leer();
    } catch (e) { setError(textoError(e)); }
  }
  return (
    <Pagina titulo="Categorías de gastos">
      {cats?.length === 0 ? <SinCategorias alCrear={leer} /> : (
        <Boton variante="principal" ancho onClick={() => setEditar({ activo: true })}>Nueva categoría</Boton>
      )}
      <ul className="flex flex-col gap-2">
        {cats?.map((c) => (
          <li key={c.id}>
            <button className={`${fila} ${c.activo ? '' : 'opacity-60'}`} onClick={() => setEditar(c)}>
              <span className="flex-1 font-semibold">{c.nombre}</span>
              <span className="text-[13px] text-suave">{!c.activo ? 'Oculta' : c.inversion ? 'Inversión' : ''}</span>
            </button>
          </li>
        ))}
      </ul>
      {editar && (
        <Hoja titulo={editar.id ? 'Editar categoría' : 'Nueva categoría'} alCerrar={() => setEditar(null)}>
          <div className="flex flex-col gap-3">
            <Campo etiqueta="Nombre" value={editar.nombre ?? ''} onChange={(e) => setEditar({ ...editar, nombre: e.target.value })} />
            <label className="flex min-h-11 items-start gap-3 text-[15px]">
              <input type="checkbox" className="mt-0.5 h-5 w-5 accent-azul" checked={!!editar.inversion} onChange={(e) => setEditar({ ...editar, inversion: e.target.checked })} />
              <span>Es inversión<span className="block text-[13px] text-suave">Neveras, estantes, básculas… En el flujo de efectivo va aparte.</span></span>
            </label>
            {editar.id && (
              <label className="flex min-h-11 items-center gap-3 text-[15px]">
                <input type="checkbox" className="h-5 w-5 accent-azul" checked={editar.activo ?? true} onChange={(e) => setEditar({ ...editar, activo: e.target.checked })} />
                Se puede usar (desmarque para ocultarla)
              </label>
            )}
            {error && <Mensaje tipo="error">{error}</Mensaje>}
            <Boton variante="principal" ancho onClick={guardar}>Guardar</Boton>
          </div>
        </Hoja>
      )}
    </Pagina>
  );
}

// ---------------------------------------------------------------- Presupuesto

/** Menú › Gastos › Presupuesto: cuánto se piensa gastar por categoría y cuánto va. */
export function Presupuesto() {
  const { db, usuario, avisar } = useApp();
  const [mes, setMes] = useState(mesDe(hoy()));
  const [items, setItems] = useState<ItemPresupuesto[]>([]);
  const [editar, setEditar] = useState<ItemPresupuesto | null>(null);
  const [valor, setValor] = useState(0);
  const [todos, setTodos] = useState(false);
  const [error, setError] = useState('');
  const leer = () => presupuesto(db, usuario, mes).then(setItems).catch((e) => setError(textoError(e)));
  useEffect(() => { void leer(); }, [mes]); // eslint-disable-line react-hooks/exhaustive-deps

  const conValor = items.filter((i) => i.valor > 0);
  const totalP = conValor.reduce((s, i) => s + i.valor, 0);
  const totalG = items.reduce((s, i) => s + i.gastado, 0);

  async function guardar() {
    if (!editar) return;
    setError('');
    try {
      await asignarPresupuesto(db, usuario, editar.categoriaId, mes, valor, todos);
      setEditar(null);
      await leer();
    } catch (e) { setError(textoError(e)); }
  }
  async function copiar() {
    try {
      const n = await copiarMesAnterior(db, usuario, mes);
      avisar(n ? `Se copiaron ${n} valor(es) del mes anterior.` : 'El mes anterior no tenía valores propios para copiar.');
      await leer();
    } catch (e) { setError(textoError(e)); }
  }
  const color = (u: number) => (u > 100 ? 'bg-error' : u >= 80 ? 'bg-aviso' : 'bg-azul');
  const texto = (u: number) => (u > 100 ? 'text-error' : u >= 80 ? 'text-aviso' : 'text-suave');

  return (
    <Pagina titulo="Presupuesto">
      <SelectorMes mes={mes} alCambiar={setMes} />
      {error && <Mensaje tipo="error">{error}</Mensaje>}
      {items.length === 0 ? <SinCategorias alCrear={leer} /> : (
        <>
          <Tarjeta>
            <div className="flex justify-between text-[14px]"><span className="text-suave">Presupuestado</span><b>{pesos(totalP)}</b></div>
            <div className="mt-1 flex justify-between text-[14px]"><span className="text-suave">Gastado</span><b>{pesos(totalG)}</b></div>
            {totalP > 0 && (
              <p className={`mt-2 text-[14px] font-semibold ${totalG > totalP ? 'text-error' : 'text-exito'}`}>
                {totalG > totalP ? `Se pasó por ${pesos(totalG - totalP)}` : `Quedan ${pesos(totalP - totalG)}`}
              </p>
            )}
          </Tarjeta>
          <p className="text-[13px] text-suave">Toque una categoría para ponerle cuánto piensa gastar.</p>
          <ul className="flex flex-col gap-2">
            {items.map((i) => (
              <li key={i.categoriaId}>
                <button className={`${fila} flex-col items-stretch gap-1.5 py-3`} onClick={() => { setEditar(i); setValor(i.valor); setTodos(i.todosLosMeses); }}>
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="font-semibold">{i.categoria}</span>
                    <span className="text-[14px]">{pesos(i.gastado)}{i.valor > 0 && <span className="text-suave"> de {pesos(i.valor)}</span>}</span>
                  </span>
                  {i.valor > 0 ? (
                    <>
                      <span className="h-2 overflow-hidden rounded-full bg-linea" role="progressbar" aria-valuenow={i.usado} aria-valuemin={0} aria-valuemax={100}
                        aria-label={`${i.categoria}: ${i.usado}% usado`}>
                        <span className={`block h-full ${color(i.usado)}`} style={{ width: `${Math.min(i.usado, 100)}%` }} />
                      </span>
                      <span className={`text-[12.5px] font-semibold ${texto(i.usado)}`}>
                        {i.usado}% usado{i.todosLosMeses && <span className="font-normal text-suave"> · igual todos los meses</span>}
                      </span>
                    </>
                  ) : <span className="text-[12.5px] text-suave">Sin presupuesto</span>}
                </button>
              </li>
            ))}
          </ul>
          <Boton variante="texto" ancho onClick={copiar}>Copiar los valores del mes anterior</Boton>
        </>
      )}
      {editar && (
        <Hoja titulo={editar.categoria} alCerrar={() => setEditar(null)}>
          <div className="flex flex-col gap-3">
            <CampoPesos etiqueta="¿Cuánto piensa gastar?" valor={valor} alCambiar={setValor} />
            <label className="flex min-h-11 items-center gap-3 text-[15px]">
              <input type="checkbox" className="h-5 w-5 accent-azul" checked={todos} onChange={(e) => setTodos(e.target.checked)} />
              Usar este valor todos los meses
            </label>
            {error && <Mensaje tipo="error">{error}</Mensaje>}
            <Boton variante="principal" ancho onClick={guardar}>Guardar</Boton>
          </div>
        </Hoja>
      )}
    </Pagina>
  );
}
