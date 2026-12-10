import { Boton, Cubo } from '../componentes/ui';

// 'entrar' / 'correo': la pantalla única que reconoce a cada persona por su cuenta.
// Los demás caminos quedan para volver de Google o desde otras pantallas.
export type Camino = 'entrar' | 'correo' | 'codigo' | 'crear' | 'cuenta' | 'familia' | 'tendera';

export default function Bienvenida({ alEscoger }: { alEscoger: (c: Camino) => void }) {
  return (
    <main className="flex min-h-full flex-col bg-fondo px-4 pt-12 pb-seguro">
      <div className="flex flex-1 flex-col items-center justify-center text-center">
        <Cubo tam={88} />
        <h1 className="mt-4 font-titulo text-[32px] font-bold tracking-[-0.02em]">
          <span className="text-azul">Inven</span><span className="text-naranja">Lote</span>
        </h1>
        <p className="mt-2 max-w-72 text-[15px] text-suave">La caja de su tienda. Vende aunque no haya internet.</p>
      </div>
      <div className="flex flex-col gap-3">
        <Boton variante="principal" ancho onClick={() => alEscoger('entrar')}>Entrar con Google</Boton>
        <Boton variante="secundario" ancho onClick={() => alEscoger('correo')}>Entrar con correo y contraseña</Boton>
        <Boton variante="texto" ancho onClick={() => alEscoger('codigo')}>Me dieron un código de 8 números</Boton>
        <p className="text-center text-[13px] text-suave">La dueña, la tendera y la familia entran igual: el sistema sabe quién es cada uno por su cuenta.</p>
      </div>
    </main>
  );
}
