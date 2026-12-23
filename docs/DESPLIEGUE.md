# Cómo poner SOCIALHAUS STUDIO en internet

Esta guía es para ti o para quien te ayude. No hace falta saber programar, pero sí seguir los pasos en orden. Toma entre 1 y 2 horas la primera vez.

## Lo que vas a crear

| Pieza | Para qué sirve | Servicio | Costo aproximado |
|---|---|---|---|
| Base de datos, cuentas y archivos | Registro de usuarias, sus proyectos y sus videos, cada una aislada | Supabase (plan Pro) | $25 al mes |
| Procesador de video | Transcribe, corta y edita los videos | Railway | $5–20 al mes |
| Página web | Lo que ven las usuarias | Vercel | Gratis para empezar |
| Transcripción | Convierte la voz en texto con tiempos exactos | OpenAI | ~$0.006 por minuto de video |
| Plan de edición | Elige los mejores momentos y escribe gancho y CTA | Anthropic (Claude) | Centavos por proyecto |

Necesitas el plan Pro de Supabase porque el gratuito no permite subir archivos de más de 50 MB.

---

## Paso 1 · Sube el código a GitHub

1. Crea una cuenta en github.com.
2. Crea un repositorio **privado** llamado `socialhaus-studio`.
3. Sube la carpeta completa del proyecto. Desde GitHub Desktop: *Add existing repository* y luego *Publish*.

## Paso 2 · Supabase

1. Entra a supabase.com, crea una organización y un proyecto nuevo. Guarda la contraseña de la base de datos en un lugar seguro.
2. Cambia el plan a **Pro**: *Organization → Billing*.
3. **Crea las tablas.** Ve a *SQL Editor → New query*, pega todo el contenido de `supabase/migrations/0001_init.sql` y presiona **Run**. Debe decir "Success". Repite, en orden, con `supabase/migrations/0002_fase2.sql` (carruseles, productos y campañas) `supabase/migrations/0003_fase3.sql` (calendario) `supabase/migrations/0004_fase4.sql` (redes y publicación) y `supabase/migrations/0005_fase5.sql` (analítica, enlaces y ventas).
4. **Permite archivos de hasta 1 GB.** Ve a *Project Settings → Storage → Upload file size limit* y pon `1 GB`.
5. **Activa el progreso en vivo.** Ve a *Database → Publications → supabase_realtime* y marca las tablas `jobs`, `outputs` y `projects`. Si el SQL del punto 3 ya lo hizo, aparecerán marcadas.
6. **Copia tus claves.** Ve a *Project Settings → API* y guarda:
   - `Project URL` → es `NEXT_PUBLIC_SUPABASE_URL` y `SUPABASE_URL`
   - `anon public` → es `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `service_role` → es `SUPABASE_SERVICE_ROLE_KEY` (**secreta**: nunca la pongas en la web ni la compartas)

## Paso 3 · Claves de IA

1. **OpenAI:** entra a platform.openai.com, carga saldo en *Billing* (con $10 alcanza para empezar) y crea una clave en *API keys*. Es `OPENAI_API_KEY`.
2. **Anthropic:** entra a console.anthropic.com, carga saldo en *Billing* y crea una clave en *API Keys*. Es `ANTHROPIC_API_KEY`.

## Paso 4 · El procesador de video en Railway

1. Entra a railway.app con tu cuenta de GitHub.
2. *New Project → Deploy from GitHub repo* y elige `socialhaus-studio`.
3. En *Settings → Build*, pon **Dockerfile path** = `apps/worker/Dockerfile`. Deja la carpeta raíz vacía.
4. En *Variables*, agrega:
   ```
   SUPABASE_URL=...
   SUPABASE_SERVICE_ROLE_KEY=...
   OPENAI_API_KEY=...
   ANTHROPIC_API_KEY=...
   ANTHROPIC_MODEL=claude-sonnet-4-5
   TRANSCRIBE_LANGUAGE=es
   ```
   Si tus usuarias graban en otros idiomas, borra `TRANSCRIBE_LANGUAGE` para que el idioma se detecte solo.
5. En *Settings → Resources*, da al menos **2 GB de RAM**.
6. Despliega. En *Logs* debe aparecer `SOCIALHAUS worker listo`.

## Paso 5 · La página web en Vercel

1. Entra a vercel.com con tu cuenta de GitHub.
2. *Add New → Project* y elige `socialhaus-studio`.
3. **Root Directory** = `apps/web`. Vercel detecta Next.js solo.
4. En *Environment Variables*, agrega `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `ANTHROPIC_API_KEY` y `ANTHROPIC_MODEL=claude-sonnet-4-5`. La web usa la clave de Anthropic en el servidor para escribir carruseles y campañas. Nunca llega al navegador.
   Las campañas de 30 días pueden tardar más de 60 segundos. Si usas el plan gratuito de Vercel y fallan, elige 7 o 14 días, o pasa al plan Pro.
