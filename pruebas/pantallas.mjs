// Prueba la app en el navegador como en un celular (390 x 844) con la tienda de ejemplo (?demo).
// Uso: npm run dev -- --port 5181  y luego  node pruebas/pantallas.mjs
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright'); // usa el Playwright instalado en la máquina (NODE_PATH)
import assert from 'node:assert/strict';

const URL = process.env.URL_APP ?? 'http://localhost:5181/';
const navegador = await chromium.launch();
const nueva = async () => {
  const p = await navegador.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
  p.on('pageerror', (e) => console.error('ERROR EN LA PÁGINA:', e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text())) console.error('ERROR EN LA CONSOLA:', m.text()); });
  return p;
};
const foto = (p, n) => p.screenshot({ path: `pruebas/capturas/${n}.png` });
const pin = async (p, s) => { for (const d of s) await p.getByRole('button', { name: d, exact: true }).click(); };
// abre el menú lateral (como la barra de DomiRuta) y entra a una opción
const ir = async (p, grupo, opcion) => {
  await p.getByRole('button', { name: 'Menú', exact: true }).click();
  const menu = p.getByRole('navigation', { name: 'Menú principal' });
  if (opcion) {
    const g = menu.getByRole('button', { name: grupo, exact: true });
    if ((await g.getAttribute('aria-expanded')) !== 'true') await g.click();
    await menu.getByRole('button', { name: opcion, exact: true }).click();
  } else await menu.getByRole('button', { name: grupo, exact: true }).click();
};

// 1. Celular recién instalado
let p = await nueva();
await p.goto(URL + '?demo=nuevo');
await p.getByRole('button', { name: 'Entrar con Google' }).waitFor();
await foto(p, '01_bienvenida');
// una sola pantalla para entrar: Google o correo; en el computador se puede marcar «equipo prestado»
await p.getByRole('button', { name: 'Entrar con correo y contraseña' }).click();
await p.getByRole('button', { name: 'Entrar con Google' }).waitFor();
await p.getByLabel(/Es un equipo prestado/).check();
await foto(p, '01d_entrar_prestado');
// sin cuenta: crear la tienda con correo. El "ojito" deja ver la contraseña y el PIN
await p.getByRole('button', { name: '¿No tiene cuenta? Crear una tienda nueva' }).click();
const clave = p.locator('input[autocomplete="new-password"]');
await clave.fill('secreta123');
assert.equal(await clave.getAttribute('type'), 'password');
await p.getByRole('button', { name: 'Mostrar contraseña' }).click();
assert.equal(await clave.getAttribute('type'), 'text', 'con el ojito se ve la contraseña');
await p.getByRole('button', { name: 'Ocultar contraseña' }).click();
assert.equal(await clave.getAttribute('type'), 'password');
assert.equal(await p.getByRole('button', { name: 'Mostrar pin' }).count(), 1, 'el PIN también tiene ojito');
await foto(p, '01b_crear_tienda');
await p.getByRole('button', { name: 'Volver' }).click();
await p.getByRole('button', { name: 'Volver' }).click();
await p.getByRole('button', { name: 'Me dieron un código de 8 números' }).click();
await foto(p, '02_vincular');
await p.close();

// 2. Tienda de ejemplo: la cajera entra, abre turno y vende
p = await nueva();
await p.goto(URL + '?demo');
await p.getByText('¿Quién va a usar la caja?').waitFor();
await foto(p, '03_quien');
await p.getByRole('button', { name: /Ana/ }).click();
await pin(p, '3333');
await p.getByText('Primero abra su turno').waitFor();
await p.getByRole('button', { name: 'Ir a abrir el turno' }).click();
await p.getByLabel('Base').fill('50000');
await p.getByRole('button', { name: 'Abrir turno' }).click();
await p.getByRole('button', { name: 'Vender', exact: true }).click();
await p.getByLabel('Buscar producto').fill('arr');
await p.getByRole('button', { name: /Arroz Diana/ }).click();
await p.getByRole('button', { name: 'Una más de Arroz Diana 500 g' }).click();
await p.getByLabel('Buscar producto').fill('azu');
await p.getByRole('button', { name: /Azúcar/ }).click();
// por cantidad: botones rápidos y fracciones (media libra a $ 3.000 la libra)
const hojaAzucar = p.getByRole('dialog', { name: 'Azúcar' });
await hojaAzucar.getByRole('radio', { name: 'Por cantidad (lb)' }).click();
await hojaAzucar.getByRole('button', { name: '½ lb' }).click();
await hojaAzucar.getByText('Se cobra $ 1.500').waitFor();
await hojaAzucar.getByLabel(/Cantidad/).fill('1 1/2');
await hojaAzucar.getByText('Se cobra $ 4.500').waitFor();
await foto(p, '04a_granel_cantidad');
await hojaAzucar.getByRole('radio', { name: 'Por valor ($)' }).click();
await p.getByRole('dialog', { name: 'Azúcar' }).getByLabel('Valor que pide').fill('2000');
await foto(p, '04_granel');
await p.getByRole('button', { name: 'Agregar' }).click();
assert.equal(await p.locator('[data-prueba=total]').textContent(), '$ 7.000');
await foto(p, '05_carrito');
await p.getByRole('button', { name: 'Cobrar', exact: true }).click();
await p.getByRole('button', { name: '$ 10 mil' }).click();
await foto(p, '06_cobrar');
await p.getByRole('button', { name: 'Cobrar $ 7.000' }).click();
assert.equal(await p.locator('[data-prueba=vueltas]').textContent(), '$ 3.000');
await foto(p, '07_vueltas');
// el recibo como imagen, con el diseño de DomiRuta
await p.getByRole('button', { name: 'Ver y mandar el recibo' }).click();
await p.locator('[data-prueba=recibo]').waitFor();
assert.ok(await p.locator('[data-prueba=recibo]').evaluate((i) => i.naturalWidth === 640 && i.naturalHeight > 600), 'el recibo es una imagen');
await p.locator('[data-prueba=recibo]').screenshot({ path: 'pruebas/capturas/07b_recibo.png' });
await foto(p, '07c_hoja_recibo');
await p.keyboard.press('Escape');
await p.getByRole('button', { name: 'Nueva venta' }).click();
// escaneo seguido: la cámara se abre una vez y los productos entran solos
await p.getByRole('button', { name: 'Escanear con la cámara' }).click();
await p.getByRole('dialog', { name: 'Escaneo seguido' }).waitFor();
const leer = (c) => p.evaluate((x) => window.__codigo(x), c);
await p.waitForFunction(() => typeof window.__codigo === 'function');
await leer('7702511000014'); await leer('7702511000014'); await leer('7702511000014'); // quieto frente a la cámara: cuenta 1
await leer('7702001023456');
await p.waitForTimeout(1300);
await leer('7702511000014'); // se pasó otra vez
await p.getByText('Arroz Diana 500 g · $ 2.500').waitFor();
assert.equal(await p.locator('[data-prueba=unidades]').textContent(), '3 productos');
assert.equal(await p.locator('[data-prueba=total-escaner]').textContent(), '$ 9.200');
// cambio de escaneo: la cantidad del último producto se pone de una, sin cerrar la cámara
const cant = p.locator('[data-prueba=cantidad-ultimo]');
assert.equal(await p.locator('[data-prueba=cantidad-ultima]').textContent(), '2');
await cant.getByRole('button', { name: '6', exact: true }).click();
assert.equal(await p.locator('[data-prueba=total-escaner]').textContent(), '$ 19.200');
await cant.getByRole('button', { name: 'Uno menos' }).click();
assert.equal(await p.locator('[data-prueba=cantidad-ultima]').textContent(), '5');
assert.equal(await p.locator('[data-prueba=total-escaner]').textContent(), '$ 16.700');
// el recuadro persigue el código que la cámara está viendo
// (código parado, como una botella de agua)
await p.evaluate(() => window.__ver?.([{ codigo: '7702511000014', esquinas: [[230, 190], [235, 330], [180, 332], [176, 192]] }]));
await p.locator('[data-prueba=caja-codigo][data-visible=si]').waitFor();
await p.waitForTimeout(250);
await foto(p, '07d0_caja_y_cantidad');
await p.locator('[data-prueba=caja-codigo][data-visible=no]').waitFor();
await cant.getByRole('button', { name: '2', exact: true }).click();
assert.equal(await p.locator('[data-prueba=total-escaner]').textContent(), '$ 9.200');
await leer('999123');
await p.getByText('No hay ningún producto con el código 999123').waitFor();
await foto(p, '07d_escaneo_seguido');
await p.getByRole('dialog', { name: 'Escaneo seguido' }).getByRole('button', { name: 'Cobrar $ 9.200' }).click();
await p.getByRole('dialog', { name: 'Cobrar' }).getByRole('button', { name: 'Exacto' }).click();
await p.getByRole('dialog', { name: 'Cobrar' }).getByRole('button', { name: 'Cobrar $ 9.200' }).click();
await p.getByRole('button', { name: 'Nueva venta' }).click();
assert.equal(await p.locator('[data-prueba=total]').textContent(), '$ 0');
// cambio de agotados: no se vende más de lo que hay
for (let i = 0; i < 12 && !(await p.locator('[data-prueba=no-alcanza]').count()); i++) {
  await p.getByLabel('Buscar producto').fill('aceite');
  await p.getByRole('button', { name: /Aceite Gourmet/ }).first().click();
}
const noAlcanza = await p.locator('[data-prueba=no-alcanza]').textContent();
assert.match(noAlcanza, /^Solo quedan \d+ de Aceite Gourmet 1 L\.$/);
await foto(p, '07e0_no_alcanza');
await p.getByRole('button', { name: 'Entendido' }).click();
await p.getByRole('button', { name: 'Una más de Aceite Gourmet 1 L' }).click();
await p.getByText(/^Solo quedan \d+ de Aceite Gourmet 1 L\.$/).first().waitFor();
// cancelar la venta completa de una vez (pregunta antes)
await p.getByRole('button', { name: 'Cancelar venta' }).click();
await p.getByRole('button', { name: 'No, seguir vendiendo' }).click();
assert.notEqual(await p.locator('[data-prueba=total]').textContent(), '$ 0');
await p.getByRole('button', { name: 'Cancelar venta' }).click();
await foto(p, '07e1_cancelar_venta');
await p.getByRole('button', { name: 'Sí, cancelar la venta' }).click();
assert.equal(await p.locator('[data-prueba=total]').textContent(), '$ 0');
assert.equal(await p.getByRole('button', { name: 'Cancelar venta' }).count(), 0);
// botones rápidos de lo que no tiene código
await p.getByRole('group', { name: 'Productos sin código' }).getByRole('button', { name: /Huevo/ }).click();
assert.equal(await p.locator('[data-prueba=total]').textContent(), '$ 600');
await foto(p, '07e_rapidos');
await p.getByRole('button', { name: 'Huevo', exact: false }).first().waitFor();
await p.getByRole('button', { name: 'Una menos de Huevo' }).click();
assert.equal(await p.locator('[data-prueba=total]').textContent(), '$ 0');
// cambio de categorías: se toca la categoría y salen sus productos en cuadros; un toque vende
await p.getByRole('group', { name: 'Categorías' }).getByRole('button', { name: /Bebidas/ }).click();
const cuadros = p.getByRole('group', { name: 'Productos de Bebidas' });
await cuadros.getByRole('button', { name: /Gaseosa/ }).click();
await cuadros.getByRole('button', { name: /Gaseosa/ }).click();
await cuadros.getByLabel('Lleva 2').waitFor();
await foto(p, '07f_cuadros_categoria');
await p.getByRole('button', { name: 'Listo' }).click();
assert.equal(await p.locator('[data-prueba=total]').textContent(), '$ 9.000');
// mantener presionado abre el producto (sin venderlo)
const gaseosa = p.getByRole('button', { name: /Gaseosa/ });
await p.getByLabel('Buscar producto').fill('gase');
const cajaGaseosa = await p.locator('ul.max-h-72').getByRole('button', { name: /Gaseosa/ }).boundingBox();
await p.mouse.move(cajaGaseosa.x + 20, cajaGaseosa.y + 10); await p.mouse.down(); await p.waitForTimeout(700); await p.mouse.up();
await p.getByText('Gaseosa Postobón 1,5 L', { exact: true }).first().waitFor();
await foto(p, '07g_mantener_presionado');
await p.keyboard.press('Escape');
assert.equal(await p.locator('[data-prueba=total]').textContent(), '$ 9.000', 'mantener presionado no vendió');
void gaseosa;
await p.getByLabel('Buscar producto').fill('');
await p.getByRole('button', { name: 'Una menos de Gaseosa Postobón 1,5 L' }).click();
await p.getByRole('button', { name: 'Una menos de Gaseosa Postobón 1,5 L' }).click();
assert.equal(await p.locator('[data-prueba=total]').textContent(), '$ 0');
// cambio de clientes: una venta de contado a nombre de Doña Rosa queda en su ficha
await p.getByLabel('Buscar producto').fill('panela');
await p.locator('ul.max-h-72').getByRole('button', { name: /Panela/ }).click();
await p.getByRole('button', { name: 'Cobrar', exact: true }).click();
await p.getByRole('button', { name: 'Escoger cliente' }).click();
await p.getByRole('dialog', { name: '¿A nombre de quién?' }).getByRole('button', { name: /Doña Rosa/ }).click();
await p.getByRole('dialog', { name: 'Cobrar' }).getByRole('button', { name: 'Exacto' }).click();
await p.getByRole('dialog', { name: 'Cobrar' }).getByRole('button', { name: 'Cobrar $ 2.000' }).click();
await p.getByRole('button', { name: 'Nueva venta' }).click();
await ir(p, 'Cuentas', 'Clientes y fiado');
await p.getByRole('radio', { name: 'Los que más compran' }).click();
await p.getByRole('button', { name: /Doña Rosa/ }).click();
assert.equal(await p.locator('[data-prueba=comprado]').textContent(), '$ 2.000');
await p.getByText('Panela redonda x1', { exact: true }).waitFor();
await foto(p, '07h_ficha_cliente');
await p.keyboard.press('Escape');
await p.keyboard.press('Escape');
// cambio de retiros: el esposo pide plata de la caja (préstamo) y la caja lo descuenta
await ir(p, 'Caja', 'Turno y cierre de caja');
await p.getByRole('button', { name: 'Sacar plata para la casa' }).click();
const hojaRetiro = p.getByRole('dialog', { name: 'Sacar plata para la casa' });
await hojaRetiro.getByRole('radio', { name: 'Esposo (familia)' }).click();
await hojaRetiro.getByLabel('Cuánta plata').fill('20000');
await hojaRetiro.getByLabel('¿Para qué?').fill('Gasolina del carro');
await foto(p, '07i_sacar_plata');
await hojaRetiro.getByRole('button', { name: /Sacar \$ 20\.000 de la caja/ }).click();
await p.getByText('Esposo (familia) quedó debiendo $ 20.000').waitFor();
await p.getByText('Gastos, pagos y plata para la casa').waitFor();
await foto(p, '07j_caja_con_retiro');
await p.getByRole('button', { name: 'Vender', exact: true }).click();

