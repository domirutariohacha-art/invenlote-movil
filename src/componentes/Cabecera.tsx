import { Barra } from './ui';
import { IcoSalir } from './iconos';
import { useApp } from '../pantallas/contexto';

/** Barra de las pestañas principales: título, quién está y botón para cambiar de persona. */
export function Cabecera({ titulo }: { titulo: string }) {
  const { usuario, salir } = useApp();
  return (
    <Barra titulo={titulo} derecha={
      <button onClick={salir} className="flex h-12 items-center gap-1.5 px-2 text-[13px]" aria-label={`Salir (${usuario.nombre})`}>
        <span className="max-w-28 truncate">{usuario.nombre}</span>
        <IcoSalir tam={20} />
      </button>
    } />
  );
}
