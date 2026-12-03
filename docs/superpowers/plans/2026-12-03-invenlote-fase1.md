# InvenLote móvil, fase 1 — Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Un APK de Android con el que la tendera vende sin depender del internet y la administradora ve
ventas y reportes en su celular, sincronizando con Supabase cuando ellas lo piden.

**Architecture:** App web (React) dentro de Capacitor. Toda la lógica vive en `src/nucleo/` como funciones
puras de TypeScript sobre una interfaz `Db` (SQLite), probada con Vitest y `better-sqlite3`; la interfaz
gráfica en `src/pantallas/` solo llama al núcleo. La sincronización sube lo pendiente y baja lo nuevo usando
un contador `version` que pone el servidor. El APK lo arma GitHub Actions.

**Tech Stack:** React 19, TypeScript, Vite 8, Tailwind 4, Vitest; Capacitor 8 (`@capacitor/core` 8.x, no la 9:
los plugins piden `>=8`), `@capacitor-community/sqlite` 8.1.x (+ `jeep-sqlite` para el navegador),
`@capacitor-mlkit/barcode-scanning` 8.2.x (`BarcodeScanner.scan()`), `@capacitor/share`, `@supabase/supabase-js` 2.x,
`qrcode`; pruebas: `better-sqlite3`, Playwright (ya instalado en la nube).

**Spec:** `docs/superpowers/specs/2026-12-03-invenlote-movil-design.md`

## Global Constraints

- Proyecto aparte de DomiRuta. Carpeta: `C:\Users\USUARIO\Desktop\InvenLoteMovil`. Repositorio: cuenta GitHub **domirutariohacha-art**, nombre `invenlote-movil`.
- Supabase: `https://zrrvbujfgwkmnexwfgxh.supabase.co`, publishable key `sb_publishable_Cs_StaLjUs6WzB4ywsQFgw_aVAC4P9G` en `src/config.ts`. **Nunca** la secret key en el código, en `.env` versionado ni en GitHub.
- Sin domicilios, mapa, rutas, salidas, repartidores, tienda en línea, push ni WhatsApp Cloud API.
- Roles y permisos idénticos a DomiRuta: roles `ADMIN`, `CAJERO`; permisos `VER_INVENTARIO`, `EDITAR_PRODUCTOS`, `REGISTRAR_COMPRAS`, `REGISTRAR_GASTOS`, `VER_CARTERA`, `VER_COSTOS`, `ADMIN_USUARIOS` con los mismos textos de casilla que `rutas.logica.Permiso`. Reglas del dueño = `BaseTienda.revisarQuienPuede`.
- Vender nunca espera la red: todo se guarda primero en SQLite y queda `pendiente = 1`.
- Ventas, líneas, pagos y movimientos de inventario no se editan: anular es otro registro. El stock = suma de movimientos.
- IDs: UUID v4 generados en el celular. Dinero: enteros en pesos (sin decimales). Fechas: ISO con zona `America/Bogota`.
- Manual de marca: azul `#005198` / `#003A73`, naranja `#F28C1B` solo para el botón principal (texto `#1F2933`), fondo `#F2F4F7`, Poppins (títulos) e Inter (texto), radio 5 px, foco azul, estados como texto de color (sin píldoras). Diseño para celular (360–430 px de ancho), botones de mínimo 48 px.
- Textos de la app en español sencillo de Colombia. Comentarios en español sencillo.
- Commits: a nombre de TEMISTOCLE EISYANIOR ATENCIO IPUANA, mensaje corto de estudiante y sin atribuciones. **No se hace commit ni push sin que el usuario apruebe el mensaje.** Antes de proponerlo se revisa que ningún archivo tenga atribuciones.
- Se programa en una copia de trabajo y al terminar se copia a la carpeta del proyecto.

## Review Focus

