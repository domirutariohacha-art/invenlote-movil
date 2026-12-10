import { useEffect, useState } from 'react';
import { Barra } from './ui';
import { IcoSalir } from './iconos';
import { useApp } from '../pantallas/contexto';
import { usarEscritorio } from '../plataforma/pantalla';

const hora = () => new Date().toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit' });

/** Barra de las pantallas principales: menú (☰), título, quién está y botón para cambiar de persona. */
export function Cabecera({ titulo }: { titulo: string }) {
  const { usuario, tienda, salir, abrirMenu } = useApp();
  const escritorio = usarEscritorio();
  const [ahora, setAhora] = useState(hora);
  useEffect(() => {
    if (!escritorio) return;
    const h = window.setInterval(() => setAhora(hora()), 30_000);
    return () => window.clearInterval(h);
  }, [escritorio]);

  // en el computador, como en DomiRuta: la tienda y la hora, quién atiende y el botón Salir a la vista
  if (escritorio) {
    return (
      <Barra titulo={titulo} derecha={
        <div className="flex items-center gap-5 pr-2 text-[13.5px]">
          <span className="text-white/85">{tienda.tienda} · {ahora}</span>
          <span>{usuario.nombre} · {usuario.rol === 'ADMIN' ? 'Administrador' : 'Cajero'}</span>
          <button onClick={salir} title="Cambiar de persona"
            className="min-h-9 rounded-m bg-white px-4 font-titulo text-[13.5px] font-semibold text-azul-profundo">Salir</button>
        </div>
      } />
    );
  }
  return (
    <Barra titulo={titulo} alMenu={abrirMenu} derecha={
      <button onClick={salir} className="flex h-12 items-center gap-1.5 px-2 text-[13px]" aria-label={`Salir (${usuario.nombre})`}>
        <span className="max-w-24 truncate">{usuario.nombre}</span>
        <IcoSalir tam={20} />
      </button>
    } />
  );
}
