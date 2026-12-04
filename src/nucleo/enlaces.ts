// Sacar la dirección de una imagen de lo que se copia en el celular: un enlace solo, un texto
// compartido con el enlace adentro, un enlace de resultados de Google (imgres?imgurl=...) o una imagen data:.

/** La dirección de la imagen que hay en el texto, o null si no hay ninguna. */
export function extraerEnlaceImagen(texto: string): string | null {
  const t = texto.trim();
  if (/^data:image\/[a-z0-9.+-]+;base64,/i.test(t)) return t;
  const m = t.match(/https?:\/\/[^\s"'<>]+/i);
  if (!m) return null;
  let url = m[0].replace(/[),.;]+$/, '');
  try {
    const u = new URL(url);
    // Google Imágenes: el enlace de la página de resultados trae la imagen de verdad en «imgurl»
    const dentro = u.searchParams.get('imgurl') ?? u.searchParams.get('mediaurl') ?? (u.hostname.includes('google.') ? u.searchParams.get('url') : null);
    if (dentro && /^https?:\/\//i.test(dentro)) url = dentro;
  } catch {
    return null;
  }
  return url.replace(/^http:\/\//i, 'https://');
}

/** Si el enlace era de una página (no de la imagen), la imagen principal que anuncia la página. */
export function imagenDePagina(html: string, base: string): string | null {
  const meta = (prop: string) =>
    html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]*content=["']([^"']+)["']`, 'i'))?.[1]
    ?? html.match(new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name)=["']${prop}["']`, 'i'))?.[1];
  const encontrada = meta('og:image') ?? meta('og:image:url') ?? meta('twitter:image') ?? html.match(/<link[^>]+rel=["']image_src["'][^>]*href=["']([^"']+)["']/i)?.[1];
  if (!encontrada) return null;
  try {
    return new URL(encontrada.replace(/&amp;/g, '&'), base).toString();
  } catch {
    return null;
  }
}
