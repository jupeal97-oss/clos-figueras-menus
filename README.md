# Clos Figueras · Menús

Web pública de los menús del Restaurant Les Figueres y portal privado (`/staff`) para gestionarlos.

- **Web:** React, TypeScript y CSS (Vite). Textos y traducciones en `src/content.ts`.
- **Backend:** Supabase (Auth, PostgreSQL con RLS, Storage privado y dos Edge Functions).
- **`originals/`:** logotipo, fotografía y los 12 PDF descargados de la web de referencia el 22/12/2026.

## Puesta en marcha

Necesitas Node 22.9 o posterior, un proyecto de Supabase y un alojamiento estático (Vercel, Netlify…).

1. **Instalar:** `npm install`
2. **Crear la base de datos, el almacenamiento y las políticas:**
   `npx supabase login`, `npx supabase link --project-ref TU-PROYECTO`, `npx supabase db push`
3. **Desplegar las funciones:** `npx supabase functions deploy`
4. **Configurar Auth en el panel de Supabase** (`supabase/config.jsonc` solo vale para local; no uses `config push`):
   - Desactiva el registro de usuarios nuevos y exige contraseñas de 10 caracteres o más.
   - *Site URL* y *Redirect URLs*: `https://TU-DOMINIO/staff`
   - Configura un **SMTP propio**. El correo de prueba de Supabase está limitado y no sirve para
     invitaciones y recuperaciones reales.
5. **Publicar la web:** en el alojamiento, define las tres variables de `.env.example`, comando `npm run build`
   y carpeta `dist`. La ruta `/staff` ya está preparada para Vercel (`vercel.json`) y Netlify (`public/_redirects`);
   en otro alojamiento, haz que `/staff` sirva `index.html`.

## Primer administrador

1. Copia `.env.admin.example` como `.env.admin` en tu ordenador y rellena los tres primeros valores.
   `SUPABASE_SECRET_KEY` da acceso total: no la compartas, no la subas y no la pongas en el alojamiento web.
2. Ejecuta `npm run staff:add -- correo@ejemplo.com`
3. La persona recibe una invitación y crea su propia contraseña.

Repite el paso 2 para cada persona. Una cuenta sin fila activa en la tabla `staff` no puede hacer nada.
Para retirar el acceso, pon `active` en `false` en esa tabla: tiene efecto inmediato, aunque haya una sesión abierta.

## Importar los 12 PDF originales

Completa los tres últimos valores de `.env.admin` con una cuenta ya autorizada y ejecuta `npm run import:pdfs`.
Se omiten los documentos que ya tengan alguna versión. Después puedes borrar la contraseña del archivo.

## Uso diario

- **Publicar:** entra en `/staff`, pulsa «Subir PDF» o «Sustituir PDF» (o arrastra el archivo), revisa la vista
  previa, el menú y el idioma, y pulsa «Guardar y publicar».
- **Recuperar una versión:** «Historial» → «Restaurar y publicar».
- **Eliminar:** retira el PDF de la web; la versión queda en el historial privado.
- **Disponibilidad:** se aplica al menú en los tres idiomas. Desmarcar «Activo» lo pasa a «No disponible»;
  volver a marcarlo recupera el estado anterior.

## URL permanentes y códigos QR

- Páginas: `https://TU-DOMINIO/#es/clos`. Idiomas `ca`, `es`, `en`; menús `clos`, `pairing`, `carte`, `calcotada`.
- PDF: `https://TU-PROYECTO.supabase.co/functions/v1/menu-pdf/es/clos`

Los QR del portal («Enlace y QR») apuntan a la página, no al PDF. Descárgalos cuando el dominio sea definitivo.

**Cambio de dominio:** redirige (301 o 308) `/` y `/staff` del dominio antiguo a las mismas rutas del nuevo.
Lo que sigue a `#` no llega al servidor: el navegador lo conserva si el destino de la redirección no lleva su
propio `#`. Mantén el dominio antiguo mientras haya QR impresos. Los QR que apunten a
`clos-figueras-menus.zany-trout-4986.chatgpt.site` necesitan esa redirección en aquel sitio; si no se puede
configurar, habrá que mantenerlo activo o reimprimirlos.

## Seguridad

- El almacén es privado. Un visitante solo obtiene un PDF a través de `menu-pdf`, si está publicado y el estado lo permite.
- El personal sube a una carpeta propia de borradores; `staff-publish` comprueba sesión, autorización, tamaño
  (20 MB) y contenido, y solo entonces lo publica en una única transacción. Si falla, no cambia nada.
- Las tablas son de solo lectura incluso para el personal: se escribe mediante funciones que comprueban el permiso.

## Desarrollo y pruebas en local

Con Docker: `npx supabase start`. Copia `.env.example` como `.env.local` con la URL y clave públicas que muestra,
y ejecuta `npm run dev`. Los correos se leen en http://127.0.0.1:54324.

Las pruebas modifican datos y solo aceptan un Supabase local. Crea `.env.test` con `SUPABASE_URL`,
`SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `STAFF_URL=http://127.0.0.1:5173/staff`,
`MAILPIT_URL=http://127.0.0.1:54324` y `SITE=http://127.0.0.1:5173`.

- `npx supabase db reset`, web en marcha y `npm run test:e2e` (requiere Playwright)
- `npm run test:backend`
