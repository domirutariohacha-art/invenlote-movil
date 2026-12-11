// Piezas de pantalla con el manual de marca: un solo botón naranja por pantalla, radio 5 px, foco azul.
import { IcoMenuConAviso } from './iconosNuevos';
import { forwardRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from 'react';
import { IcoOjo, IcoOjoTachado } from './iconos';
import { PRIORIDAD, usarAtras } from '../plataforma/atras';

type Variante = 'principal' | 'secundario' | 'texto' | 'peligro';

const ESTILO: Record<Variante, string> = {
  principal: 'bg-naranja text-texto',
  secundario: 'bg-azul text-white',
  texto: 'bg-transparent text-azul',
  peligro: 'bg-transparent text-error',
};

export function Boton({ variante = 'secundario', ancho, className = '', ...p }:
  ButtonHTMLAttributes<HTMLButtonElement> & { variante?: Variante; ancho?: boolean }) {
  return (
    <button {...p} type={p.type ?? 'button'}
      className={`inline-flex min-h-12 items-center justify-center gap-2 rounded-m px-5 font-titulo text-[15px] font-semibold
        disabled:opacity-40 active:brightness-95 ${ESTILO[variante]} ${ancho ? 'w-full' : ''} ${className}`} />
  );
}

export const Campo = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { etiqueta: string; nota?: string; error?: string }>(
  function Campo({ etiqueta, nota, error, className = '', type, ...p }, ref) {
    const esClave = type === 'password';
    const [ver, setVer] = useState(false); // el "ojito" para ver lo que se escribe
    return (
      <label className="block">
        <span className="mb-1 block text-[13px] font-semibold text-suave">{etiqueta}</span>
        <span className="relative block">
          <input ref={ref} {...p} type={esClave && ver ? 'text' : type}
            className={`h-12 w-full rounded-m border bg-white px-3 text-[16px] outline-none focus:border-azul focus:outline-2 focus:outline-azul
              ${esClave ? 'pr-12' : ''} ${error ? 'border-error' : 'border-borde'} ${className}`} />
          {esClave && (
            <button type="button" onClick={(e) => { e.preventDefault(); setVer(!ver); }}
              aria-label={ver ? `Ocultar ${etiqueta.toLowerCase()}` : `Mostrar ${etiqueta.toLowerCase()}`} aria-pressed={ver}
              className="absolute top-0 right-0 grid h-12 w-12 place-items-center text-suave">
              {ver ? <IcoOjoTachado /> : <IcoOjo />}
            </button>
          )}
        </span>
        {error ? <span className="mt-1 block text-[13px] text-error">{error}</span>
          : nota && <span className="mt-1 block text-[12.5px] text-suave">{nota}</span>}
      </label>
    );
  });

export function Tarjeta({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-m bg-white p-4 shadow-[0_2px_8px_rgba(0,0,0,.08)] ${className}`}>{children}</section>;
}

export function TituloSeccion({ children }: { children: ReactNode }) {
  return (
    <h2 className="mb-3 font-titulo text-[13px] font-semibold uppercase tracking-[.06em] text-suave
      before:mb-2 before:block before:h-[3px] before:w-10 before:bg-naranja before:content-['']">{children}</h2>
  );
}

export function Mensaje({ tipo, children }: { tipo: 'error' | 'bien' | 'aviso' | 'info'; children: ReactNode }) {
  const c = { error: 'text-error', bien: 'text-exito', aviso: 'text-aviso', info: 'text-suave' }[tipo];
  return <p role={tipo === 'error' ? 'alert' : 'status'} className={`text-[14px] font-semibold ${c}`}>{children}</p>;
}

/** Barra azul de arriba con título, y botón de volver si se da. */
export function Barra({ titulo, alVolver, alMenu, derecha, menuConAviso }:
  { titulo: ReactNode; alVolver?: () => void; alMenu?: () => void; derecha?: ReactNode; menuConAviso?: boolean }) {
  usarAtras(PRIORIDAD.pantalla, () => alVolver?.(), !!alVolver); // el botón o gesto de volver hace lo mismo que la flecha
  return (
    <header className="sticky top-0 z-10 flex min-h-14 items-center gap-1 bg-azul px-2 text-white lg:bg-azul-profundo">
      {!alVolver && alMenu && (
        <button aria-label="Abrir el menú" onClick={alMenu} className="grid h-12 w-12 place-items-center rounded-m lg:hidden">
          {menuConAviso
            ? <IcoMenuConAviso tam={24} />
            : <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round"><path d="M4 6h16M4 12h16M4 18h16" /></svg>}
        </button>
      )}
      {alVolver && (
        <button aria-label="Volver" onClick={alVolver} className="grid h-12 w-12 place-items-center rounded-m">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round"><path d="M15 5l-7 7 7 7" /></svg>
        </button>
      )}
      <h1 className={`flex-1 truncate font-titulo text-[18px] font-semibold ${alVolver || alMenu ? '' : 'pl-2'} ${alVolver ? '' : 'lg:pl-4'} lg:text-[20px]`}>{titulo}</h1>
      {derecha}
    </header>
  );
}

export function Logo({ tam = 40, blanco }: { tam?: number; blanco?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <Cubo tam={tam} blanco={blanco} />
      <span className="font-titulo font-bold tracking-[-0.02em]" style={{ fontSize: tam * 0.54, lineHeight: 1 }}>
        <span className={blanco ? 'text-white' : 'text-azul'}>Inven</span>
        <span className={blanco ? 'text-white' : 'text-naranja'}>Lote</span>
      </span>
    </span>
  );
}

export function Cubo({ tam = 40, blanco }: { tam?: number; blanco?: boolean }) {
  const [a, b, c] = blanco ? ['#fff', '#fff', '#fff'] : ['#F28C1B', '#005198', '#003A73'];
  return (
    <svg width={tam * 0.866} height={tam} viewBox="0 0 259.8 300" aria-hidden>
      <polygon fill={a} opacity={blanco ? 1 : 1} points="0,75 129.9,0 259.8,75 129.9,150" />
      <polygon fill={b} opacity={blanco ? 0.8 : 1} points="0,75 129.9,150 129.9,300 0,225" />
      <polygon fill={c} opacity={blanco ? 0.6 : 1} points="129.9,150 259.8,75 259.8,225 129.9,300" />
    </svg>
  );
}

/** Ventana que sube desde abajo (para cobrar, granel, confirmar). */
export function Hoja({ titulo, children, alCerrar }: { titulo: string; children: ReactNode; alCerrar: () => void }) {
  usarAtras(PRIORIDAD.ventana, alCerrar); // volver cierra la ventana
  return (
    <div className="fixed inset-0 z-30 flex flex-col justify-end bg-black/40 lg:items-center lg:justify-center lg:p-8" onClick={alCerrar}
      style={{ paddingTop: 'calc(var(--sat) + 24px)', paddingLeft: 'var(--sal)', paddingRight: 'var(--sar)' }}>
      <div role="dialog" aria-modal="true" aria-label={titulo} onClick={(e) => e.stopPropagation()}
        className="max-h-full overflow-y-auto rounded-t-[10px] bg-fondo p-4 pb-seguro lg:max-h-[88vh] lg:w-full lg:max-w-[560px] lg:rounded-[5px] lg:p-6 lg:shadow-[0_8px_32px_rgba(0,0,0,.2)]">
        <div className="mb-3 flex items-center">
          <h2 className="flex-1 font-titulo text-[18px] font-semibold">{titulo}</h2>
          <button aria-label="Cerrar" onClick={alCerrar} className="grid h-12 w-12 place-items-center text-suave">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round"><path d="M6 6l12 12M18 6 6 18" /></svg>
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

/** Teclado de números para PIN y valores (grande, para el dedo). */
export function Teclado({ alTocar }: { alTocar: (t: string) => void }) {
  const teclas = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'];
  return (
    <div className="grid grid-cols-3 gap-2">
      {teclas.map((t, i) => t === '' ? <span key={i} /> : (
        <button key={i} onClick={() => alTocar(t)} aria-label={t === '⌫' ? 'Borrar' : t}
          className="h-14 rounded-m bg-white font-titulo text-[22px] font-semibold shadow-[0_1px_3px_rgba(0,0,0,.08)] active:bg-linea">
          {t}
        </button>
      ))}
    </div>
  );
}
