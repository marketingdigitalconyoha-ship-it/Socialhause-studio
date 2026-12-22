# SOCIALHAUS STUDIO — Fase 4: conexión de redes y publicación automática

Fecha: 22 de diciembre de 2026 · Construida a pedido directo de la dueña ("Inicia fase 4"). Las decisiones son de quien construye. Las restricciones de cada red se verificaron en su documentación oficial el 22 de diciembre de 2026.

## 1. Intención

Cada usuaria conecta sus propias cuentas con el inicio de sesión oficial de cada red. Lo que programa en el calendario, con su autorización expresa, se publica solo a la hora indicada. Ella ve el resultado, el enlace y el historial, y recibe un aviso si algo falla.

## 2. Reglas que no se negocian

- Nada se publica sin dos cosas:
  1. la cuenta conectada por la usuaria con el inicio de sesión oficial de esa red
  2. la publicación en estado **Programada** (que exige haber pasado por Aprobada) **con la casilla de autorización marcada**

  Sin la casilla, la publicación es solo un recordatorio.
- Los tokens se guardan cifrados (AES-256-GCM) en una tabla que el navegador no puede leer. Nunca se muestran ni salen del servidor.
- Nunca se publica dos veces lo mismo. Si un intento queda a medias, no se reintenta solo: se le pide a la usuaria que revise la red.
- Se respetan los límites y restricciones de cada red, y se le dicen a la usuaria con claridad.

## 3. Qué se publica en cada red

| Red | Conexión | Formatos que se publican solos | Restricción mientras no haya aprobación de la red |
|---|---|---|---|
| Instagram | Inicio de sesión de Instagram (cuenta profesional) | Reel y short (como reel), carrusel (2 a 10 imágenes), historia (imagen o video), post (imagen) | La app de Meta debe pasar la revisión de la app para usarse con cuentas que no sean de prueba |
| Facebook | Inicio de sesión de Facebook, página de Facebook | Reel y short (video reel), post (foto), carrusel (publicación con varias fotos), historia | Igual: revisión de la app de Meta |
| TikTok | Inicio de sesión de TikTok | Reel y short (video, publicación directa) | Sin auditoría: solo cuentas privadas, visibilidad "solo yo" y hasta 5 usuarias al día |
| YouTube | Inicio de sesión de Google | Reel y short (video subido como Short) | Sin auditoría: los videos quedan privados y bloqueados |
| Pinterest | Inicio de sesión de Pinterest (cuenta de empresa) | Post (pin de imagen) y carrusel (pin con varias imágenes) | Con acceso de prueba no se crean pines; hace falta el acceso estándar |

Los **lives nunca** se publican solos.

Formatos que no se publican solos en esta fase:

- fotos en TikTok: exigirían verificar un dominio propio para los archivos
- video en Pinterest

Esas combinaciones aparecen como "Publicar a mano".

Antes de autorizar una publicación en TikTok, la usuaria elige en la pantalla de programación las opciones que TikTok exige:

- privacidad, entre las opciones que devuelve su cuenta
- si permite comentarios, dúos y stitch
- si el contenido es comercial

## 4. Medios

- **Video:** el video aprobado de la fase 1 vinculado a la publicación, o un video que la usuaria sube a la publicación (MP4 o MOV, hasta 1 GB).
- **Imágenes de carrusel:**
  - el editor genera los PNG en el navegador con "Preparar para publicar" y los guarda en la nube
  - si el carrusel cambia después, se pide prepararlo de nuevo
- **Imagen o video suelto:** se sube en la publicación, al bucket privado `post-media`.
- **Acceso de las redes a los archivos:** Instagram, Facebook y Pinterest los descargan desde un enlace firmado que expira en 1 hora. TikTok y YouTube los reciben subidos directamente desde el procesador.

## 5. Flujo de publicación (procesador)

1. **Cada 30 segundos, en un ciclo aparte del de video** (un render largo no retrasa una publicación):
   - toma las publicaciones Programadas, con autorización y con hora vencida
   - crea una fila en `publications` por cada red, sin duplicar
2. **Por cada fila pendiente:**
   - la marca como "publicando" de forma atómica
   - renueva el token si está por vencer
   - publica con el adaptador de esa red y guarda el ID y el enlace
3. **Si falla:**
   - un error temporal (límite de la red, red caída) se reintenta hasta 3 veces, a los 5, 15 y 45 minutos
   - un error permanente (sesión vencida, permiso faltante, formato no admitido) marca la fila con error al instante, avisa a la usuaria y, si fue la sesión, marca la cuenta como "Reconectar"
4. **Cuando todas las redes terminan bien,** la publicación pasa a **Publicada** con su fecha. Si alguna falló, queda Programada, con el error visible y un botón "Reintentar".
5. **Si una fila queda más de 30 minutos en "publicando",** pasa a error con el mensaje "Revisa en la red si se publicó antes de reintentar". No se reintenta sola.

## 6. Pantallas

- **Redes:**
  - una tarjeta por red con conectar o desconectar, la cuenta conectada, su estado y la restricción vigente
  - en Pinterest, elegir el tablero
  - el historial de publicaciones con enlace y errores
- **Publicación (en el calendario):**
  - estado por red: lista, falta conectar, formato no admitido o falta el medio
  - subir medio
  - opciones de TikTok
  - casilla "Autorizo que SOCIALHAUS STUDIO publique esto automáticamente en las redes elegidas"
  - botones "Publicar ahora" y "Reintentar"
- **Avisos:** errores de publicación y publicaciones realizadas, con un contador en el menú.
- **Editor de carruseles:** botón "Preparar para publicar".

## 7. Lo que NO incluye la fase 4

Estadísticas (fase 5), respuestas a comentarios y mensajes, y varias cuentas de la misma red por usuaria (por ahora una por red).

## 8. Variables nuevas

- `TOKEN_ENC_KEY`: 32 bytes en base64, la misma en la web y en el procesador
- `NEXT_PUBLIC_SITE_URL`
- `META_APP_ID` y `META_APP_SECRET`
- `INSTAGRAM_APP_ID` y `INSTAGRAM_APP_SECRET`
- `TIKTOK_CLIENT_KEY` y `TIKTOK_CLIENT_SECRET`
- `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET`
- `PINTEREST_APP_ID` y `PINTEREST_APP_SECRET`