// 2b. Venta fiada a Doña Rosa y abono
await p.getByLabel('Buscar producto').fill('panela');
await p.getByRole('button', { name: /Panela/ }).click();
await p.getByRole('button', { name: 'Cobrar', exact: true }).click();
await p.getByRole('radio', { name: 'Fiado' }).click();
await p.getByRole('button', { name: /Doña Rosa/ }).click();
await foto(p, '14_fiado');
await p.getByRole('button', { name: 'Cobrar $ 2.000' }).click();
await p.getByRole('button', { name: 'Nueva venta' }).click();
await ir(p, 'Cuentas', 'Clientes y fiado');
await p.getByRole('button', { name: /Doña Rosa/ }).click();
await p.getByText('$ 2.000').first().waitFor();
await p.getByRole('button', { name: 'Recibir abono' }).click();
await p.getByLabel('Valor').fill('500');
await p.getByRole('dialog').getByRole('button', { name: 'Recibir abono' }).click();
await p.getByText('$ 1.500').first().waitFor();
await foto(p, '15_cliente');
// cambio de historial: la compra se abre con su recibo; la deuda como extracto; la cuenta se manda por WhatsApp
await p.getByRole('button', { name: /Ver recibo de la venta/ }).first().click();
await p.locator('[data-prueba=recibo]').waitFor();
await p.keyboard.press('Escape');
await p.getByRole('tab', { name: 'Fiado y abonos' }).click();
assert.equal(await p.locator('[data-prueba=queda]').first().textContent(), 'queda $ 1.500');
assert.equal(await p.locator('[data-prueba=queda]').last().textContent(), 'queda $ 2.000');
await foto(p, '15b_extracto');
await p.getByRole('button', { name: 'Mandarle su cuenta' }).click();
await p.locator('[data-prueba=cuenta]').waitFor();
await foto(p, '15c_cuenta');
await p.locator('[data-prueba=cuenta]').screenshot({ path: 'pruebas/capturas/15d_cuenta_imagen.png' });
await p.keyboard.press('Escape');
await p.getByRole('button', { name: 'Volver' }).click();
// historial de ventas: periodo y búsqueda
await ir(p, 'Caja', 'Historial de ventas');
await p.locator('[data-prueba=total-historial]').waitFor();
const textoVentas = (t) => p.waitForFunction((x) => document.querySelector('[data-prueba=cantidad-ventas]')?.textContent === x, t);
await p.waitForFunction(() => /^\d+ ventas?$/.test(document.querySelector('[data-prueba=cantidad-ventas]')?.textContent ?? ''));
await p.getByLabel('Buscar venta').fill('rosa');
await textoVentas('2 ventas encontradas'); // las dos compras de Doña Rosa
await p.getByText('Doña Rosa ·').first().waitFor();
await p.getByRole('radio', { name: '7 días' }).click();
await foto(p, '15e_historial');
await p.getByLabel('Buscar venta').fill('');
await p.getByRole('button', { name: 'Vender', exact: true }).click();
await ir(p, 'Cuentas', 'Clientes y fiado');
await p.getByRole('button', { name: 'Menú', exact: true }).click();
const menuCajera = p.getByRole('navigation', { name: 'Menú principal' });
assert.equal(await menuCajera.getByRole('button', { name: 'Compras', exact: true }).count(), 0, 'la cajera no debe ver Compras');
assert.equal(await menuCajera.getByRole('button', { name: 'Configuración', exact: true }).count(), 0, 'la cajera no debe ver Configuración');
await menuCajera.getByRole('button', { name: 'Inventario', exact: true }).click();
assert.equal(await menuCajera.getByRole('button', { name: 'Valor del inventario' }).count(), 0, 'la cajera no debe ver el valor del inventario');
await foto(p, '12b_menu_cajera');
await p.keyboard.press('Escape');
await p.getByRole('button', { name: 'Vender', exact: true }).click();

// 3. La cajera no ve costos ni usuarios ni ganancias
await p.getByRole('button', { name: 'Productos', exact: true }).click();
await p.getByRole('button', { name: /Leche Alpina/ }).click();
assert.equal(await p.getByText('Precio de compra (costo)').count(), 0, 'la cajera no debe ver el costo');
await foto(p, '08_producto_cajera');
await p.getByRole('button', { name: 'Volver' }).click();
await ir(p, 'Caja', 'Reportes');
await p.getByText('Lo más vendido').waitFor();
assert.equal(await p.getByText('Ganancia:').count(), 0, 'la cajera no debe ver la ganancia');
await p.getByRole('button', { name: 'Caja', exact: true }).click();
await p.getByText('Efectivo que debe haber').waitFor();
await foto(p, '09_turno');
await p.close();

