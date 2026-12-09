import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './estilos.css';
import { escucharAtras } from './plataforma/atras';
import { prepararBarras } from './plataforma/barras';

escucharAtras();
void prepararBarras();

// En desarrollo, ?demo abre una tienda de ejemplo sin nube (y ?demo=nuevo un celular recién instalado).
const demo = import.meta.env.DEV ? new URLSearchParams(location.search).get('demo') : null;
const abrirDb = demo !== null
  ? () => import('./plataforma/dbDemo').then((m) => m.abrirDbDemo(demo === 'nuevo', demo === 'familia'))
  : undefined;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <div className="barra-estado" aria-hidden />
    <App {...(abrirDb ? { abrirDb } : {})} />
  </StrictMode>,
);
