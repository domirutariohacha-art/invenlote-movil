import { useState } from 'react';
import { IcoCaja, IcoCarrito, IcoMenu, IcoReloj } from '../componentes/iconos';
import Vender from './Vender';
import Productos from './Productos';
import Turno from './Turno';
import Mas from './Mas';

const PESTANAS = [
  { id: 'vender', texto: 'Vender', Ico: IcoCarrito },
  { id: 'productos', texto: 'Productos', Ico: IcoCaja },
  { id: 'turno', texto: 'Turno', Ico: IcoReloj },
  { id: 'mas', texto: 'Más', Ico: IcoMenu },
] as const;

export type Pestana = (typeof PESTANAS)[number]['id'];

/** Pantalla principal con el menú de abajo (máximo 4 destinos, el activo en azul). */
export default function Principal() {
  const [pestana, setPestana] = useState<Pestana>('vender');
  return (
    <div className="flex h-full flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto">
        {pestana === 'vender' && <Vender irA={setPestana} />}
        {pestana === 'productos' && <Productos />}
        {pestana === 'turno' && <Turno />}
        {pestana === 'mas' && <Mas />}
      </div>
      <nav className="flex border-t border-linea bg-white pb-[env(safe-area-inset-bottom)]" aria-label="Menú">
        {PESTANAS.map(({ id, texto, Ico }) => (
          <button key={id} onClick={() => setPestana(id)} aria-current={pestana === id ? 'page' : undefined}
            className={`flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[12px] font-semibold
              ${pestana === id ? 'text-azul' : 'text-suave'}`}>
            <Ico />
            {texto}
          </button>
        ))}
      </nav>
    </div>
  );
}