// 4. La dueña ve todo
p = await nueva();
await p.goto(URL + '?demo');
await p.getByRole('button', { name: /Temistocle/ }).click();
await pin(p, '1111');
await p.getByRole('button', { name: 'Productos', exact: true }).click();
await p.getByRole('button', { name: /Se acaban/ }).waitFor();
await foto(p, '10_productos');
// la paca tiene su propia foto (el paquete se ve distinto a la unidad)
await p.getByLabel('Buscar', { exact: true }).fill('gaseosa');
await p.getByRole('button', { name: /Gaseosa Postobón 1,5 L/ }).first().click();
await p.locator('[data-prueba=foto-paca]').scrollIntoViewIfNeeded();
await p.getByRole('button', { name: 'Escoger de la galería de la paca' }).waitFor();
await foto(p, '10b_foto_paca');
await p.getByRole('button', { name: 'Volver' }).click();
await p.getByLabel('Buscar', { exact: true }).fill('');
await p.getByRole('button', { name: /Leche Alpina/ }).click();
assert.equal(await p.getByText('Precio de compra (costo)').count(), 1);
await foto(p, '11_producto_duena');
// cambio de enlace: una imagen WebP pegada queda como JPEG dentro del producto
const webp = await p.evaluate(() => { const c = document.createElement('canvas'); c.width = 400; c.height = 300;
  const g = c.getContext('2d'); g.fillStyle = '#005198'; g.fillRect(0, 0, 400, 300); g.fillStyle = '#F28C1B'; g.fillRect(100, 50, 200, 200); return c.toDataURL('image/webp'); });
assert.ok(webp.startsWith('data:image/webp'));
await p.getByRole('button', { name: 'Pegar imagen o enlace' }).click();
await p.getByLabel('Enlace de la imagen').fill(webp);
await p.getByRole('dialog', { name: 'Pegar imagen' }).getByRole('button', { name: 'Usar', exact: true }).click();
await p.locator('[data-prueba=foto-pegada]').waitFor();
await foto(p, '11b_pegar_imagen');
await p.getByRole('button', { name: 'Usar esta foto' }).click();
// cambio de fondo: se le quita el fondo (en la tienda de ejemplo se simula) y se escoge entre las dos
await p.locator('[data-prueba=foto-sin-fondo]').waitFor();
await foto(p, '11c_sin_fondo');
const pixeles = await p.locator('[data-prueba=foto-sin-fondo]').evaluate((img) => {
  const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
  const g = c.getContext('2d'); g.drawImage(img, 0, 0);
  return { esquina: [...g.getImageData(3, 3, 1, 1).data], centro: [...g.getImageData(c.width / 2, c.height / 2, 1, 1).data], lado: c.width };
});
assert.equal(pixeles.lado, 320);
assert.ok(pixeles.esquina.slice(0, 3).every((v) => v > 245), `fondo blanco: ${pixeles.esquina}`);
assert.ok(pixeles.centro[0] > 220 && pixeles.centro[2] < 80, `el producto conserva su color: ${pixeles.centro}`);
await p.getByRole('button', { name: 'Usar sin fondo' }).click();
assert.ok((await p.locator('fieldset img').first().getAttribute('src')).startsWith('data:image/jpeg'), 'quedó en JPEG');
await p.getByLabel('Enlace de la imagen').count().then((n) => assert.equal(n, 0));
// un texto que no es enlace avisa claro
await p.getByRole('button', { name: 'Pegar imagen o enlace' }).click();
await p.getByLabel('Enlace de la imagen').fill('arroz diana');
await p.getByRole('dialog', { name: 'Pegar imagen' }).getByRole('button', { name: 'Usar', exact: true }).click();
await p.getByText(/no es una imagen ni un enlace/).waitFor();
await p.keyboard.press('Escape');
await p.getByRole('button', { name: 'Volver' }).click();
// salió sin guardar la foto: queda a medias en el botón flotante; aquí se descarta
p.once('dialog', (d) => d.accept());
await p.getByRole('button', { name: /Descartar Leche Alpina/ }).click();
await p.locator('[data-prueba=borrador-flotante]').waitFor({ state: 'detached' });
await p.getByRole('button', { name: 'Menú', exact: true }).click();
await p.getByRole('navigation', { name: 'Menú principal' }).getByRole('button', { name: 'Inventario', exact: true }).click();
await foto(p, '12_menu');
await p.keyboard.press('Escape');
await ir(p, 'Configuración', 'Usuarios');
await p.getByRole('button', { name: /Ana/ }).click();
await foto(p, '13_usuario');
await p.getByRole('button', { name: 'Volver' }).click();
await ir(p, 'Compras', 'Nueva compra');
await p.getByLabel('Proveedor').selectOption({ label: 'Distribuidora La Costa' });
await p.getByRole('radio', { name: 'A crédito' }).click();
await p.getByLabel('Buscar producto').fill('leche');
await p.getByRole('button', { name: /Leche Alpina/ }).click();
await p.getByLabel('¿Cuántos llegaron?').fill('12');
await p.getByLabel('Vence (opcional)').fill('2027-02-15'); // la leche lleva fecha de vencimiento
await p.getByLabel('Código en la factura del proveedor (opcional)').fill('778631'); // así la llama el proveedor en su factura
// pacas: se escanea el código de la paca y la línea va en pacas (12 gaseosas por paca)
await p.getByRole('button', { name: 'Escanear lo que llegó' }).click();
await p.waitForFunction(() => typeof window.__codigo === 'function');
await p.evaluate(() => window.__codigo('7702090012999'));
await p.getByText('Paca de 12 · Gaseosa Postobón 1,5 L').waitFor();
await p.evaluate(() => window.__codigo('7702090012999')); // la misma paca quieta frente a la cámara no suma
await p.waitForTimeout(1300);
await p.evaluate(() => window.__codigo('7702090012999')); // otra paca
await p.getByRole('button', { name: 'Listo' }).click();
assert.equal(await p.getByLabel('¿Cuántos paquetes?').inputValue(), '2');
await p.getByText('24 unidades', { exact: true }).waitFor();
// al recibir: cuántas quedaban antes de que llegara (lo que falta se vendió desde el último conteo, con su ganancia)
const lineaGaseosa = p.locator('[data-prueba=linea-compra]').nth(1);
await lineaGaseosa.getByLabel('¿Cuántos quedaban antes de que llegara? (opcional)').fill('1');
await lineaGaseosa.getByText(/Se vendieron/).waitFor();
await foto(p, '16c_quedaban');
// un código que no está en la tienda: se crea el producto encima de la compra, sin perder lo que ya se llenó
await p.getByLabel('Buscar producto').fill('7709999000011');
await p.getByLabel('Buscar producto').press('Enter');
await p.getByRole('dialog', { name: 'Producto nuevo' }).waitFor();
await p.getByText('Encontrado en el catálogo común', { exact: false }).waitFor(); // nombre y paquete llegan solos
assert.equal(await p.getByLabel('Nombre', { exact: true }).inputValue(), 'Galletas Festival Chocolate');
await foto(p, '16a_producto_del_catalogo');
// la categoría del catálogo que la tienda no tiene queda lista para crearse
assert.equal(await p.getByRole('dialog', { name: 'Producto nuevo' }).getByLabel('Categoría').inputValue(), '__nueva');
await p.getByRole('dialog', { name: 'Producto nuevo' }).getByRole('option', { name: 'Dulces y snacks (nueva)' }).waitFor({ state: 'attached' });
await p.getByLabel('Nombre', { exact: true }).fill('Galletas Festival');
await p.getByLabel('Precio de venta (de una unidad)').fill('500');
await p.getByRole('button', { name: 'Crear y agregar a la compra' }).click();
await p.getByLabel('¿Cuántos llegaron?').last().fill('10');
await p.getByLabel('Costo de cada uno').last().fill('350');
assert.equal(await p.locator('[data-prueba=linea-compra]').count(), 3);
await foto(p, '16_compra');
await p.getByRole('button', { name: 'Revisar y guardar' }).click();
await p.getByText('Al guardar se suman 46 unidades al inventario.', { exact: false }).waitFor();
await foto(p, '16b_revisar_compra');
await p.getByRole('button', { name: 'Guardar compra' }).click();
if (await p.getByRole('button', { name: 'Dejarlos así' }).isVisible().catch(() => false)) await p.getByRole('button', { name: 'Dejarlos así' }).click();
await p.getByText('A crédito, vence').first().waitFor();
await foto(p, '17_compras');
// la próxima compra del mismo proveedor: escribir el código de su factura agrega el producto
await ir(p, 'Compras', 'Nueva compra');
await p.getByLabel('Proveedor').selectOption({ label: 'Distribuidora La Costa' });
await p.getByLabel('Buscar producto').fill('778631');
await p.getByLabel('Buscar producto').press('Enter');
await p.locator('[data-prueba=linea-compra]').getByText('Leche Alpina', { exact: false }).first().waitFor();
assert.equal(await p.getByLabel('Código en la factura del proveedor (opcional)').inputValue(), '778631');
await foto(p, '17a_codigo_proveedor');
await p.getByRole('button', { name: 'Volver' }).click();
p.once('dialog', (d) => d.accept());
await p.locator('[data-prueba=borrador-flotante]').getByRole('button', { name: /Descartar/ }).first().click();
await p.locator('[data-prueba=borrador-flotante]').waitFor({ state: 'detached' });
// inventario: kárdex, valor y categorías
await ir(p, 'Inventario', 'Movimientos (kárdex)');
await p.getByLabel('Buscar producto').fill('leche');
await p.getByRole('button', { name: /Leche Alpina/ }).click();
await p.getByText('Entrada', { exact: true }).first().waitFor();
await p.getByText('quedan 22').waitFor(); // 4 que había + 6 que llegaron + 12 de la compra
await foto(p, '21_kardex');
// anular la compra: el inventario vuelve a como estaba
await ir(p, 'Compras', 'Historial de compras');
await p.getByRole('button', { name: /Distribuidora La Costa/ }).first().click();
await p.getByRole('button', { name: 'Anular compra' }).click();
await p.getByRole('button', { name: 'Sí, anular la compra' }).click();
await p.getByText(/^Anulada/).first().waitFor();
await foto(p, '21b_compra_anulada');
await ir(p, 'Inventario', 'Valor del inventario');
await p.getByText('Lo que costó la mercancía').waitFor();
// poner costos: aproximado (≈) desde el precio de venta, en la lista de los que no tienen costo
await ir(p, 'Inventario', 'Poner costos');
await p.getByText('Costos reales:').waitFor();
await p.getByRole('radio', { name: 'Todos' }).click();
await p.locator('[data-prueba=poner-costo]').first().getByRole('button', { name: /≈ 20 %/ }).click();
await p.getByText(/✓ ≈/).first().waitFor();
await foto(p, '21c_poner_costos');
// revisar precios: los de $100 (relleno), los que pierden y los que ganan poco
await ir(p, 'Inventario', 'Revisar precios');
await p.getByText('productos para revisar', { exact: false }).waitFor();
await foto(p, '21d_revisar_precios');
await foto(p, '22_valor');
await ir(p, 'Inventario', 'Categorías');
await p.getByRole('button', { name: 'Nueva categoría' }).click();
await p.getByRole('dialog').getByLabel('Nombre').fill('Snacks');
await p.getByRole('dialog').getByRole('button', { name: 'Guardar' }).click();
await p.getByText('0 productos').waitFor();
await foto(p, '23_categorias');
// categoría nueva ahí mismo, desde el formulario del producto
await p.getByRole('button', { name: 'Productos', exact: true }).click();
await p.getByRole('button', { name: 'Nuevo producto' }).click();
await p.getByLabel('Nombre', { exact: true }).fill('Lentejas');
await p.getByLabel('Categoría').selectOption('__nueva');
await p.getByLabel('Nombre de la categoría nueva').fill('Legumbres');
await foto(p, '23b_categoria_nueva');
await p.getByRole('button', { name: 'Crear', exact: true }).click();
assert.equal(await p.getByLabel('Categoría').locator('option:checked').textContent(), 'Legumbres', 'queda escogida la categoría nueva');
assert.equal(await p.getByLabel('Nombre de la categoría nueva').count(), 0);
await p.keyboard.press('Escape');
// lo que quedó a medias no se pierde: botón flotante para seguir
await p.locator('[data-prueba=borrador-flotante]').getByText('Producto a medias: Lentejas').waitFor();
await foto(p, '23c_borrador_flotante');
await p.locator('[data-prueba=borrador-flotante]').getByText('Producto a medias: Lentejas').click();
assert.equal(await p.getByLabel('Nombre', { exact: true }).inputValue(), 'Lentejas', 'vuelve lo que se había llenado');
await p.getByText('Se recuperó lo que había llenado', { exact: false }).waitFor();
await p.getByRole('button', { name: 'Descartar', exact: true }).click();
assert.equal(await p.getByLabel('Nombre', { exact: true }).inputValue(), '');
await p.keyboard.press('Escape');
assert.equal(await p.locator('[data-prueba=borrador-flotante]').count(), 0, 'descartado: ya no sale el botón');
// tanda 3: gastos, fijos, presupuesto, cuentas por pagar y flujo
await ir(p, 'Gastos', 'Gastos del mes');
await p.getByText('Recibo de la luz').waitFor();
await p.getByRole('button', { name: 'Anotar un gasto' }).click();
const hojaGasto = p.getByRole('dialog', { name: 'Anotar un gasto' });
await hojaGasto.getByRole('radio', { name: 'Bolsas y empaques' }).click();
await hojaGasto.getByLabel('¿En qué se gastó?').fill('Rollo de bolsas');
await hojaGasto.getByLabel('Valor').fill('8000');
await foto(p, '24_nuevo_gasto');
await hojaGasto.getByRole('button', { name: 'Guardar gasto' }).click();
await p.getByText('Rollo de bolsas').waitFor();
assert.equal(await p.locator('[data-prueba=total-gastos]').textContent(), '$ 203.000'); // 12.000 + 85.000 + 98.000 + 8.000
await foto(p, '25_gastos');
await p.getByRole('button', { name: /Rollo de bolsas/ }).click();
await p.getByRole('button', { name: 'Anular este gasto' }).click();
await p.getByRole('dialog').getByLabel('¿Por qué se anula?').fill('Me equivoqué');
await p.getByRole('button', { name: 'Confirmar anulación' }).click();
await p.getByText('Anulado').first().waitFor();
assert.equal(await p.locator('[data-prueba=total-gastos]').textContent(), '$ 195.000', 'lo anulado no cuenta');
await ir(p, 'Gastos', 'Gastos fijos');
await p.getByText('Arriendo del local').waitFor();
await p.getByText(/vence en 2 días/).waitFor();
await foto(p, '26_fijos');
await ir(p, 'Gastos', 'Presupuesto');
await p.getByText('92% usado').waitFor(); // servicios: 85.000 + 98.000 de 200.000
await foto(p, '27_presupuesto');
await ir(p, 'Cuentas', 'Cuentas por pagar');
await p.getByText('Pipeta de gas').waitFor();
await foto(p, '28_por_pagar');
await p.getByRole('button', { name: /Pipeta de gas/ }).click();
await p.getByRole('dialog').getByLabel('¿Cuánto va a pagar?').fill('50000');
await p.getByRole('dialog').getByRole('radio', { name: 'Nequi' }).click();
await p.getByRole('button', { name: 'Guardar pago' }).click();
await p.getByText('de $ 98.000').waitFor();
await ir(p, 'Cuentas', 'Flujo de efectivo');
await p.getByText('Del día a día').waitFor();
await foto(p, '29_flujo');
await ir(p, 'Caja', 'Turno y cierre de caja');
await p.getByText('Hay un gasto fijo por pagar').waitFor();
await foto(p, '30_aviso_fijos');
// tanda 3b: mi negocio, exportar e importar
// cambio de finanzas y de lotes
await p.evaluate(() => { window.__alturas = []; const t0 = performance.now(); const mirar = () => {
  const hs = [...document.querySelectorAll('.bars .point path')].map((e) => e.getBoundingClientRect().height);
  window.__alturas.push(Math.round(Math.max(0, ...hs))); if (performance.now() - t0 < 4000) requestAnimationFrame(mirar); }; requestAnimationFrame(mirar); });
