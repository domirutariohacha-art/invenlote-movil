import { useEffect, useState, type ReactNode } from 'react';
import { Cabecera } from '../componentes/Cabecera';
import { Barra, Boton, Campo, Mensaje, Tarjeta, TituloSeccion } from '../componentes/ui';
import { IcoCaja, IcoCelular, IcoChev, IcoNube, IcoRecibo, IcoReporte, IcoUsuarios } from '../componentes/iconos';
import { Permiso, PERMISOS_QUE_SE_DAN, puede, textoPermiso, type Rol } from '../nucleo/permisos';
import { pendientes, ultimaSincronizacion } from '../nucleo/sincronizar';
import { ganancia, lineasDeVenta, masVendidos, ventasDelDia, ventasPorDia, ventasPorMedio, type VentaDelDia } from '../nucleo/reportes';
import { anularVenta, MEDIOS } from '../nucleo/ventas';
import { cambiarActivo, cambiarPermisos, cambiarPin, crearUsuario, idDueno, listarUsuarios, type Usuario } from '../nucleo/usuarios';
import { pesos } from '../nucleo/pesos';
import { ahora, dia } from '../nucleo/tiempo';
import { nubeTienda } from '../plataforma/nube';
import { textoError, useApp } from './contexto';
import { sincronizarAhora } from './sincronizarAhora';
import Clientes from './Clientes';
import Compras from './Compras';
import QRCode from 'qrcode';

type Seccion = 'nube' | 'ventas' | 'reportes' | 'clientes' | 'compras' | 'usuarios' | 'celulares';

export default function Mas() {
  const { usuario, tienda } = useApp();
  const [seccion, setSeccion] = useState<Seccion | null>(null);
  const esAdminCelular = tienda.rol === 'ADMIN' && usuario.rol === 'ADMIN';
  const volver = () => setSeccion(null);

  if (seccion === 'nube') return <Nube alVolver={volver} />;
  if (seccion === 'ventas') return <VentasHoy alVolver={volver} />;
  if (seccion === 'reportes') return <Reportes alVolver={volver} />;
  if (seccion === 'clientes') return <Clientes alVolver={volver} />;
  if (seccion === 'compras') return <Compras alVolver={volver} />;
  if (seccion === 'usuarios') return <Usuarios alVolver={volver} />;
  if (seccion === 'celulares') return <Celulares alVolver={volver} />;

  const items: { id: Seccion; texto: string; nota: string; Ico: typeof IcoNube; ver: boolean }[] = [
    { id: 'nube', texto: tienda.rol === 'ADMIN' ? 'Actualizar' : 'Enviar', nota: 'Enviar y recibir con la nube', Ico: IcoNube, ver: true },
    { id: 'ventas', texto: 'Ventas de hoy', nota: 'Ver y anular ventas', Ico: IcoRecibo, ver: true },
    { id: 'reportes', texto: 'Reportes', nota: 'Ventas por día, medios y productos', Ico: IcoReporte, ver: true },
    { id: 'clientes', texto: 'Clientes', nota: 'Fiado, abonos y cupos', Ico: IcoUsuarios, ver: true },
    { id: 'compras', texto: 'Compras', nota: 'Proveedores y mercancía que llega', Ico: IcoCaja,
      ver: puede(usuario, Permiso.REGISTRAR_COMPRAS) && tienda.rol === 'ADMIN' },
    { id: 'usuarios', texto: 'Usuarios', nota: 'Personas, PIN y permisos', Ico: IcoUsuarios, ver: puede(usuario, Permiso.ADMIN_USUARIOS) && tienda.rol === 'ADMIN' },
    { id: 'celulares', texto: 'Celulares', nota: 'Vincular el celular de una tendera', Ico: IcoCelular, ver: esAdminCelular },
  ];
  return (
    <>
      <Cabecera titulo="Más" />
      <div className="flex flex-col gap-2 p-3">
        {items.filter((i) => i.ver).map(({ id, texto, nota, Ico }) => (
          <button key={id} onClick={() => setSeccion(id)}
            className="flex min-h-16 items-center gap-3 rounded-m bg-white px-4 text-left shadow-[0_1px_4px_rgba(0,0,0,.06)]">
            <span className="text-azul"><Ico /></span>
            <span className="flex-1"><span className="block font-semibold">{texto}</span><span className="text-[13px] text-suave">{nota}</span></span>
            <span className="text-suave"><IcoChev tam={20} /></span>
          </button>
        ))}
        <p className="mt-4 text-center text-[12.5px] text-suave">{tienda.tienda} · InvenLote 0.1</p>
      </div>
    </>
  );
}

