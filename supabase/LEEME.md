# La nube de InvenLote (Supabase)

Proyecto: **tienda-pos** (`zrrvbujfgwkmnexwfgxh`), plan gratis.

## Ponerla en marcha (una sola vez)

1. **Authentication › Sign In / Providers**: activar **Allow anonymous sign-ins**
   (los celulares de las tenderas entran así, con el código que les da la administradora).
2. **Authentication › Sign In / Providers › Email**: dejar activo el correo (la administradora entra con correo y contraseña).
3. **SQL Editor**: pegar todo `001_esquema.sql` y oprimir **Run**.
4. **Advisors › Security Advisor**: revisar que no salgan avisos rojos.

## Cómo está armado

- Las tablas están cerradas. La app solo usa estas funciones:
  `crear_tienda`, `generar_codigo`, `vincular_celular`, `mi_tienda`, `mis_celulares`, `desvincular`, `subir`, `bajar`.
- `subir` revisa que cada dato sea de la tienda del celular. Las ventas nunca se cambian después de subidas.
- `bajar` le quita los costos a los celulares de las tenderas.
- Cada cambio recibe un número de versión; cada celular baja solo lo que tiene versión mayor a la última que vio.

## Pruebas

`pruebas/correr.sh` crea una base PostgreSQL vacía, imita lo básico de Supabase, aplica el esquema y corre
`pruebas/rls.sql`. Debe terminar con `TODAS LAS PRUEBAS PASARON`.
