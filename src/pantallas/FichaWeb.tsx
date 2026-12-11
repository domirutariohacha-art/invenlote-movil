// La ficha de un producto en la página web: marca, descripción, características y hasta 4 fotos más.
// Solo la ve el cliente en la página; no cambia el producto de la caja.
import { useEffect, useRef, useState } from 'react';
import { Boton, Campo, Hoja, Mensaje } from '../componentes/ui';
import { textoError } from './contexto';
import { CARACTERISTICAS_SUGERIDAS, FICHA_VACIA, MAX_CARACTERISTICAS, MAX_FOTOS_FICHA, type FichaWeb } from '../nucleo/paginaWeb';
import { fichaWeb, guardarFichaWeb } from '../plataforma/paginaWeb';
import { fotoParaWeb } from '../plataforma/fotos';
import { FotoProducto } from './Productos';

export default function FichaProductoWeb({ producto, alCerrar, alGuardar }: {
  producto: { id: string; nombre: string; foto: string | null; fotoCategoria?: string | null };
  alCerrar: () => void; alGuardar: (texto: string) => void;
}) {
  const [f, setF] = useState<FichaWeb | null>(null);
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const archivo = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fichaWeb(producto.id).then((x) => setF(x ?? { ...FICHA_VACIA, caracteristicas: [{ nombre: 'Contenido', valor: '' }] }))
      .catch((e) => { setError(textoError(e)); setF({ ...FICHA_VACIA }); });
  }, [producto.id]);

  const poner = (cambio: Partial<FichaWeb>) => { setError(''); setF((x) => (x ? { ...x, ...cambio } : x)); };
  const cambiarCar = (i: number, campo: 'nombre' | 'valor', v: string) =>
    f && poner({ caracteristicas: f.caracteristicas.map((c, j) => (j === i ? { ...c, [campo]: v } : c)) });
  const sugerida = f ? CARACTERISTICAS_SUGERIDAS.find((s) => !f.caracteristicas.some((c) => c.nombre.trim().toLowerCase() === s.toLowerCase())) ?? '' : '';

  async function agregarFotos(lista: FileList | null) {
    if (!f || !lista?.length) return;
    setOcupado(true);
    try {
      const nuevas: string[] = [];
      for (const a of Array.from(lista).slice(0, MAX_FOTOS_FICHA - f.fotos.length)) nuevas.push(await fotoParaWeb(a));
      poner({ fotos: [...f.fotos, ...nuevas].slice(0, MAX_FOTOS_FICHA) });
    } catch (e) { setError(textoError(e)); } finally { setOcupado(false); if (archivo.current) archivo.current.value = ''; }
  }

  async function guardar() {
    if (!f) return;
    setOcupado(true);
    try {
      await guardarFichaWeb(producto.id, f);
      alGuardar(`Se guardó la ficha de ${producto.nombre}`);
    } catch (e) { setError(textoError(e)); } finally { setOcupado(false); }
  }

  return (
    <Hoja titulo={`Ficha en la página: ${producto.nombre}`} alCerrar={alCerrar}>
      {!f ? <p className="py-6 text-center text-suave">Cargando…</p> : (
        <div className="flex flex-col gap-4">
          <p className="text-[14px] text-suave">Esto lo ven los clientes al abrir el producto en la página. Todo es opcional.</p>

          <section className="flex flex-col gap-2" aria-label="Fotos">
            <span className="text-[13px] font-semibold text-suave">Fotos (la primera es la del producto; puede agregar {MAX_FOTOS_FICHA} más)</span>
            <div className="flex flex-wrap gap-2">
              <span className="grid h-20 w-20 place-items-center overflow-hidden rounded-m border border-linea bg-white"><FotoProducto foto={producto.foto} respaldo={producto.fotoCategoria} tam={72} /></span>
              {f.fotos.map((src, i) => (
                <span key={i} className="relative h-20 w-20 overflow-hidden rounded-m border border-linea bg-white">
                  <img src={src} alt={`Foto ${i + 2}`} className="h-full w-full object-contain" />
                  <button onClick={() => poner({ fotos: f.fotos.filter((_, j) => j !== i) })} aria-label={`Quitar la foto ${i + 2}`}
                    className="absolute top-0.5 right-0.5 grid h-7 w-7 place-items-center rounded-full bg-white/90 text-error shadow">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" aria-hidden><path d="M6 6l12 12M18 6 6 18" /></svg></button>
                </span>
              ))}
              {f.fotos.length < MAX_FOTOS_FICHA && (
                <button onClick={() => archivo.current?.click()} disabled={ocupado}
                  className="grid h-20 w-20 place-items-center rounded-m border-2 border-dashed border-borde text-[13px] font-semibold text-azul">+ Foto</button>
              )}
              <input ref={archivo} type="file" accept="image/*" multiple className="hidden" aria-label="Agregar fotos"
                onChange={(e) => void agregarFotos(e.target.files)} />
            </div>
          </section>

          <Campo etiqueta="Marca" value={f.marca} onChange={(e) => poner({ marca: e.target.value.slice(0, 60) })} placeholder="Ej. Diana" />
          <label className="block">
            <span className="mb-1 block text-[13px] font-semibold text-suave">Descripción</span>
            <textarea value={f.descripcion} onChange={(e) => poner({ descripcion: e.target.value.slice(0, 800) })} rows={3}
              placeholder="Ej. Arroz blanco de grano largo, suelto y rendidor."
              className="w-full rounded-m border border-borde bg-white px-3 py-2 text-[16px] outline-none focus:outline-2 focus:outline-azul" />
          </label>

          <section className="flex flex-col gap-2" aria-label="Características">
            <span className="text-[13px] font-semibold text-suave">Características</span>
            {f.caracteristicas.map((c, i) => (
              <div key={i} className="flex gap-2">
                <input value={c.nombre} onChange={(e) => cambiarCar(i, 'nombre', e.target.value.slice(0, 40))} placeholder="Ej. Contenido"
                  aria-label={`Característica ${i + 1}`} className="h-12 w-[40%] min-w-0 rounded-m border border-borde bg-white px-3 text-[15px] outline-none focus:outline-2 focus:outline-azul" />
                <input value={c.valor} onChange={(e) => cambiarCar(i, 'valor', e.target.value.slice(0, 120))} placeholder="Ej. 500 g"
                  aria-label={`Valor de ${c.nombre || `la característica ${i + 1}`}`} className="h-12 min-w-0 flex-1 rounded-m border border-borde bg-white px-3 text-[15px] outline-none focus:outline-2 focus:outline-azul" />
                <button onClick={() => poner({ caracteristicas: f.caracteristicas.filter((_, j) => j !== i) })} aria-label={`Quitar ${c.nombre || 'esta característica'}`}
                  className="grid h-12 w-10 shrink-0 place-items-center text-suave hover:text-error">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden><path d="M6 6l12 12M18 6 6 18" /></svg></button>
              </div>
            ))}
            {f.caracteristicas.length < MAX_CARACTERISTICAS && (
              <button onClick={() => poner({ caracteristicas: [...f.caracteristicas, { nombre: sugerida, valor: '' }] })}
                className="self-start min-h-11 text-[15px] font-semibold text-azul">+ Agregar característica</button>
            )}
          </section>

          {error && <Mensaje tipo="error">{error}</Mensaje>}
          <Boton variante="principal" ancho disabled={ocupado} onClick={() => void guardar()}>{ocupado ? 'Guardando…' : 'Guardar ficha'}</Boton>
        </div>
      )}
    </Hoja>
  );
}
