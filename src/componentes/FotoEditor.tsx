// Foto del producto: galería, cámara o pegar lo copiado (imagen o enlace). Todo queda como JPEG dentro del producto.
// En Android se le quita el fondo y el producto queda sobre blanco; la persona ve las dos y escoge.
import { useEffect, useState } from 'react';
import { Boton, Hoja, Mensaje } from './ui';
import { IconoDR } from './iconos';
import { desdeCamara, desdeGaleria, desdePegado, desdePortapapeles, desdeTexto, type Imagen } from '../plataforma/imagenes';
import { detalleFallo, puedeQuitarFondo, quitarFondo, usarEstadoHerramienta } from '../plataforma/fondo';

const textoError = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** `de` distingue otra foto en la misma pantalla (por ejemplo «de la paca»). */
export function FotoEditor({ foto, alCambiar, alError, de = '' }: { foto: string; alCambiar: (foto: string) => void; alError: (m: string) => void; de?: string }) {
  const y = de ? ` ${de}` : '';
  const [pegando, setPegando] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [sinFondo, setSinFondo] = useState<Imagen | null>(null);

  /** Llegó una foto: en Android se ofrece quitarle el fondo; si no, se usa tal cual. */
  const recibir = (img: Imagen) => (puedeQuitarFondo() ? setSinFondo(img) : alCambiar(img.foto));
  async function usar(f: () => Promise<Imagen | null>) {
    alError('');
    setOcupado(true);
    try {
      const nueva = await f();
      if (nueva) recibir(nueva);
    } catch (e) { alError(textoError(e)); } finally { setOcupado(false); }
  }
  const boton = 'flex min-h-11 items-center gap-2 text-left font-semibold text-azul disabled:opacity-50';
  return (
    <div className="flex flex-1 flex-col gap-0.5">
      <button type="button" className={boton} disabled={ocupado} onClick={() => usar(desdeGaleria)}>
        <IconoDR nombre="foto" tam={22} /> {foto ? `Cambiar foto${y} (galería)` : `Escoger de la galería${y}`}
      </button>
      <button type="button" className={boton} disabled={ocupado} onClick={() => usar(desdeCamara)}>
        <IconoDR nombre="foto" tam={22} /> Tomar foto{y}
      </button>
      <button type="button" className={boton} disabled={ocupado} onClick={() => setPegando(true)}>
        <IconoDR nombre="subir" tam={22} /> Pegar imagen o enlace{y}
      </button>
      {ocupado && <span className="text-[13px] text-suave">Preparando la foto…</span>}
      {foto && !ocupado && <button type="button" className="min-h-9 text-left text-[14px] text-error" onClick={() => alCambiar('')}>Quitar foto{y}</button>}
      {pegando && <HojaPegar alCerrar={() => setPegando(false)} alListo={(f) => { setPegando(false); recibir(f); }} />}
      {sinFondo && <HojaSinFondo imagen={sinFondo} alCerrar={() => setSinFondo(null)} alUsar={(f) => { setSinFondo(null); alCambiar(f); }} />}
    </div>
  );
}

/** Pegar lo que se copió en el navegador: la imagen («Copiar imagen») o su dirección. */
function HojaPegar({ alCerrar, alListo }: { alCerrar: () => void; alListo: (foto: Imagen) => void }) {
  const [enlace, setEnlace] = useState('');
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [vista, setVista] = useState<Imagen | null>(null);

  async function probar(f: () => Promise<Imagen | null>) {
    setError('');
    setOcupado(true);
    try {
      const foto = await f();
      if (foto) setVista(foto);
      else setError('No hay nada copiado. En el navegador deje presionada la imagen y toque «Copiar imagen».');
    } catch (e) { setError(textoError(e)); } finally { setOcupado(false); }
  }

  return (
    <Hoja titulo="Pegar imagen" alCerrar={alCerrar}>
      {vista ? (
        <div className="flex flex-col items-center gap-3">
           <img src={vista.foto} alt="Foto pegada" className="h-40 w-40 rounded-m object-cover" data-prueba="foto-pegada" />
          <Boton variante="principal" ancho onClick={() => alListo(vista)}>Usar esta foto</Boton>
          <Boton variante="texto" ancho onClick={() => setVista(null)}>Pegar otra</Boton>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <p className="text-[14px] text-suave">En Google o en otra página, deje presionada la imagen y toque <b>«Copiar imagen»</b> o <b>«Copiar dirección de la imagen»</b>. Luego vuelva aquí:</p>
          <Boton variante="principal" ancho disabled={ocupado} onClick={() => probar(desdePortapapeles)}>{ocupado ? 'Bajando la imagen…' : 'Pegar lo que copié'}</Boton>
          <div contentEditable suppressContentEditableWarning role="textbox" aria-label="Recuadro para pegar"
            onPaste={(e) => { e.preventDefault(); const d = e.clipboardData; void probar(() => desdePegado(d)); }}
            onInput={(e) => { (e.target as HTMLElement).textContent = ''; }}
            className="grid min-h-20 place-items-center rounded-m border-2 border-dashed border-borde bg-white px-3 text-center text-[14px] text-suave outline-none focus:border-azul">
            Si el botón no funciona: deje presionado aquí y toque «Pegar»
          </div>
          <div className="flex items-end gap-2">
            <label className="flex-1">
              <span className="mb-1 block text-[13px] font-semibold text-suave">O escriba el enlace</span>
              <input value={enlace} onChange={(e) => setEnlace(e.target.value)} inputMode="url" placeholder="https://…" aria-label="Enlace de la imagen"
                className="h-12 w-full rounded-m border border-borde bg-white px-3 text-[16px] outline-none focus:outline-2 focus:outline-azul" />
            </label>
            <Boton variante="secundario" disabled={!enlace.trim() || ocupado} onClick={() => probar(() => desdeTexto(enlace))}>Usar</Boton>
          </div>
          {error && <Mensaje tipo="error">{error}</Mensaje>}
        </div>
      )}
    </Hoja>
  );
}