1. **La venta se envía dos veces** (se cae la señal después de subir y antes de recibir la respuesta): la nube no debe duplicarla → prueba `subir dos veces la misma venta deja una sola` (Tarea 11).
2. **Dos celulares venden el mismo producto sin internet** y luego sincronizan: el stock de los dos debe quedar igual a la suma de movimientos → prueba `stock converge con dos celulares` (Tarea 11).
3. **El celular de una tendera no debe recibir precios de compra ni ganancias**, aunque los pida directo a la API → prueba SQL `cajero no lee costo` (Tarea 10).
4. **Granel por valor** ("2.000 de azúcar" con libra a $3.000): cantidad 0,667 lb y total exacto $2.000, sin redondeos que cambien lo cobrado → prueba `granel por valor cobra exacto` (Tarea 7).
5. **Cerrar la app a mitad de una venta** (o que Android la mate al abrir la cámara): el carrito no se pierde → prueba `carrito se recupera` (Tarea 7).

---

### Task 1: Base del proyecto y armado del APK

**Files:**
- Create: `package.json`, `vite.config.ts`, `tsconfig.json`, `index.html`, `src/main.tsx`, `src/App.tsx`, `src/estilos.css`, `src/config.ts`, `capacitor.config.ts`, `.gitignore`, `README.md`, `.github/workflows/apk.yml`, `public/` (íconos InvenLote desde el manual de marca)
- Test: `src/nucleo/humo.test.ts`

**Interfaces:**
- Produces: `config.SUPABASE_URL: string`, `config.SUPABASE_KEY: string`; `capacitor.config.ts` con `appId: 'co.invenlote.app'`, `appName: 'InvenLote'`, `webDir: 'dist'`; scripts `npm run dev | build | test | lint`.

- [ ] **Step 1:** Prueba `humo`: `expect(config.SUPABASE_URL).toBe('https://zrrvbujfgwkmnexwfgxh.supabase.co')` y que `config.SUPABASE_KEY` empiece por `sb_publishable_`.
- [ ] **Step 2:** `npx vitest run` → FAIL (no existe `config`).
- [ ] **Step 3:** Crear el proyecto (Vite React TS), Tailwind 4 con los colores y fuentes del manual como variables en `estilos.css`, `config.ts`, Capacitor 8 (`npx cap init`), `.gitignore` con `node_modules`, `dist`, `android/app/build`, `.env*`.
- [ ] **Step 4:** Workflow `apk.yml`: en `push` a `main` y manual (`workflow_dispatch`): Node 22, `npm ci`, `npm run test`, `npm run build`, `npx cap add android` si no existe la carpeta / `npx cap sync android`, Java 21, `./gradlew assembleDebug`, subir `app-debug.apk` como artifact `InvenLote-apk`.
- [ ] **Step 5:** `npx vitest run` → PASS; `npm run build` sin errores.
- [ ] **Step 6:** Copiar a la carpeta del usuario, `git init` allí, buscar atribuciones y proponer commit `inicio de InvenLote movil`.

### Task 2: Base de datos local

**Files:**
- Create: `src/nucleo/db.ts`, `src/nucleo/esquema.ts`, `src/plataforma/dbCapacitor.ts`, `src/nucleo/pruebas/dbPrueba.ts`
- Test: `src/nucleo/esquema.test.ts`

**Interfaces:**
- Produces:
  - `interface Db { ejecutar(sql: string, params?: unknown[]): Promise<void>; consultar<T>(sql: string, params?: unknown[]): Promise<T[]>; transaccion<T>(f: () => Promise<T>): Promise<T> }`
  - `migrar(db: Db): Promise<number>` (devuelve la versión del esquema; guarda `PRAGMA user_version`)
  - `abrirDbCapacitor(nombre = 'invenlote'): Promise<Db>`; `dbEnMemoria(): Db` (better-sqlite3, solo pruebas)
  - Tablas locales (todas con `id TEXT PRIMARY KEY`, `tienda_id`, `version INTEGER DEFAULT 0`, `pendiente INTEGER DEFAULT 1`, `borrado INTEGER DEFAULT 0`, `creado`, `cambiado`): `usuarios`, `categorias`, `productos`, `movimientos` (tipo `INICIAL|ENTRADA|VENTA|ANULACION|AJUSTE`, `producto_id`, `cantidad REAL`, `costo_unit`, `venta_id`), `ventas`, `venta_lineas`, `venta_pagos`, `turnos`, `ajustes` (clave/valor), `sync_estado` (tabla, cursor).

