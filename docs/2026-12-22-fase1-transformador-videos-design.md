# SOCIALHAUS STUDIO — Fase 1: cuentas propias y transformador de 6 videos

Fecha: 22 de diciembre de 2026 · Estado: borrador para aprobación

## 1. Intención

SOCIALHAUS STUDIO pasa de ser una página interna a un software que cualquier creadora puede usar. Cada persona se registra, empieza con su espacio vacío y nunca ve datos de otra persona.

La fase 1 entrega lo que hace que valga la pena: una creadora sube hasta 6 videos originales y recibe 6 videos nuevos, editados y listos para Reels, TikTok y Shorts, con un enfoque distinto cada uno. Los revisa, corrige textos si quiere, aprueba y descarga.

## 2. Metas

1. Registro e inicio de sesión por correo. Cada cuenta tiene sus datos aislados.
2. Kit de marca por cuenta: colores, tipografía, logo, nombre o @usuario, tono y público objetivo.
3. Subir de 1 a 6 videos a la vez, con barra de progreso.
4. Proceso automático con progreso visible:
   - transcripción palabra por palabra
   - detección de silencios, muletillas, repeticiones y errores
   - selección de los mejores momentos y frases
   - un plan de edición para cada uno de los 6 enfoques
   - render.
5. Los 6 enfoques fijos:
   1. Gancho fuerte + educativo
   2. Storytelling y conexión emocional
   3. Consejos rápidos
   4. Comercial para vender
   5. Dinámico con frases destacadas
   6. Viral: preguntas, curiosidades o tendencia
6. Cada video lleva: cortes inteligentes, subtítulos animados palabra por palabra, zooms en momentos clave, transiciones, gancho en pantalla en los primeros segundos, CTA final, colores, tipografía y logo de la marca, música de fondo opcional con volumen que baja cuando se habla, audio normalizado, formato vertical 9:16 a 1080×1920 en MP4 H.264.
7. Revisión de cada video: verlo, editar el gancho, el CTA y el texto de los subtítulos, volver a generar ese video y nada más, aprobarlo o descartarlo, y descargarlo.
8. Historial de proyectos en la biblioteca.
9. Panel de administración mínimo: lista de usuarias, uso (minutos procesados, almacenamiento) y estado de los trabajos. La administradora no ve los videos ni las transcripciones de nadie.

## 3. Lo que NO incluye la fase 1

Carruseles, generador de copys, calendario, productos, publicación automática, analítica, asistente de chat, marketplace de Skills y cobros. Cada uno llega en su fase. La base de datos y el diseño se preparan para que esos módulos se agreguen sin rehacer nada.

## 4. Lo que haría que fracase aunque funcione

- Que una persona pueda ver o descargar algo de otra.
- Publicar o enviar algo sin aprobación de la usuaria.
- Usar música sin derechos.
- Mostrar procesos simulados: si algo falla, se dice qué falló.
- Videos que se ven automáticos y baratos: cortes bruscos, subtítulos tapando la cara, audio disparejo.

## 5. Restricciones

- Las usuarias no son técnicas: todo en español, con pasos claros y sin términos de programación.
- Presupuesto inicial bajo: servicios con plan gratuito o barato y pago por uso.
- Responsive: computadora, tablet y celular. La subida de videos tiene que funcionar desde el celular.
- Estética: blanco, negro, gris claro y acento fucsia. Minimalista, editorial y femenina.

## 6. Enfoques considerados

| Enfoque | Ventaja | En contra |
|---|---|---|
| A. Mejorar el dashboard dentro de Claude | Sin servidores, rápido | No puede editar video. Cada persona necesita cuenta de Claude y una invitación |
| **B. Software propio (elegido)** | Cuentas abiertas a cualquiera, video real, crece a producto | Hay que desplegarlo y pagar servicios |
| C. Pegar herramientas existentes (CapCut, Zapier) | Menos código | No es tu software: la marca, los datos y los límites son de otros |

La usuaria eligió B.

## 7. Cómo se construye (decisiones técnicas)

