// Íconos escogidos por el dueño (trazos exactos de Iconify: hugeicons, griddy, boxicons, clarity, fluent, arcticons, ic, carbon).
// Toman el color del texto (currentColor). El de WhatsApp es el logo oficial a color (como los de Excel y PDF).
import type { ReactNode } from 'react';

type P = { tam?: number; className?: string };
function Svg({ tam = 24, caja = 24, className = '', children }: P & { caja?: number; children: ReactNode }) {
  return <svg width={tam} height={tam} viewBox={`0 0 ${caja} ${caja}`} className={className} aria-hidden>{children}</svg>;
}
const linea = { fill: 'none', stroke: 'currentColor', strokeLinecap: 'round', strokeLinejoin: 'round', strokeWidth: 1.5 } as const;

/** Campana (hugeicons notification-01). */
export const IcoCampanaNueva = (p: P) => (
  <Svg {...p}><path {...linea} d="M15.5 18a3.5 3.5 0 1 1-7 0m10.731 0H4.77a1.769 1.769 0 0 1-1.25-3.02l.602-.603A3 3 0 0 0 5 12.256V9.5a7 7 0 0 1 14 0v2.756a3 3 0 0 0 .879 2.121l.603.603a1.77 1.77 0 0 1-1.25 3.02" /></Svg>
);

/** Campana con punto: hay algo nuevo (griddy notification-new). */
export const IcoCampanaConAviso = (p: P) => (
  <Svg {...p}><path fill="currentColor" fillRule="evenodd" clipRule="evenodd" d="m18.5 12.45l1.5 2.6V19h-4.325c-.35 1.71-1.865 3-3.675 3a3.76 3.76 0 0 1-3.675-3H4v-3.95l1.5-2.6V8.5C5.5 4.915 8.415 2 12 2h.5v1.5H12c-2.755 0-5 2.245-5 5v4.355l-1.5 2.6v2.05h13v-2.05l-1.5-2.6V9.5h1.5zM9.89 19c.31.87 1.135 1.5 2.11 1.5h.005c.975 0 1.8-.63 2.11-1.5zM20 5a3 3 0 1 1-6 0a3 3 0 0 1 6 0" /></Svg>
);

/** Menú con punto: hay algo nuevo adentro (boxicons menu-notification). */
export const IcoMenuConAviso = (p: P) => (
  <Svg {...p}><path fill="currentColor" d="M3 5h11v2H3zm0 6h18v2H3zm0 6h18v2H3zM19 2a3 3 0 1 0 0 6a3 3 0 1 0 0-6" /></Svg>
);

/** Mensaje con aviso: un pedido o una pregunta (hugeicons chat-notification-01). */
export const IcoMensaje = (p: P) => (
  <Svg {...p}><g {...linea}><path d="M7.5 9h9m-9 4H13m9-8.5a2.5 2.5 0 1 1-5 0a2.5 2.5 0 0 1 5 0" /><path d="M13.97 3.019a104 104 0 0 0-6.214.07c-2.44.104-3.66.156-4.626 1.128c-.965.973-1.007 2.16-1.09 4.533a64 64 0 0 0 0 4.5c.083 2.373.125 3.56 1.09 4.532c.965.973 2.186 1.025 4.626 1.13l.244.01v2.348a.73.73 0 0 0 1.205.554l2.18-1.869c.547-.47.821-.704 1.147-.828s.696-.131 1.437-.145q1.171-.023 2.275-.07c2.44-.105 3.66-.157 4.626-1.13c.965-.972 1.007-2.159 1.09-4.532a64 64 0 0 0 .023-3.75" /></g></Svg>
);

/** Conversación con aviso (hugeicons message-notification-01). */
export const IcoConversacion = (p: P) => (
  <Svg {...p}><g fill="none" stroke="currentColor" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M21.886 10.275q.051.345.074.697c.053.83.053 1.69 0 2.52c-.274 4.242-3.606 7.621-7.79 7.9c-.713.047-1.441.109-2.17.109c-1.595 0-3.049-.137-4.555-.71c0 0-1.884 1.468-3.745 1.168c-.39-.063-.585-.095-.7-.325s.008-.458.25-.916c.41-.77.672-1.544.55-2.387c-.063-.442-.296-.834-.524-1.217l-.01-.02c-.64-1.075-1.141-2.297-1.226-3.602a20 20 0 0 1 0-2.52c.274-4.243 3.606-7.622 7.79-7.9a33 33 0 0 1 3.498-.045M8.75 15.001h6.5m-6.5-5h3.5" /><path d="M22 5.001a3 3 0 1 1-6 0a3 3 0 0 1 6 0Z" /></g></Svg>
);