- [ ] **Step 1:** Pruebas: `migrar crea todas las tablas`, `migrar dos veces no falla y deja la misma versión`.
- [ ] **Step 2:** `npx vitest run src/nucleo/esquema.test.ts` → FAIL.
- [ ] **Step 3:** Implementar `Db`, `migrar` (lista de migraciones numeradas), adaptador de pruebas y de Capacitor (`SQLiteConnection.createConnection(nombre, false, 'no-encryption', 1)`; en navegador, `jeep-sqlite` + `initWebStore`).
- [ ] **Step 4:** Pruebas → PASS.
- [ ] **Step 5:** Copiar y proponer commit `base de datos local`.

### Task 3: Utilidades: pesos, granel, ids y PIN

**Files:**
- Create: `src/nucleo/pesos.ts`, `src/nucleo/granel.ts`, `src/nucleo/ids.ts`, `src/nucleo/pin.ts`
- Test: `src/nucleo/utiles.test.ts`

**Interfaces:**
- Produces: `pesos(n: number): string` → `'$ 12.500'`; `leerPesos(s: string): number` (`'2.000'`→2000, `'$ 12.500'`→12500, `''`→0); `granelPorValor(valor: number, precioUnidad: number): { cantidad: number; total: number }` (cantidad con 3 decimales, `total === valor`); `granelPorCantidad(cantidad, precioUnidad): { cantidad; total }` (total redondeado al peso); `nuevoId(): string` (UUID v4); `hashPin(pin: string, sal?: string): Promise<string>` → `'pbkdf2$100000$<sal>$<hash>'` con WebCrypto SHA-256; `revisarPin(pin, guardado): Promise<boolean>`.

- [ ] **Step 1:** Pruebas con estos valores: `pesos(12500)==='$ 12.500'`; `leerPesos('$ 12.500')===12500`; **`granel por valor cobra exacto`**: `granelPorValor(2000, 3000)` → `{cantidad: 0.667, total: 2000}`; `granelPorCantidad(1.5, 3000).total===4500`; `revisarPin('1234', await hashPin('1234'))===true` y con `'1235'`→`false`; PIN de menos de 4 dígitos → error `'El PIN debe tener 4 a 6 números'`.
- [ ] **Step 2:** FAIL. **Step 3:** Implementar. **Step 4:** PASS. **Step 5:** Copiar y proponer commit.

### Task 4: Árbol AVL y catálogo

**Files:**
- Create: `src/nucleo/estructuras/ArbolAVL.ts`, `src/nucleo/catalogo.ts`
- Test: `src/nucleo/estructuras/ArbolAVL.test.ts`, `src/nucleo/catalogo.test.ts`

**Interfaces:**
- Produces: `class ArbolAVL<V> { insertar(clave: string, valor: V): void; buscar(clave: string): V | undefined; eliminar(clave: string): boolean; conPrefijo(prefijo: string, max?: number): V[]; enOrden(): V[]; altura(): number; tamano(): number }` (mismo comportamiento que `rutas.estructuras.ArbolAVL`; claves repetidas se guardan como lista); `class Catalogo { constructor(productos: Producto[]); porCodigo(codigo: string): Producto | undefined; buscar(texto: string, max = 30): Producto[]; poner(p: Producto): void; quitar(id: string): void }`. La búsqueda por nombre ignora mayúsculas y tildes y busca por prefijo de cada palabra.

- [ ] **Step 1:** Pruebas: insertar 1..1000 en orden deja `altura() <= 11`; rotaciones simple y doble (4 casos); `conPrefijo('ar')` devuelve en orden alfabético; `catalogo.buscar('azucar')` encuentra `'Azúcar Manuelita 500 g'`; `buscar('manu')` también; `porCodigo('7702001001001')`.
- [ ] **Step 2–4:** FAIL → implementar → PASS. **Step 5:** Copiar y proponer commit.

### Task 5: Usuarios, roles y permisos

**Files:**
- Create: `src/nucleo/permisos.ts`, `src/nucleo/usuarios.ts`
- Test: `src/nucleo/usuarios.test.ts`