- **Web:** Next.js con TypeScript, desplegada en Vercel.
- **Cuentas, base de datos y almacenamiento:** Supabase.
  - Inicio de sesión con correo y contraseña, o enlace mágico.
  - Postgres con reglas por fila: cada tabla tiene `user_id` y solo la dueña puede leer o escribir.
  - Almacenamiento privado con carpetas por usuaria (`{user_id}/...`) y las mismas reglas.
  - Las descargas usan enlaces firmados que expiran.
- **Procesador de video (worker):** un servicio Node con ffmpeg en Railway.
  - Toma trabajos de una tabla `jobs` en Postgres, sin colas extra.
  - Procesa un proyecto a la vez por usuaria.
- **Transcripción:** API de OpenAI (Whisper) con marcas de tiempo por palabra. El audio se extrae y comprime antes de enviarlo, para respetar el límite de tamaño.
- **Plan de edición:** API de Claude.
  - Recibe las transcripciones con tiempos, el kit de marca y el enfoque.
  - Devuelve un plan en JSON: fragmentos (video origen, inicio y fin), texto del gancho, CTA, palabras a resaltar y momentos de zoom.
  - El plan se valida antes de renderizar: los tiempos tienen que existir y la duración tiene que estar dentro del rango.
- **Limpieza:** silencios detectados con ffmpeg y cruzados con la transcripción. Se quitan muletillas y tomas repetidas.
- **Render con ffmpeg:**
  - recorte a 9:16 centrado en la persona
  - unión de fragmentos con fundidos cortos
  - zooms suaves
  - subtítulos en formato ASS con resaltado palabra por palabra, en la zona segura y sin tapar la cara
  - gancho en pantalla
  - tarjeta final con CTA y logo
  - música con ducking
  - audio a −14 LUFS
- **Música:** cada usuaria sube sus propias pistas con derechos, o elige "sin música". La plataforma no trae música en la fase 1.
- **Duración de los videos generados:** entre 20 y 60 segundos según el enfoque. El de consejos rápidos es más corto; el de storytelling, más largo.

## 8. Datos

- `profiles`: usuaria, rol (`user` o `admin`), fecha de alta.
- `brand_kits`: colores, tipografía, logo, @usuario, tono, público.
- `projects`: nombre, estado, fechas.
- `source_videos`: archivo, duración, transcripción.
- `outputs`: enfoque (1 a 6), plan de edición, archivo, estado (`generando`, `listo`, `aprobado`, `descartado`, `error`), versión.
- `jobs`: tipo, estado, progreso, error legible.
- `music_tracks`: pistas de cada usuaria.
- `usage`: minutos y almacenamiento por usuaria, para el panel de administración y los cobros futuros.

Todas las tablas tienen `user_id` con reglas por fila, salvo `profiles`, donde cada usuaria ve solo la suya. La administradora lee solo `usage`, `jobs` (sin contenido) y `profiles`.

## 9. Límites iniciales

- Hasta 6 videos por proyecto, cada uno de hasta 10 minutos y 1 GB.
- Formatos aceptados: MP4 y MOV.
- Un proyecto procesándose a la vez por usuaria.

## 10. Costos de arranque estimados

- Supabase Pro: unos $25 al mes (100 GB de almacenamiento).
- Railway: unos $5–20 al mes.
- Vercel: gratis.
- Transcripción: unos $0.006 por minuto de video.
- Claude: centavos por proyecto.

Un proyecto de 6 videos de 5 minutos cuesta menos de $0.50 en IA.

## 11. Qué queda en manos de quien lo construye

Estructura de archivos, librerías de interfaz, textos de los mensajes, pruebas automáticas, guía de despliegue paso a paso en español.

## 12. Despliegue

El código se escribe y se prueba aquí con videos de prueba. Para ponerlo en internet, la dueña o un desarrollador crea las cuentas de Supabase, Railway, Vercel, OpenAI y Anthropic, y sigue la guía incluida. Las claves nunca van en el código.
