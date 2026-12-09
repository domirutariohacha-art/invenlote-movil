import { useEffect, useRef, useState } from 'react';
import { Boton, Campo, Hoja, Mensaje, Tarjeta, TituloSeccion } from '../componentes/ui';
import { IconoDR } from '../componentes/iconos';
import { fechaCorta } from '../componentes/formularios';
import { datosComprobante, datosCuenta, textoComprobante, textoCuenta, type DatosComprobante, type DatosCuenta } from '../nucleo/comprobante';
import { guardarNegocio, leerNegocio, REGIMENES, type Negocio } from '../nucleo/negocio';
import { crearXlsx, leerHoja } from '../nucleo/excel';
import { libroExportar } from '../nucleo/exportar';
import { analizarImportacion, aplicarImportacion, plantillaProductos, type Analisis } from '../nucleo/importar';
import { mesSiguiente, sumarDias } from '../nucleo/fechas';
import { pesos } from '../nucleo/pesos';
import { ahora, dia } from '../nucleo/tiempo';
import { imagenComprobante, imagenCuenta, verComprobante } from '../plataforma/recibo';
import { compartirArchivo, escogerArchivo, TIPO_XLSX } from '../plataforma/archivos';
import { compartirTexto } from '../plataforma/compartir';
import { achicarLogo } from '../plataforma/fotos';
import { textoError, useApp } from './contexto';
import { sincronizarAhora } from './sincronizarAhora';
import { Pagina } from './Mas';

// ---------------------------------------------------------------- Comprobante

/** El comprobante como imagen (el diseño del recibo de DomiRuta) para verlo y mandarlo por WhatsApp. */
export function HojaComprobante({ ventaId, alCerrar }: { ventaId: string; alCerrar: () => void }) {
  const { db, tienda } = useApp();
  const [datos, setDatos] = useState<DatosComprobante | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let vivo = true;
    let u: string | null = null;
    datosComprobante(db, ventaId, tienda.tienda).then(async (d) => {
      u = await verComprobante(d);
      if (vivo) { setDatos(d); setUrl(u); }
    }).catch((e) => setError(textoError(e)));
    return () => { vivo = false; if (u) URL.revokeObjectURL(u); };
  }, [db, ventaId, tienda.tienda]);

  async function mandar() {
    if (!datos) return;
    try {
      await compartirArchivo(`recibo-${datos.numero}.png`, await imagenComprobante(datos), 'image/png', `Recibo ${datos.numero}`);
    } catch (e) {
      if (!/cancel/i.test(textoError(e))) setError(textoError(e));
    }
  }

  return (
    <Hoja titulo={datos ? `Recibo ${datos.numero}` : 'Recibo'} alCerrar={alCerrar}>
      <div className="flex flex-col gap-3">
        <div className="max-h-[52vh] overflow-y-auto rounded-m border border-linea bg-white">
          {url ? <img src={url} alt={`Recibo de venta ${datos?.numero}`} className="block w-full" data-prueba="recibo" />
            : <p className="py-10 text-center text-[14px] text-suave">{error ? '' : 'Armando el recibo…'}</p>}
        </div>
        {error && <Mensaje tipo="error">{error}</Mensaje>}
        <Boton variante="principal" ancho disabled={!datos} onClick={mandar}>Mandar recibo (WhatsApp…)</Boton>
        <Boton variante="texto" ancho disabled={!datos} onClick={() => datos && compartirTexto(`Recibo ${datos.numero}`, textoComprobante(datos)).catch(() => {})}>
          Mandar como texto
        </Boton>
      </div>
    </Hoja>
  );
}