**Interfaces:**
- Produces: `type Rol = 'ADMIN' | 'CAJERO'`; `enum Permiso` con los 7 permisos y `textoPermiso(p): string | null`; `interface Usuario { id; nombre; usuario; rol: Rol; permisos: Permiso[]; activo: boolean; pinHash: string; creado: string }`; `puede(u: Usuario, p: Permiso): boolean` (ADMIN todo; CAJERO: `VER_INVENTARIO` siempre, `ADMIN_USUARIOS` nunca, los demás si están en `permisos`); `idDueno(db): Promise<string>` (primer ADMIN por `creado`); `revisarQuienPuede(db, quien: Usuario, a: Usuario): Promise<void>` (lanza `Error` con el mismo texto que DomiRuta); `crearUsuario`, `cambiarPin`, `cambiarActivo`, `cambiarPermisos`, `entrar(db, usuario: string, pin: string): Promise<Usuario>`.

- [ ] **Step 1:** Pruebas copiadas en sentido de `PruebasCartera.probarDueno`: el dueño no puede ser desactivado por otro admin; nadie se desactiva a sí mismo; un admin maneja cajeros; solo el dueño maneja otros admins; cajero sin `VER_COSTOS` → `puede` falso; usuario inactivo no entra; PIN malo → `'Usuario o PIN incorrecto'`.
- [ ] **Step 2–4:** FAIL → implementar → PASS. **Step 5:** Copiar y proponer commit.

### Task 6: Productos, categorías e inventario básico

**Files:**
- Create: `src/nucleo/productos.ts`
- Test: `src/nucleo/productos.test.ts`

**Interfaces:**
- Consumes: `Db`, `nuevoId`, `puede`.
- Produces: `interface Producto { id; nombre; codigo: string | null; categoriaId: string | null; unidad: 'UND'|'LB'|'KG'; precioVenta: number; costo: number | null; stockMinimo: number; activo: boolean; foto: string | null }`; `guardarProducto(db, quien: Usuario, p: Partial<Producto> & {nombre: string; precioVenta: number}, stockInicial?: number): Promise<Producto>` (exige `EDITAR_PRODUCTOS`; código repetido → `'Ya existe un producto con ese código'`; crea movimiento `INICIAL`); `listarProductos(db, quien): Promise<(Producto & {stock: number})[]>` (pone `costo: null` si `quien` no tiene `VER_COSTOS`); `stockDe(db, productoId): Promise<number>`; `faltantes(db)`; `guardarCategoria`, `listarCategorias`. Toda escritura marca `pendiente=1`.

- [ ] **Step 1:** Pruebas: crear con stock inicial 10 → `stockDe===10`; cajero sin permiso no crea; cajero no ve `costo`; código repetido; faltantes lista los que están bajo el mínimo.
- [ ] **Step 2–4:** FAIL → implementar → PASS. **Step 5:** Copiar y proponer commit.

### Task 7: Carrito, cobro y ventas

**Files:**
- Create: `src/nucleo/carrito.ts`, `src/nucleo/ventas.ts`
- Test: `src/nucleo/ventas.test.ts`

**Interfaces:**
- Consumes: Tareas 3, 5, 6.
- Produces: `interface Linea { productoId; nombre; unidad; cantidad: number; precioUnit: number; descuento: number; total: number }`; `class Carrito { agregar(p: Producto, cantidad?): void; agregarPorValor(p, valor): void; cambiarCantidad(i, c); quitar(i); descuento(i, pesos); total(): number; lineas: Linea[]; aJson(): string; static deJson(s): Carrito }`; `type Medio = 'EFECTIVO'|'NEQUI'|'DAVIPLATA'|'BREB'|'TRANSFERENCIA'|'TARJETA'`; `interface Pago { medio: Medio; valor: number }`; `vueltas(total, recibidoEfectivo, otros: Pago[]): number`; `cobrar(db, quien, turnoId: string, carrito: Carrito, pagos: Pago[]): Promise<Venta>` (en una transacción: venta + líneas + pagos + movimiento `VENTA` por línea; falla con `'Falta plata: faltan $ X'` si no alcanza); `guardarEnEspera(db, carrito, nombre)`, `listarEnEspera`, `retomar`; `anularVenta(db, quien, ventaId, motivo)` (solo ADMIN; crea movimientos `ANULACION`); `guardarCarritoActual(db, c)` y `leerCarritoActual(db)` en `ajustes`.

