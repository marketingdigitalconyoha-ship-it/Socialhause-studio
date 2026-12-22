# SOCIALHAUS STUDIO — Fase 3: agenda inteligente y calendario editorial

Fecha: 22 de diciembre de 2026 · Construida a pedido directo de la dueña ("Inicia fase 3"). Las decisiones son de quien construye.

## 1. Intención

Todo lo que la creadora produce en las fases 1 y 2 llega a un solo calendario: videos aprobados, carruseles y piezas de campaña. La agenda los reparte en buenos días y horarios según reglas de estrategia, y ella ajusta arrastrando. Desde aquí la fase 4 publicará automáticamente lo que esté "Programada".

## 2. Metas

1. **Vistas semanal y mensual**, con filtros por red y por estado.
2. **Publicaciones** con título, una o varias redes (Instagram, TikTok, Facebook, YouTube, Pinterest), formato (reel, short, carrusel, historia, post, live), estado, fecha y hora, caption, hashtags, notas y contenido vinculado (video de la fase 1, carrusel o pieza de campaña).
3. **Seis estados** con reglas:

   | Estado | Valor |
   |---|---|
   | Borrador | `borrador` |
   | En edición | `en_edicion` |
   | Pendiente de aprobación | `pendiente_aprobacion` |
   | Aprobada | `aprobada` |
   | Programada | `programada` |
   | Publicada | `publicada` |

   - "Programada" exige fecha y hora y haber pasado por "Aprobada".
   - "Publicada" registra la fecha de publicación.
   - En esta fase la usuaria marca "Publicada" a mano; la fase 4 lo hará sola.
4. **Compatibilidad entre formato y red:** las historias solo se permiten en Instagram y Facebook. Las combinaciones que una red no admite se rechazan con un mensaje claro.
5. **Agregar al calendario desde:**
   - un video aprobado: entra como Aprobada, formato reel
   - un carrusel: entra como Aprobada si está aprobado y como En edición si no
   - una campaña completa: cada pieza entra como Borrador en su día relativo, a partir de la fecha de inicio que elija la usuaria
6. **Organizar con la agenda inteligente.** Reparte las publicaciones sin fecha dentro de un rango (la semana o el mes visible):
   - usa los horarios de cada red que defina la usuaria, con buenos horarios por defecto
   - respeta un máximo de publicaciones por día y por red
   - no repite el mismo horario en la misma red
   - alterna formatos y tipos (educativo, conexión, venta)
   - mantiene el orden y la distancia de las piezas de una campaña
   - nunca agenda en el pasado

   Lo que no cabe queda en "Pendientes" con un aviso.
7. **Arrastrar y soltar** en la computadora. En el celular, se toca la publicación y se elige fecha y hora.
8. **Reprogramar** sin perder el estado. Si se mueve una publicación "Programada", sigue programada en su nueva fecha.
9. **Panel "Pendientes":** publicaciones sin fecha, pendientes de aprobación y las que quedaron atrasadas (programadas con fecha pasada que no se publicaron).
10. **Zona horaria:** cada usuaria configura la suya y todas las horas se muestran en ella.

## 3. Lo que NO incluye la fase 3

Publicar en redes ni conectar cuentas (fase 4), y estadísticas (fase 5).

## 4. Lo que haría que fracase aunque funcione

- Que se agende en el pasado.
- Que una hora se muestre corrida por la zona horaria.
- Que se pierda una publicación al arrastrarla.
- Que una usuaria vea el calendario de otra.
- Que una historia quede programada para YouTube.

## 5. Decisiones técnicas (de quien construye)

- **La agenda inteligente es un algoritmo de reglas**, no un modelo de lenguaje: el mismo pedido da siempre el mismo resultado, es instantáneo, no gasta créditos y se puede probar.
- **Tabla `posts`** con RLS. Un trigger exige que el video, el carrusel o la campaña vinculados sean de la misma usuaria. Las reglas de estado se aplican con restricciones en la base y con `canTransition` en el núcleo.
- **Tabla `calendar_settings`:** zona horaria, horarios por red (`HH:MM`) y máximo de publicaciones por día y por red (por defecto 2).
- **Cálculo de horas** con `Intl` en el núcleo, sin librerías: de fecha y hora local a UTC, y de vuelta, contemplando cambios de horario.
- **La organización corre en una ruta del servidor** con el cliente de la usuaria (RLS) y guarda todo en un solo `upsert`.

## 6. Horarios por defecto

| Red | Horarios |
|---|---|
| Instagram | 12:00 y 19:00 |
| TikTok | 13:00 y 20:00 |
| Facebook | 12:00 y 18:00 |
| YouTube | 17:00 |
| Pinterest | 21:00 |