/** Carrito (clarity shopping-cart-line). */
export const IcoCarritoNuevo = (p: P) => (
  <Svg {...p} caja={36}>
    <circle cx="13.33" cy="29.75" r="2.25" fill="currentColor" /><circle cx="27" cy="29.75" r="2.25" fill="currentColor" />
    <path fill="currentColor" d="M33.08 5.37a1 1 0 0 0-.77-.37H11.49l.65 2H31l-2.67 12h-15L8.76 4.53a1 1 0 0 0-.66-.65L4 2.62a1 1 0 1 0-.59 1.92L7 5.64l4.59 14.5l-1.64 1.34l-.13.13A2.66 2.66 0 0 0 9.74 25A2.75 2.75 0 0 0 12 26h16.69a1 1 0 0 0 0-2H11.84a.67.67 0 0 1-.56-1l2.41-2h15.44a1 1 0 0 0 1-.78l3.17-14a1 1 0 0 0-.22-.85" />
  </Svg>
);

/** Bolsa con chulo: pedidos hechos (fluent shopping-bag-checkmark). */
export const IcoBolsaLista = (p: P) => (
  <Svg {...p} caja={48}><path fill="currentColor" d="M20 4a6 6 0 0 0-6 6v4h-3.5A2.5 2.5 0 0 0 8 16.5v21a6.5 6.5 0 0 0 6.5 6.5h10.12a13 13 0 0 1-1.88-2.5H14.5a4 4 0 0 1-4-4v-21H27v7.544c.78-.5 1.618-.919 2.5-1.244v-6.3h8v5.977c.874.243 1.71.576 2.5.987V16.5a2.5 2.5 0 0 0-2.5-2.5H34v-4a6 6 0 0 0-10-4.472A5.98 5.98 0 0 0 20 4m11.5 10H26v-4a6 6 0 0 0-.514-2.434A3.5 3.5 0 0 1 31.5 10zm-8-4v4h-7v-4a3.5 3.5 0 1 1 7 0M45 35c0 6.075-4.925 11-11 11s-11-4.925-11-11s4.925-11 11-11s11 4.925 11 11m-4.293-4.707a1 1 0 0 0-1.414 0L32 37.586l-3.293-3.293a1 1 0 0 0-1.414 1.414l4 4a1 1 0 0 0 1.414 0l8-8a1 1 0 0 0 0-1.414" /></Svg>
);

/** Tienda (arcticons google-my-business). */
export const IcoTiendaNueva = (p: P) => (
  <Svg {...p} caja={48}><g fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5}>
    <path d="M14.25 19.557H24V7.094h-8.142z" />
    <path d="M15.858 7.094H9.142a2 2 0 0 0-1.941 1.52L4.5 19.557h9.75m9.75 0a4.875 4.875 0 0 1-9.75 0m0 0a4.875 4.875 0 0 1-9.75 0m29.25 0H24V7.094h8.142zM32.142 7.094h6.716a2 2 0 0 1 1.941 1.52L43.5 19.557h-9.75m-9.75 0a4.875 4.875 0 0 0 9.75 0m0 0a4.875 4.875 0 0 0 9.75 0" />
    <path d="M7.325 23.977v14.93a2 2 0 0 0 2 2h29.35a2 2 0 0 0 2-2v-14.93" />
    <path d="M33.5 33.569h3.956a3.977 3.977 0 0 1-3.88 4.072l-.077.001a4.073 4.073 0 1 1 0-8.147a4 4 0 0 1 2.02.536" />
  </g></Svg>
);

/** Maletín: el negocio (ic round-business-center). */
export const IcoNegocio = (p: P) => (
  <Svg {...p}><path fill="currentColor" d="M13 16h-2c-.55 0-1-.45-1-1H3.01v4c0 1.1.9 2 2 2H19c1.1 0 2-.9 2-2v-4h-7c0 .55-.45 1-1 1m7-9h-4c0-2.21-1.79-4-4-4S8 4.79 8 7H4c-1.1 0-2 .9-2 2v3c0 1.11.89 2 2 2h6v-1c0-.55.45-1 1-1h2c.55 0 1 .45 1 1v1h6c1.1 0 2-.9 2-2V9c0-1.1-.9-2-2-2M10 7c0-1.1.9-2 2-2s2 .9 2 2H9.99z" /></Svg>
);

/** Tienda con +: crear la tienda o la página (ic baseline-add-business). */
export const IcoAgregarNegocio = (p: P) => (
  <Svg {...p}><path fill="currentColor" d="M15 17h2v-3h1v-2l-1-5H2l-1 5v2h1v6h9v-6h4zm-6 1H4v-4h5zM2 4h15v2H2z" /><path fill="currentColor" d="M20 18v-3h-2v3h-3v2h3v3h2v-3h3v-2z" /></Svg>
);