- [ ] **Step 1:** Pruebas: venta de 2 productos con efectivo 20.000 sobre 13.500 → vueltas 6.500 y stock baja; pago combinado Nequi 5.000 + efectivo; plata que no alcanza; cajero no anula; anular devuelve el stock; **`carrito se recupera`**: `guardarCarritoActual` y nueva lectura dan las mismas líneas; vender sin turno abierto → `'Abra el turno para vender'`.
- [ ] **Step 2–4:** FAIL → implementar → PASS. **Step 5:** Copiar y proponer commit.

### Task 8: Turnos y cierre de caja

**Files:**
- Create: `src/nucleo/turnos.ts`
- Test: `src/nucleo/turnos.test.ts`

**Interfaces:**
- Produces: `abrirTurno(db, quien, base: number): Promise<Turno>` (uno abierto por usuario y celular); `turnoAbierto(db, quien): Promise<Turno | null>`; `resumenTurno(db, turnoId): Promise<{ ventas: number; porMedio: Record<Medio, number>; efectivoEsperado: number; cantidadVentas: number }>` (`efectivoEsperado = base + efectivo − vueltas`); `cerrarTurno(db, quien, turnoId, contado: number, nota?: string): Promise<{ diferencia: number }>`.

- [ ] **Step 1:** Pruebas: base 50.000 + ventas efectivo 30.000 → esperado 80.000; contado 79.000 → diferencia −1.000; no se abren dos turnos; ventas anuladas no cuentan.
- [ ] **Step 2–4:** FAIL → implementar → PASS. **Step 5:** Copiar y proponer commit.

### Task 9: Reportes básicos

**Files:**
- Create: `src/nucleo/reportes.ts`
- Test: `src/nucleo/reportes.test.ts`

**Interfaces:**
- Produces: `ventasPorDia(db, desde, hasta): Promise<{dia: string; total: number; cantidad: number}[]>`; `ventasPorMedio(db, desde, hasta)`; `masVendidos(db, desde, hasta, n = 10)`; `ganancia(db, quien, desde, hasta): Promise<{ventas; costo; ganancia}>` (lanza `'No tiene permiso para ver ganancias'` sin `VER_COSTOS`; el costo sale del `costo_unit` del movimiento de la venta). Excluyen ventas anuladas.

- [ ] **Step 1–4:** Pruebas con 3 días de ventas fijas y totales exactos → implementar → PASS. **Step 5:** Copiar y proponer commit.

### Task 10: Esquema en Supabase y seguridad

**Files:**
- Create: `supabase/001_esquema.sql`, `supabase/pruebas/rls.sql`, `supabase/LEEME.md`
- Test: `supabase/pruebas/rls.sql` corrido contra un PostgreSQL 16 local en la nube con un esquema `auth` simulado (`auth.uid()` lee `current_setting('prueba.uid')`).

**Interfaces:**
- Produces (en la nube):
  - Tablas espejo de las locales + `tiendas(id, nombre, dueno uuid)`, `miembros(uid uuid, tienda_id, rol, activo, nombre_celular)`, `codigos_vinculo(codigo, tienda_id, rol, vence, usado)`.
  - Secuencia `sync_version` y disparador `poner_version()` en cada tabla: `version := nextval('sync_version')` en insert/update.
  - RLS en todas: solo filas de `tienda_id` donde `auth.uid()` es miembro activo. `productos.costo` y `movimientos.costo_unit` solo los lee un miembro `ADMIN` (los cajeros leen por la vista `productos_caja` sin costo; la tabla queda cerrada para ellos).
  - RPC (security definer): `crear_tienda(nombre text) returns uuid`; `generar_codigo(tienda uuid, rol text) returns text` (6 dígitos, vence en 15 min, solo ADMIN); `vincular_celular(codigo text, nombre_celular text) returns jsonb` (para un usuario anónimo; marca el código usado); `desvincular(uid uuid)`; `subir(tabla text, filas jsonb) returns int` (upsert por `id`, ignora `version`, verifica `tienda_id`); `bajar(tabla text, desde bigint, limite int) returns setof jsonb`.
  - Sin `grant` automáticos: permisos dados tabla por tabla.