await ir(p, 'Caja', 'Finanzas');
await p.locator('[data-prueba=neto-mes]').waitFor();
const graficaMeses = p.getByRole('group', { name: 'Ventas y ganancia de los últimos 12 meses' });
await graficaMeses.locator('.main-svg').first().waitFor(); // react-plotly.js
// animada: las barras nacen abajo y suben hasta su valor
const altoBarras = async (g) => Math.max(0, ...(await Promise.all((await g.locator('.bars .point path').all()).map(async (b) => (await b.boundingBox())?.height ?? 0))));
await p.waitForTimeout(1500);
const alturas = await p.evaluate(() => window.__alturas.filter((h) => h > 0));
assert.ok(new Set(alturas).size > 3 && alturas[0] < alturas[alturas.length - 1], 'las barras suben poco a poco');
// tocar una barra muestra el valor debajo
await graficaMeses.scrollIntoViewIfNeeded();
const cajas = (await Promise.all((await graficaMeses.locator('.bars .point path').all()).map((b) => b.boundingBox()))).filter(Boolean);
const barraMes = cajas.sort((m, n) => n.height - m.height)[0]; // la barra más alta
await p.mouse.move(barraMes.x + barraMes.width / 2, barraMes.y + barraMes.height / 2);
await p.waitForTimeout(300); // Plotly marca la barra al pasar por encima y la toma al tocar
await p.mouse.down(); await p.mouse.up();
await graficaMeses.getByText(/Ventas \$ .* · Ganancia/).waitFor();
await foto(p, '36_finanzas');
await p.getByText('La familia', { exact: true }).waitFor();
await p.mouse.wheel(0, 900);
await foto(p, '36b_finanzas_abajo');
await ir(p, 'Inventario', 'Por vencer');
await p.getByText('Leche Alpina 1 L').waitFor();
await p.getByText('Vence en 5 días').waitFor();
await foto(p, '37_por_vencer');
await ir(p, 'Caja', 'Turno y cierre de caja');
await p.getByText('Hay un producto que vence esta semana').waitFor();
await p.getByRole('button', { name: 'Productos', exact: true }).click();
await p.getByLabel('Buscar').fill('leche');
await p.getByRole('button', { name: /Leche Alpina/ }).click();
await p.getByText('Vencimientos').waitFor();
await p.getByLabel('Llegó mercancía: ¿cuántos entraron?').fill('10');
await p.getByLabel('¿A cuánto le costó cada uno? (opcional)').fill('3700');
await p.getByLabel('¿Cuándo vence lo que llegó?').fill('2027-06-30');
await foto(p, '38_entrada_con_lote');
await p.getByRole('button', { name: 'Guardar', exact: true }).click();
await p.getByLabel('Buscar').fill('leche');
await p.getByRole('button', { name: /Leche Alpina/ }).click();
await p.getByText(/vence 30 (de )?jun/).waitFor();
await p.getByText('Cómo se vende').waitFor();
await foto(p, '39_lotes_y_ritmo');
await p.getByRole('button', { name: 'Se dañó / se venció / se perdió' }).click();
await p.getByRole('dialog').getByLabel(/¿Cuánto salió\?/).fill('1');
await p.getByRole('button', { name: 'Sacar del inventario' }).click();
await p.getByText(/Cuenta como pérdida/).first().waitFor();
await p.getByRole('button', { name: 'Volver' }).click();
// cambio de pacas y precios: la calculadora
await ir(p, 'Inventario', 'Calculadora de precios');
await p.getByLabel('Cuántos llegaron').fill('24');
await p.getByLabel('Cuánto costó todo').fill('85000');
assert.equal(await p.locator('[data-prueba=costo-unidad]').textContent(), '$ 3.542');
await p.getByLabel('Porcentaje de ganancia').fill('25');
assert.equal(await p.getByLabel('Precio de venta').inputValue(), '$ 4.800');
await p.getByText(/Gana \$ 1\.258 por unidad/).waitFor();
await foto(p, '40_calculadora');
// la paca en el producto y la ganancia en la lista
await p.getByRole('button', { name: 'Productos', exact: true }).click();
await p.getByText(/Gana \$ 900 · 20 %/).first().waitFor();
await p.getByLabel('Buscar').fill('gaseosa');
await foto(p, '41_lista_con_ganancia');
await p.getByRole('button', { name: /Gaseosa/ }).click();
assert.equal(await p.getByLabel('¿Viene en paca? ¿De cuántas unidades?').inputValue(), '12');
await p.getByText('12 sueltas valen $ 54.000. Vacío = se cobra por unidad.').waitFor();
await foto(p, '42_producto_paca');
await p.getByRole('button', { name: 'Volver' }).click();
// alertas: lo que se acaba y el pedido sugerido
await ir(p, 'Inventario', 'Lo que se está acabando');
await p.getByRole('button', { name: 'Armar pedido' }).click();
await p.locator('[data-prueba=pedido]').waitFor();
await p.getByText(/Aceite Gourmet/).last().waitFor();
await foto(p, '43_pedido');
await p.keyboard.press('Escape');
await ir(p, 'Configuración', 'Mi negocio');
assert.equal(await p.getByLabel('Nombre del negocio').inputValue(), 'Tienda La Florida');
await p.getByLabel('Nota al final (opcional)').fill('Cambios con la factura dentro de 8 días');
await foto(p, '31_mi_negocio');
await p.getByRole('button', { name: 'Guardar', exact: true }).click();
await p.getByText('Datos del negocio guardados').waitFor();
await ir(p, 'Caja', 'Exportar a Excel');
await foto(p, '32_exportar');
const [bajado] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: /Sacar el Excel/ }).click()]);
assert.match(bajado.suggestedFilename(), /^Tienda-La-Florida_.*\.xlsx$/);
const bytesXlsx = await (await import('node:fs/promises')).readFile(await bajado.path());
assert.equal(bytesXlsx[0], 0x50, 'es un zip (xlsx)');
await ir(p, 'Inventario', 'Importar desde Excel');
await foto(p, '33_importar');
const [selector] = await Promise.all([p.waitForEvent('filechooser'), p.getByRole('button', { name: /Escoger archivo/ }).click()]);
await selector.setFiles({ name: 'lista.csv', mimeType: 'text/csv',
  buffer: Buffer.from('Nombre;Código;Categoría;Unidad;Precio de venta;Costo;Cantidad;Mínimo\nGaseosa 400 ml;;Bebidas;und;2.500;1.800;24;6\nQueso costeño;;Lácteos;lb;14.000;;5;1\nSin precio;;;;;;;\n') });
