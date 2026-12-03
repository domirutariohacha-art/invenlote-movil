# InvenLote móvil: diseño

Fecha: 3 de diciembre de 2026
Estado: aprobado por el usuario (3 de diciembre de 2026)

## 1. Qué es y por qué

**InvenLote** es una app de Android (APK) para vender en una tienda de barrio **sin domicilios**. Es un proyecto nuevo y
aparte de DomiRuta: otro código, otro repositorio y otra base en la nube. Lleva la parte de caja de
DomiRuta (vender, productos, inventario, compras, gastos, cartera, cierre y reportes), pero en el celular.

Por qué: en el computador es más difícil de usar y la dueña no ve lo que pasa en la tienda si no está ahí.
Con la app, **la tendera vende desde su celular** y **la administradora revisa desde el suyo** cuando
quiera (por ejemplo, en la noche), y las dos guardan una copia de todo.

## 2. Metas

- Vender rápido desde el celular: buscar o escanear con la cámara, cobrar y dar las vueltas.
- Que la venta **nunca falle por falta de internet**: todo se guarda primero en el celular.
- Que la administradora vea ventas, ganancias, faltantes, gastos y cartera en su celular.
- Que los dos celulares tengan **copia completa** de los datos (si se pierde uno, no se pierde nada).
- Costo mensual **$0** (Supabase plan gratis).
- Mismo manual de marca que DomiRuta.

## 3. Lo que NO lleva

- Domicilios, mapa, rutas, salidas, repartidores, tienda en línea, avisos push y WhatsApp Cloud API.
- Factura electrónica DIAN (solo comprobante de venta).
- Impresora térmica en la primera versión: el comprobante se comparte como imagen o PDF (WhatsApp, etc.).
- Versión para iPhone y Play Store por ahora (el APK se instala directo).

## 4. Lo que no puede pasar (aunque "funcione")

- Que una venta se pierda o se cuente dos veces al sincronizar.
- Que la tendera vea las ganancias, los precios de compra o pueda cambiar precios.
- Que alguien de afuera lea los datos de la tienda.
- Que la clave secreta de Supabase quede dentro de la app o en GitHub.

## 5. Personas y permisos (igual que DomiRuta)

Decidido por el usuario: "ya sabes cómo funcionan los roles", es decir, **el mismo modelo de DomiRuta**
(`rutas.modelo.Rol` y `rutas.logica.Permiso`).

**Roles:** Administrador y Cajero (la tendera es un cajero).

**Permisos:**

| Permiso | Qué deja hacer | Administrador | Cajero |
|---|---|---|---|
| VER_INVENTARIO | Ver productos, precio de venta y existencias | Sí | Sí, siempre |
| EDITAR_PRODUCTOS | Crear, editar, borrar e importar productos, cambiar precios y categorías | Sí | Casilla |
| REGISTRAR_COMPRAS | Registrar y ver compras a proveedores (ve los costos) | Sí | Casilla |
| REGISTRAR_GASTOS | Registrar, abonar, anular y ver los gastos | Sí | Casilla |
| VER_CARTERA | Cuentas por cobrar y por pagar, abonos y flujo de efectivo | Sí | Casilla |
| VER_COSTOS | Ver el valor de compra y la ganancia | Sí | Casilla |
| ADMIN_USUARIOS | Usuarios, configuración y celulares vinculados | Sí | Nunca |

- Todo cajero vende, cobra, deja ventas en espera, fía dentro del cupo y abre/cierra su turno.
- Las "casillas" las marca el administrador para cada cajero en Configuración › Usuarios.
- **El dueño** (el primer administrador) no puede ser desactivado ni perder su clave por otro
  administrador; nadie se desactiva a sí mismo; un administrador maneja a los cajeros y solo el dueño
  maneja a otros administradores (igual que `BaseTienda.revisarQuienPuede`).
- Cada venta, cierre y movimiento guarda quién lo hizo.
- Puede haber varios cajeros y varios administradores, cada uno con su usuario y PIN.
- En la nube, un celular solo recibe lo que su usuario puede ver (por ejemplo, sin costos si no tiene
  VER_COSTOS).

## 6. Partes de la app (todo lo de la caja de DomiRuta)

1. **Vender**: escáner con la cámara, búsqueda por nombre o código, granel por peso o por valor
   ("2.000 de azúcar"), descuento, venta en espera, medios de pago (efectivo con vueltas, Nequi, Daviplata,
   Bre-B, transferencia, tarjeta, combinado) y **fiado** con cupo. Comprobante para compartir.
2. **Productos y categorías**: foto con la cámara, código de barras, unidad (unidad, libra, kilo),
   precio de compra y de venta, stock mínimo, activo/inactivo.
3. **Inventario**: existencias, faltantes (bajo el mínimo), entrada de mercancía y ajustes con motivo.
4. **Compras**: proveedores, órdenes de compra, compra de contado o a crédito.
5. **Clientes**: datos y cupo de fiado.
6. **Gastos**: gastos, gastos fijos con aviso de vencimiento, categorías, abonos y **presupuesto** por mes.
7. **Cuentas**: por cobrar (fiado), por pagar (compras y gastos a crédito) y **flujo de efectivo**.
8. **Turnos y cierre de caja**: base, ventas por medio de pago, efectivo esperado contra contado.
9. **Reportes** con gráficas: ventas por día, ganancia, productos más vendidos, por medio de pago,
   exportar a Excel o PDF.
