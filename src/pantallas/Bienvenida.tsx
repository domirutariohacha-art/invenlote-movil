import { Boton, Cubo } from '../componentes/ui';

export type Camino = 'crear' | 'codigo' | 'cuenta' | 'familia' | 'tendera';

export default function Bienvenida({ alEscoger }: { alEscoger: (c: Camino) => void }) {
  return (
    <main className="flex min-h-full flex-col bg-fondo px-4 pt-12 pb-seguro">
      <div className="flex flex-1 flex-col items-center justify-center text-center">
        <Cubo tam={88} />
        <h1 className="mt-4 font-titulo text-[32px] font-bold tracking-[-0.02em]">
          <span className="text-azul">Inven</span><span className="text-naranja">Lote</span>
        </h1>
        <p className="mt-2 max-w-72 text-[15px] text-suave">La caja de su tienda en el celular. Vende aunque no haya internet.</p>
      </div>
      <div className="flex flex-col gap-3">
        <Boton variante="principal" ancho onClick={() => alEscoger('crear')}>Soy la administradora: crear mi tienda</Boton>
        <Boton variante="secundario" ancho onClick={() => alEscoger('codigo')}>Me dieron un código</Boton>
        <Boton variante="secundario" ancho onClick={() => alEscoger('tendera')}>Soy tendera: entrar con Google</Boton>
        <Boton variante="texto" ancho onClick={() => alEscoger('cuenta')}>Ya tengo mi tienda: entrar con Google o con mi correo</Boton>
        <Boton variante="texto" ancho onClick={() => alEscoger('familia')}>Soy de la familia de la dueña</Boton>
      </div>
    </main>
  );
}