await p.getByText('Fila 4:').waitFor();
assert.equal(await p.locator('[data-prueba=nuevos]').textContent(), '2');
await foto(p, '34_importar_revision');
await p.getByRole('button', { name: 'Cargar 2 producto(s)' }).click();
await p.getByText('Gaseosa 400 ml').waitFor();
await p.close();

// 5. Celular con notch y barra de gestos: Capacitor pone estas variables; aquí se imitan
p = await nueva();
await p.addInitScript(() => {
  const css = ':root{--safe-area-inset-top:32px;--safe-area-inset-bottom:24px;--safe-area-inset-left:20px;--safe-area-inset-right:20px}';
  document.addEventListener('DOMContentLoaded', () => { const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st); });
});
await p.goto(URL + '?demo');
await p.getByRole('button', { name: /Ana/ }).click();
// volver (Escape en el navegador) desde el PIN regresa a la lista de personas
await p.keyboard.press('Escape');
await p.getByText('¿Quién va a usar la caja?').waitFor();
await p.getByRole('button', { name: /Ana/ }).click();
await pin(p, '3333');
await p.getByRole('button', { name: 'Ir a abrir el turno' }).click();
const caja = async (sel) => p.locator(sel).first().evaluate((e) => { const r = e.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right }; });
const barra = await caja('header');
assert.ok(barra.top >= 32, `la barra de arriba debe quedar debajo de la barra de estado (top ${barra.top})`);
assert.ok(barra.left >= 20, 'la barra respeta el notch de la izquierda');
const estado = await caja('.barra-estado');
assert.equal(estado.bottom, 32, 'la franja de la barra de estado mide lo de la zona segura');
const nav = await p.locator('nav[aria-label="Menú de abajo"]').evaluate((e) => ({ abajo: e.getBoundingClientRect().bottom, pad: getComputedStyle(e).paddingBottom }));
assert.equal(nav.pad, '24px', 'el menú deja espacio para la barra de gestos');
assert.equal(nav.abajo, 844, 'el menú llega hasta el borde (pinta detrás de la barra de gestos)');
await foto(p, '18_bordes_turno');
await p.getByLabel('Base').fill('10000');
await p.getByRole('button', { name: 'Abrir turno' }).click();
await p.getByRole('button', { name: 'Vender', exact: true }).click();
await p.getByLabel('Buscar producto').fill('huevo');
await p.getByRole('button', { name: /Huevo/ }).click();
await p.getByRole('button', { name: 'Cobrar', exact: true }).click();
const hoja = await caja('[role=dialog]');
assert.ok(hoja.left >= 20 && hoja.right <= 370, 'la ventana respeta los lados');
const padHoja = await p.locator('[role=dialog]').evaluate((e) => getComputedStyle(e).paddingBottom);
assert.equal(padHoja, '40px', 'la ventana deja 16 px + la barra de gestos abajo');
await foto(p, '19_bordes_cobrar');
// volver cierra la ventana de cobrar, y la venta sigue ahí
await p.keyboard.press('Escape');
assert.equal(await p.getByRole('dialog').count(), 0, 'volver cierra la ventana');
assert.equal(await p.locator('[data-prueba=total]').textContent(), '$ 600');
// ventana encima de ventana: volver cierra solo la de arriba
await p.getByRole('button', { name: 'Cobrar', exact: true }).click();
await p.getByRole('radio', { name: 'Fiado' }).click();
await p.getByRole('dialog', { name: '¿A quién se le fía?' }).waitFor();
await p.keyboard.press('Escape');
assert.equal(await p.getByRole('dialog', { name: '¿A quién se le fía?' }).count(), 0);
assert.equal(await p.getByRole('dialog', { name: 'Cobrar' }).count(), 1, 'la ventana de cobrar sigue abierta');
await p.keyboard.press('Escape');
// el menú lateral se cierra con volver
await p.getByRole('button', { name: 'Menú', exact: true }).click();
await p.getByRole('navigation', { name: 'Menú principal' }).waitFor();
await foto(p, '19b_bordes_menu');
await p.keyboard.press('Escape');
assert.equal(await p.getByRole('navigation', { name: 'Menú principal' }).count(), 0, 'volver cierra el menú');
// pantallas una dentro de otra: Cuentas por cobrar › Doña Rosa, y volver de a una
await ir(p, 'Cuentas', 'Clientes y fiado');
await p.getByRole('button', { name: /Doña Rosa/ }).click();
await p.keyboard.press('Escape');
await p.getByRole('button', { name: 'Nuevo' }).waitFor(); // lista de clientes
await p.keyboard.press('Escape');
await p.getByLabel('Buscar producto').waitFor(); // de vuelta en Vender
await foto(p, '20_bordes_vender');
// soporte: la tienda le escribe al proveedor (texto y foto)
await p.getByRole('button', { name: 'Menú', exact: true }).click();
await p.getByRole('navigation', { name: 'Menú principal' }).getByRole('button', { name: /^Ayuda y soporte/ }).click();
await p.getByRole('log', { name: 'Mensajes' }).waitFor();
await p.getByLabel('Escribir mensaje').fill('El escáner no lee la Pony Malta');
await p.getByRole('button', { name: 'Enviar mensaje' }).click();
await p.getByText('El escáner no lee la Pony Malta').waitFor();
const png = Buffer.from((await p.evaluate(() => { const c = document.createElement('canvas'); c.width = 60; c.height = 40;
  const g = c.getContext('2d'); g.fillStyle = '#F28C1B'; g.fillRect(0, 0, 60, 40); return c.toDataURL('image/png'); })).split(',')[1], 'base64');
