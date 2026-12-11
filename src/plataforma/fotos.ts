// Fotos de productos: se achican a 320 px en JPEG (unos 20 KB) para que viajen a la nube con el producto
// y la tendera las vea en su celular sin gastar datos. Cualquier formato que el celular sepa abrir
// (JPG, PNG, WebP, GIF, AVIF, BMP...) termina en JPEG.

function cargar(src: string): Promise<HTMLImageElement> {
  return new Promise((ok, mal) => {
    const i = new Image();
    i.onload = () => ok(i);
    i.onerror = () => mal(new Error('Esa imagen no se pudo abrir. Pruebe con otra.'));
    i.src = src;
  });
}

/** Recorte cuadrado del centro, a JPEG. `src` puede ser data:, blob: o una ruta del celular. */
export async function achicarDesdeUrl(src: string, lado = 320): Promise<string> {
  const img = await cargar(src);
  if (!img.width || !img.height) throw new Error('Esa imagen está vacía');
  const m = Math.min(img.width, img.height);
  const c = document.createElement('canvas');
  c.width = c.height = lado;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff'; // las imágenes con fondo transparente (PNG, WebP) quedan sobre blanco y no negro
  g.fillRect(0, 0, lado, lado);
  g.drawImage(img, (img.width - m) / 2, (img.height - m) / 2, m, m, 0, 0, lado, lado);
  return c.toDataURL('image/jpeg', 0.72);
}

/** La foto pequeña (la que se guarda) y una grande sin recortar (para quitarle el fondo si se quiere). */
export interface Imagen { foto: string; grande: string }

/** Las dos versiones de una vez: la de 320 px recortada al centro y una de hasta 900 px completa. */
export async function prepararImagen(src: string): Promise<Imagen> {
  const foto = await achicarDesdeUrl(src);
  const img = await cargar(src);
  const k = Math.min(1, 900 / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(img.width * k));
  c.height = Math.max(1, Math.round(img.height * k));
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff';
  g.fillRect(0, 0, c.width, c.height);
  g.drawImage(img, 0, 0, c.width, c.height);
  return { foto, grande: c.toDataURL('image/jpeg', 0.9) };
}

export async function prepararDesdeArchivo(archivo: Blob): Promise<Imagen> {
  if (archivo.type && !archivo.type.startsWith('image/')) throw new Error('Escoja una imagen');
  const url = URL.createObjectURL(archivo);
  try {
    return await prepararImagen(url);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function achicarFoto(archivo: Blob, lado = 320): Promise<string> {
  if (archivo.type && !archivo.type.startsWith('image/')) throw new Error('Escoja una imagen');
  const url = URL.createObjectURL(archivo);
  try {
    return await achicarDesdeUrl(url, lado);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Logo del negocio: se conserva la forma (sin recortar) y queda de máximo 360 x 180 px en PNG. */
export async function achicarLogo(archivo: File): Promise<string> {
  if (!archivo.type.startsWith('image/')) throw new Error('Escoja una imagen');
  const url = URL.createObjectURL(archivo);
  try {
    const img = await new Promise<HTMLImageElement>((ok, mal) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = () => mal(new Error('No se pudo leer la imagen'));
      i.src = url;
    });
    const k = Math.min(1, 360 / img.width, 180 / img.height);
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.width * k));
    c.height = Math.max(1, Math.round(img.height * k));
    const g = c.getContext('2d')!;
    g.drawImage(img, 0, 0, c.width, c.height);
    // un logo sencillo queda liviano en PNG; si es una foto, en JPEG sobre blanco para que viaje rápido a la nube
    let datos = c.toDataURL('image/png');
    if (datos.length > 120_000) {
      g.globalCompositeOperation = 'destination-over';
      g.fillStyle = '#fff';
      g.fillRect(0, 0, c.width, c.height);
      datos = c.toDataURL('image/jpeg', 0.85);
    }
    return datos;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Foto de más para la página web: entera (sin recortar), de máximo 800 px y liviana (cabe en el límite de la nube). */
export async function fotoParaWeb(archivo: Blob): Promise<string> {
  if (archivo.type && !archivo.type.startsWith('image/')) throw new Error('Escoja una imagen');
  const url = URL.createObjectURL(archivo);
  try {
    const img = await cargar(url);
    if (!img.width || !img.height) throw new Error('Esa imagen está vacía');
    for (const [lado, calidad] of [[800, 0.8], [700, 0.65], [560, 0.6]] as const) {
      const k = Math.min(1, lado / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.width * k));
      c.height = Math.max(1, Math.round(img.height * k));
      const g = c.getContext('2d')!;
      g.fillStyle = '#fff';
      g.fillRect(0, 0, c.width, c.height);
      g.drawImage(img, 0, 0, c.width, c.height);
      const r = c.toDataURL('image/jpeg', calidad);
      if (r.length <= 440000) return r;
    }
    throw new Error('Esa foto es muy pesada. Pruebe con otra.');
  } finally {
    URL.revokeObjectURL(url);
  }
}