/** La cuenta del cliente como imagen, para mandársela por WhatsApp. */
export function HojaCuenta({ clienteId, alCerrar }: { clienteId: string; alCerrar: () => void }) {
  const { db, tienda } = useApp();
  const [datos, setDatos] = useState<DatosCuenta | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let vivo = true;
    let u: string | null = null;
    datosCuenta(db, clienteId, tienda.tienda).then(async (d) => {
      u = URL.createObjectURL(new Blob([await imagenCuenta(d) as BlobPart], { type: 'image/png' }));
      if (vivo) { setDatos(d); setUrl(u); }
    }).catch((e) => setError(textoError(e)));
    return () => { vivo = false; if (u) URL.revokeObjectURL(u); };
  }, [db, clienteId, tienda.tienda]);

  async function mandar() {
    if (!datos) return;
    try {
      await compartirArchivo(`cuenta-${datos.cliente.replace(/[^\p{L}\p{N}]+/gu, '-')}.png`, await imagenCuenta(datos), 'image/png', `Cuenta de ${datos.cliente}`);
    } catch (e) {
      if (!/cancel/i.test(textoError(e))) setError(textoError(e));
    }
  }

  return (
    <Hoja titulo={datos ? `Cuenta de ${datos.cliente}` : 'Cuenta'} alCerrar={alCerrar}>
      <div className="flex flex-col gap-3">
        <div className="max-h-[52vh] overflow-y-auto rounded-m border border-linea bg-white">
          {url ? <img src={url} alt={`Estado de cuenta de ${datos?.cliente}`} className="block w-full" data-prueba="cuenta" />
            : <p className="py-10 text-center text-[14px] text-suave">{error ? '' : 'Armando la cuenta…'}</p>}
        </div>
        {error && <Mensaje tipo="error">{error}</Mensaje>}
        <Boton variante="principal" ancho disabled={!datos} onClick={mandar}>Mandar cuenta (WhatsApp…)</Boton>
        <Boton variante="texto" ancho disabled={!datos} onClick={() => datos && compartirTexto(`Cuenta de ${datos.cliente}`, textoCuenta(datos)).catch(() => {})}>
          Mandar como texto
        </Boton>
      </div>
    </Hoja>
  );
}

// ---------------------------------------------------------------- Mi negocio

/** Configuración › Mi negocio: datos y logo que salen en el recibo. */
export function MiNegocio() {
  const { db, usuario, tienda, avisar } = useApp();
  const [n, setN] = useState<Negocio | null>(null);
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);
  const archivo = useRef<HTMLInputElement>(null);
  useEffect(() => { leerNegocio(db, tienda.tienda).then(setN); }, [db, tienda.tienda]);
  if (!n) return <Pagina titulo="Mi negocio"><p /></Pagina>;
  const cambiar = (k: keyof Negocio) => (e: { target: { value: string } }) => setN({ ...n, [k]: e.target.value });

  async function logo(f: File | undefined) {
    if (!f) return;
    try { setN({ ...n!, logo: await achicarLogo(f) }); } catch (e) { setError(textoError(e)); }
  }
  async function guardar() {
    setError('');
    setGuardando(true);
    try {
      await guardarNegocio(db, usuario, n!);
      avisar('Datos del negocio guardados. Saldrán en los recibos.');
    } catch (e) { setError(textoError(e)); } finally { setGuardando(false); }
  }

  return (
    <Pagina titulo="Mi negocio">
      <Tarjeta className="flex flex-col items-center gap-2">
        <TituloSeccion>Logo</TituloSeccion>
        <div className="grid h-28 w-full place-items-center rounded-m border border-dashed border-borde bg-fondo">
          {n.logo ? <img src={n.logo} alt="Logo del negocio" className="max-h-24 max-w-[80%] object-contain" />
            : <span className="flex flex-col items-center gap-1 text-[13px] text-suave"><IconoDR nombre="foto" tam={28} />Sin logo</span>}
        </div>
        <div className="flex gap-2">
          <Boton variante="secundario" onClick={() => archivo.current?.click()}>{n.logo ? 'Cambiar logo' : 'Poner logo'}</Boton>
          {n.logo && <Boton variante="peligro" onClick={() => setN({ ...n, logo: null })}>Quitar</Boton>}
        </div>
        <input ref={archivo} type="file" accept="image/*" hidden onChange={(e) => { void logo(e.target.files?.[0]); e.target.value = ''; }} />
      </Tarjeta>
      <Tarjeta className="flex flex-col gap-3">
        <TituloSeccion>Datos del recibo</TituloSeccion>
        <Campo etiqueta="Nombre del negocio" value={n.nombre} onChange={cambiar('nombre')} />
        <Campo etiqueta="NIT o cédula (opcional)" value={n.nit} onChange={cambiar('nit')} inputMode="numeric" />
        <Campo etiqueta="Dirección (opcional)" value={n.direccion} onChange={cambiar('direccion')} />
        <Campo etiqueta="Teléfono (opcional)" value={n.telefono} onChange={cambiar('telefono')} inputMode="tel" />
        <Campo etiqueta="Ciudad (opcional)" value={n.ciudad} onChange={cambiar('ciudad')} />
        <label className="block">
          <span className="mb-1 block text-[13px] font-semibold text-suave">Régimen</span>
          <select value={n.regimen} onChange={cambiar('regimen')} aria-label="Régimen" className="h-12 w-full rounded-m border border-borde bg-white px-3 text-[16px]">
            {REGIMENES.map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
        </label>
        <Campo etiqueta="Mensaje de agradecimiento" value={n.gracias} onChange={cambiar('gracias')} />
        <Campo etiqueta="Nota al final (opcional)" value={n.pie} onChange={cambiar('pie')} placeholder="Ej.: no se aceptan devoluciones de perecederos" />
      </Tarjeta>
      {error && <Mensaje tipo="error">{error}</Mensaje>}
      <Boton variante="principal" ancho disabled={guardando} onClick={guardar}>{guardando ? 'Guardando…' : 'Guardar'}</Boton>
      <p className="text-[12.5px] text-suave">El celular de la tendera recibe estos datos al Sincronizar.</p>
    </Pagina>
  );
}

