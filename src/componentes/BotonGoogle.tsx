// El botón «Entrar con Google», con la «G» de colores como lo pide Google para este botón.
import type { ReactNode } from 'react';

export function BotonGoogle({ children, onClick, ocupado = false, tipo = 'button' }: {
  children: ReactNode; onClick?: () => void; ocupado?: boolean; tipo?: 'button' | 'submit';
}) {
  return (
    <button type={tipo} onClick={onClick} disabled={ocupado}
      className="flex min-h-12 w-full items-center justify-center gap-3 rounded-m border border-borde bg-white px-4 font-titulo text-[15px] font-semibold text-texto shadow-[0_1px_2px_rgba(0,0,0,.08)] disabled:opacity-50">
      <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true">
        <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.6 13.3l7.9 6.1C12.4 13.7 17.7 9.5 24 9.5z" />
        <path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 7l7.4 5.7c4.3-4 6.9-9.9 6.9-17.2z" />
        <path fill="#FBBC05" d="M10.5 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.1C1 16.6 0 20.2 0 24s1 7.4 2.6 10.7l7.9-6.1z" />
        <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.7c-2.1 1.4-4.8 2.3-8.5 2.3-6.3 0-11.6-4.2-13.5-10l-7.9 6.1C6.6 42.6 14.6 48 24 48z" />
      </svg>
      {children}
    </button>
  );
}
