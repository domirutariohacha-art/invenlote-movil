// «Es un equipo prestado» (solo en el computador). Lo escogido se recuerda mientras la página va a Google y vuelve.
import { esComputador } from '../plataforma/equipo';

const CLAVE = 'entrar_prestado';
export const leerPrestado = () => { try { return sessionStorage.getItem(CLAVE) === '1'; } catch { return false; } };
export const anotarPrestado = (v: boolean) => { try { sessionStorage.setItem(CLAVE, v ? '1' : '0'); } catch { /* nada */ } };

export function CasillaPrestado({ valor, cambiar }: { valor: boolean; cambiar: (v: boolean) => void }) {
  if (!esComputador()) return null;
  return (
    <label className="flex min-h-12 items-start gap-3 rounded-m bg-white px-4 py-3 text-[14px]">
      <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-azul" checked={valor}
        onChange={(e) => { cambiar(e.target.checked); anotarPrestado(e.target.checked); }} />
      <span><b>Es un equipo prestado.</b> Al salir, o si pasa una hora sin usarlo, se borra todo lo de la tienda de este computador.</span>
    </label>
  );
}
