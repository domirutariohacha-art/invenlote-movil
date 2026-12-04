import { Barra } from './ui';
import { IcoSalir } from './iconos';
import { useApp } from '../pantallas/contexto';

/** Barra de las pantallas principales: menú (☰), título, quién está y botón para cambiar de persona. */
export function Cabecera({ titulo }: { titulo: string }) {
  const { usuario, salir, abrirMenu } = useApp();
  return (
    <Barra titulo={titulo} alMenu={abrirMenu} derecha={
      <button onClick={salir} className="flex h-12 items-center gap-1.5 px-2 text-[13px]" aria-label={`Salir (${usuario.nombre})`}>
        <span className="max-w-24 truncate">{usuario.nombre}</span>
        <IcoSalir tam={20} />
      </button>
    } />
  );
}
