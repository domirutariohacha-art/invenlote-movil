// Foto del producto: galería, cámara o pegar lo copiado (imagen o enlace). Todo queda como JPEG dentro del producto.
import { useState } from 'react';
import { Boton, Hoja, Mensaje } from './ui';
import { IconoDR } from './iconos';
import { desdeCamara, desdeGaleria, desdePegado, desdePortapapeles, desdeTexto } from '../plataforma/imagenes';

const textoError = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function FotoEditor({ foto, alCambiar, alError }: { foto: string; alCambiar: (foto: string) => void; alError: (m: string) => void }) {
  const [pegando, setPegando] = useState(false);
  const [ocupado, setOcupado] = useState(false);

  async function usar(f: () => Promise<string | null>) {
    alError('');
    setOcupado(true);
    try {
      const nueva = await f();
      if (nueva) alCambiar(nueva);
    } catch (e) { alError(textoError(e)); } finally { setOcupado(false); }
  }
  const boton = 'flex min-h-11 items-center gap-2 text-left font-semibold text-azul disabled:opacity-50';
  return (
    <div className="flex flex-1 flex-col gap-0.5">
      <button type="button" className={boton} disabled={ocupado} onClick={() => usar(desdeGaleria)}>
        <IconoDR nombre="foto" tam={22} /> {foto ? 'Cambiar foto (galería)' : 'Escoger de la galería'}
      </button>
      <button type="button" className={boton} disabled={ocupado} onClick={() => usar(desdeCamara)}>
        <IconoDR nombre="foto" tam={22} /> Tomar foto
      </button>
      <button type="button" className={boton} disabled={ocupado} onClick={() => setPegando(true)}>
        <IconoDR nombre="subir" tam={22} /> Pegar imagen o enlace
      </button>
      {ocupado && <span className="text-[13px] text-suave">Preparando la foto…</span>}
      {foto && !ocupado && <button type="button" className="min-h-9 text-left text-[14px] text-error" onClick={() => alCambiar('')}>Quitar foto</button>}
      {pegando && <HojaPegar alCerrar={() => setPegando(false)} alListo={(f) => { alCambiar(f); setPegando(false); }} />}
    </div>
  );
}

/** Pegar lo que se copió en el navegador: la imagen («Copiar imagen») o su dirección. */
function HojaPegar({ alCerrar, alListo }: { alCerrar: () => void; alListo: (foto: string) => void }) {
  const [enlace, setEnlace] = useState('');
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [vista, setVista] = useState<string | null>(null);

  async function probar(f: () => Promise<string | null>) {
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
          <img src={vista} alt="Foto pegada" className="h-40 w-40 rounded-m object-cover" data-prueba="foto-pegada" />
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
