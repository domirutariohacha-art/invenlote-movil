// Ayuda y soporte: la tienda (la administradora, la cajera o cualquiera) le escribe al proveedor de InvenLote.
import { useEffect, useRef, useState } from 'react';
import { App as AppCap } from '@capacitor/app';
import { Barra } from '../componentes/ui';
import { Conversacion } from '../componentes/Conversacion';
import { datosCelular, juntar, modeloDe, ultimoCreado, type MensajeSoporte } from '../nucleo/soporte';
import { pendientes } from '../nucleo/sincronizar';
import { enviarSoporte, fotoParaSoporte, leerSoporte, ponerSinLeer } from '../plataforma/soporte';
import { usarEstadoNube } from './sincronizacionAuto';
import { textoError, useApp } from './contexto';

export default function Soporte() {
  const { db, usuario, tienda, abrirMenu } = useApp();
  const nube = usarEstadoNube();
  const [lista, setLista] = useState<MensajeSoporte[]>([]);
  const [problema, setProblema] = useState('');
  const listaRef = useRef(lista);
  listaRef.current = lista;

  // trae lo nuevo al abrir y cada 15 segundos mientras la pantalla está abierta
  useEffect(() => {
    let vivo = true;
    const traer = async () => {
      try {
        const nuevos = await leerSoporte(ultimoCreado(listaRef.current));
        if (vivo) { setLista((l) => juntar(l, nuevos)); setProblema(''); ponerSinLeer(0); }
      } catch (e) { if (vivo) setProblema(textoError(e)); }
    };
    void traer();
    const reloj = window.setInterval(() => void traer(), 15_000);
    return () => { vivo = false; window.clearInterval(reloj); };
  }, []);

  async function enviar(texto: string, foto: string | null) {
    const tmp: MensajeSoporte = { id: `tmp-${Date.now()}`, de_proveedor: false, autor: usuario.nombre, texto, foto, foto_vence: null,
      tenia_foto: !!foto, creado: new Date().toISOString(), leido: null, enviando: true };
    setLista((l) => [...l, tmp]);
    try {
      const version = await AppCap.getInfo().then((i) => i.build).catch(() => null);
      const datos = datosCelular({ version, modelo: modeloDe(navigator.userAgent), usuario: usuario.nombre, rol: usuario.rol,
        rolCelular: tienda.rol, pendientes: await pendientes(db).catch(() => 0), ultimoProblema: nube.problema });
      const m = await enviarSoporte(usuario.nombre, texto, foto, datos);
      setLista((l) => juntar(l.filter((x) => x.id !== tmp.id), [m]));
    } catch (e) {
      setLista((l) => l.filter((x) => x.id !== tmp.id));
      throw new Error(/internet/i.test(textoError(e)) ? 'No hay internet: el mensaje no se envió. Inténtelo cuando vuelva la señal.' : textoError(e));
    }
  }

  return (
    <div className="flex h-full flex-col bg-fondo">
      <Barra titulo="Ayuda y soporte" alMenu={abrirMenu} />
      <p className="border-b border-linea bg-white px-3 py-2 text-[13px] text-suave">Escríbale al proveedor de InvenLote si algo falla. Puede mandar fotos o capturas: se borran solas a las 24 horas.</p>
      {problema && <p className="bg-aviso-fondo px-3 py-1.5 text-[13px] font-semibold text-aviso">{problema}</p>}
      <Conversacion mensajes={lista} soyProveedor={false} alEnviar={enviar} alElegirFoto={fotoParaSoporte}
        vacio="Todavía no hay mensajes. Cuéntele al proveedor qué pasó: qué estaba haciendo y qué salió." />
    </div>
  );
}