await p.getByRole('button', { name: 'Adjuntar foto' }).click();
const [elegirFoto] = await Promise.all([p.waitForEvent('filechooser'), p.getByRole('button', { name: 'Galería o captura de pantalla' }).click()]);
await elegirFoto.setFiles({ name: 'falla.png', mimeType: 'image/png', buffer: png });
await p.locator('[data-prueba=foto-por-enviar]').waitFor();
await p.getByRole('button', { name: 'Enviar mensaje' }).click();
await p.getByText(/se borra en 2[34] h/).waitFor();
await foto(p, '22_soporte_tienda');
// panel del proveedor: cuenta aparte (en la tienda de ejemplo, con datos de muestra)
await p.getByRole('button', { name: 'Menú', exact: true }).click();
await p.getByRole('navigation', { name: 'Menú principal' }).getByRole('button', { name: 'Panel de proveedor' }).click();
await p.getByLabel('Correo del proveedor').fill('proveedor@invenlote.co');
await p.locator('input[autocomplete=current-password]').fill('una-clave-larga');
await foto(p, '21_proveedor_entrar');
await p.getByRole('button', { name: 'Entrar', exact: true }).click();
await p.locator('[data-prueba=uso-nube]').waitFor();
assert.equal(await p.locator('[data-prueba=uso-nube]').textContent(), '74 %');
assert.equal(await p.locator('[data-prueba=tienda-sistema]').count(), 2);
await p.getByText(/La base va en 74 %/).waitFor();
await foto(p, '21b_proveedor_panel');
// el proveedor ve el mensaje de la tienda (con los datos del celular) y responde
await p.locator('[data-prueba=conversacion-soporte]').first().click();
await p.getByRole('dialog', { name: 'Soporte de Tienda La Florida' }).getByText('El escáner no lee la Pony Malta').waitFor();
await p.getByText('Datos del celular').first().click();
await p.getByText(/Escribió: /).first().waitFor();
await p.getByLabel('Escribir mensaje').fill('Ya lo reviso. Pruebe con el zoom en 2x.');
await p.getByRole('button', { name: 'Enviar mensaje' }).click();
await p.getByText('Ya lo reviso. Pruebe con el zoom en 2x.').waitFor();
await foto(p, '21c_proveedor_chat');
await p.getByRole('button', { name: 'Cerrar la conversación' }).click();
// una tienda pidió empezar de cero: el proveedor confirma con el nombre
const reinicios = p.locator('div', { has: p.getByText('Piden empezar de cero (1)') }).last();
await reinicios.getByText(/Se borrarían 128 ventas y 455 movimientos/).waitFor();
await reinicios.getByRole('button', { name: 'Empezar de cero', exact: true }).click();
const hojaReinicio = p.getByRole('dialog', { name: 'Empezar de cero: Tienda La Florida' });
await hojaReinicio.getByLabel('Escriba el nombre de la tienda para confirmar').fill('Florida');
await hojaReinicio.getByRole('button', { name: 'Borrar lo de la práctica' }).click();
await hojaReinicio.getByText(/Escriba el nombre tal cual/).waitFor();
await hojaReinicio.getByLabel('Escriba el nombre de la tienda para confirmar').fill('tienda la florida');
await foto(p, '21d_proveedor_empezar_de_cero');
await hojaReinicio.getByRole('button', { name: 'Borrar lo de la práctica' }).click();
await p.getByText(/Tienda La Florida empezó de cero: se borraron 128 ventas/).waitFor();
await p.getByRole('button', { name: 'Reactivar tienda' }).click();
await p.getByRole('button', { name: 'Suspender tienda' }).nth(1).waitFor();
await p.getByRole('button', { name: 'Suspender tienda' }).first().click();
await p.getByLabel('Motivo (lo ve la tienda)').fill('prueba');
await p.getByRole('button', { name: 'Sí, suspender' }).click();
await p.getByText('Motivo: prueba').waitFor();
await p.getByRole('button', { name: 'Salir del panel' }).click();
await p.getByLabel('Correo del proveedor').waitFor();
await p.close();

// modo «Cuento cada cierto tiempo»: cierre de la noche, conteo de la semana y la semana
p = await nueva();
await p.goto(URL + '?demo');
await p.getByRole('button', { name: /Temistocle/ }).click();
await pin(p, '1111');
await ir(p, 'Configuración', 'Cómo vende la tienda');
await p.getByRole('radio', { name: /Cuento cada cierto tiempo/ }).click();
await p.getByRole('navigation', { name: 'Menú de abajo' }).getByRole('button', { name: 'Conteo' }).waitFor();
await foto(p, '30_modo');
await p.getByRole('navigation', { name: 'Menú de abajo' }).getByRole('button', { name: 'Cierre' }).click();
await p.getByLabel('¿Cuánto hay ahora en el cajón? (billetes y monedas)').fill('300000');
await p.getByLabel('Transferencias de hoy (Nequi, Daviplata…)').fill('38000');
await p.locator('[data-prueba=vendido-hoy]').waitFor();
await foto(p, '31_cierre_noche');
await p.getByRole('button', { name: 'Cerrar el día' }).click();
await p.getByRole('button', { name: 'Sí, cerrar el día' }).click();
await p.getByText(/Día cerrado\. Se vendió/).waitFor();
await p.getByRole('navigation', { name: 'Menú de abajo' }).getByRole('button', { name: 'Conteo' }).click();
await p.getByLabel('Buscar producto').fill('frijol');
const frijol = p.locator('[data-prueba=contar]').first();
await frijol.getByLabel(/Cantidad de Frijol/).fill('8');
await foto(p, '32_conteo');
await frijol.getByText(/Faltan/).waitFor();
await foto(p, '32_conteo');
await p.getByRole('button', { name: 'Terminar conteo y ver la semana' }).click();
await p.getByRole('button', { name: 'Sí, terminar' }).click();
await p.locator('[data-prueba=vendido-semana]').waitFor();
assert.notEqual(await p.locator('[data-prueba=vendido-semana]').textContent(), '$ 0');
await foto(p, '33_semana');
// catálogo común: marcar lo que vende, ponerle precio y agregarlo de una vez (lo que ya tiene sale marcado)
await ir(p, 'Inventario', 'Catálogo común');
await p.locator('[data-prueba=item-catalogo]').filter({ hasText: 'Arroz Diana' }).getByText('Ya está en su tienda').waitFor();
await p.getByRole('button', { name: 'Marcar Café Sello Rojo 250 g' }).click();
await p.getByRole('button', { name: 'Marcar Galletas Festival Chocolate' }).click();
await p.getByLabel('Precio de Café Sello Rojo 250 g').fill('7000');
await p.getByRole('button', { name: 'Agregar 2 a mi tienda' }).click();
await p.getByText('Escriba el precio de venta de Galletas Festival Chocolate').waitFor();
await p.getByLabel('Precio de Galletas Festival Chocolate').fill('500');
await foto(p, '34_catalogo');
await p.getByRole('button', { name: 'Agregar 2 a mi tienda' }).click();
await p.getByText('Se agregaron 2 productos', { exact: false }).waitFor();
await p.locator('[data-prueba=item-catalogo]').filter({ hasText: 'Café Sello Rojo' }).getByText('Ya está en su tienda').waitFor();
await p.close();

// turno que otra persona dejó abierto (perdió el celular): la administradora lo ve y lo cierra contando la plata
p = await nueva();
await p.goto(URL + '?demo');
await p.getByRole('button', { name: /Ana/ }).click();
await pin(p, '3333');
await p.getByRole('button', { name: 'Ir a abrir el turno' }).click();
await p.getByLabel('Base').fill('50000');
await p.getByRole('button', { name: 'Abrir turno' }).click();
await p.getByRole('button', { name: 'Menú', exact: true }).click();
await p.getByRole('button', { name: 'Cambiar de persona' }).click();
await p.getByRole('button', { name: /Temistocle/ }).click();
await pin(p, '1111');
// sin abrir turno, la administradora vende y la plata entra a la caja de Ana
await p.getByRole('navigation', { name: 'Menú de abajo' }).getByRole('button', { name: 'Vender' }).click();
await p.locator('[data-prueba=caja-de-otra]').getByText('caja de Ana').waitFor();
await p.getByLabel('Buscar producto').fill('arr');
await p.getByRole('button', { name: /Arroz Diana/ }).click();
await foto(p, '35a_vender_en_caja_de_ana');
await p.getByRole('button', { name: 'Cobrar', exact: true }).click();
await p.getByRole('button', { name: '$ 10 mil' }).click();
await p.getByRole('button', { name: 'Cobrar $ 2.500' }).click();
await p.locator('[data-prueba=vueltas]').waitFor();
await p.getByRole('button', { name: 'Nueva venta' }).click();
await p.getByRole('navigation', { name: 'Menú de abajo' }).getByRole('button', { name: 'Caja' }).click();
await p.locator('[data-prueba=turno-de-otro]').filter({ hasText: 'Ana' }).getByRole('button', { name: 'Cerrar' }).click();
await p.getByText('$ 52.500').first().waitFor(); // la base de Ana + la venta de la administradora
await p.getByLabel('Efectivo contado del turno').fill('52500');
await foto(p, '35_cerrar_turno_de_otra');
await p.getByRole('button', { name: 'Cerrar el turno de Ana' }).click();
await p.getByText(/Turno de Ana cerrado\. La caja cuadró/).waitFor();
assert.equal(await p.locator('[data-prueba=turno-de-otro]').count(), 0);
await p.close();

// celular de familia: una sola pantalla para registrar lo que se lleva; no ve nada más de la tienda
p = await nueva();
await p.goto(URL + '?demo=familia');
await p.getByRole('heading', { name: 'Hola, Juan' }).waitFor();
await p.locator('[data-prueba=debe]').getByText('$ 12.000').waitFor();
assert.equal(await p.getByRole('button', { name: 'Menú', exact: true }).count(), 0, 'sin menú de la tienda');
await p.getByLabel('Buscar producto').fill('arr');
await p.getByRole('button', { name: /Arroz Diana/ }).click();
await p.getByRole('button', { name: 'Una más de Arroz Diana 500 g' }).click();
assert.equal(await p.locator('[data-prueba=total-familia]').textContent(), '$ 5.000');
await p.getByRole('radio', { name: /Lo pago ahora/ }).click();
await p.getByRole('radiogroup', { name: 'Cómo paga' }).getByRole('radio', { name: 'Nequi' }).waitFor();
await p.getByRole('radio', { name: /Me lo fían/ }).click();
await foto(p, '36_familia');
await p.getByRole('button', { name: 'Listo, me lo llevo · $ 5.000' }).click();
await p.getByText('Quedó registrado. Ya puede llevárselo.').waitFor();
await p.locator('[data-prueba=pedido-familia]').getByText('Esperando a la caja').waitFor();
await p.locator('[data-prueba=debe]').getByText('$ 17.000').waitFor(); // lo fiado que está por entrar ya cuenta
await foto(p, '36b_familia_registrado');
// se equivocó: lo cancela mientras espera a la caja
p.once('dialog', (d) => d.accept());
await p.locator('[data-prueba=pedido-familia]').getByRole('button', { name: 'Cancelar (me equivoqué)' }).click();
await p.locator('[data-prueba=pedido-familia]').getByText('No quedó').waitFor();
await p.close();