// ---------------------------------------------------------------- Exportar

type Rango = 'hoy' | 'semana' | 'mes' | 'anterior';
const RANGOS: { id: Rango; texto: string }[] = [
  { id: 'hoy', texto: 'Hoy' }, { id: 'semana', texto: '7 días' }, { id: 'mes', texto: 'Este mes' }, { id: 'anterior', texto: 'Mes pasado' },
];
function fechasDe(r: Rango): [string, string] {
  const h = dia(ahora());
  const mes = h.slice(0, 7);
  if (r === 'hoy') return [h, h];
  if (r === 'semana') return [sumarDias(h, -6), h];
  if (r === 'mes') return [`${mes}-01`, h];
  return [`${mesSiguiente(mes, -1)}-01`, sumarDias(`${mes}-01`, -1)];
}

/** Caja › Exportar a Excel: la copia de ventas, gastos, inventario y fiado. */
export function ExportarExcel() {
  const { db, usuario, tienda } = useApp();
  const [rango, setRango] = useState<Rango>('mes');
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [desde, hasta] = fechasDe(rango);

  async function exportar() {
    setError('');
    setOcupado(true);
    try {
      const hojas = await libroExportar(db, usuario, desde, hasta);
      const nombre = `${tienda.tienda.replace(/[^\p{L}\p{N}]+/gu, '-')}_${desde}_a_${hasta}.xlsx`;
      await compartirArchivo(nombre, crearXlsx(hojas), TIPO_XLSX, 'Excel de la tienda');
    } catch (e) {
      if (!/cancel/i.test(textoError(e))) setError(textoError(e));
    } finally { setOcupado(false); }
  }

  return (
    <Pagina titulo="Exportar a Excel">
      <Tarjeta className="flex flex-col gap-3">
        <TituloSeccion>¿De cuándo?</TituloSeccion>
        <div className="grid grid-cols-4 gap-1.5" role="radiogroup" aria-label="Periodo">
          {RANGOS.map((r) => (
            <button key={r.id} role="radio" aria-checked={rango === r.id} onClick={() => setRango(r.id)}
              className={`min-h-11 rounded-m border-2 text-[13px] font-semibold ${rango === r.id ? 'border-azul text-azul' : 'border-linea text-suave'}`}>{r.texto}</button>
          ))}
        </div>
        <p className="text-[14px] text-suave">{desde === hasta ? fechaCorta(desde) : `Del ${fechaCorta(desde)} al ${fechaCorta(hasta)}`}</p>
      </Tarjeta>
      <Tarjeta>
        <TituloSeccion>El archivo trae</TituloSeccion>
        <ul className="flex flex-col gap-1 text-[14px]">
          <li><b>Ventas</b> · cada venta con quién la hizo y cómo pagaron</li>
          <li><b>Detalle de ventas</b> · producto por producto, con la ganancia</li>
          <li><b>Gastos</b> · del periodo, con lo que se debe</li>
          <li><b>Inventario</b> · lo que hay hoy y cuánto vale</li>
          <li><b>Fiado</b> · quién debe y cuánto</li>
        </ul>
      </Tarjeta>
      {error && <Mensaje tipo="error">{error}</Mensaje>}
      <Boton variante="principal" ancho disabled={ocupado} onClick={exportar}>
        <IconoDR nombre="subir" tam={20} />{ocupado ? 'Armando…' : 'Sacar el Excel'}
      </Boton>
      <p className="text-[12.5px] text-suave">Se puede guardar en Drive o mandar por WhatsApp o correo.</p>
    </Pagina>
  );
}

