import { useState, type FormEvent } from 'react';
import { Barra, Boton, Campo, Mensaje, Tarjeta } from '../componentes/ui';
import { IcoEscaner } from '../componentes/iconos';
import { nube, nubeTienda, mensajeNube } from '../plataforma/nube';
import { escanear, hayEscaner } from '../plataforma/escaner';
import { unirCelular } from '../nucleo/sesion';
import type { Db } from '../nucleo/db';
import { sincronizarAhora } from './sincronizarAhora';
import { unirCelularFamilia } from '../nucleo/modoFamilia';
import { bajarProductosFamilia } from '../plataforma/modoFamilia';

/** Celular de una tendera: escribe o escanea el código que le dio la administradora. */
export default function Vincular({ db, alVolver, alTerminar }: { db: Db; alVolver: () => void; alTerminar: () => void }) {
  const [codigo, setCodigo] = useState('');
  const [celular, setCelular] = useState('');
  const [error, setError] = useState('');
  const [paso, setPaso] = useState('');

  async function leerQr() {
    try {
      const c = await escanear(true);
      if (c) setCodigo(c.replace(/\D/g, '').slice(0, 8));
    } catch (e) {
      setError(mensajeNube(e));
    }
  }

  async function vincular(e: FormEvent) {
    e.preventDefault();
    setError('');
    try {
      if (!/^\d{8}$/.test(codigo)) throw new Error('El código tiene 8 números');
      setPaso('Vinculando…');
      const { data } = await nube().auth.getSession();
      if (!data.session) {
        const r = await nube().auth.signInAnonymously();
        if (r.error) throw r.error;
      }
      const t = await nubeTienda.vincular(codigo, celular.trim() || 'Celular');
      if (t.rol === 'FAMILIA') {
        // celular de familia: queda atado a esa persona y solo baja los productos (sin costos)
        await unirCelularFamilia(db, { tiendaId: t.tienda_id, tienda: t.tienda, clienteId: t.cliente_id ?? '', nombre: t.cliente ?? '' });
        setPaso('Bajando los productos de la tienda…');
        await bajarProductosFamilia(db).catch(() => 0);
        alTerminar();
        return;
      }
      await unirCelular(db, { tiendaId: t.tienda_id, tienda: t.tienda, rol: t.rol });
      await sincronizarAhora(db, setPaso);
      alTerminar();
    } catch (e) {
      setError(mensajeNube(e));
    } finally {
      setPaso('');
    }
  }

  return (
    <div className="min-h-full bg-fondo">
      <Barra titulo="Vincular este celular" alVolver={alVolver} />
      <form onSubmit={vincular} className="flex flex-col gap-4 p-4 pb-seguro">
        <p className="text-[14px] text-suave">
          Pídale a la administradora un código en <b>Más › Celulares</b>. Sirve una sola vez y dura 15 minutos.
        </p>
        <Tarjeta className="flex flex-col gap-3">
          <Campo etiqueta="Código" value={codigo} onChange={(e) => setCodigo(e.target.value.replace(/\D/g, '').slice(0, 8))}
            inputMode="numeric" className="text-center font-titulo text-[24px] tracking-[.2em]" placeholder="00000000" />
          {hayEscaner() && <Boton variante="texto" onClick={leerQr}><IcoEscaner /> Escanear el QR</Boton>}
          <Campo etiqueta="Nombre de este celular" value={celular} onChange={(e) => setCelular(e.target.value)}
            placeholder="Ej.: Celular de Ana" nota="Así lo verá la administradora en su lista de celulares." />
        </Tarjeta>
        {error && <Mensaje tipo="error">{error}</Mensaje>}
        {paso && <Mensaje tipo="info">{paso}</Mensaje>}
        <Boton variante="principal" ancho type="submit" disabled={!!paso}>Vincular</Boton>
      </form>
    </div>
  );
}
