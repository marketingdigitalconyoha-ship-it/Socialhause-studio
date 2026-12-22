# SOCIALHAUS STUDIO — Fase 2: carruseles y contenido para vender

Fecha: 22 de diciembre de 2026 · Construida a pedido directo de la dueña ("Completa la fase 2"). Las decisiones de diseño son de quien construye y están marcadas como tales.

## 1. Intención

La creadora convierte lo que ya tiene (sus videos transcritos, un tema o un producto) en contenido listo para publicar y vender:

- **Carruseles de Instagram** de 5 a 10 diapositivas que puede editar a su gusto y descargar en PNG o PDF.
- **Productos y campañas:** registra lo que vende y la IA arma una campaña completa con guiones, ganchos, captions, historias, correos y carruseles. La mezcla combina contenido educativo, de conexión y de venta.

## 2. Metas

1. **Generador de carruseles.** Puede partir de tres fuentes:
   - un tema escrito
   - un proyecto de la fase 1 (usa sus transcripciones)
   - un producto

   Genera de 5 a 10 diapositivas: portada con gancho, desarrollo, consejos y CTA final. Incluye caption y hashtags.
2. **Siete estilos visuales:** Minimalista, Editorial, Beauty aesthetic, Luxury, Educativo, Motivacional y Comercial. Cada uno define colores, tipografías y composición. El color de marca se puede aplicar encima.
3. **Editor de carruseles:**
   - textos de cada diapositiva
   - colores
   - tipografía (las 12 del kit de marca)
   - imagen por diapositiva, de fondo o junto al texto, desde las fotos de la usuaria o de un producto
   - agregar, quitar y reordenar diapositivas
   - guardado automático
4. **Exportación:** PNG de 1080×1350 (formato 4:5 de Instagram), una imagen por diapositiva y todas juntas en un ZIP, y PDF del carrusel completo.
5. **Productos:** nombre, hasta 8 fotos, precio y moneda, descripción, beneficios, público, enlace de compra y promoción.
6. **Campañas por producto.** La usuaria elige objetivo (lanzamiento, venta continua o promoción) y duración (7, 14 o 30 días). La IA devuelve:
   - piezas día por día, cada una con tipo (educativo, conexión o venta), formato (reel, carrusel, historia, post o live), red, título, gancho, guion, caption, hashtags y CTA
   - una secuencia de 3 a 5 correos
   - un resumen de la mezcla de contenido
7. Cualquier pieza de tipo carrusel se abre en el editor con un clic.
8. **Testimonios honestos:** la IA nunca inventa testimonios, cifras ni reseñas. Las piezas de testimonio salen como guía para pedirle uno a una clienta real, marcadas en pantalla.

## 3. Lo que NO incluye la fase 2

- Programar en el calendario: es la fase 3. Las piezas guardan su día relativo para que la fase 3 las agende.
- Publicar en redes.
- Generar imágenes con IA.
- Sacar fotogramas de los videos.

## 4. Lo que haría que fracase aunque funcione

- Testimonios, cifras o promociones inventadas.
- Que una usuaria vea productos, carruseles o campañas de otra.
- Exportaciones borrosas o con texto cortado.
- Costos de IA sin control.

## 5. Decisiones técnicas (de quien construye)

- **Dónde se generan los textos:** en rutas del servidor de la web (Next.js), con la API de Claude, de forma síncrona (hasta 60 s). Son textos que tardan segundos; no ocupan el procesador de video ni bloquean los renders.
- **Control de costo:** cada generación consume un crédito diario por usuaria, por defecto 40 al día. La función `consume_ai_credit` lo lleva en la base.
- **Cliente de IA compartido:** `callClaudeJson` en `packages/core` (solo `fetch`). Valida el resultado con zod y reintenta una vez con el motivo del error. El planificador de video de la fase 1 se queda como está.
- **Render de diapositivas en el navegador:** HTML y CSS a 1080×1350. Se exporta con `html-to-image` (PNG con escala 1, tamaño real), `jszip` y `jspdf`. Así lo que se ve en el editor es exactamente lo que se exporta.
- **Base de datos (`0002_fase2.sql`):**
  - tablas `products`, `carousels` y `campaigns`, todas con `user_id`, RLS y triggers que exigen que las rutas de fotos empiecen con la carpeta de la dueña
  - bucket privado `media` para fotos de productos y diapositivas
  - créditos diarios en `usage`
- **Validaciones de la IA:**
  - carrusel: de 5 a 10 diapositivas, la primera `portada` y la última `cta`
  - campaña: tiene que incluir los tres tipos, ninguno debe pasar del 60 % de las piezas, y los días tienen que caer dentro de la duración
  - las piezas de testimonio llevan `needs_real_testimonial: true`

## 6. Límites

- Fotos de producto o de diapositivas: JPG, PNG o WebP de hasta 5 MB, máximo 8 por producto.
- Tema escrito: hasta 2.000 caracteres.
- Transcripciones enviadas a la IA: se recortan a unas 6.000 palabras.
