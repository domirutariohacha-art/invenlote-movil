import { useEffect, useState } from 'react';
import { Boton, Campo, Logo, Mensaje, Tarjeta, Teclado } from '../componentes/ui';
import { crearUsuario, entrar, listarUsuarios, type Usuario } from '../nucleo/usuarios';
import type { Db } from '../nucleo/db';
import { textoError } from './contexto';
import { PRIORIDAD, usarAtras } from '../plataforma/atras';

/** Cada persona escoge su nombre y escribe su PIN (sirve sin internet). */
export default function EntrarPin({ db, tienda, esCelularAdmin, alEntrar, alActualizar }:
  { db: Db; tienda: string; esCelularAdmin: boolean; alEntrar: (u: Usuario) => void; alActualizar: () => Promise<void> }) {
  const [usuarios, setUsuarios] = useState<Usuario[]>([]);
  const [quien, setQuien] = useState<Usuario | null>(null);
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [cargando, setCargando] = useState(false);
  usarAtras(PRIORIDAD.pantalla, () => { setQuien(null); setPin(''); setError(''); }, !!quien);

  const leer = () => listarUsuarios(db).then((l) => setUsuarios(l.filter((u) => u.activo)));
  useEffect(() => { void leer(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function tocar(t: string) {
    setError('');
    const nuevo = t === '⌫' ? pin.slice(0, -1) : (pin + t).slice(0, 6);
    setPin(nuevo);
    if (quien && nuevo.length >= 4) {
      try {
        alEntrar(await entrar(db, quien.usuario, nuevo));
      } catch (e) {
        if (nuevo.length === 6) {
          setError(textoError(e));
          setPin('');
        }
      }
    }
  }

  async function actualizar() {
    setCargando(true);
    setError('');
    try {
      await alActualizar();
      await leer();
    } catch (e) {
      setError(textoError(e));
    } finally {
      setCargando(false);
    }
  }

  return (
    <main className="flex min-h-full flex-col gap-4 bg-fondo p-4 pt-6 pb-seguro">
      <div className="flex flex-col items-center gap-1">
        <Logo tam={36} />
        <p className="text-[14px] text-suave">{tienda}</p>
      </div>
      {!quien ? (
        <>
          <h2 className="font-titulo text-[18px] font-semibold">¿Quién va a usar la caja?</h2>
          <ul className="flex flex-col gap-2">
            {usuarios.map((u) => (
              <li key={u.id}>
                <button onClick={() => { setQuien(u); setPin(''); }}
                  className="flex min-h-14 w-full items-center justify-between rounded-m bg-white px-4 text-left shadow-[0_2px_8px_rgba(0,0,0,.08)]">
                  <span className="font-semibold">{u.nombre}</span>
                  <span className="text-[13px] text-suave">{u.rol === 'ADMIN' ? 'Administrador' : 'Cajero'}</span>
                </button>
              </li>
            ))}
          </ul>
          {usuarios.length === 0 && !esCelularAdmin && (
            <Mensaje tipo="info">Todavía no hay usuarios en este celular. La administradora debe crearle uno y luego usted oprime «Actualizar».</Mensaje>
          )}
          {usuarios.length === 0 && esCelularAdmin && <CrearDueno db={db} alCrear={leer} />}
          {error && <Mensaje tipo="error">{error}</Mensaje>}
          <Boton variante="texto" onClick={actualizar} disabled={cargando}>{cargando ? 'Actualizando…' : 'Actualizar usuarios'}</Boton>
        </>
      ) : (
        <>
          <div className="text-center">
            <p className="font-titulo text-[18px] font-semibold">{quien.nombre}</p>
            <p className="text-[14px] text-suave">Escriba su PIN</p>
            <div className="my-3 flex justify-center gap-3" aria-label={`${pin.length} números escritos`}>
              {Array.from({ length: 6 }, (_, i) => (
                <span key={i} className={`h-3.5 w-3.5 rounded-full ${i < pin.length ? 'bg-azul' : 'border-2 border-borde'}`} />
              ))}
            </div>
            {error && <Mensaje tipo="error">{error}</Mensaje>}
          </div>
          <Teclado alTocar={tocar} />
          {pin.length >= 4 && pin.length < 6 && (
            <Boton variante="secundario" ancho onClick={async () => {
              try { alEntrar(await entrar(db, quien.usuario, pin)); } catch (e) { setError(textoError(e)); setPin(''); }
            }}>Entrar</Boton>
          )}
          <Boton variante="texto" onClick={() => { setQuien(null); setError(''); }}>No soy yo</Boton>
        </>
      )}
    </main>
  );
}

/** Si la tienda quedó sin usuarios (por ejemplo, se cortó al crearla), la administradora crea el suyo aquí. */
function CrearDueno({ db, alCrear }: { db: Db; alCrear: () => void }) {
  const [d, setD] = useState({ nombre: '', usuario: '', pin: '' });
  const [error, setError] = useState('');
  async function crear() {
    setError('');
    try {
      await crearUsuario(db, null, { ...d, rol: 'ADMIN' });
      alCrear();
    } catch (e) {
      setError(textoError(e));
    }
  }
  return (
    <Tarjeta className="flex flex-col gap-3">
      <p className="text-[14px] text-suave">Esta tienda no tiene usuarios en este celular. Si ya tenía, oprima primero «Actualizar usuarios». Si no, cree el suyo:</p>
      <Campo etiqueta="Su nombre" value={d.nombre} onChange={(e) => setD({ ...d, nombre: e.target.value })} />
      <Campo etiqueta="Usuario" value={d.usuario} autoCapitalize="none" onChange={(e) => setD({ ...d, usuario: e.target.value })} />
      <Campo etiqueta="PIN" type="password" inputMode="numeric" maxLength={6} value={d.pin}
        onChange={(e) => setD({ ...d, pin: e.target.value.replace(/\D/g, '') })} />
      {error && <Mensaje tipo="error">{error}</Mensaje>}
      <Boton variante="principal" ancho onClick={crear}>Crear mi usuario</Boton>
    </Tarjeta>
  );
}