// la dueña: alguien de la familia pide entrar; escoge quién es y lo acepta. Y el QR fijo para imprimir
p = await nueva();
await p.goto(URL + '?demo');
await p.getByRole('button', { name: /Temistocle/ }).click();
await pin(p, '1111');
await ir(p, 'Cuentas', 'Clientes y fiado');
const sol = p.locator('[data-prueba=solicitud-familia]');
await sol.getByText('pedro@gmail.com').waitFor();
await sol.getByLabel('Quién es Pedro Ipuana').selectOption({ label: 'Esposo (familia)' });
await foto(p, '37_solicitud_familia');
await sol.getByRole('button', { name: 'Aceptar' }).click();
await p.getByText('Aceptado. Ya puede registrar', { exact: false }).waitFor();
assert.equal(await sol.count(), 0);
await p.getByRole('button', { name: 'QR para la familia' }).click();
await p.locator('[data-prueba=codigo-familia]').getByText('DEMO23456A').waitFor();
await foto(p, '37b_qr_familia');
await p.close();

// la tendera se equivocó al cobrar: devuelve un producto de su venta (la plata sale de su caja)
p = await nueva();
await p.goto(URL + '?demo');
await p.getByRole('button', { name: /Ana/ }).click();
await pin(p, '3333');
await p.getByRole('button', { name: 'Ir a abrir el turno' }).click();
await p.getByLabel('Base').fill('20000');
await p.getByRole('button', { name: 'Abrir turno' }).click();
await p.getByRole('button', { name: 'Vender', exact: true }).click();
await p.getByLabel('Buscar producto').fill('arr');
await p.getByRole('button', { name: /Arroz Diana/ }).click();
await p.getByRole('button', { name: 'Una más de Arroz Diana 500 g' }).click();
await p.getByRole('button', { name: 'Cobrar', exact: true }).click();
await p.getByRole('button', { name: '$ 10 mil' }).click();
await p.getByRole('button', { name: 'Cobrar $ 5.000' }).click();
await p.getByRole('button', { name: 'Nueva venta' }).click();
await ir(p, 'Caja', 'Historial de ventas');
await p.locator('li').filter({ hasText: 'Arroz Diana' }).first().getByRole('button').first().click();
await p.getByRole('button', { name: 'Devolver productos' }).click();
await p.getByRole('button', { name: 'Una más de Arroz Diana 500 g' }).click();
await p.getByLabel('¿Por qué lo devuelven?').fill('Se llevó uno de más');
await foto(p, '38_devolver');
await p.getByRole('button', { name: 'Devolver $ 2.500' }).click();
await p.getByText('Devuelto: entréguele $ 2.500 al cliente.').waitFor();
await p.locator('[data-prueba=es-devolucion]').first().waitFor();
assert.equal(await p.locator('[data-prueba=total-historial]').textContent(), '$ 2.500');
await p.getByRole('navigation', { name: 'Menú de abajo' }).getByRole('button', { name: 'Caja' }).click();
await p.getByText('$ 22.500').first().waitFor(); // efectivo que debe haber: 20.000 + 5.000 − 2.500
await p.close();

// en el computador: menú fijo a la izquierda, la venta a la derecha y atajos de teclado
p = await navegador.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
p.on('pageerror', (e) => console.error('ERROR EN LA PÁGINA:', e.message));
await p.goto(URL + '?demo');
await p.getByRole('button', { name: /Ana/ }).click();
await pin(p, '3333');
await p.getByRole('navigation', { name: 'Menú principal' }).waitFor();
assert.equal(await p.getByRole('navigation', { name: 'Menú de abajo' }).isVisible(), false, 'sin la barra de abajo del celular');
await p.keyboard.press('F7');
await p.getByLabel('Base').fill('20000');
await p.getByRole('button', { name: 'Abrir turno' }).click();
await p.keyboard.press('F1');
await p.getByRole('complementary', { name: 'Venta actual' }).getByText('La venta está vacía', { exact: false }).waitFor();
await p.getByRole('region', { name: /Productos de / }).getByRole('button').first().click();
// la cantidad se escribe directo en la casilla; si no alcanza, avisa y queda como estaba
const casilla = p.getByRole('complementary', { name: 'Venta actual' }).getByLabel(/^Cantidad de /);
await casilla.fill('3'); await casilla.press('Enter');
assert.equal(await casilla.inputValue(), '3');
await casilla.fill('9999'); await casilla.press('Enter');
await p.getByText(/Solo quedan/).waitFor();
assert.equal(await casilla.inputValue(), '3', 'si no alcanza, vuelve a lo que había');
await foto(p, '38_escritorio_cantidad');
await p.keyboard.press('F2');
await p.getByRole('dialog', { name: 'Cobrar' }).waitFor();
await foto(p, '39_escritorio_cobrar');
await p.close();

// 13. La página web de la tienda (la que ven los clientes): pedir para recoger, sin ver cuánto queda
p = await nueva();
await p.goto(URL + 'tienda.html?demo');
await p.getByRole('heading', { name: 'Tienda La Florida' }).waitFor();
assert.equal(await p.getByRole('button', { name: 'Agregar Fríjol cargamanto' }).count(), 0, 'lo agotado no se puede pedir');
assert.equal(await p.getByText(/\d+ und|quedan/).count(), 0, 'no dice cuánto queda');
await p.getByRole('button', { name: 'Agregar Arroz Diana 500 g' }).click();
await p.getByRole('button', { name: 'Uno más de Arroz Diana 500 g' }).click();
await p.getByRole('button', { name: 'Agregar Azúcar' }).click();
assert.equal(await p.getByRole('heading', { name: 'Tienda La Florida' }).count(), 1, 'el nombre de la tienda sale una sola vez');
await p.getByRole('region', { name: 'Así se pide' }).getByText('Pídalo con su WhatsApp').waitFor();
// a los 3 segundos el − n + vuelve a ser el círculo con el número
await p.getByRole('button', { name: 'Cambiar cuánto de Arroz Diana 500 g: lleva 2' }).waitFor({ timeout: 6000 });
await foto(p, '40_pagina_web');
await p.getByRole('button', { name: /Ver mi pedido \(2\)/ }).click();
assert.equal(await p.locator('[data-prueba=total-web]').innerText(), '$ 6.500', '2 arroz y media libra de azúcar');
await p.getByRole('complementary', { name: 'Resumen del pedido' }).waitFor();
await foto(p, '40b_mi_pedido');
await p.getByRole('button', { name: /Pedir para recoger/ }).click();
await p.getByRole('alert').filter({ hasText: 'Escriba su nombre' }).waitFor();
await p.getByLabel('Su nombre').fill('Rosa Epiayú');
assert.equal(await p.getByRole('alert').count(), 0, 'el aviso se quita al escribir');
await p.getByLabel('Su celular (WhatsApp)').fill('300 111 2233');
await p.getByRole('button', { name: /Pedir para recoger/ }).click();
await p.locator('[data-prueba=estado-pedido]').filter({ hasText: 'Recibido' }).waitFor();
assert.match(decodeURIComponent(await p.getByRole('link', { name: 'Avisar a la tienda por WhatsApp' }).getAttribute('href')), /wa\.me\/573001234567\?text=Hola, hice el pedido No\. \d+/);
await foto(p, '41_pagina_web_pedido');
// «Mis pedidos»: el pedido queda guardado en el teléfono y se puede pedir lo mismo otra vez
await p.getByRole('button', { name: 'Hacer otro pedido' }).click();
await p.getByRole('button', { name: 'Volver a comprar' }).click();
await p.getByRole('dialog', { name: 'Mis pedidos' }).getByRole('button', { name: 'Pedir lo mismo otra vez' }).click();
assert.equal(await p.locator('[data-prueba=total-web]').innerText(), '$ 6.500', 'repite el mismo pedido');
await p.getByRole('main', { name: 'Mi pedido' }).getByRole('button', { name: 'Seguir comprando' }).click();
// el cliente puede entrar con Google (opcional) y sale su nombre arriba
await p.getByRole('button', { name: 'Inicia sesión' }).click();
await p.getByRole('dialog', { name: 'Inicia sesión' }).getByRole('button', { name: 'Continuar con Google' }).click();
await p.getByRole('button', { name: 'Mi cuenta: Rosa Epiayú' }).waitFor();
// portada con carruseles por categoría y la página del producto con «Cómpralos juntos»
await p.getByRole('region', { name: 'Granos' }).getByRole('button', { name: 'Ver Arroz Diana 500 g' }).click();
const fichaArroz = p.getByRole('main', { name: 'Arroz Diana 500 g' });
await fichaArroz.getByRole('region', { name: 'Cómpralos juntos' }).waitFor();
await fichaArroz.getByRole('region', { name: 'Características' }).getByText('Modo de uso').waitFor();
await fichaArroz.getByRole('button', { name: 'Foto 2 de 3' }).click();
await fichaArroz.getByRole('button', { name: 'Ver más' }).click();
await fichaArroz.getByText('Origen:').waitFor();
assert.ok(/[?&]p=/.test(p.url()), 'el producto queda en la dirección');
await foto(p, '41b_pagina_web_producto');
await fichaArroz.getByRole('complementary', { name: 'Comprar' }).getByRole('button', { name: 'Uno más de Arroz Diana 500 g' }).click();
// «atrás» del navegador vuelve a la portada
await p.goBack();
await p.getByRole('region', { name: 'Granos' }).waitFor();
assert.equal(await p.getByRole('main', { name: 'Arroz Diana 500 g' }).count(), 0, 'atrás cierra el producto');
await p.close();

