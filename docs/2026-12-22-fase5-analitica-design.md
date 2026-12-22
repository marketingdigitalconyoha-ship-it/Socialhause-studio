# SOCIALHAUS STUDIO — Fase 5: estadísticas, análisis y recomendaciones con IA

Fecha: 22 de diciembre de 2026 · Construida a pedido directo de la dueña. Las decisiones son de quien construye. La disponibilidad de métricas se verificó en la documentación oficial de Meta, TikTok y Hotmart el 22 de diciembre de 2026.

## 1. Intención

La creadora ve en un solo panel qué produjo, qué publicó y cómo le fue (alcance, reproducciones, interacciones, seguidores nuevos, clics y ventas), y recibe de la IA recomendaciones concretas sobre qué crear después, basadas solo en sus números.

## 2. Qué se mide y de dónde sale

| Métrica | Fuente |
|---|---|
| Videos creados | Fase 1: videos generados con estado listo o aprobado |
| Videos publicados | Fase 4: publicaciones realizadas en formato reel o short |
| Reproducciones, alcance e interacciones | API oficial de cada red, por publicación hecha desde SOCIALHAUS (detalle abajo) |
| Seguidores y seguidores nuevos | API oficial de cada red: una foto diaria de seguidores por cuenta; seguidores nuevos = diferencia en el periodo |
| Clics en enlaces | Enlaces rastreados de SOCIALHAUS (`/l/código`): cada clic suma, sin guardar datos personales |
| Ventas e ingresos | Webhook de Hotmart verificado con el Hottok de la usuaria; atribuidas al enlace con el parámetro `sck` |

Métricas por red:

- **Instagram:** `views`, `reach`, `likes`, `comments`, `saved`, `shares`. Necesita el permiso `instagram_business_manage_insights`, con acceso avanzado.
- **Facebook:** `post_media_view` (vistas) y `post_total_media_view_unique` (alcance) en publicaciones. En reels: reproducciones, me gusta y comentarios. Necesita el permiso `read_insights`.
- **TikTok:** `view_count`, `like_count`, `comment_count` y `share_count` con `video.list`. Seguidores con `user.info.stats`.
- **YouTube:** `viewCount`, `likeCount` y `commentCount` con `youtube.readonly`, que ya se pedía. Seguidores: `subscriberCount`.

Las cuentas conectadas antes de esta fase tienen que **reconectarse** para dar los permisos de estadísticas. La pantalla lo avisa.

Una métrica que una red no da se muestra como "sin dato", nunca como 0. Cada cifra guarda cuándo se leyó.

## 3. Pantallas

- **Analítica (periodo de 7, 30 o 90 días):**
  - **Cifras clave:** videos creados, videos publicados, alcance, reproducciones, interacciones, seguidores nuevos, clics y ventas o ingresos. Si Hotmart no está conectada, se muestra un botón para conectarla.
  - **Gráficas:** reproducciones por día, seguidores por red, rendimiento por formato y por tipo de contenido (educativo, conexión, venta).
  - **Publicaciones con mejor rendimiento:** tasa de interacción = interacciones ÷ reproducciones (o ÷ alcance si no hay reproducciones).
  - **Recomendaciones de la IA:** botón "Analizar con IA".
- **Enlaces rastreados:** crear un enlace corto hacia un destino `https://`, copiarlo y ver sus clics y ventas.
- **Ventas (Hotmart):**
  - la usuaria pega su Hottok y recibe su URL de webhook para registrarla en Hotmart
  - se guarda solo el hash del Hottok
  - se ve la lista de ventas: producto, monto, estado y enlace de origen, sin datos de la compradora

## 4. Recomendaciones con IA

- **Cuándo se puede analizar:** solo con al menos **5 publicaciones con métricas**. Con menos, el sistema lo dice y no gasta crédito.
- **Qué recibe la IA:** un resumen numérico del periodo:
  - totales y comparación con el periodo anterior
  - resultados por formato, red, tipo y horario
  - títulos y ganchos de las 5 mejores y las 5 peores publicaciones
  - clics y ventas

  Nunca recibe tokens ni datos de compradoras.
- **Qué devuelve (JSON validado):**
  - un resumen
  - de 3 a 5 recomendaciones, cada una con título, por qué (citando cifras del resumen), acción, formato, red, tipo y 3 ganchos de ejemplo
  - de 1 a 3 cosas que conviene dejar de hacer
- **Regla:** las cifras citadas tienen que venir del resumen. Si la respuesta cita una cifra que no está en los datos, se pide de nuevo una vez.
- **Costo:** consume 1 crédito diario de IA.
- **Historial:** se guarda en `insights_reports`.
- **Accesos directos:** cada recomendación tiene "Crear carrusel" (abre el generador con el tema) y "Agregar al calendario" (crea un borrador).

## 5. Sincronización (procesador)

- **Frecuencia:** un ciclo cada 6 horas, también al arrancar, separado de los de video y publicación.
- **Por cada cuenta conectada:**
  - renueva el token si hace falta
  - guarda los seguidores del día
  - actualiza las métricas de las publicaciones de los últimos 90 días, en lotes
- **Si falta un permiso de estadísticas:** no marca la cuenta como "Reconectar", porque la publicación sigue funcionando. Guarda `settings.stats_error` y la pantalla pide reconectar para activar estadísticas.
- **Si una red falla:** se registra y sigue con las demás.

## 6. Seguridad y privacidad

- Todas las tablas nuevas llevan `user_id` y RLS.
- La redirección de enlaces y el webhook de Hotmart son públicos y pasan por funciones de la base que solo hacen lo mínimo:
  - el clic suma 1 y devuelve el destino
  - la venta se acepta solo con la llave de la URL **y** el Hottok correcto
- No se guardan IP, correo ni nombre de compradoras.
- El destino de un enlace tiene que ser `https://`. La redirección solo va a destinos guardados por la propia usuaria.

## 7. Lo que NO incluye la fase 5

- Estadísticas de contenido publicado fuera de SOCIALHAUS.
- Datos demográficos de la audiencia.
- Otras plataformas de pago aparte de Hotmart.
- Informes automáticos por correo.