// ---------------------------------------------------------------- Importar

/** Inventario › Importar desde Excel: cargar muchos productos de una vez. */
export function ImportarProductos() {
  const { db, usuario, recargarCatalogo, avisar, irA } = useApp();
  const [analisis, setAnalisis] = useState<Analisis | null>(null);
  const [archivo, setArchivo] = useState('');
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [comoConteo, setComoConteo] = useState(false);

  async function plantilla() {
    try {
      await compartirArchivo('plantilla-productos.xlsx', crearXlsx([{ nombre: 'Productos', filas: plantillaProductos() }]), TIPO_XLSX, 'Plantilla de productos');
    } catch (e) { if (!/cancel/i.test(textoError(e))) setError(textoError(e)); }
  }
  async function escoger() {
    setError('');
    const f = await escogerArchivo('.xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv');
    if (!f) return;
    setOcupado(true);
    try {
      setArchivo(f.nombre);
      setAnalisis(await analizarImportacion(db, usuario, await leerHoja(f.bytes)));
    } catch (e) { setError(textoError(e)); setAnalisis(null); } finally { setOcupado(false); }
  }
  async function aplicar() {
    if (!analisis) return;
    setOcupado(true);
    try {
      if (comoConteo) {
        // el conteo se compara con lo último: primero se trae lo que vendió el otro celular
        try { await sincronizarAhora(db); } catch {
          if (!window.confirm('No se pudo actualizar con la nube. El conteo se comparará con el inventario de este celular, que puede estar atrasado. ¿Seguir?')) return;
        }
      }
      const r = await aplicarImportacion(db, usuario, analisis, { comoConteo });
      await recargarCatalogo();
      avisar(`Listo: ${r.creados} producto(s) nuevo(s) y ${r.actualizados} actualizado(s)${r.ajustados ? `; ${r.ajustados} con la cantidad ajustada` : ''}.`);
      irA('productos');
    } catch (e) { setError(textoError(e)); } finally { setOcupado(false); }
  }

  const listos = analisis ? analisis.nuevos.length + analisis.actualizar.length : 0;
  return (
    <Pagina titulo="Importar productos">
      {!analisis ? (
        <>
          <Tarjeta className="flex flex-col gap-2">
            <TituloSeccion>Cómo se hace</TituloSeccion>
            <ol className="flex list-decimal flex-col gap-1 pl-5 text-[14px]">
              <li>Descargue la plantilla y llénela en Excel (o use su propia lista).</li>
              <li>También sirve el <b>Excel que saca esta app</b> en «Exportar a Excel»: se lee la hoja «Inventario». Cambie ahí los precios y vuelva a cargarlo.</li>
              <li>Para <b>actualizar solo costos o precios</b>: un archivo con dos columnas, <b>Código</b> y <b>Costo</b> (o <b>Precio</b>). No cambia nombres ni cantidades.</li>
              <li>Sirve tal cual el <b>productos.csv que saca DomiRuta</b>. Columnas: nombre, codigo, unidad (und, lb o kg), precio_venta, precio_compra, stock, minimo y categoria. Solo el nombre y el precio son obligatorios.</li>
              <li>Escoja el archivo: primero se revisa y usted confirma.</li>
            </ol>
            <Boton variante="texto" onClick={plantilla}>Descargar plantilla</Boton>
          </Tarjeta>
          {error && <Mensaje tipo="error">{error}</Mensaje>}
          <Boton variante="principal" ancho disabled={ocupado} onClick={escoger}>{ocupado ? 'Revisando…' : 'Escoger archivo (.xlsx o .csv)'}</Boton>
        </>
      ) : (
        <>
          <p className="text-[13px] text-suave">Archivo: {archivo}</p>
          <Tarjeta>
            <dl className="grid grid-cols-2 gap-y-1.5 text-[15px]">
              <dt>Productos nuevos</dt><dd className="text-right font-semibold" data-prueba="nuevos">{analisis.nuevos.length}</dd>
              <dt>Ya existen (se actualizan)</dt><dd className="text-right font-semibold">{analisis.actualizar.length}</dd>
              <dt className={analisis.errores.length ? 'text-error' : ''}>Filas con problemas</dt>
              <dd className={`text-right font-semibold ${analisis.errores.length ? 'text-error' : ''}`}>{analisis.errores.length}</dd>
            </dl>
            {analisis.actualizar.length > 0 && (
              <p className="mt-2 text-[13px] text-suave">A los que ya existen se les cambia el nombre, el precio, la categoría, el costo y el mínimo.
                {!comoConteo && <b className="text-texto"> La cantidad que hay no se toca.</b>}</p>
            )}
          </Tarjeta>
          {analisis.cantidadDistinta > 0 && (
            <Tarjeta className="flex flex-col gap-2">
              <p className="text-[14px]" data-prueba="cantidad-distinta">En <b>{analisis.cantidadDistinta}</b> producto{analisis.cantidadDistinta === 1 ? '' : 's'} que ya existe{analisis.cantidadDistinta === 1 ? '' : 'n'}, la cantidad del archivo es distinta a la de la app.</p>
              <ul className="flex max-h-32 flex-col gap-0.5 overflow-y-auto text-[13px]">
                {analisis.actualizar.filter((p) => p.contado !== null && Math.round((p.contado - (p.hayHoy ?? 0)) * 1000) !== 0).slice(0, 8).map((p) => (
                  <li key={p.fila} className="flex justify-between gap-2"><span className="truncate">{p.nombre}</span>
                    <span className="shrink-0 text-suave">app {String(p.hayHoy ?? 0).replace('.', ',')} → archivo <b className="text-texto">{String(p.contado).replace('.', ',')}</b></span></li>
                ))}
              </ul>
              <label className="flex min-h-11 items-start gap-2">
                <input type="checkbox" checked={comoConteo} onChange={(e) => setComoConteo(e.target.checked)} className="mt-0.5 h-5 w-5 accent-azul" />
                <span>Usar la cantidad del archivo como conteo
                  <span className="block text-[13px] text-suave">Solo si la contó hoy en la tienda. Queda como un ajuste de inventario, igual que al contar a mano.</span></span>
              </label>
            </Tarjeta>
          )}
          {analisis.errores.length > 0 && (
            <Tarjeta>
              <TituloSeccion>Estas filas no se cargan</TituloSeccion>
              <ul className="flex max-h-48 flex-col gap-1 overflow-y-auto text-[14px]">
                {analisis.errores.map((e) => <li key={e.fila}><b>Fila {e.fila}:</b> <span className="text-error">{e.mensaje}</span></li>)}
              </ul>
            </Tarjeta>
          )}
          {analisis.nuevos.length > 0 && (
            <Tarjeta>
              <TituloSeccion>Primeros nuevos</TituloSeccion>
              <ul className="flex flex-col gap-1 text-[14px]">
                {analisis.nuevos.slice(0, 5).map((p) => (
                  <li key={p.fila} className="flex justify-between gap-2"><span className="truncate">{p.nombre}{p.cantidad ? <span className="text-suave"> · {String(p.cantidad).replace('.', ',')}</span> : null}</span><span>{pesos(p.precioVenta)}</span></li>
                ))}
                {analisis.nuevos.length > 5 && <li className="text-suave">y {analisis.nuevos.length - 5} más…</li>}
              </ul>
            </Tarjeta>
          )}
          {error && <Mensaje tipo="error">{error}</Mensaje>}
          <Boton variante="principal" ancho disabled={ocupado || listos === 0} onClick={aplicar}>
            {ocupado ? 'Guardando…' : listos ? `Cargar ${listos} producto(s)` : 'No hay nada para cargar'}
          </Boton>
          <Boton variante="texto" ancho onClick={() => { setAnalisis(null); setError(''); }}>Escoger otro archivo</Boton>
        </>
      )}
    </Pagina>
  );
}

