// La conversación de soporte, como en Chat 2 (y WhatsApp): burbujas azules las mías a la derecha, blancas las del otro
// a la izquierda, con colita en el primer mensaje de cada grupo, separadores de día, hora y chulitos de leído.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Boton, Hoja, Mensaje } from './ui';
import { IconoDR } from './iconos';
import { filas, fotoBorrada, quedaFoto, textoDatos, type MensajeSoporte } from '../nucleo/soporte';
import { compartirArchivo } from '../plataforma/archivos';
import { ahora, dia } from '../nucleo/tiempo';

const textoError = (e: unknown) => (e instanceof Error ? e.message : String(e));

function Chulitos({ m }: { m: MensajeSoporte }) {
  if (m.enviando) return <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-label="Enviando"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>;
  const doble = !!m.leido;
  return (
    <svg width="16" height="12" viewBox="0 0 24 16" fill="none" stroke="currentColor" strokeWidth={doble ? 2.6 : 2.2} strokeLinecap="round" strokeLinejoin="round"
      aria-label={doble ? 'Leído' : 'Enviado'}>
      <path d="M1 8.5 5.5 13 15 3" />{doble && <path d="M9 13 18.5 3.5" />}
    </svg>
  );
}

export function Conversacion({ mensajes, soyProveedor, alEnviar, alElegirFoto, verDatos = false, vacio }: {
  mensajes: MensajeSoporte[];
  soyProveedor: boolean;
  /** Envía el mensaje (texto y/o foto). Si falla, lanza el error. */
  alEnviar: (texto: string, foto: string | null) => Promise<void>;
  alElegirFoto: (desde: 'camara' | 'galeria') => Promise<string | null>;
  /** Mostrar los datos del celular en los mensajes de la tienda (para el proveedor). */
  verDatos?: boolean;
  vacio: string;
}) {
  const [texto, setTexto] = useState('');
  const [foto, setFoto] = useState<string | null>(null);
  const [eligiendo, setEligiendo] = useState(false);
  const [verFoto, setVerFoto] = useState<MensajeSoporte | null>(null);
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);
  const abajo = useRef<HTMLDivElement>(null);
  const campo = useRef<HTMLTextAreaElement>(null);
  const hoy = dia(ahora());
  const ms = Date.now();

  // al llegar mensajes nuevos se baja hasta el último
  useLayoutEffect(() => { abajo.current?.scrollIntoView({ block: 'end' }); }, [mensajes.length]);
  // el campo crece hasta 5 líneas
  useEffect(() => {
    const c = campo.current;
    if (!c) return;
    c.style.height = 'auto';
    c.style.height = `${Math.min(c.scrollHeight, 22 * 5 + 20)}px`;
  }, [texto]);

  async function enviar() {
    const t = texto.trim();
    if (!t && !foto) return;
    setError('');
    setEnviando(true);
    try {
      await alEnviar(t, foto);
      setTexto('');
      setFoto(null);
    } catch (e) { setError(textoError(e)); } finally { setEnviando(false); }
  }
  async function elegir(desde: 'camara' | 'galeria') {
    setEligiendo(false);
    setError('');
    try { const f = await alElegirFoto(desde); if (f) setFoto(f); } catch (e) { setError(textoError(e)); }
  }

  const lista = filas(mensajes, hoy);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* los mensajes */}
      <div className="min-h-0 flex-1 overflow-y-auto bg-[#E9EDF1] px-3 py-2" role="log" aria-label="Mensajes" aria-live="polite">
        {lista.length === 0 && <p className="mx-auto mt-8 max-w-xs rounded-m bg-white/80 px-4 py-3 text-center text-[14px] text-suave">{vacio}</p>}
        {lista.map(({ m, dia: separador, primero, hora }) => {
          const mio = m.de_proveedor === soyProveedor;
          const borrada = fotoBorrada(m, ms);
          const queda = quedaFoto(m, ms);
          const datos = verDatos && !m.de_proveedor ? textoDatos(m.datos) : [];
          return (
            <div key={m.id}>
              {separador && (
                <div className="my-2 flex justify-center">
                  <span className="rounded-[5px] bg-white/90 px-3 py-1 font-titulo text-[11px] font-medium text-suave shadow-[0_1px_1px_rgba(0,0,0,.08)]">{separador}</span>
                </div>
              )}
              <div className={`flex w-full flex-col ${mio ? 'items-end' : 'items-start'} ${primero ? 'mt-2' : 'mt-0.5'}`} data-prueba="mensaje-soporte">
                <div className={`relative max-w-[85%] rounded-[5px] px-2 pt-1.5 pb-2 shadow-[0_1px_2px_rgba(0,0,0,0.12)] ${
                  mio ? 'bg-azul text-white' : 'bg-white text-texto'} ${primero ? (mio ? 'rounded-tr-none' : 'rounded-tl-none') : ''}`}>
                  {primero && (
                    <svg viewBox="0 0 8 13" width="8" height="13" aria-hidden="true" className={`absolute top-0 ${mio ? '-right-2 text-azul' : '-left-2 text-white'}`}>
                      <path fill="currentColor" d={mio ? 'M5.188 0H0v11.193l6.467-8.625C7.526 1.156 6.958 0 5.188 0z' : 'M2.812 0H8v11.193L1.533 2.568C.474 1.156 1.042 0 2.812 0z'} />
                    </svg>
                  )}
                  {primero && (!mio || !soyProveedor) && (
                    <p className={`mb-0.5 text-[12.5px] font-semibold ${mio ? 'text-white/85' : m.de_proveedor ? 'text-azul' : 'text-aviso'}`}>{m.autor}</p>
                  )}
                  {m.foto && !borrada && (
                    <button type="button" onClick={() => setVerFoto(m)} className="mb-1 block overflow-hidden rounded-[4px]" aria-label="Ver la foto en grande">
                      <img src={m.foto} alt={`Foto de ${m.autor}`} className="block max-h-72 w-auto max-w-[240px] object-cover" />
                    </button>
                  )}
                  {borrada && <p className={`text-[13px] italic ${mio ? 'text-white/80' : 'text-suave'}`}>📷 Foto (se borró a las 24 horas)</p>}
                  {m.texto && <span className="whitespace-pre-wrap break-words font-texto text-[14.5px] leading-[19px]">{m.texto}</span>}
                  <span className={`relative top-[5px] float-right ml-2 inline-flex h-4 items-center gap-1 text-[11px] leading-none ${mio ? 'text-white/85' : 'text-suave'}`}>
                    {queda && <span>{queda} ·</span>}
                    <span>{hora}</span>
                    {mio && <Chulitos m={m} />}
                  </span>
                  {datos.length > 0 && (
                    <details className="mt-1 clear-both text-[12px] text-suave">
                      <summary className="cursor-pointer select-none">Datos del celular</summary>
                      <ul className="mt-0.5 list-disc pl-4">{datos.map((d) => <li key={d}>{d}</li>)}</ul>
                    </details>
                  )}
                </div>
              </div>
            </div>
          );
        })}
        <div ref={abajo} />
      </div>

      {/* escribir */}
      <div className="border-t border-linea bg-fondo px-2 pt-2" style={{ paddingBottom: 'calc(8px)' }}>
        {error && <div className="px-1 pb-1"><Mensaje tipo="error">{error}</Mensaje></div>}
        {foto && (
          <div className="mb-2 flex items-center gap-2 rounded-m bg-white p-2">
            <img src={foto} alt="Foto para enviar" className="h-16 w-16 rounded-[4px] object-cover" data-prueba="foto-por-enviar" />
            <p className="flex-1 text-[13px] text-suave">La foto se borra sola a las 24 horas. Puede escribir qué pasó.</p>
            <button type="button" onClick={() => setFoto(null)} className="min-h-11 px-2 text-[13px] font-semibold text-error">Quitar</button>
          </div>
        )}
        <div className="flex items-end gap-2">
          <div className="flex min-h-12 flex-1 items-end rounded-[24px] bg-white pr-1 pl-4 shadow-[0_1px_2px_rgba(0,0,0,.08)]">
            <textarea ref={campo} rows={1} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Mensaje" aria-label="Escribir mensaje"
              maxLength={2000}
              className="max-h-32 min-w-0 flex-1 resize-none bg-transparent py-[13px] font-texto text-[16px] leading-[22px] text-texto placeholder-suave outline-none" />
            <button type="button" onClick={() => setEligiendo(true)} aria-label="Adjuntar foto" disabled={enviando}
              className="grid h-12 w-11 shrink-0 place-items-center text-suave disabled:opacity-50"><IconoDR nombre="foto" tam={23} /></button>
          </div>
          {/* el único botón naranja de la pantalla */}
          <button type="button" onClick={() => void enviar()} disabled={enviando || (!texto.trim() && !foto)} aria-label="Enviar mensaje"
            className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-naranja text-texto shadow-[0_1px_3px_rgba(0,0,0,.2)] disabled:opacity-50">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 12 20 4l-4 16-4-7-8-1z" /><path d="m12 13 8-9" /></svg>
          </button>
        </div>
        <div style={{ height: 'var(--sab)' }} />
      </div>

      {eligiendo && (
        <Hoja titulo="Adjuntar foto" alCerrar={() => setEligiendo(false)}>
          <div className="flex flex-col gap-2">
            <Boton variante="secundario" ancho onClick={() => void elegir('galeria')}>Galería o captura de pantalla</Boton>
            <Boton variante="secundario" ancho onClick={() => void elegir('camara')}>Tomar foto</Boton>
            <p className="text-[13px] text-suave">Las fotos se borran solas a las 24 horas, para no llenar la nube y cuidar los datos de la tienda.</p>
          </div>
        </Hoja>
      )}
      {verFoto?.foto && (
        <div className="fixed inset-0 z-50 flex flex-col bg-black" role="dialog" aria-label="Foto en grande" style={{ paddingTop: 'var(--sat)', paddingBottom: 'var(--sab)' }}>
          <div className="flex items-center justify-between p-2 text-white">
            <button type="button" onClick={() => setVerFoto(null)} className="min-h-11 px-3 font-semibold">Cerrar</button>
            <span className="text-[13px] text-white/75">{quedaFoto(verFoto, Date.now())}</span>
            <button type="button" className="min-h-11 px-3 font-semibold" onClick={() => {
              const b64 = verFoto.foto!.split(',')[1];
              const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
              void compartirArchivo(`soporte-${verFoto.id.slice(0, 8)}.jpg`, bytes, 'image/jpeg', 'Foto de soporte').catch(() => {});
            }}>Guardar</button>
          </div>
          <img src={verFoto.foto} alt="Foto en grande" className="min-h-0 flex-1 object-contain" />
        </div>
      )}
    </div>
  );
}