- [ ] **Step 1:** Escribir `rls.sql` con estas pruebas: miembro de otra tienda no lee nada; **`cajero no lee costo`** (ni por la tabla ni por `bajar('productos')`); código vencido o usado → error `'Código no válido'`; `subir` con `tienda_id` ajeno → error; **`subir dos veces la misma venta deja una sola`**; cada update sube `version`.
- [ ] **Step 2:** Correrlas en el PostgreSQL local → FAIL.
- [ ] **Step 3:** Escribir `001_esquema.sql`.
- [ ] **Step 4:** Correr → PASS.
- [ ] **Step 5:** Guiar al usuario: en Supabase activar **Anonymous sign-ins** (Authentication › Sign In / Providers) y correr `001_esquema.sql` en el SQL Editor. Revisar después en *Advisors* que no haya avisos de seguridad.
- [ ] **Step 6:** Copiar y proponer commit.

### Task 11: Sincronización

**Files:**
- Create: `src/nucleo/sincronizar.ts`, `src/plataforma/remotoSupabase.ts`, `src/nucleo/pruebas/remotoFalso.ts`
- Test: `src/nucleo/sincronizar.test.ts`

**Interfaces:**
- Consumes: `Db`, tablas de la Tarea 2, RPC `subir`/`bajar` de la Tarea 10.
- Produces: `interface Remoto { subir(tabla: string, filas: object[]): Promise<void>; bajar(tabla: string, desde: number, limite: number): Promise<object[]> }`; `TABLAS_SYNC` en orden (`categorias, productos, usuarios, turnos, ventas, venta_lineas, venta_pagos, movimientos`); `sincronizar(db, remoto, alAvanzar?: (texto: string) => void): Promise<{ subidas: number; bajadas: number }>` (sube de a 200 filas `pendiente=1` y las marca `pendiente=0` solo si el servidor respondió; después baja desde `sync_estado.cursor` y guarda filas sin pisar las que siguen pendientes en el celular; en productos, categorías y usuarios gana la de `cambiado` más reciente); `ultimaSincronizacion(db): Promise<string | null>`; `remotoSupabase(cliente): Remoto`. `RemotoFalso` en memoria simula la nube (con `version` y fallos a pedido).

- [ ] **Step 1:** Pruebas con dos `dbEnMemoria` y un `RemotoFalso`: **`subir dos veces la misma venta deja una sola`** (falla la red después de subir); sin red no se pierde nada y queda `pendiente=1`; **`stock converge con dos celulares`** (A vende 2, B entra 5, ambos sincronizan, stock igual en los dos); celular de cajero no recibe `costo`; cambio de precio más reciente gana.
- [ ] **Step 2–4:** FAIL → implementar → PASS. **Step 5:** Copiar y proponer commit.

### Task 12: Entrar, crear la tienda y vincular celulares

**Files:**
- Create: `src/pantallas/Bienvenida.tsx`, `src/pantallas/CrearTienda.tsx`, `src/pantallas/Vincular.tsx`, `src/pantallas/EntrarPin.tsx`, `src/nucleo/sesion.ts`
- Test: `src/nucleo/sesion.test.ts`, `pruebas/pantallas.spec.ts` (Playwright a 390×844)

**Interfaces:**
- Produces: flujo: primera vez → **"Soy la administradora"** (correo + contraseña de Supabase Auth → `crear_tienda` → crear usuario dueño con PIN) o **"Me dieron un código"** (escanear QR o escribir 6 dígitos → `signInAnonymously` → `vincular_celular` → primera sincronización). Después, cada vez: lista de usuarios del celular + PIN. `sesion.ts`: `estadoCelular(db): Promise<'NUEVO'|'VINCULADO'>`, `usuarioActual()`, `salir()`.

- [ ] **Step 1:** Pruebas de `sesion` (con `RemotoFalso`) y capturas: bienvenida, crear tienda, código, PIN.
- [ ] **Step 2–4:** FAIL → implementar con el manual de marca (skill kit-de-diseno) → PASS y revisar las capturas.
- [ ] **Step 5:** Copiar y proponer commit.