function Pagina({ titulo, alVolver, children }: { titulo: string; alVolver: () => void; children: ReactNode }) {
  return (
    <div className="min-h-full bg-fondo">
      <Barra titulo={titulo} alVolver={alVolver} />
      <div className="flex flex-col gap-3 p-3">{children}</div>
    </div>
  );
}

const hora = (iso: string) => new Date(iso).toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Bogota' });

function Nube({ alVolver }: { alVolver: () => void }) {
  const { db, tienda, recargarCatalogo } = useApp();
  const [faltan, setFaltan] = useState<number | null>(null);
  const [ultima, setUltima] = useState<string | null>(null);
  const [paso, setPaso] = useState('');
  const [resultado, setResultado] = useState<{ tipo: 'bien' | 'error'; texto: string } | null>(null);
  const leer = async () => { setFaltan(await pendientes(db)); setUltima(await ultimaSincronizacion(db)); };
  useEffect(() => { void leer(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function ir() {
    setResultado(null);
    try {
      const r = await sincronizarAhora(db, setPaso);
      await recargarCatalogo();
      setResultado({ tipo: 'bien', texto: r.subidas > 0 ? `Listo: se enviaron ${r.subidas} datos y todo quedó al día.` : 'Listo: todo quedó al día.' });
    } catch (e) {
      setResultado({ tipo: 'error', texto: textoError(e) });
    } finally {
      setPaso('');
      await leer();
    }
  }

  return (
    <Pagina titulo={tienda.rol === 'ADMIN' ? 'Actualizar' : 'Enviar'} alVolver={alVolver}>
      <Tarjeta className="flex flex-col gap-2">
        <p className="text-[15px]">{faltan === 0 ? 'Todo lo de este celular ya está en la nube.' : faltan === null ? '…' : <>Faltan por enviar <b>{faltan}</b> datos.</>}</p>
        <p className="text-[13px] text-suave">{ultima ? `Última vez: ${hora(ultima)}` : 'Todavía no se ha sincronizado.'}</p>
      </Tarjeta>
      {paso && <Mensaje tipo="info">{paso}</Mensaje>}
      {resultado && <Mensaje tipo={resultado.tipo}>{resultado.texto}</Mensaje>}
      <Boton variante="principal" ancho disabled={!!paso} onClick={ir}>{paso ? 'Trabajando…' : tienda.rol === 'ADMIN' ? 'Actualizar ahora' : 'Enviar ahora'}</Boton>
      <p className="text-[13px] text-suave">
        {tienda.rol === 'ADMIN' ? 'Trae las ventas de las tenderas y envía sus cambios de productos y usuarios.'
          : 'Envía sus ventas y trae los productos y precios nuevos. Al cerrar el turno se envía solo si hay internet.'}
      </p>
    </Pagina>
  );
}

function VentasHoy({ alVolver }: { alVolver: () => void }) {
  const { db, usuario, tienda, recargarCatalogo, avisar } = useApp();
  const [fecha, setFecha] = useState(dia(ahora()));
  const [lista, setLista] = useState<VentaDelDia[]>([]);
  const [abierta, setAbierta] = useState<string | null>(null);
  const [lineas, setLineas] = useState<{ nombre: string; cantidad: number; total: number }[]>([]);
  const leer = () => ventasDelDia(db, fecha).then(setLista);
  useEffect(() => { void leer(); }, [fecha]); // eslint-disable-line react-hooks/exhaustive-deps

  async function abrir(id: string) {
    setAbierta(abierta === id ? null : id);
    setLineas(await lineasDeVenta(db, id));
  }

  async function anular(v: VentaDelDia) {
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

  const total = lista.filter((v) => !v.anulada).reduce((s, v) => s + v.total, 0);
  return (
    <Pagina titulo="Ventas" alVolver={alVolver}>
      <div className="flex items-center gap-2">
        <input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} aria-label="Día"
          className="h-12 flex-1 rounded-m border border-borde bg-white px-3 text-[16px]" />
        <span className="font-titulo text-[18px] font-bold">{pesos(total)}</span>
      </div>
      <ul className="flex flex-col gap-2">
        {lista.length === 0 && <li className="py-8 text-center text-[14px] text-suave">No hay ventas ese día.</li>}
        {lista.map((v) => (
          <li key={v.id} className="rounded-m bg-white shadow-[0_1px_4px_rgba(0,0,0,.06)]">
            <button onClick={() => abrir(v.id)} className="flex min-h-14 w-full items-center gap-3 px-3 text-left">
              <span className="flex-1">
                <span className="block font-semibold">{v.numero} · {new Date(v.fecha).toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit', timeZone: 'America/Bogota' })}</span>
                <span className="text-[13px] text-suave">{v.usuario}{v.anulada && <b className="ml-2 text-error">Anulada</b>}</span>
              </span>
              <span className={`font-semibold ${v.anulada ? 'text-suave line-through' : ''}`}>{pesos(v.total)}</span>
            </button>
            {abierta === v.id && (
              <div className="border-t border-linea px-3 pb-3 text-[14px]">
                {lineas.map((l, i) => (
                  <p key={i} className="flex justify-between py-1"><span>{l.nombre} x{String(l.cantidad).replace('.', ',')}</span><span>{pesos(l.total)}</span></p>
                ))}
                {usuario.rol === 'ADMIN' && tienda.rol === 'ADMIN' && !v.anulada && <Boton variante="peligro" onClick={() => anular(v)}>Anular venta</Boton>}
              </div>
            )}
          </li>
        ))}
      </ul>
    </Pagina>
  );
}

function Reportes({ alVolver }: { alVolver: () => void }) {
  const { db, usuario, tienda } = useApp();
  const hoy = dia(ahora());
  const [rango, setRango] = useState<7 | 30>(7);
  const [datos, setDatos] = useState<{
    dias: { dia: string; total: number; cantidad: number }[]; medios: { medio: string; total: number }[];
    top: { nombre: string; cantidad: number; total: number }[]; gan: { ventas: number; costo: number; ganancia: number } | null;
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

function Usuarios({ alVolver }: { alVolver: () => void }) {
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
      <p className="text-[13px] text-suave">Los cambios llegan a los otros celulares cuando oprima «Actualizar».</p>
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

function Celulares({ alVolver }: { alVolver: () => void }) {
  const [lista, setLista] = useState<{ uid: string; rol: string; activo: boolean; nombre_celular: string }[]>([]);
  const [codigo, setCodigo] = useState<{ c: string; qr: string } | null>(null);
  const [error, setError] = useState('');
  const leer = () => nubeTienda.misCelulares().then(setLista).catch((e) => setError(textoError(e)));
  useEffect(() => { void leer(); }, []);

  async function generar() {
    setError('');
    try {
      const c = await nubeTienda.generarCodigo('CAJERO');
      setCodigo({ c, qr: await QRCode.toDataURL(c, { margin: 1, width: 240, color: { dark: '#1F2933', light: '#FFFFFF' } }) });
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
            <p className="text-[13px] text-suave">En el otro celular: InvenLote › «Me dieron un código». Sirve una vez y dura 15 minutos.</p>
          </>
        ) : <p className="text-[14px] text-suave">Genere un código y escríbalo o escanéelo en el celular de la tendera.</p>}
        <Boton variante="principal" ancho onClick={generar}>{codigo ? 'Generar otro código' : 'Generar código'}</Boton>
      </Tarjeta>
      {error && <Mensaje tipo="error">{error}</Mensaje>}
      <ul className="flex flex-col gap-2">
        {lista.map((c) => (
          <li key={c.uid} className="flex min-h-14 items-center gap-3 rounded-m bg-white px-4">
            <span className="flex-1"><span className={`block font-semibold ${c.activo ? '' : 'text-suave line-through'}`}>{c.nombre_celular || 'Celular'}</span>
              <span className="text-[13px] text-suave">{c.rol === 'ADMIN' ? 'Administradora' : 'Tendera'}</span></span>
            {c.activo && c.rol !== 'ADMIN' && <Boton variante="peligro" onClick={() => quitar(c.uid, c.nombre_celular)}>Desvincular</Boton>}
          </li>
        ))}
      </ul>
    </Pagina>
  );
}