/** WhatsApp: el logo oficial a color (no se recolorea). */
export const IcoWhatsapp = ({ tam = 22, className = '' }: P) => (
  <svg width={tam} height={tam} viewBox="0 0 128 129" fill="none" className={className} aria-hidden>
    <path d="M2.73155 63.728C2.72855 74.5665 5.56055 85.1495 10.9456 94.4775L2.21655 126.348L34.8326 117.796C43.8537 122.707 53.9613 125.281 64.2326 125.281H64.2596C98.1671 125.281 125.769 97.69 125.783 63.7765C125.79 47.3429 119.396 31.89 107.779 20.264C96.1636 8.63895 80.7161 2.23345 64.2571 2.22595C30.3456 2.22595 2.74605 29.816 2.73205 63.728" fill="url(#wa-a)" />
    <path d="M0.535 63.708C0.5315 74.9365 3.465 85.898 9.042 95.56L0 128.574L33.7855 119.715C43.0945 124.79 53.5755 127.466 64.2405 127.47H64.268C99.392 127.47 127.985 98.8865 128 63.759C128.006 46.735 121.382 30.7265 109.35 18.684C97.3165 6.643 81.3165 0.007 64.268 0C29.138 0 0.549 28.58 0.535 63.708ZM20.6555 93.896L19.394 91.8935C14.091 83.4615 11.292 73.7175 11.296 63.712C11.307 34.5145 35.069 10.76 64.288 10.76C78.438 10.766 91.736 16.282 101.738 26.29C111.74 36.299 117.243 49.604 117.24 63.755C117.227 92.9525 93.464 116.71 64.268 116.71H64.247C54.7405 116.705 45.417 114.152 37.286 109.327L35.351 108.18L15.302 113.437L20.6555 93.896Z" fill="url(#wa-b)" />
    <path d="M48.339 37.074C47.146 34.4225 45.8905 34.369 44.756 34.3225C43.827 34.2825 42.765 34.2855 41.704 34.2855C40.642 34.2855 38.9165 34.685 37.458 36.2775C35.998 37.8715 31.884 41.7235 31.884 49.558C31.884 57.3925 37.5905 64.9645 38.386 66.028C39.1825 67.0895 49.4025 83.6814 65.5885 90.0644C79.0405 95.3689 81.778 94.3139 84.6975 94.0479C87.6175 93.7829 94.1195 90.1969 95.446 86.4785C96.7735 82.7605 96.7735 79.5735 96.3755 78.9075C95.9775 78.2439 94.9155 77.8455 93.323 77.0494C91.7305 76.2534 83.901 72.4005 82.4415 71.869C80.9815 71.338 79.92 71.073 78.858 72.6675C77.796 74.2595 74.7465 77.8455 73.817 78.9075C72.8885 79.972 71.959 80.1045 70.367 79.3079C68.7735 78.5089 63.645 76.8294 57.5605 71.4049C52.8265 67.1839 49.6305 61.9715 48.7015 60.377C47.7725 58.785 48.602 57.922 49.4005 57.1285C50.116 56.415 50.9935 55.269 51.7905 54.3395C52.5845 53.4095 52.8495 52.746 53.3805 51.684C53.912 50.621 53.646 49.691 53.2485 48.8945C52.8495 48.098 49.755 40.2225 48.339 37.074Z" fill="white" />
    <defs>
      <linearGradient id="wa-a" x1="63.9998" y1="126.348" x2="63.9998" y2="2.22595" gradientUnits="userSpaceOnUse"><stop stopColor="#1FAF38" /><stop offset="1" stopColor="#60D669" /></linearGradient>
      <linearGradient id="wa-b" x1="64" y1="128.574" x2="64" y2="0" gradientUnits="userSpaceOnUse"><stop stopColor="#F9F9F9" /><stop offset="1" stopColor="white" /></linearGradient>
    </defs>
  </svg>
);

/** Billete: pagar en la tienda (arcticons business-empire). */
export const IcoBillete = (p: P) => (
  <Svg {...p} caja={48}><g fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5}>
    <path d="m7.519 9.488l26.449 16.045c.912.554 1.647 1.859 1.647 2.926v12.862c0 1.067-.735 1.48-1.647.927L7.519 26.203c-.913-.553-1.647-1.858-1.647-2.926V10.416c0-1.068.734-1.481 1.647-.928" />
    <path d="m35.229 42.333l5.252-3.186c.913-.554 1.647-1.859 1.647-2.926V24.686c0-1.067-.734-2.372-1.647-2.925L14.032 5.715c-.499-.302-1.252-.265-1.75.038L6.326 9.365" />
    <path d="M27.491 38.323c-.165-5.236-.33-10.715.075-15.933c.017-.21.11-.415.247-.592m0 0c.136-.177.314-.328.498-.43l5.995-3.353M14.162 13.52c.141-.225.354-.418.575-.541L20.601 9.7m-6.679 20.388c-.167-5.282-.34-10.817.07-16.087c.013-.168.076-.332.17-.481m3.396-2.118l13.63 8.356m-13.141 7.38c.482.906 1.06 1.588 1.927 2.178l1.156.787c1.06.722 1.926.445 1.926-.615s-.867-2.516-1.926-3.238l-1.253-.852c-1.06-.722-1.926-2.179-1.926-3.238s.867-1.337 1.926-.615l1.156.787c.867.59 1.445 1.176 1.927 2.178m-2.505 6.001v-9.633" />
  </g></Svg>
);