### Task 13: Pantalla Vender

**Files:**
- Create: `src/pantallas/Vender.tsx`, `src/pantallas/Cobrar.tsx`, `src/pantallas/Comprobante.tsx`, `src/plataforma/escaner.ts`, `src/componentes/` (Boton, Campo, Barra, Aviso)
- Test: `pruebas/vender.spec.ts`

**Interfaces:**
- Consumes: `Catalogo`, `Carrito`, `cobrar`, `turnoAbierto`.
- Produces: buscador con resultados del AVL al escribir; botón de cámara (`BarcodeScanner.scan()` con formatos EAN-13, EAN-8, UPC-A, UPC-E, Code-128; antes `isGoogleBarcodeScannerModuleAvailable` / `install...`; en el navegador se oculta); granel con "por cantidad" o "por valor"; cobro con medios, billetes rápidos (1.000, 2.000, 5.000, 10.000, 20.000, 50.000, 100.000, Exacto) y vueltas grandes; comprobante como imagen compartible (`@capacitor/share`). El carrito se guarda en cada cambio (`guardarCarritoActual`).

- [ ] **Step 1–4:** Prueba Playwright: buscar "azu", agregar por valor 2.000, cobrar con 5.000, ver vueltas $ 3.000 y comprobante → implementar → PASS y revisar capturas.
- [ ] **Step 5:** Copiar y proponer commit.

### Task 14: Productos, turno, reportes, usuarios y Enviar/Actualizar

**Files:**
- Create: `src/pantallas/Productos.tsx`, `src/pantallas/FormProducto.tsx`, `src/pantallas/Turno.tsx`, `src/pantallas/Reportes.tsx`, `src/pantallas/Usuarios.tsx`, `src/pantallas/Configuracion.tsx`, `src/pantallas/Sincronizar.tsx`, `src/pantallas/Menu.tsx`
- Test: `pruebas/menu.spec.ts`

**Interfaces:**
- Produces: menú inferior **Vender · Productos · Turno · Más** (Más: Reportes, Usuarios, Celulares, Mi negocio, Enviar/Actualizar). Cada opción se esconde si `puede` es falso. Foto de producto con `@capacitor/camera` (se guarda local; subir fotos queda para la fase 2). Gráficas con SVG propio (barras por día). Botón **Enviar** (cajero) / **Actualizar** (admin) con la hora de la última sincronización; al cerrar turno se sincroniza solo si hay red. Usuarios con casillas de permisos (textos de `textoPermiso`) y reglas del dueño. Celulares: generar código + QR (`qrcode`), lista y desvincular.

- [ ] **Step 1–4:** Prueba Playwright por rol: el cajero no ve Reportes de ganancia ni Usuarios; el admin sí → implementar → PASS y revisar capturas.
- [ ] **Step 5:** Copiar y proponer commit.

### Task 15: APK y prueba en los celulares

**Files:**
- Modify: `.github/workflows/apk.yml` (si hace falta), `README.md` (cómo instalar)
- Create: `android/` (con `npx cap add android` en Actions o en la carpeta), permiso de cámara en `AndroidManifest.xml` si el escáner lo pide.

- [ ] **Step 1:** Correr todas las pruebas (`npm test`, `rls.sql`, Playwright) y `npm run build` → todo PASS.
- [ ] **Step 2:** Revisión de código independiente (superpowers:requesting-code-review).
- [ ] **Step 3:** El usuario crea el repositorio `invenlote-movil` en domirutariohacha-art, aprueba los commits y hace `git push` desde PowerShell.
- [ ] **Step 4:** Esperar el workflow; el usuario descarga el artifact `InvenLote-apk` y lo instala en dos celulares (permitir "orígenes desconocidos").
- [ ] **Step 5:** Prueba real: administradora crea la tienda y 3 productos; vincula el celular de la tendera; la tendera abre turno, vende 3 veces (una sin internet), cierra turno y envía; la administradora actualiza y ve las ventas, el stock y la ganancia. Anotar fallos y corregirlos con superpowers:systematic-debugging.
