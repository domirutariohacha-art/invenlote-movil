import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './estilos.css';

// En desarrollo, ?demo abre una tienda de ejemplo sin nube (y ?demo=nuevo un celular recién instalado).
const demo = import.meta.env.DEV ? new URLSearchParams(location.search).get('demo') : null;
const abrirDb = demo !== null
  ? () => import('./plataforma/dbDemo').then((m) => m.abrirDbDemo(demo === 'nuevo'))
  : undefined;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App {...(abrirDb ? { abrirDb } : {})} />
  </StrictMode>,
);