/** Se le quita el fondo a la foto y se muestran las dos: la persona escoge (a veces el recorte sale mal). */
function HojaSinFondo({ imagen, alCerrar, alUsar }: { imagen: Imagen; alCerrar: () => void; alUsar: (foto: string) => void }) {
  const herramienta = usarEstadoHerramienta();
  const [limpia, setLimpia] = useState<string | null>(null);
  const [problema, setProblema] = useState('');
  const [intento, setIntento] = useState(0);
  useEffect(() => {
    let vivo = true;
    setProblema('');
    quitarFondo(imagen.grande, intento > 0)
      .then((f) => { if (!vivo) return; if (f) setLimpia(f); else setProblema('No se encontró el producto en la foto. Pruebe con el producto más cerca y con luz.'); })
      .catch((e) => { if (vivo) setProblema(textoError(e)); });
    return () => { vivo = false; };
  }, [imagen.grande, intento]);
  // si falló mientras la hoja está abierta y la herramienta termina de descargarse sola, se intenta otra vez solo
  useEffect(() => { if (problema && herramienta.cual === 'lista') setIntento((n) => n + 1); }, [herramienta.cual]); // eslint-disable-line react-hooks/exhaustive-deps

  const cuadro = 'h-36 w-36 rounded-m border border-linea object-cover';
  return (
    <Hoja titulo="Foto del producto" alCerrar={alCerrar}>
      <div className="flex flex-col gap-3">
        <div className="grid grid-cols-2 gap-3">
          <figure className="m-0 flex flex-col items-center gap-1">
            {limpia
              ? <img src={limpia} alt="Producto sin fondo" className={`${cuadro} bg-white`} data-prueba="foto-sin-fondo" />
              : <div className={`${cuadro} grid place-items-center bg-fondo p-2 text-center text-[13px] text-suave`} aria-live="polite">
                  {problema ? 'No se pudo' : herramienta.cual === 'bajando'
                    ? `Descargando la herramienta (solo la primera vez)… ${herramienta.avance ?? 0} %`
                    : 'Quitando el fondo…'}
                </div>}
            <figcaption className="text-[13px] font-semibold">Sin fondo</figcaption>
          </figure>
          <figure className="m-0 flex flex-col items-center gap-1">
            <img src={imagen.foto} alt="Foto original" className={cuadro} />
            <figcaption className="text-[13px] font-semibold text-suave">Original</figcaption>
          </figure>
        </div>
        {problema && (
          <div className="flex flex-col gap-1">
            <Mensaje tipo="error">{problema}</Mensaje>
            {detalleFallo && <p className="text-[12px] text-suave">Detalle: {detalleFallo}</p>}
            <Boton variante="secundario" ancho onClick={() => setIntento((n) => n + 1)}>Intentar otra vez</Boton>
          </div>
        )}
        <Boton variante="principal" ancho disabled={!limpia} onClick={() => limpia && alUsar(limpia)}>Usar sin fondo</Boton>
        <Boton variante="texto" ancho onClick={() => alUsar(imagen.foto)}>Dejar la original</Boton>
      </div>
    </Hoja>
  );
}
