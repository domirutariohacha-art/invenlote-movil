// Configuración › Empezar de cero: la dueña pide al proveedor que borre lo de la práctica (antes del inventario real).
import { useEffect, useState } from 'react';
import { Boton, Campo, Mensaje, Tarjeta, TituloSeccion } from '../componentes/ui';
import { crearXlsx } from '../nucleo/excel';
import { libroExportar } from '../nucleo/exportar';
import { revisarPin } from '../nucleo/pin';
import { mismoNombre, type EstadoReinicio } from '../nucleo/reinicio';
import { pendientes } from '../nucleo/sincronizar';
import { dia, ahora } from '../nucleo/tiempo';
import { compartirArchivo, TIPO_XLSX } from '../plataforma/archivos';
import { cancelarReinicio, estadoReinicio, pedirReinicio } from '../plataforma/reinicio';
import { textoError, useApp } from './contexto';
import { Pagina } from './Mas';

const fecha = (iso: string) => new Date(iso).toLocaleDateString('es-CO', { day: 'numeric', month: 'long', year: 'numeric' });

export default function EmpezarDeCero() {
  const { db, usuario, tienda, avisar } = useApp();
  const [estado, setEstado] = useState<EstadoReinicio | null | undefined>(undefined);
  const [sinEnviar, setSinEnviar] = useState(0);
  const [respaldo, setRespaldo] = useState(false);
  const [nombre, setNombre] = useState('');
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);

  async function leer() {
    try { setEstado(await estadoReinicio()); } catch (e) { setEstado(null); setError(textoError(e)); }
    setSinEnviar(await pendientes(db));
  }
  useEffect(() => { void leer(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function sacarRespaldo() {
    setError(''); setOcupado(true);
    try {
      const hoy = dia(ahora());
      await compartirArchivo(`${tienda.tienda.replace(/[^\p{L}\p{N}]+/gu, '-')}_respaldo_${hoy}.xlsx`,
        crearXlsx(await libroExportar(db, usuario, '2000-01-01', hoy)), TIPO_XLSX, 'Respaldo de la tienda');
      setRespaldo(true);
    } catch (e) { if (!/cancel/i.test(textoError(e))) setError(textoError(e)); } finally { setOcupado(false); }
  }

  async function pedir() {
    setError('');
    if (!mismoNombre(nombre, tienda.tienda)) return setError(`Escriba el nombre de la tienda tal cual: ${tienda.tienda}`);
    if (!(await revisarPin(pin, usuario.pinHash))) return setError('El PIN no es el suyo');
    setOcupado(true);
    try {
      await pedirReinicio(usuario.nombre);
      setNombre(''); setPin('');
      avisar('Listo. El proveedor lo hará y le avisa.');
      await leer();
    } catch (e) { setError(textoError(e)); } finally { setOcupado(false); }
  }

  async function cancelar() {
    setError(''); setOcupado(true);
    try { await cancelarReinicio(); avisar('Se canceló. No se borra nada.'); await leer(); }
    catch (e) { setError(textoError(e)); } finally { setOcupado(false); }
  }

  const s = estado?.solicitud;
  const pedido = s?.estado === 'PEDIDO';

  return (
    <Pagina titulo="Empezar de cero">
      <Tarjeta className="flex flex-col gap-3">
        <TituloSeccion>Antes del inventario real</TituloSeccion>
        <p className="text-[15px]">Si la tienda estuvo practicando y los números no cuadran, puede pedir que se borre lo de la práctica. Los productos se quedan, con existencias en 0, y después cuentan la mercancía con el Modo conteo.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <p className="mb-1 text-[14px] font-semibold text-error">Se borra</p>
            <ul className="list-disc pl-5 text-[14px] leading-relaxed">
              <li>Ventas y devoluciones</li><li>Turnos de caja</li><li>Compras</li><li>Gastos y pagos</li>
              <li>Fiados, abonos y clientes</li><li>Vencimientos</li><li>Pedidos de la página y de la familia</li>
              <li>Todo lo que entró y salió del inventario</li>
            </ul>
          </div>
          <div>
            <p className="mb-1 text-[14px] font-semibold text-exito">Se queda</p>
            <ul className="list-disc pl-5 text-[14px] leading-relaxed">
              <li>Productos: nombre, precio, código, foto y costo</li><li>Categorías</li><li>Proveedores de mercancía</li>
              <li>Usuarios y PIN</li><li>Celulares vinculados</li><li>Mi negocio y la página web</li><li>Gastos fijos y presupuesto</li>
            </ul>
          </div>
        </div>
        <p className="text-[13px] text-suave">Lo hace el proveedor de InvenLote cuando usted lo pide. Antes de borrar, la nube guarda una copia. Los otros celulares se ponen al día solos al sincronizar.</p>
      </Tarjeta>

      {estado === undefined && <p className="text-suave">Cargando…</p>}
      {s && s.estado === 'HECHO' && !pedido && <Mensaje tipo="bien">La tienda empezó de cero el {fecha(s.resuelto ?? s.pedido)}.</Mensaje>}
      {s && s.estado === 'RECHAZADO' && <Mensaje tipo="aviso">El proveedor no lo hizo{s.motivo ? `: ${s.motivo}` : '.'} Puede escribirle en Ayuda y soporte.</Mensaje>}

      {pedido ? (
        <Tarjeta className="flex flex-col gap-3">
          <TituloSeccion>Esperando al proveedor</TituloSeccion>
          <p className="text-[15px]">Lo pidió el {fecha(s!.pedido)}. Cuando el proveedor lo haga, la tienda queda en blanco en todos los celulares.</p>
          {error && <Mensaje tipo="error">{error}</Mensaje>}
          <Boton variante="secundario" ancho disabled={ocupado} onClick={() => void cancelar()}>Ya no, cancelar</Boton>
        </Tarjeta>
      ) : estado !== undefined && (
        <Tarjeta className="flex flex-col gap-3">
          <TituloSeccion>Pedirlo</TituloSeccion>
          {sinEnviar > 0 && <Mensaje tipo="aviso">Este celular tiene {sinEnviar} cosas sin enviar. Sincronice primero, para que el respaldo quede completo.</Mensaje>}
          <div className="flex flex-col gap-2">
            <p className="text-[14px]"><b>1.</b> Guarde un respaldo en Excel (ventas, inventario, gastos y fiados de todo el tiempo).</p>
            <Boton variante="secundario" ancho disabled={ocupado} onClick={() => void sacarRespaldo()}>{respaldo ? 'Respaldo guardado' : 'Guardar respaldo en Excel'}</Boton>
          </div>
          <p className="text-[14px]"><b>2.</b> Para confirmar, escriba el nombre de la tienda y su PIN.</p>
          <Campo etiqueta={`Nombre de la tienda (${tienda.tienda})`} value={nombre} onChange={(e) => { setError(''); setNombre(e.target.value); }} autoComplete="off" />
          <Campo etiqueta="Su PIN" value={pin} onChange={(e) => { setError(''); setPin(e.target.value.replace(/\D/g, '').slice(0, 8)); }}
            type="password" inputMode="numeric" autoComplete="off" />
          {error && <Mensaje tipo="error">{error}</Mensaje>}
          <button onClick={() => void pedir()} disabled={ocupado || !nombre.trim() || pin.length < 4}
            className="min-h-12 w-full rounded-m bg-error px-4 font-titulo text-[16px] font-semibold text-white disabled:opacity-40">
            {ocupado ? 'Enviando…' : 'Pedir empezar de cero'}</button>
          {!respaldo && <p className="text-[12.5px] text-suave">Puede pedirlo sin el Excel, pero se recomienda guardarlo.</p>}
        </Tarjeta>
      )}
    </Pagina>
  );
}