10. **Configuración**: Mi negocio (nombre, NIT, logo), medios de pago, usuarios y celulares vinculados.

**Orden de construcción** (todo entra, esto es solo en qué orden):
- Fase 1: base de la app, vincular celulares, productos, vender, turnos, sincronización y reportes básicos.
- Fase 2: inventario, compras, proveedores, clientes y fiado.
- Fase 3: gastos, presupuesto, cartera y flujo de efectivo.

Cada fase termina con un APK que se puede instalar y probar.

## 7. Formas de construirlo (decidido)

| Opción | Ventaja | Contra |
|---|---|---|
| A. Sin nube, la tendera manda un archivo | $0, sin servidor | Manual; si nadie lo manda, no se ve nada |
| B. Google Drive de la administradora | $0, automático | Configurar inicio con Google es más trabajo |
| **C. Supabase gratis (escogida)** | Automático, copia en la nube, $0 para una tienda | Depende de un servicio; si crece puede tocar pagar |

Descartado: usar el PC viejo como servidor (cortes de luz, seguridad, riesgo de perder todo).

Escogida **C** por el usuario. Proyecto Supabase nuevo y aparte de DomiRuta:
`tienda-pos` (`zrrvbujfgwkmnexwfgxh`, us-east-1, plan Free, cuenta *domirutariohacha-art*).

## 8. Cómo funciona por dentro (decisiones técnicas)

**Tecnología** (decisión mía, igual a la web del repartidor para reusar lo aprendido):
React + TypeScript + Vite + Tailwind, empaquetada como **APK con Capacitor**. Base local **SQLite**
en el celular. Escáner con la cámara (ML Kit). Las versiones exactas se confirman con la documentación
al empezar.

**Primero en el celular, después a la nube.** Cada venta, producto o gasto se guarda en el SQLite del
celular y queda marcado como "pendiente de enviar". Vender nunca espera al internet.

**Sincronización** (no es en vivo, como pidió el usuario):
- La tendera oprime **Enviar** o se envía solo al **cerrar el turno**.
- La administradora oprime **Actualizar** cuando quiera.
- También se puede intentar al abrir la app si hay internet (se puede apagar).
- Primero se suben los pendientes y luego se bajan los cambios desde la última vez.

**Para que nada se duplique ni choque:**
- Cada registro tiene un identificador único (UUID) creado en el celular: si se envía dos veces, la nube
  lo reconoce y no lo repite.
- Las ventas, abonos y movimientos de inventario **nunca se editan**: anular es otro registro. Así dos
  celulares no pueden pisarse.
- El **stock no se guarda como número**: se calcula sumando entradas y salidas. Si la tendera vende
  sin internet y la administradora mete mercancía, al sincronizar el stock queda bien.
- Lo que sí se edita (productos, precios, clientes) lo cambia casi solo la administradora; si hay dos
  cambios, gana el más reciente.

**Cuentas y celulares:**
- La administradora se registra con su correo y contraseña (Supabase Auth). Crea la tienda.
- Para vincular el celular de una tendera, la administradora genera un **código o QR** de un solo uso.
  El celular de la tendera lo lee y queda unido a esa tienda con rol de tendera (sin necesitar correo).
- En el celular, cada persona entra con su **usuario y PIN** (sirve sin internet y para los turnos).
- La administradora puede **desvincular** un celular perdido.

**Seguridad:**
- RLS en todas las tablas: cada celular solo lee y escribe los datos de su tienda.
- La tendera no recibe el precio de compra ni los reportes de ganancia (se le mandan por una vista sin
  esas columnas).
- En la app solo va la dirección del proyecto y la **publishable key**. La secret key nunca.

**Estructuras de la materia** (para mantener el sello del curso): búsqueda del catálogo con **árbol AVL**
por nombre (prefijo) y por código, y **montículo** para ordenar gastos por vencer y cartera, igual que
en DomiRuta.

**Copia de seguridad:** además de la nube, la administradora puede exportar todo a un archivo.

## 9. Lo que se deja al constructor

- Nombres exactos de tablas y pantallas (siguiendo los de DomiRuta cuando aplique).
- Diseño de cada pantalla para celular, aplicando el manual de marca y la skill kit-de-diseno.
- Pruebas: primero la prueba, luego el código; pruebas de la sincronización (doble envío, sin internet,
  dos celulares a la vez) y de las reglas RLS.

## 10. Pendientes del usuario

- ~~Permisos~~ → los mismos de DomiRuta (sección 5).
- ~~Nombre de la app~~ → **InvenLote**. Carpeta del proyecto: `C:\Users\USUARIO\Desktop\InvenLoteMovil`.
- ~~En qué cuenta de GitHub va el repositorio nuevo~~ → **domirutariohacha-art** (la misma con la que se
  entra a este Supabase; no se debe perder el acceso a esa cuenta).
- Activar en Supabase el inicio de sesión anónimo si se usa para vincular celulares (se le guiará).