5. Presiona **Deploy**. Al terminar tendrás una dirección del tipo `socialhaus-studio.vercel.app`. Después puedes conectar tu propio dominio en *Settings → Domains*.

## Paso 6 · Conecta las cuentas con tu dirección web

En Supabase, ve a *Authentication → URL Configuration*:

- **Site URL:** tu dirección de Vercel o tu dominio
- **Redirect URLs:** agrega `https://TU-DIRECCION/auth/callback`

Opcional: en *Authentication → Emails* puedes traducir al español los correos de confirmación.

## Paso 7 · Hazte administradora

1. Regístrate en tu web con tu correo y confirma la cuenta.
2. En Supabase, en *SQL Editor*, ejecuta esto con tu correo:

```sql
update profiles set role = 'admin'
where id = (select id from auth.users where email = 'tu@correo.com');
```

Vuelve a entrar y verás **Administración** en el menú. Ahí ves cuántas usuarias hay, cuánto usa cada una y si algún proceso falló. Por diseño no ves sus videos ni sus textos.

## Paso 8 · Prueba de punta a punta

1. Configura tu **Kit de marca**: colores, tipografía y logo.
2. Ve a **Transformar videos** y sube un video corto (1–3 minutos) donde hables a cámara.
3. Mira el progreso. Con un video de 3 minutos, el proceso tarda entre 5 y 10 minutos.
4. Revisa los 6 videos: edita un gancho, aplica los cambios, aprueba y descarga.
5. Crea una segunda cuenta con otro correo y confirma que no ve nada de la primera.

---

## Fase 2: carruseles y productos

- Cada usuaria tiene **40 generaciones con IA al día** entre carruseles y campañas. Para cambiar el límite, edita `lim constant int := 40` en `0002_fase2.sql` y vuelve a ejecutar esa función.
- Las fotos de productos y diapositivas van al bucket privado `media`, que crea el SQL.
- Los carruseles se exportan desde el navegador de la usuaria en PNG (1080×1350, en un ZIP) y en PDF.

## Fase 3: calendario

- Cada usuaria elige su zona horaria y sus horarios por red en **Calendario → Horarios**. Si no los configura, se usan horarios por defecto en hora de Santo Domingo.
- "Organizar con la agenda inteligente" reparte las publicaciones sin fecha del periodo que estás viendo. Las que están **Aprobadas** pasan a **Programadas**.
- En esta fase, "Publicada" se marca a mano. La fase 4 publicará sola lo programado.

## Fase 4: conectar redes y publicar automáticamente

### Antes de empezar: los permisos tardan semanas

Cada red revisa tu aplicación antes de dejarla publicar para el público. **Empieza estos trámites ya.** Mientras tanto la conexión funciona con las restricciones de la tabla.

