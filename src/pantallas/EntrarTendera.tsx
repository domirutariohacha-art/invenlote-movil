// «Soy tendera (mi propio celular)»: entra con su Google. Si ya la habían vinculado con esa cuenta (en este u otro
// celular), baja todo de una vez. Si es la primera vez, escribe el código de 8 números que le da la administradora,
// y desde ahí su acceso queda en su cuenta de Google: si cambia de celular, solo vuelve a entrar con Google.
// El teléfono de la tienda (el que usan varias) sigue con «Me dieron un código» y el PIN de cada una.
import { useEffect, useState } from 'react';
import { Barra, Boton, Campo, Mensaje, Tarjeta } from '../componentes/ui';
import { BotonGoogle } from '../componentes/BotonGoogle';
import { IcoEscaner } from '../componentes/iconos';
import type { Db } from '../nucleo/db';
import { unirCelular } from '../nucleo/sesion';
import { GoogleCancelado, entrarConGoogle, hayGoogle, tomarVueltaGoogle } from '../plataforma/google';
import { marcarConCuenta } from '../nucleo/equipo';
import { escanear, hayEscaner } from '../plataforma/escaner';
import { nube, nubeTienda, mensajeNube } from '../plataforma/nube';
import { sincronizarAhora } from './sincronizarAhora';

/** `correoInicial`: ya entró con su cuenta en «Entrar»: va directo al código. */
export default function EntrarTendera({ db, alVolver, alTerminar, correoInicial }: { db: Db; alVolver: () => void; alTerminar: () => void; correoInicial?: string }) {
  const [correo, setCorreo] = useState<string | null>(correoInicial ?? null);
  const [codigo, setCodigo] = useState('');
  const [paso, setPaso] = useState('');
  const [error, setError] = useState('');

  async function quedarAdentro(t: { tienda_id: string; tienda: string; rol: 'ADMIN' | 'CAJERO' | 'FAMILIA' }) {
    if (t.rol === 'FAMILIA') throw new Error('Ese código es de familia. Use «Soy de la familia de la dueña».');
    await unirCelular(db, { tiendaId: t.tienda_id, tienda: t.tienda, rol: t.rol });
    await marcarConCuenta(db);
    await sincronizarAhora(db, setPaso);
    alTerminar();
  }

  async function conGoogle(volvio = false) {
    setError('');
    try {
      setPaso('Entrando…');
      // si quedó una sesión anónima (de un código viejo), se cierra: el acceso queda a nombre de su Google
      const { data } = await nube().auth.getSession();
      if (!volvio && data.session?.user.is_anonymous) await nube().auth.signOut();
      setCorreo(await entrarConGoogle(nube(), 'tendera', volvio));
      const t = await nubeTienda.tiendaDeMiCuenta();
      if (t) return await quedarAdentro(t); // ya la habían vinculado con esta cuenta: entra de una vez
    } catch (e) {
      if (!(e instanceof GoogleCancelado)) setError(mensajeNube(e));
    } finally { setPaso(''); }
  }

  // en el computador: volvió de Google, se sigue donde iba
  useEffect(() => { if (tomarVueltaGoogle('tendera')) void conGoogle(true); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function vincular(texto: string) {
    setError('');
    const c = texto.replace(/\D/g, '');
    if (!/^\d{8}$/.test(c)) return setError('El código tiene 8 números');
    try {
      setPaso('Vinculando…');
      const t = await nubeTienda.vincular(c, `Celular de ${correo ?? 'tendera'}`);
      await quedarAdentro(t);
    } catch (e) { setError(mensajeNube(e)); } finally { setPaso(''); }
  }

  return (
    <div className="min-h-full bg-fondo">
      <Barra titulo="Soy tendera" alVolver={alVolver} />
      <div className="flex flex-col gap-4 p-4 pb-seguro">
        {correo === null ? (
          <Tarjeta className="flex flex-col gap-3">
            <p className="text-[15px]">Si trabaja con <b>su propio celular</b>, entre con su cuenta de Google. Si cambia de celular, vuelve a entrar con Google y le baja todo.</p>
            <p className="text-[13px] text-suave">Si el celular es de la tienda (lo usan varias), vuelva y use «Me dieron un código».</p>
            {hayGoogle()
              ? <BotonGoogle ocupado={!!paso} onClick={() => void conGoogle()}>Entrar con Google</BotonGoogle>
              : <Mensaje tipo="info">Entrar con Google funciona en el celular (la app de InvenLote).</Mensaje>}
          </Tarjeta>
        ) : (
          <Tarjeta className="flex flex-col gap-3">
            <p className="text-[13px] text-suave">Entró como {correo}</p>
            <p className="text-[15px]">Es la primera vez: escriba el <b>código de 8 números</b> que le da la administradora (Configuración › Celulares). Después ya no lo vuelve a necesitar.</p>
            <Campo etiqueta="Código" value={codigo} onChange={(e) => setCodigo(e.target.value.replace(/\D/g, '').slice(0, 8))}
              inputMode="numeric" className="text-center font-titulo text-[24px] tracking-[.2em]" placeholder="00000000" />
            {hayEscaner() && (
              <Boton variante="texto" onClick={async () => { try { const t = await escanear(true); if (t) await vincular(t); } catch (e) { setError(mensajeNube(e)); } }}>
                <IcoEscaner /> Escanear el QR</Boton>
            )}
            <Boton variante="principal" ancho disabled={!!paso || codigo.length !== 8} onClick={() => void vincular(codigo)}>Vincular</Boton>
          </Tarjeta>
        )}
        {paso && <Mensaje tipo="info">{paso}</Mensaje>}
        {error && <Mensaje tipo="error">{error}</Mensaje>}
      </div>
    </div>
  );
}
