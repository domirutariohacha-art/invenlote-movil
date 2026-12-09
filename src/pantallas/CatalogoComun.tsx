// Inventario › Catálogo común: los productos que ya tienen nombre y foto en InvenLote (por código de barras).
// La tienda marca los que vende, les pone su precio y los agrega de una vez. Nunca trae precios ni cantidades.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Boton, Mensaje, Tarjeta } from '../componentes/ui';
import { IconoDR } from '../componentes/iconos';
import { guardarCategoria, guardarProducto, listarCategorias, type Unidad } from '../nucleo/productos';
import { leerPesos, pesos, verPesos } from '../nucleo/pesos';
import { normalizar } from '../nucleo/catalogo';
import { bajarCatalogo, categoriaParecida, listarCatalogo, type EnCatalogo } from '../plataforma/catalogoComun';
import { Pagina } from './Mas';
import { FotoProducto } from './Productos';
import { textoError, useApp } from './contexto';

export function CatalogoComun() {
  const { db, usuario, catalogo, recargarCatalogo, avisar } = useApp();
  const [texto, setTexto] = useState('');
  const [lista, setLista] = useState<EnCatalogo[] | null>(null);
  const [hayMas, setHayMas] = useState(false);
  const [sinNube, setSinNube] = useState(false);
  const [cargando, setCargando] = useState(false);
  /** Los marcados, con el precio que les va poniendo (código → texto del precio). */
  const [marcados, setMarcados] = useState<Record<string, { k: EnCatalogo; precio: string }>>({});
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);

  async function traer(t: string, desde: number) {
    setCargando(true);
    const r = await listarCatalogo(t, desde, db);
    setCargando(false);
    if (r == null) { setSinNube(true); if (!desde) setLista([]); return; }
    setSinNube(false);
    setLista((l) => (desde ? [...(l ?? []), ...r] : r));
    setHayMas(r.length === 30);
  }
  // busca mientras escribe (espera un momento para no buscar en cada letra)
  useEffect(() => { const h = setTimeout(() => void traer(texto, 0), texto ? 400 : 0); return () => clearTimeout(h); }, [texto]); // eslint-disable-line react-hooks/exhaustive-deps
  // al abrir, trae al celular lo nuevo del catálogo; si llegó algo, la lista se vuelve a armar
  useEffect(() => { void bajarCatalogo(db).then((n) => { if (n) void traer(textoRef.current, 0); }); }, [db]); // eslint-disable-line react-hooks/exhaustive-deps
  const textoRef = useRef(texto);
  textoRef.current = texto;

  const yaLoTiene = (k: EnCatalogo) => !!catalogo.leerCodigo(k.codigo);
  const n = Object.keys(marcados).length;
  const marcar = (k: EnCatalogo) => setMarcados((m) => {
    const c = { ...m };
    if (c[k.codigo]) delete c[k.codigo]; else c[k.codigo] = { k, precio: '' };
    return c;
  });
  const visibles = useMemo(() => lista ?? [], [lista]);

  async function agregar() {
    setError('');
    const todos = Object.values(marcados);
    const sinPrecio = todos.find((x) => !(leerPesos(x.precio) > 0));
    if (sinPrecio) { setError(`Escriba el precio de venta de ${sinPrecio.k.nombre}`); return; }
    setGuardando(true);
    const listos: string[] = [];
    let actual = '';
    try {
      let cats = await listarCategorias(db);
      for (const { k, precio } of todos) {
        actual = k.nombre;
        if (yaLoTiene(k)) { listos.push(k.codigo); continue; }
        let categoriaId: string | null = categoriaParecida(k.categoria, cats) || null;
        if (!categoriaId && k.categoria?.trim()) {
          categoriaId = (await guardarCategoria(db, usuario, { nombre: k.categoria.trim() })).id;
          cats = await listarCategorias(db);
        }
        const unidad: Unidad = k.unidad === 'LB' || k.unidad === 'KG' ? k.unidad : 'UND';
        await guardarProducto(db, usuario, { nombre: k.nombre, codigo: k.codigo, categoriaId, unidad, precioVenta: leerPesos(precio), foto: k.foto,
          paca: k.paca && k.paca > 1 ? k.paca : null, codigoPaca: k.paca && k.paca > 1 ? k.codigo_paca : null });
        listos.push(k.codigo);
      }
      avisar(`Se agregaron ${todos.length} producto${todos.length === 1 ? '' : 's'}. Las cantidades se ponen al registrar la compra o en el conteo.`);
    } catch (e) {
      setError(`${actual}: ${textoError(e)}${listos.length ? ` (los otros ${listos.length} sí se agregaron)` : ''}`);
    } finally {
      // lo que alcanzó a entrar se desmarca, para que al intentar otra vez no se repita
      if (listos.length) {
        await recargarCatalogo();
        setMarcados((m) => { const c = { ...m }; for (const x of listos) delete c[x]; return c; });
      }
      setGuardando(false);
    }
  }

  return (
    <Pagina titulo="Catálogo común">
      <Tarjeta>
        <p className="text-[14px]">Productos que ya tienen nombre y foto en InvenLote. Marque los que vende, póngales su precio y agréguelos de una vez.</p>
        <p className="mt-1 text-[13px] text-suave">No trae precios ni cantidades: eso es de cada tienda.</p>
      </Tarjeta>
      <div className="relative">
        <span className="pointer-events-none absolute top-3 left-3 text-suave"><IconoDR nombre="lupa" tam={22} /></span>
        <input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Buscar por nombre, categoría o código" aria-label="Buscar en el catálogo"
          className="h-12 w-full rounded-m border border-borde bg-white pr-3 pl-11 text-[16px] outline-none focus:outline-2 focus:outline-azul" />
      </div>
      {sinNube && <Mensaje tipo="error">No se pudo abrir el catálogo. Revise que tenga internet e intente otra vez.</Mensaje>}
      {lista && !lista.length && !sinNube && !cargando && (
        <p className="py-8 text-center text-[14px] text-suave">{texto ? 'No hay nada con ese nombre en el catálogo.' : 'El catálogo todavía está vacío.'}</p>
      )}
      <ul className="flex flex-col gap-2" aria-label="Productos del catálogo">
        {visibles.map((k) => {
          const tiene = yaLoTiene(k);
          const m = marcados[k.codigo];
          return (
            <li key={k.codigo} className="rounded-m bg-white p-3 shadow-[0_1px_4px_rgba(0,0,0,.06)]" data-prueba="item-catalogo">
              <button type="button" disabled={tiene} onClick={() => marcar(k)} aria-pressed={!!m} aria-label={`${m ? 'Quitar' : 'Marcar'} ${k.nombre}`}
                className="flex w-full items-center gap-3 text-left disabled:opacity-60">
                <FotoProducto foto={k.foto} tam={56} />
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{k.nombre}</span>
                  <span className="block text-[13px] text-suave">{[k.categoria, k.paca ? `paca de ${k.paca}` : null, k.unidad === 'LB' ? 'por libra' : k.unidad === 'KG' ? 'por kilo' : null].filter(Boolean).join(' · ')}</span>
                  {tiene && <span className="block text-[13px] font-semibold text-exito">Ya está en su tienda</span>}
                </span>
                {!tiene && (
                  <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-[5px] border-2 text-[15px] font-bold ${m ? 'border-azul bg-azul text-white' : 'border-borde'}`} aria-hidden="true">
                    {m ? '✓' : ''}</span>
                )}
              </button>
              {m && (
                <label className="mt-2 flex items-center gap-2">
                  <span className="text-[14px] font-semibold">Precio de venta{k.unidad === 'LB' ? ' por libra' : k.unidad === 'KG' ? ' por kilo' : ''}</span>
                  <input value={verPesos(m.precio)} inputMode="numeric" placeholder="$ 0" aria-label={`Precio de ${k.nombre}`} autoFocus
                    onChange={(e) => { setError(''); setMarcados((x) => ({ ...x, [k.codigo]: { k, precio: e.target.value } })); }}
                    className="h-11 min-w-0 flex-1 rounded-m border border-borde bg-white px-3 text-right text-[16px] outline-none focus:outline-2 focus:outline-azul" />
                </label>
              )}
            </li>
          );
        })}
      </ul>
      {cargando && <p className="text-center text-[14px] text-suave">Cargando…</p>}
      {hayMas && !cargando && <Boton variante="secundario" ancho onClick={() => void traer(texto, visibles.length)}>Ver más</Boton>}
      {n > 0 && (
        <div className="sticky bottom-0 -mx-3 flex flex-col gap-2 bg-fondo px-3 pt-2 pb-3">
          {error && <Mensaje tipo="error">{error}</Mensaje>}
          <Boton variante="principal" ancho disabled={guardando} onClick={agregar}>
            {guardando ? 'Agregando…' : `Agregar ${n} a mi tienda`}</Boton>
        </div>
      )}
    </Pagina>
  );
}
