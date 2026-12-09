// Anillo de avance con la nube y el servidor: la flecha baja cuando se descarga y sube cuando se envía.
// Con un número (0 a 100) el anillo se llena; sin número (no se sabe cuánto falta) da vueltas un pedazo de anillo.
// Al terminar, la flecha se cambia por un chulo verde. Colores del manual: azul al bajar, azul profundo al subir.

const R = 72;
const VUELTA = 2 * Math.PI * R;

export type ModoNube = 'bajar' | 'subir';

export function ProgresoNube({ modo, progreso, listo = false, tam = 160, texto }:
  { modo: ModoNube; progreso: number | null; listo?: boolean; tam?: number; texto?: string }) {
  const color = listo ? 'var(--color-exito)' : modo === 'bajar' ? 'var(--color-azul)' : 'var(--color-azul-profundo)';
  const pct = progreso == null ? null : Math.max(0, Math.min(100, progreso));
  const lleno = listo ? 100 : pct;
  const titulo = listo ? 'Listo' : modo === 'bajar' ? 'Descargando' : 'Enviando a la nube';
  return (
    <div className="flex flex-col items-center" role="progressbar" aria-label={titulo}
      aria-valuemin={0} aria-valuemax={100} aria-valuenow={lleno ?? undefined} data-prueba="progreso-nube">
      <div className="relative" style={{ width: tam, height: tam }}>
        <svg viewBox="0 0 160 160" className={`absolute inset-0 h-full w-full ${lleno == null ? 'nube-girando' : ''}`} aria-hidden="true">
          <circle cx="80" cy="80" r={R} fill="none" stroke="var(--color-linea, #E3E7ED)" strokeWidth="6" />
          <circle cx="80" cy="80" r={R} fill="none" stroke={color} strokeWidth="6" strokeLinecap="round"
            strokeDasharray={VUELTA} strokeDashoffset={lleno == null ? VUELTA * 0.72 : VUELTA - (lleno / 100) * VUELTA}
            style={{ transform: 'rotate(-90deg)', transformOrigin: '50% 50%', transition: 'stroke-dashoffset .25s linear, stroke .3s ease' }} />
        </svg>
        <svg viewBox="0 0 100 105" className="absolute" style={{ inset: tam * 0.18 }} fill="none" aria-hidden="true">
          {/* la nube */}
          <path d="M33 56H26C16.5 56 10 49 10 39.5C10 30.5 17 23.5 26 23.5C27.5 23.5 29 23.8 30.2 24.2C33.8 15.8 41.5 10.5 50.5 10.5C59.5 10.5 67.2 15.8 70.8 24.2C72 23.8 73.5 23.5 75 23.5C84 23.5 91 30.5 91 39.5C91 49 84.5 56 75 56H67"
            stroke="var(--color-texto, #1F2933)" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
          {/* la flecha (o el chulo al terminar) */}
          {listo ? (
            <g>
              <circle cx="50" cy="52" r="13" fill="var(--color-exito)" />
              <path d="M44 52L48.5 56.5L56.5 47.5" stroke="#fff" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
            </g>
          ) : (
            <g className={modo === 'bajar' ? 'nube-baja' : 'nube-sube'} style={{ transformOrigin: '50px 52px' }}>
              <path d="M45 36H55V54H62L50 67L38 54H45Z" stroke={color} strokeWidth="4.2" strokeLinejoin="round" strokeLinecap="round" />
            </g>
          )}
          {/* el servidor */}
          <g stroke="var(--color-texto, #1F2933)">
            <rect x="27" y="72" width="46" height="12" rx="2.5" strokeWidth="4" />
            <rect x="27" y="84" width="46" height="12" rx="2.5" strokeWidth="4" />
            <line x1="46" y1="78" x2="67" y2="78" strokeWidth="3" strokeLinecap="round" />
            <line x1="46" y1="90" x2="67" y2="90" strokeWidth="3" strokeLinecap="round" />
          </g>
          {[[33.5, 78], [39.5, 78], [33.5, 90], [39.5, 90]].map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r="2" fill={color} className={listo ? '' : `nube-luz nube-luz-${i}`} />
          ))}
        </svg>
      </div>
      <p className="mt-3 text-[28px] font-bold tabular-nums leading-none text-texto">{listo ? '100 %' : pct == null ? '' : `${Math.round(pct)} %`}</p>
      <p className={`mt-1 text-[14px] font-semibold ${listo ? 'text-exito' : 'text-azul'}`}>{texto ?? titulo}</p>
    </div>
  );
}
