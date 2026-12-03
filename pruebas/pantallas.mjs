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
  return p;
};
const foto = (p, n) => p.screenshot({ path: `pruebas/capturas/${n}.png` });
const pin = async (p, s) => { for (const d of s) await p.getByRole('button', { name: d, exact: true }).click(); };

// 1. Celular recién instalado
let p = await nueva();
await p.goto(URL + '?demo=nuevo');
await p.getByRole('button', { name: 'Soy la administradora: crear mi tienda' }).waitFor();
await foto(p, '01_bienvenida');
await p.getByRole('button', { name: 'Me dieron un código' }).click();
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
await p.getByRole('button', { name: 'Vender' }).click();
await p.getByLabel('Buscar producto').fill('arr');
await p.getByRole('button', { name: /Arroz Diana/ }).click();
await p.getByRole('button', { name: 'Una más de Arroz Diana 500 g' }).click();
await p.getByLabel('Buscar producto').fill('azu');
await p.getByRole('button', { name: /Azúcar/ }).click();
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
await p.getByRole('button', { name: 'Nueva venta' }).click();
assert.equal(await p.locator('[data-prueba=total]').textContent(), '$ 0');

// 2b. Venta fiada a Doña Rosa y abono
await p.getByLabel('Buscar producto').fill('panela');
await p.getByRole('button', { name: /Panela/ }).click();
await p.getByRole('button', { name: 'Cobrar', exact: true }).click();
await p.getByRole('radio', { name: 'Fiado' }).click();
await p.getByRole('button', { name: /Doña Rosa/ }).click();
await foto(p, '14_fiado');
await p.getByRole('button', { name: 'Cobrar $ 2.000' }).click();
await p.getByRole('button', { name: 'Nueva venta' }).click();
await p.getByRole('button', { name: 'Más' }).click();
await p.getByRole('button', { name: /Clientes/ }).click();
await p.getByRole('button', { name: /Doña Rosa/ }).click();
await p.getByText('$ 2.000').first().waitFor();
await p.getByRole('button', { name: 'Recibir abono' }).click();
await p.getByLabel('Valor').fill('500');
await p.getByRole('dialog').getByRole('button', { name: 'Recibir abono' }).click();
await p.getByText('$ 1.500').first().waitFor();
await foto(p, '15_cliente');
await p.getByRole('button', { name: 'Volver' }).click();
await p.getByRole('button', { name: 'Volver' }).click();
assert.equal(await p.getByRole('button', { name: /Compras/ }).count(), 0, 'la cajera no debe ver Compras');
await p.getByRole('button', { name: 'Vender' }).click();

// 3. La cajera no ve costos ni usuarios ni ganancias
await p.getByRole('button', { name: 'Productos' }).click();
await p.getByRole('button', { name: /Leche Alpina/ }).click();
assert.equal(await p.getByText('Precio de compra (costo)').count(), 0, 'la cajera no debe ver el costo');
await foto(p, '08_producto_cajera');
await p.getByRole('button', { name: 'Volver' }).click();
await p.getByRole('button', { name: 'Más' }).click();
assert.equal(await p.getByRole('button', { name: /Usuarios/ }).count(), 0, 'la cajera no debe ver Usuarios');
await p.getByRole('button', { name: /Reportes/ }).click();
await p.getByText('Lo más vendido').waitFor();
assert.equal(await p.getByText('Ganancia:').count(), 0, 'la cajera no debe ver la ganancia');
await p.getByRole('button', { name: 'Volver' }).click();
await p.getByRole('button', { name: 'Turno' }).click();
await p.getByText('Efectivo que debe haber').waitFor();
await foto(p, '09_turno');
await p.close();

// 4. La dueña ve todo
p = await nueva();
await p.goto(URL + '?demo');
await p.getByRole('button', { name: /Temistocle/ }).click();
await pin(p, '1111');
await p.getByRole('button', { name: 'Productos' }).click();
await p.getByText('Solo los que se están acabando').waitFor();
await foto(p, '10_productos');
await p.getByRole('button', { name: /Leche Alpina/ }).click();
assert.equal(await p.getByText('Precio de compra (costo)').count(), 1);
await foto(p, '11_producto_duena');
await p.getByRole('button', { name: 'Volver' }).click();
await p.getByRole('button', { name: 'Más' }).click();
await foto(p, '12_mas');
await p.getByRole('button', { name: /Usuarios/ }).click();
await p.getByRole('button', { name: /Ana/ }).click();
await foto(p, '13_usuario');
await p.getByRole('button', { name: 'Volver' }).click();
await p.getByRole('button', { name: 'Volver' }).click();
await p.getByRole('button', { name: /Compras/ }).click();
await p.getByRole('button', { name: 'Registrar compra' }).click();
await p.getByLabel('Proveedor').selectOption({ label: 'Distribuidora La Costa' });
await p.getByRole('radio', { name: 'A crédito' }).click();
await p.getByLabel('Buscar producto').fill('leche');
await p.getByRole('button', { name: /Leche Alpina/ }).click();
await p.getByLabel('Cantidad').fill('12');
await foto(p, '16_compra');
await p.getByRole('button', { name: 'Guardar compra' }).click();
await p.getByText('A crédito, vence').waitFor();
await foto(p, '17_compras');
await p.close();

await navegador.close();
console.log('PANTALLAS: TODO BIEN');