| Red | Qué pedir | Mientras no esté aprobado |
|---|---|---|
| Instagram y Facebook | En developers.facebook.com, crea una app de tipo **Empresa** y agrega los productos **Instagram (API with Instagram Login)** y **Facebook Login for Business**. Pide los permisos `instagram_business_basic`, `instagram_business_content_publish`, `pages_show_list`, `pages_manage_posts` y `pages_read_engagement`. Después envía la **revisión de la app** (App Review) con un video de demostración, verifica tu negocio y pasa la app a modo **Live** | Solo funciona con las cuentas que agregues como testers de la app |
| TikTok | En developers.tiktok.com, crea una app, agrega **Login Kit** y **Content Posting API** con **Direct Post** activado y pide `user.info.basic` y `video.publish`. Para publicar en público, envía la **auditoría de Content Posting API** | Solo cuentas en privado, visibilidad "solo yo" y hasta 5 usuarias al día |
| YouTube | En console.cloud.google.com, crea un proyecto, activa **YouTube Data API v3** y configura la pantalla de consentimiento con el permiso `youtube.upload`. Envía la **verificación de la app** y el formulario **YouTube API Services Audit** | Los videos quedan privados y bloqueados |

### Direcciones de retorno (redirect URIs)

Registra exactamente estas direcciones en cada app, con tu dominio:

- `https://TU-DOMINIO/api/social/instagram/callback`
- `https://TU-DOMINIO/api/social/facebook/callback`
- `https://TU-DOMINIO/api/social/tiktok/callback`
- `https://TU-DOMINIO/api/social/youtube/callback`

### Variables

- **Genera la llave de cifrado** una sola vez: `openssl rand -base64 32`. Ponla como `TOKEN_ENC_KEY` en **Vercel y Railway, con el mismo valor**. Si la pierdes o la cambias, todas las usuarias tendrán que volver a conectar sus redes.
- **En Vercel y en Railway:** `NEXT_PUBLIC_SITE_URL` (tu dominio con `https://`), `TOKEN_ENC_KEY`, y las llaves de cada red (`META_APP_ID`/`META_APP_SECRET`, `INSTAGRAM_APP_ID`/`INSTAGRAM_APP_SECRET`, `TIKTOK_CLIENT_KEY`/`TIKTOK_CLIENT_SECRET`, `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET`).
- **Si falta alguna red:** su tarjeta en Redes dice "Pendiente de configurar en el servidor" y no se puede conectar.

### Cómo se publica

1. La usuaria conecta su cuenta en **Redes**.
2. En el Calendario aprueba la publicación, la programa y marca **"Autorizo que SOCIALHAUS STUDIO publique esto automáticamente"**. Para TikTok elige además quién puede verla.
3. El procesador revisa cada 30 segundos, publica a la hora indicada y deja el enlace en el historial. Si falla, avisa en **Avisos**.

Más detalles:

- Si se cambia el texto, las redes o los archivos después de autorizar, hay que volver a autorizar. Mover la fecha no quita la autorización.
- Los carruseles se publican desde las imágenes que se guardan con **"Preparar para publicar"** en el editor.

## Fase 5: analítica, enlaces y ventas

### Base de datos
Ejecuta `supabase/migrations/0005_fase5.sql` en el SQL Editor (después de la 0004). No necesita variables nuevas.

### Estadísticas de las redes
El procesador lee las estadísticas al arrancar y luego cada 6 horas (cámbialo con `STATS_POLL_MS`, en milisegundos). Usa solo las APIs oficiales y deja en blanco lo que una red no entrega; nunca estima cifras.

Hacen falta permisos nuevos, que debes pedir en la revisión de cada app. **No se piden hasta que pongas `STATS_SCOPES=1` en Vercel**, para que conectar cuentas siga funcionando mientras Meta y TikTok revisan tu app:
- **Instagram:** `instagram_business_manage_insights`.
- **Facebook:** `read_insights`.
- **TikTok:** `user.info.stats` y `video.list`.
- **YouTube:** ya incluido (`youtube.readonly`).

**Las cuentas que ya estaban conectadas tienen que volver a conectarse** en *Redes* para aceptar esos permisos. Mientras no lo hagan, la publicación sigue funcionando y en *Analítica* aparece un aviso que pide reconectar.

### Enlaces rastreados
Para contar clics, agrega en **Vercel** la variable `SUPABASE_SERVICE_ROLE_KEY` (la misma clave *service_role* que usa el procesador). La web la usa solo para contar clics; sin ella los enlaces funcionan, pero no cuentan. Las vistas previas de WhatsApp, Facebook, Slack y otros bots no se cuentan como clics.
En *Enlaces* cada creadora crea enlaces cortos (`tu-dominio/l/código`). Solo se cuenta el clic por día; no se guarda IP, cookie ni dato de quien hace clic. Si el destino es Hotmart, se agrega `sck=sh_código` para que la venta quede atribuida al enlace.

