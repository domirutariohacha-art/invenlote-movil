// «Soy de la familia»: entra con su Google. Si ya lo aceptaron (en este u otro celular), queda adentro de una vez.
// Si es la primera vez, escanea el QR que la dueña pegó en la tienda y espera a que ella lo acepte.
import { useEffect, useState } from 'react';
import { Barra, Boton, Campo, Mensaje, Tarjeta } from '../componentes/ui';
import { BotonGoogle } from '../componentes/BotonGoogle';
import { IcoEscaner } from '../componentes/iconos';
import type { Db } from '../nucleo/db';
import { GoogleCancelado, hayGoogle, tomarVueltaGoogle } from '../plataforma/google';
import { escanear, hayEscaner } from '../plataforma/escaner';
import { mensajeNube } from '../plataforma/nube';
import { codigoDeQr, entrarFamiliaConGoogle, entrarSiYaEsFamilia, familiaMiSolicitud, familiaSolicitar } from '../plataforma/modoFamilia';

type Paso = 'google' | 'qr' | 'esperando';

/** `correoInicial`: ya entró con su cuenta en «Entrar»: va directo al QR (o a esperar, si ya pidió). */
export default function EntrarFamilia({ db, alVolver, alTerminar, correoInicial }: { db: Db; alVolver: () => void; alTerminar: () => void; correoInicial?: string }) {
  const [paso, setPaso] = useState<Paso>(correoInicial ? 'qr' : 'google');
  const [correo, setCorreo] = useState(correoInicial ?? '');
  const [codigo, setCodigo] = useState('');
  const [tienda, setTienda] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');

  async function conGoogle(volvio = false) {
    setError('');
    setOcupado(true);
    try {
      const r = await entrarFamiliaConGoogle(db, volvio);
      setCorreo(r.correo);
      if (r.adentro) return alTerminar();
      // ¿ya había pedido entrar y está esperando?
      const s = await familiaMiSolicitud().catch(() => null);
      if (s?.estado === 'PENDIENTE') { setTienda(s.tienda); setPaso('esperando'); } else setPaso('qr');
    } catch (e) {
      if (!(e instanceof GoogleCancelado)) setError(mensajeNube(e));
    } finally { setOcupado(false); }
  }

  // llegó desde «Entrar» ya con su cuenta: si ya había pedido entrar, se queda esperando
  useEffect(() => {
    if (!correoInicial) return;
    void familiaMiSolicitud().then((s) => { if (s?.estado === 'PENDIENTE') { setTienda(s.tienda); setPaso('esperando'); } }).catch(() => {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // en el computador: volvió de Google, se sigue donde iba
  useEffect(() => { if (tomarVueltaGoogle('familia')) void conGoogle(true); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function pedir(texto: string) {
    setError('');
    const c = codigoDeQr(texto);
    if (c.length < 6) return setError('Escanee el QR de la tienda o escriba el código que aparece debajo de él.');
    setOcupado(true);
    try {
      const r = await familiaSolicitar(c);
      setTienda(r.tienda);
      if (r.estado === 'ACEPTADA' && (await entrarSiYaEsFamilia(db))) return alTerminar();
      setPaso('esperando');
    } catch (e) { setError(mensajeNube(e)); } finally { setOcupado(false); }
  }
  async function conCamara() {
    try { const t = await escanear(true); if (t) await pedir(t); } catch (e) { setError(mensajeNube(e)); }
  }

  // esperando: se revisa solo cada 20 segundos si la dueña ya aceptó
  useEffect(() => {
    if (paso !== 'esperando') return;
    let vivo = true;
    const revisar = async () => {
      const s = await familiaMiSolicitud().catch(() => null);
      if (!vivo) return;
      if (s?.estado === 'ACEPTADA' && (await entrarSiYaEsFamilia(db))) alTerminar();
      else if (s?.estado === 'RECHAZADA') { setError('La dueña no aceptó la solicitud. Hable con ella.'); setPaso('qr'); }
    };
    const h = window.setInterval(() => void revisar(), 20_000);
    return () => { vivo = false; window.clearInterval(h); };
  }, [paso]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="min-h-full bg-fondo">
      <Barra titulo="Soy de la familia" alVolver={alVolver} />
      <div className="flex flex-col gap-4 p-4 pb-seguro">
        {paso === 'google' && (
          <Tarjeta className="flex flex-col gap-3">
            <p className="text-[15px]">Entre con <b>su cuenta de Google</b>. Si cambia de celular, vuelve a entrar con la misma cuenta y le sale todo igual.</p>
            <p className="text-[13px] text-suave">La contraseña la maneja Google: si la olvida, la recupera con Google.</p>
            {hayGoogle()
              ? <BotonGoogle ocupado={ocupado} onClick={() => void conGoogle()}>Entrar con Google</BotonGoogle>
              : <Mensaje tipo="info">Entrar con Google funciona en el celular (la app de InvenLote).</Mensaje>}
          </Tarjeta>
        )}
        {paso === 'qr' && (
          <Tarjeta className="flex flex-col gap-3">
            {correo && <p className="text-[13px] text-suave">Entró como {correo}</p>}
            <p className="text-[15px]">Es la primera vez: <b>escanee el QR de la tienda</b> (el que está pegado en la tienda) para pedirle a la dueña que lo acepte.</p>
            {hayEscaner() && <Boton variante="principal" ancho disabled={ocupado} onClick={() => void conCamara()}><IcoEscaner /> Escanear el QR de la tienda</Boton>}
            <Campo etiqueta="O escriba el código que aparece debajo del QR" value={codigo} autoCapitalize="characters"
              onChange={(e) => setCodigo(e.target.value.toUpperCase())} />
            <Boton variante={hayEscaner() ? 'secundario' : 'principal'} ancho disabled={ocupado || !codigo.trim()} onClick={() => void pedir(codigo)}>Pedir entrar</Boton>
          </Tarjeta>
        )}
        {paso === 'esperando' && (
          <Tarjeta className="flex flex-col gap-3" >
            <p className="font-titulo text-[18px] font-semibold">Esperando a que la dueña lo acepte</p>
            <p className="text-[15px]">Ya le llegó su solicitud{tienda ? ` en ${tienda}` : ''}. Cuando lo acepte, esta pantalla entra sola. No tiene que estar al mismo tiempo con ella.</p>
            <Boton variante="secundario" ancho disabled={ocupado} onClick={async () => {
              setOcupado(true);
              const s = await familiaMiSolicitud().catch(() => null);
              setOcupado(false);
              if (s?.estado === 'ACEPTADA' && (await entrarSiYaEsFamilia(db))) alTerminar();
              else setError('Todavía no lo ha aceptado.');
            }}>¿Ya me aceptó?</Boton>
          </Tarjeta>
        )}
        {error && <Mensaje tipo="error">{error}</Mensaje>}
      </div>
    </div>
  );
}
