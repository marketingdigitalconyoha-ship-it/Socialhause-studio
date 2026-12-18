import { BRAND } from "@/lib/brand";

export const metadata = { title: `Términos de servicio · ${BRAND.name}` };

const f = (v: string, label: string) => v || `[${label}]`;

export default function Terminos() {
  return (
    <main className="wrap legal">
      <h1>Términos de servicio</h1>
      <p className="hint">Última actualización: {BRAND.updated}</p>

      <p>
        Estos términos regulan el uso de {BRAND.name} (“la app”), operada por {f(BRAND.owner, "nombre del responsable")}.
        Al usar la app aceptas estos términos.
      </p>

      <h2>Qué hace la app</h2>
      <p>
        La app te permite organizar una cola de publicaciones y publicarlas, a la hora que eliges, en las cuentas de
        Instagram, Facebook, TikTok y YouTube que tú conectas.
      </p>

      <h2>Tu cuenta y tu contenido</h2>
      <ul>
        <li>Solo puedes conectar cuentas que te pertenecen o que estás autorizada a administrar.</li>
        <li>Tú eres dueña de tu contenido y responsable de tener los derechos sobre todo lo que publicas, incluida la música, las imágenes y las marcas que aparezcan.</li>
        <li>Nos das permiso para guardar tu contenido y enviarlo a las redes que elegiste, solo para publicarlo por ti.</li>
      </ul>

      <h2>Reglas de cada red</h2>
      <p>
        Al publicar a través de la app también aceptas las reglas de cada red:{" "}
        <a href="https://help.instagram.com/581066165581870" target="_blank" rel="noreferrer">Términos de Instagram</a>,{" "}
        <a href="https://www.facebook.com/terms" target="_blank" rel="noreferrer">Términos de Facebook</a>,{" "}
        <a href="https://www.tiktok.com/legal/terms-of-service" target="_blank" rel="noreferrer">Términos de TikTok</a> y{" "}
        <a href="https://www.youtube.com/t/terms" target="_blank" rel="noreferrer">Términos de servicio de YouTube</a>.
        No uses la app para spam, contenido engañoso o contenido que infrinja esas reglas.
      </p>

      <h2>Disponibilidad</h2>
      <p>
        Hacemos lo posible para que cada post salga a su hora, pero la publicación depende de cada red. Si una red rechaza
        un archivo o cambia sus reglas, la app te mostrará el error para que lo corrijas. La app se ofrece “tal cual”, sin garantía
        de que funcione sin interrupciones.
      </p>

      <h2>Cancelación</h2>
      <p>
        Puedes dejar de usar la app y pedir que borremos tus datos cuando quieras (ver <a href="/eliminar-datos">Eliminar mis datos</a>).
        Podemos suspender cuentas que incumplan estos términos.
      </p>

      <h2>Cambios</h2>
      <p>Si cambiamos estos términos, actualizaremos la fecha de arriba.</p>

      <h2>Contacto</h2>
      <p>{f(BRAND.email, "correo de contacto")}</p>
    </main>
  );
}
