// Íconos de línea del manual: rejilla 24, trazo 2 px, puntas redondeadas, color del texto.
import type { ReactNode } from 'react';

function Icono({ children, tam = 24, titulo }: { children: ReactNode; tam?: number; titulo?: string }) {
  return (
    <svg width={tam} height={tam} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden={titulo ? undefined : true} role={titulo ? 'img' : undefined}>
      {titulo && <title>{titulo}</title>}
      {children}
    </svg>
  );
}

type P = { tam?: number; titulo?: string };
export const IcoCarrito = (p: P) => <Icono {...p}><path d="M3 4h2l2.4 11.2a1 1 0 0 0 1 .8h8.9a1 1 0 0 0 1-.8L20 8H6.2" /><circle cx="9" cy="20" r="1.3" /><circle cx="17" cy="20" r="1.3" /></Icono>;
export const IcoCaja = (p: P) => <Icono {...p}><path d="M3 7.5 12 3l9 4.5v9L12 21l-9-4.5z" /><path d="M3 7.5 12 12l9-4.5M12 12v9" /></Icono>;
export const IcoReloj = (p: P) => <Icono {...p}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></Icono>;
export const IcoMenu = (p: P) => <Icono {...p}><path d="M4 6h16M4 12h16M4 18h16" /></Icono>;
export const IcoBuscar = (p: P) => <Icono {...p}><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></Icono>;
export const IcoEscaner = (p: P) => <Icono {...p}><path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M7 9v6M10 9v6M13 9v6M17 9v6" /></Icono>;
export const IcoMas = (p: P) => <Icono {...p}><path d="M12 5v14M5 12h14" /></Icono>;
export const IcoMenos = (p: P) => <Icono {...p}><path d="M5 12h14" /></Icono>;
export const IcoX = (p: P) => <Icono {...p}><path d="M6 6l12 12M18 6 6 18" /></Icono>;
export const IcoAtras = (p: P) => <Icono {...p}><path d="M15 5l-7 7 7 7" /></Icono>;
export const IcoChev = (p: P) => <Icono {...p}><path d="m9 5 7 7-7 7" /></Icono>;
export const IcoNube = (p: P) => <Icono {...p}><path d="M7 18a4.5 4.5 0 0 1-.6-9A6 6 0 0 1 18 10a4 4 0 0 1-.5 8z" /><path d="M12 11v6M9.5 13.5 12 11l2.5 2.5" /></Icono>;
export const IcoReporte = (p: P) => <Icono {...p}><path d="M4 20V10M10 20V4M16 20v-7M21 20H3" /></Icono>;
export const IcoUsuarios = (p: P) => <Icono {...p}><circle cx="9" cy="8" r="3.5" /><path d="M3 20a6 6 0 0 1 12 0M16 4.5a3.5 3.5 0 0 1 0 7M21 20a6 6 0 0 0-3.5-5.5" /></Icono>;
export const IcoCelular = (p: P) => <Icono {...p}><rect x="7" y="3" width="10" height="18" rx="2" /><path d="M11 18h2" /></Icono>;
export const IcoRecibo = (p: P) => <Icono {...p}><path d="M6 3h12v18l-3-2-3 2-3-2-3 2z" /><path d="M9 8h6M9 12h6" /></Icono>;
export const IcoSalir = (p: P) => <Icono {...p}><path d="M14 4h5a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-5M10 16l-4-4 4-4M6 12h10" /></Icono>;
export const IcoEspera = (p: P) => <Icono {...p}><path d="M7 4h10M7 20h10M8 4v3l4 5-4 5v3M16 4v3l-4 5 4 5v3" /></Icono>;
export const IcoOjo = (p: P) => <Icono {...p}><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></Icono>;
export const IcoOjoTachado = (p: P) => <Icono {...p}><path d="M10.6 5.1A10 10 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-2.6 3.5M6.6 6.6C3.7 8.4 2 12 2 12s3.6 7 10 7a9.7 9.7 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2M3 3l18 18" /></Icono>;

/** Íconos de DomiRuta (los PNG de imagenes/iconos), pintados del color del texto como en el programa de escritorio. */
export type NombreIconoDR = 'basura' | 'bodega' | 'calendario' | 'carrito' | 'categorias' | 'codigo' | 'editar' | 'foto' | 'lote'
  | 'lupa' | 'notas' | 'subir';

export function IconoDR({ nombre, tam = 24, className = '' }: { nombre: NombreIconoDR; tam?: number; className?: string }) {
  const url = `url(img/iconos/${nombre}.png)`;
  return (
    <span aria-hidden className={`inline-block shrink-0 bg-current ${className}`}
      style={{ width: tam, height: tam, WebkitMaskImage: url, maskImage: url, WebkitMaskSize: 'contain', maskSize: 'contain',
        WebkitMaskRepeat: 'no-repeat', maskRepeat: 'no-repeat', WebkitMaskPosition: 'center', maskPosition: 'center' }} />
  );
}