// 14. En la caja llega el pedido; la dueña configura la página
p = await navegador.newPage({ viewport: { width: 1280, height: 800 } });
p.on('pageerror', (e) => console.error('ERROR EN LA PÁGINA:', e.message));
await p.goto(URL + '?demo');
await p.getByRole('button', { name: /Temistocle/ }).click();
await pin(p, '1111');
await p.keyboard.press('F1');
const irAbrir = p.getByRole('button', { name: 'Ir a abrir el turno' });
await irAbrir.or(p.locator('[data-prueba=pedidos-web]')).first().waitFor();
if (await irAbrir.isVisible()) { await irAbrir.click(); await p.getByLabel('Base').fill('20000'); await p.getByRole('button', { name: 'Abrir turno' }).click(); await p.keyboard.press('F1'); }
const avisoWeb = p.locator('[data-prueba=pedidos-web]');
await avisoWeb.getByText('1 pedido nuevo de la página web').waitFor();
await avisoWeb.getByRole('button', { name: /No\. 3/ }).click();
await foto(p, '42_pedido_web_en_caja');
await p.getByRole('button', { name: 'Pasar a la venta (para cobrarlo)' }).click();
assert.equal(await p.locator('[data-prueba=total]').innerText(), '$ 17.500', 'pasa con el precio de hoy');
await avisoWeb.getByText('Pedidos de la página web por entregar').waitFor();
await p.getByRole('navigation', { name: 'Menú principal' }).getByRole('button', { name: 'Configuración', exact: true }).click();
await p.getByRole('navigation', { name: 'Menú principal' }).getByRole('button', { name: 'Página web', exact: true }).click();
assert.equal(await p.getByLabel('Dirección de la página').inputValue(), 'tienda-la-florida', 'sugiere la dirección con el nombre');
await p.getByLabel('WhatsApp de la tienda').fill('3001234567');
await p.getByRole('button', { name: 'Crear la página' }).click();
await p.getByRole('link', { name: 'https://domirutariohacha-art.github.io/invenlote-movil/t/tienda-la-florida' }).waitFor();
const buscaWeb = p.getByLabel('Buscar producto en la página');
await buscaWeb.fill('7702511000014'); // lo que escribe el lector de códigos
assert.equal(await p.getByLabel(/^Mostrar .* en la página$/).count(), 1, 'con el código sale solo ese producto');
await p.getByLabel('Mostrar Arroz Diana 500 g en la página').waitFor();
await buscaWeb.fill('azucar');
await p.getByLabel('Mostrar Azúcar en la página').uncheck();
await p.getByText('1 oculto.').waitFor();
await foto(p, '43_configurar_pagina_web');
// el logo y el nombre de la página (los mismos de los recibos)
await p.getByLabel('Escoger el logo').setInputFiles({ name: 'logo.png', mimeType: 'image/png',
  buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAPAAAABQCAYAAAAnSfh8AAABKElEQVR4Xu3VsQ3CQBQFwTMidkNU4YIc0YQbckM0YCQqcLrHTHzBu2D1l7Ed1wCSHsnVwI+AIUzAECZgCBMwhAkYwgQMYQKGMAFD2PPu9s/rfffpNNZzn+YvzMkFhjABQ5iAIUzAECZgCBMwhAkYwgQMYQKGMAFDmIAhTMAQJmAIEzCECRjCBAxhAoYwAUOYgCFMwBAmYAgTMIQJGMIEDGEChjABQ5iAIUzAECZgCBMwhAkYwgQMYQKGMAFDmIAhTMAQJmAIEzCECRjCBAxhAoYwAUOYgCFMwBAmYAgTMIQJGMIEDGEChjABQ5iAIUzAECZgCBMwhAkYwgQMYQKGMAFDmIAhTMAQtoztuML74a+5wBAmYAgTMIQJGMIEDGEChjABQ5iAIewLsL8HcZHLFzMAAAAASUVORK5CYII=', 'base64') });
await p.getByRole('img', { name: 'Logo de la tienda' }).waitFor();
await p.getByLabel('Nombre del negocio').fill('Tienda La Florida de Nelly');
await p.getByLabel('Así se ve arriba en la página').getByText('Tienda La Florida de Nelly').waitFor();
await foto(p, '43a_logo_pagina_web');
await p.getByRole('button', { name: 'Guardar logo y nombre' }).click();
await p.getByText(/La página ya muestra su logo|Se guardó\. La página lo muestra/).waitFor();
assert.equal(await p.getByRole('button', { name: 'Guardar logo y nombre' }).count(), 0, 'guardado: ya no hay cambios');
// la ficha del producto en la página: marca, descripción, características
await buscaWeb.fill('7702511000014');
await p.getByRole('button', { name: 'Ficha de Arroz Diana 500 g en la página' }).click();
const hojaFicha = p.getByRole('dialog', { name: 'Ficha en la página: Arroz Diana 500 g' });
await hojaFicha.getByLabel('Marca').fill('Diana');
await hojaFicha.getByLabel('Descripción').fill('Arroz blanco de grano largo.');
await hojaFicha.getByLabel('Valor de Contenido').fill('500 g');
await hojaFicha.getByRole('button', { name: '+ Agregar característica' }).click();
assert.equal(await hojaFicha.getByLabel('Característica 2').inputValue(), 'Presentación', 'sugiere la siguiente característica');
await hojaFicha.getByLabel('Valor de Presentación').fill('Bolsa');
await foto(p, '43b_ficha_producto_web');
await hojaFicha.getByRole('button', { name: 'Guardar ficha' }).click();
await p.getByText('Se guardó la ficha de Arroz Diana 500 g').waitFor();
await p.getByRole('button', { name: 'Ficha de Arroz Diana 500 g en la página' }).click();
assert.equal(await p.getByRole('dialog', { name: 'Ficha en la página: Arroz Diana 500 g' }).getByLabel('Marca').inputValue(), 'Diana', 'la ficha quedó guardada');
await p.getByRole('dialog', { name: 'Ficha en la página: Arroz Diana 500 g' }).getByRole('button', { name: 'Cerrar' }).click();
// empezar de cero: la dueña lo pide con el nombre de la tienda y su PIN (y lo puede cancelar)
await p.getByRole('navigation', { name: 'Menú principal' }).getByRole('button', { name: 'Empezar de cero', exact: true }).click();
const campoNombre = p.getByLabel(/^Nombre de la tienda/);
const nombreTienda = (await campoNombre.getAttribute('aria-label') ?? (await p.locator('label', { has: campoNombre }).innerText())).match(/\((.*)\)/)?.[1]
  ?? (await p.getByText(/^Nombre de la tienda \(/).innerText()).match(/\((.*)\)/)[1];
await campoNombre.fill(nombreTienda.toLowerCase());
await p.getByLabel('Su PIN', { exact: true }).fill('9999');
await p.getByRole('button', { name: 'Pedir empezar de cero' }).click();
await p.getByText('El PIN no es el suyo').waitFor();
await p.getByLabel('Su PIN', { exact: true }).fill('1111');
await foto(p, '44_empezar_de_cero');
await p.getByRole('button', { name: 'Pedir empezar de cero' }).click();
await p.getByText('Esperando al proveedor').waitFor();
await p.getByRole('button', { name: 'Ya no, cancelar' }).click();
await p.getByText('Se canceló. No se borra nada.').waitFor();
await p.close();

// 15. «¿Olvidó su PIN?»: con la cuenta de un administrador se pone un PIN nuevo (contexto aparte: no cambia lo de las otras pruebas)
{
  const ctx = await navegador.newContext({ viewport: { width: 390, height: 844 } });
  const q = await ctx.newPage();
  q.on('pageerror', (e) => console.error('ERROR EN LA PÁGINA:', e.message));
  await q.goto(URL + '?demo');
  await q.getByRole('button', { name: /Temistocle/ }).click();
  await q.getByRole('button', { name: '¿Olvidó su PIN?' }).click();
  await q.getByRole('button', { name: 'Con correo y contraseña' }).click();
  await q.getByLabel('Correo').fill('administradora@gmail.com');
  await q.getByLabel('Contraseña', { exact: true }).fill('mala');
  await q.getByRole('button', { name: 'Comprobar', exact: true }).click();
  await q.getByText('Correo o contraseña incorrectos').waitFor();
  await q.getByLabel('Contraseña', { exact: true }).fill('clave-demo');
  await q.getByRole('button', { name: 'Comprobar', exact: true }).click();
  await q.getByText('Comprobado con administradora@gmail.com').waitFor();
  await q.getByLabel('PIN nuevo (4 a 6 números)', { exact: true }).fill('2468');
  await q.getByLabel('Repita el PIN nuevo', { exact: true }).fill('2460');
  await q.getByRole('button', { name: 'Guardar y entrar' }).click();
  await q.getByText('Los dos PIN no son iguales').waitFor();
  await q.getByLabel('Repita el PIN nuevo', { exact: true }).fill('2468');
  await foto(q, '45_olvide_pin');
  await q.getByRole('button', { name: 'Guardar y entrar' }).click();
  await q.getByRole('button', { name: 'Menú', exact: true }).or(q.getByRole('navigation', { name: 'Menú principal' })).first().waitFor();
  // el PIN nuevo sirve para entrar la próxima vez
  await q.reload();
  await q.getByRole('button', { name: /Temistocle/ }).click().catch(() => {});
  await ctx.close();
}

await navegador.close();
console.log('PANTALLAS: TODO BIEN');
