// Botón flotante: lo que quedó a medias (un producto, una compra) para seguir donde iba, aunque la app se haya cerrado.
import { useState } from 'react';
import { descartar, pedirAbrir, usarHayFormulario, usarPendientes, type Pendiente } from '../plataforma/borradores';

export function BorradoresFlotantes({ irA }: { irA: (r: 'productos' | 'compra') => void }) {
  const lista = usarPendientes();
  const hayFormulario = usarHayFormulario();
  const [ver, setVer] = useState(false);
  if (hayFormulario || lista.length === 0) return null;

  const seguir = (p: Pendiente) => {
    setVer(false);
    if (p.tipo === 'compra') irA('compra');
    else { pedirAbrir(p); irA('productos'); }
  };
  const quitar = (p: Pendiente) => {
    if (window.confirm(`¿Descartar «${p.titulo}»? Se borra lo que había llenado.`)) descartar(p);
  };
  const texto = (p: Pendiente) => (p.tipo === 'compra' ? p.titulo : `Producto a medias: ${p.titulo}`);

  return (
    <div className="fixed right-3 z-30 flex max-w-[calc(100%-24px)] flex-col items-end gap-2" style={{ bottom: 'calc(var(--sab) + 68px)' }}>
      {ver && (
        <ul className="w-72 max-w-full rounded-m bg-white p-2 shadow-[0_4px_16px_rgba(0,0,0,.2)]" aria-label="Lo que quedó a medias">
          {lista.map((p) => (
            <li key={p.clave} className="flex items-center gap-1 border-b border-linea py-1 last:border-0">
              <button className="min-h-11 flex-1 px-2 text-left text-[14px] font-semibold" onClick={() => seguir(p)}>{texto(p)}</button>
              <button className="grid h-11 w-11 place-items-center text-suave" aria-label={`Descartar ${p.titulo}`} onClick={() => quitar(p)}>✕</button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex items-center gap-1 rounded-full bg-azul pl-1 text-white shadow-[0_3px_10px_rgba(0,0,0,.25)]" data-prueba="borrador-flotante">
        <button className="min-h-12 max-w-64 truncate px-3 text-[14px] font-semibold" onClick={() => (lista.length === 1 ? seguir(lista[0]) : setVer(!ver))}>
          📝 {lista.length === 1 ? texto(lista[0]) : `${lista.length} cosas a medias`}
        </button>
        {lista.length === 1 && (
          <button className="grid h-12 w-11 place-items-center text-white/80" aria-label={`Descartar ${lista[0].titulo}`} onClick={() => quitar(lista[0])}>✕</button>
        )}
      </div>
    </div>
  );
}
