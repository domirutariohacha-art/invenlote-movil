// Fotos de productos: se achican a 320 px en JPEG (unos 20 KB) para que viajen a la nube con el producto
// y la tendera las vea en su celular sin gastar muchos datos.
export async function achicarFoto(archivo: File, lado = 320): Promise<string> {
  if (!archivo.type.startsWith('image/')) throw new Error('Escoja una imagen');
  const url = URL.createObjectURL(archivo);
  try {
    const img = await new Promise<HTMLImageElement>((ok, mal) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = () => mal(new Error('No se pudo leer la imagen'));
      i.src = url;
    });
    // recorte cuadrado del centro
    const m = Math.min(img.width, img.height);
    const c = document.createElement('canvas');
    c.width = c.height = lado;
    c.getContext('2d')!.drawImage(img, (img.width - m) / 2, (img.height - m) / 2, m, m, 0, 0, lado, lado);
    return c.toDataURL('image/jpeg', 0.72);
  } finally {
    URL.revokeObjectURL(url);
  }
}