### Ventas con Hotmart
Cada creadora conecta su propia cuenta en *Ventas*:
1. En Hotmart: *Herramientas → Webhook (API y notificaciones)*, copiar el **Hottok**.
2. Pegarlo en *Ventas → Conectar Hotmart*. Se guarda cifrado con hash; la app muestra una URL secreta.
3. En Hotmart, crear un webhook con esa URL, **versión 2.0.0**, con los eventos de compra (aprobada, completa, reembolsada, cancelada, contracargo).

Un aviso solo se acepta si trae la URL secreta y el Hottok correcto. Se guardan producto, monto, moneda y estado; nunca el nombre, correo ni documento del comprador. Si Hotmart repite un aviso, la venta no se duplica.

### Recomendaciones con IA
En *Analítica → Qué crear después*. Requiere al menos 5 publicaciones con estadísticas en el periodo y usa 1 de las 40 generaciones diarias (si falla, se devuelve). La IA solo puede citar cifras que existen en el resumen; si inventa una, la respuesta se rechaza y se vuelve a pedir.

## Si algo falla

| Lo que ves | Qué revisar |
|---|---|
| La subida se queda en 0 % | El límite de archivos de Supabase (paso 2.4) y que el bucket `sources` exista |
| El proyecto se queda "En cola" | En Railway, que el worker esté corriendo y que los logs no muestren errores de claves |
| "El servicio de transcripción está saturado" | El saldo de OpenAI |
| "No pudimos armar este video" | El saldo de Anthropic. Presiona "Crear una versión nueva con IA" |
| "La IA no respondió" al crear un carrusel o una campaña | Que `ANTHROPIC_API_KEY` esté en Vercel y que haya saldo |
| Una red dice "Pendiente de configurar en el servidor" | Faltan sus variables o `NEXT_PUBLIC_SITE_URL` o `TOKEN_ENC_KEY` en Vercel |
| Al conectar, sale "Termina la conexión en el mismo navegador" | La conexión se empezó en otro navegador o pasaron más de 10 minutos. Vuelve a tocar Conectar |
| Las publicaciones se quedan "En cola" | `TOKEN_ENC_KEY` en Railway (sin ella, el procesador apaga la publicación automática) |
| TikTok: "solo permite publicar en cuentas privadas" | La app no pasó la auditoría de TikTok. Pon la cuenta en privado o espera la aprobación |
| YouTube: el video quedó privado | El proyecto de Google no pasó la auditoría |
| "Llegaste al límite de generaciones de hoy" | Es el límite diario de la usuaria. Se renueva a medianoche (hora del servidor) |
| No llega el correo de confirmación | *Authentication → Emails* en Supabase. Para muchas usuarias, configura un servicio de correo propio (SMTP) |
| Los subtítulos salen con otra tipografía | En los logs de Railway, busca "font not found" y avísale a quien mantiene el código |

## Seguridad

- Las claves `service_role`, OpenAI y Anthropic solo van en Railway, nunca en Vercel.
- Cada usuaria solo puede leer y escribir sus propias filas y su propia carpeta de archivos. La base de datos lo impone con reglas por fila, y `scripts/test-rls.sh` lo prueba.
- Los enlaces para ver y descargar videos expiran en 1 hora.

## Para quien mantiene el código

```bash
pnpm install
bash scripts/smoke.sh        # pruebas, aislamiento de datos y build
pnpm -F @sh/web dev          # web local (necesita .env.local con las claves públicas)
pnpm -F @sh/worker start     # worker local (necesita ffmpeg y las claves del worker)
```

Estructura:

- `packages/core`: lógica de edición (plan, limpieza, subtítulos, render)
- `apps/worker`: procesador
- `apps/web`: la web
- `supabase/migrations`: la base de datos

Para la fase 2 y siguientes (carruseles, calendario, publicación automática, analítica), cada módulo se agrega con tablas nuevas que siguen la misma regla: columna `user_id` con reglas por fila.
