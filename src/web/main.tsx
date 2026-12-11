import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../estilos.css';
import Tienda from './Tienda';

createRoot(document.getElementById('root')!).render(<StrictMode><Tienda /></StrictMode>);
