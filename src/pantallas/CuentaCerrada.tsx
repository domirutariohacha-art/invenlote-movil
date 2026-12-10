// Cerraron la cuenta de este equipo desde otro equipo (por ejemplo, la dueña desde su celular).
// Lo que no se alcanzó a enviar sigue guardado: si entra otra vez con su cuenta, se envía.
import { useEffect, useState } from 'react';
import { Boton, Cubo, Mensaje, Tarjeta } from '../componentes/ui';
import type { Db } from '../nucleo/db';
import { cosasSinEnviar } from '../nucleo/equipo';
import { borrarEquipo } from '../plataforma/equipo';
import { vueltaPendiente } from '../plataforma/google';
import EntrarCuenta from './EntrarCuenta';

export default function CuentaCerrada({ db, alEntrar }: { db: Db; alEntrar: () => void }) {
  const [entrando, setEntrando] = useState(() => vueltaPendiente() === 'cuenta');
  const [pendientes, setPendientes] = useState(0);
  useEffect(() => { void cosasSinEnviar(db).then(setPendientes); }, [db]);

  if (entrando) return <EntrarCuenta db={db} alVolver={() => setEntrando(false)} alTerminar={alEntrar} />;

  const borrar = () => {
    const texto = pendientes > 0
      ? `Hay ${pendientes} cosas sin enviar a la nube. Si borra el equipo, se pierden. ¿Borrar de todos modos?`
      : 'Se borra todo lo de la tienda de este equipo. ¿Seguir?';
    if (window.confirm(texto)) void borrarEquipo(db);
  };

  return (
    <main className="flex min-h-full flex-col gap-4 bg-fondo px-4 pt-12 pb-seguro">
      <div className="flex flex-col items-center gap-3 text-center">
        <Cubo tam={56} />
        <h1 className="font-titulo text-[22px] font-bold">Se cerró la sesión en este equipo</h1>
        <p className="max-w-80 text-[15px] text-suave">La cuenta se cerró desde otro equipo. Para seguir usando la caja aquí, entre otra vez con su cuenta.</p>
      </div>
      {pendientes > 0 && (
        <Mensaje tipo="info">Hay {pendientes} cosas guardadas aquí que no se han enviado. Al entrar otra vez se envían.</Mensaje>
      )}
      <Tarjeta className="flex flex-col gap-3">
        <Boton variante="principal" ancho onClick={() => setEntrando(true)}>Entrar otra vez</Boton>
        <Boton variante="peligro" ancho onClick={borrar}>Borrar este equipo</Boton>
      </Tarjeta>
    </main>
  );
}
