# SOCIALHAUS STUDIO

Tu propio estudio de publicaciones: una cola de posts por día que se publica sola en **Instagram** y **Facebook**. Para **TikTok** y **YouTube Shorts**, a la hora programada el post aparece como "Te toca subirlo", con el video y el caption listos, hasta que esas redes aprueben tu app.

**Qué usa:** Next.js (la app), Supabase (inicio de sesión, base de datos y archivos), Vercel (donde vive la app) y el cron de Supabase (el piloto automático que revisa la cola cada minuto).

---

## Paso 1: Supabase (base de datos y archivos)

1. Crea una cuenta y un proyecto nuevo en https://supabase.com.
2. En **SQL Editor**, pega todo el archivo `supabase/schema.sql` y dale a **Run**.
3. En **Project Settings → API**, copia `Project URL`, `anon public` y `service_role` (esta última es secreta).
4. Si tus videos pesan mucho, revisa en **Storage → Settings** el límite de tamaño por archivo. En el plan gratis es bajo.

## Paso 2: subir la app a Vercel

1. Sube esta carpeta a un repositorio de GitHub (puede ser privado).
2. En https://vercel.com → **Add New → Project**, importa el repositorio.
3. En **Environment Variables**, pega las variables de `.env.example` con tus valores. `NEXT_PUBLIC_SITE_URL` es la dirección que te da Vercel, por ejemplo `https://socialhaus.vercel.app`.
4. Dale a **Deploy**.
5. De vuelta en Supabase → **Authentication → URL Configuration**:
   - Site URL: tu dirección de Vercel.
   - Redirect URLs: agrega `https://TU-APP.vercel.app/auth/callback`.

Ya puedes entrar con tu correo y armar tu cola.

## Paso 3: conectar Instagram y Facebook (Meta for Developers)

1. Entra a https://developers.facebook.com con tu Facebook y crea una app de tipo **Business**.
2. **Instagram:** agrega el producto **Instagram → API setup with Instagram login**.
   - Copia el **Instagram app ID** y el **Instagram app secret** en Vercel (`INSTAGRAM_APP_ID`, `INSTAGRAM_APP_SECRET`).
   - En **Business login settings → OAuth redirect URIs** pon: `https://TU-APP.vercel.app/api/connect/instagram/callback`.
   - Si te lo pide, en **App roles → Roles** agrega tu cuenta de Instagram como tester y acepta la invitación desde Instagram (Configuración → Apps y sitios web).
3. **Facebook:** agrega el producto **Facebook Login for Business**.
   - En **Valid OAuth Redirect URIs** pon: `https://TU-APP.vercel.app/api/connect/facebook/callback`.
   - Copia el **App ID** y el **App Secret** de **App settings → Basic** en Vercel (`FACEBOOK_APP_ID`, `FACEBOOK_APP_SECRET`).
4. En **App settings → Basic** pega tus enlaces legales:
   - Política de privacidad: `https://TU-APP.vercel.app/privacidad`
   - Términos: `https://TU-APP.vercel.app/terminos`
   - Eliminación de datos: `https://TU-APP.vercel.app/eliminar-datos`
5. En Vercel, dale a **Redeploy** para que tome las claves nuevas.
6. En tu app, entra a **Conexiones** y toca **Conectar** en Instagram y en Facebook.

> Si la app es solo para tus propias cuentas, no necesitas la revisión de Meta (App Review). Tu cuenta de Instagram debe ser de creador o de empresa, y estar vinculada a tu página de Facebook si usas las dos.

## Paso 4: encender el piloto automático

1. En Supabase → **Database → Extensions**, activa `pg_cron` y `pg_net`.
2. Abre `supabase/cron.sql`, cambia `TU_APP` y `TU_CRON_SECRET` (el mismo valor que pusiste en Vercel), pégalo en **SQL Editor** y dale a **Run**.

Listo: cada minuto se publica lo que toca.

## Paso 5: antes de pedir las auditorías de TikTok y YouTube

Completa tus datos en `src/lib/brand.ts` (nombre, correo y país). Aparecen en tus páginas de Términos y Privacidad, que esas redes revisan.

---

## Cómo funciona la publicación

| Red | Qué pasa a la hora programada |
|---|---|
| IG Reels | Se envía a Instagram, que procesa el video, y se publica en el siguiente minuto. |
| IG Foto | Se publica al momento. |
| Facebook | Se publica en tu página (video o foto). |
| TikTok / YT Shorts | Queda como "Te toca subirlo", con botones para descargar el video, copiar el caption y marcarlo como subido. |

Si algo falla, la app lo reintenta hasta 3 veces y luego te muestra el error con un botón **Reintentar**.

**Formato que acepta Instagram para Reels:** MP4 o MOV vertical (9:16), de 3 segundos a 15 minutos.

## Para probar en tu computadora

```bash
npm install
cp .env.example .env.local   # y llena los valores
npm run dev                  # abre http://localhost:3000
```
