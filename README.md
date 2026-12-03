# InvenLote

App de Android para vender en una tienda de barrio. La tendera vende desde su celular y la
administradora revisa las ventas y los reportes desde el suyo.

- Todo se guarda primero en el celular, así que se puede vender sin internet.
- Con **Enviar** (tendera) o **Actualizar** (administradora) los datos pasan por Supabase y los dos
  celulares quedan con la misma información.
- Los roles y permisos son los mismos de DomiRuta: Administrador y Cajero.

## Cómo se arma el APK

Cada vez que se sube código a la rama `main`, GitHub Actions corre las pruebas y arma el APK.
Para descargarlo: pestaña **Actions** → la última ejecución de **APK** → **Artifacts** → `InvenLote-apk`.
En el celular hay que permitir instalar apps de "orígenes desconocidos".

## Para programar

```
npm install
npm run dev     # abre la app en el navegador
npm test        # corre las pruebas
npm run build   # arma la versión final
```

El diseño y el plan están en `docs/superpowers/`.

## Claves

En la app solo van la dirección del proyecto de Supabase y la *publishable key* (`src/config.ts`).
La *secret key* y la contraseña de la base de datos nunca se suben a GitHub.
