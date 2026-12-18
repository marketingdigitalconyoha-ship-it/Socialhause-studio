import { BRAND } from "@/lib/brand";

export const metadata = { title: `Política de privacidad · ${BRAND.name}` };

const f = (v: string, label: string) => v || `[${label}]`;

export default function Privacidad() {
  return (
    <main className="wrap legal">
      <h1>Política de privacidad</h1>
      <p className="hint">Última actualización: {BRAND.updated}</p>

      <p>
        {BRAND.name} (“la app”) es una herramienta para planificar y publicar contenido propio en redes sociales.
        La opera {f(BRAND.owner, "nombre del responsable")}, desde {f(BRAND.country, "país")}.
        Esta política explica qué datos usamos, para qué y cómo puedes borrarlos.
      </p>

      <h2>Qué datos recogemos</h2>
      <ul>
        <li><b>Tu cuenta:</b> tu correo electrónico, para iniciar sesión.</li>
        <li><b>Tu contenido:</b> los videos, fotos, portadas, títulos, captions, fechas y pilares que subes a la cola.</li>
        <li><b>Cuentas conectadas:</b> cuando conectas Instagram, Facebook, TikTok o YouTube, guardamos el identificador y el nombre de la cuenta o página, y el token de acceso que esa red nos entrega.</li>
        <li><b>Registros técnicos:</b> el estado de cada publicación (programada, publicada o con error) y los mensajes de error que devuelven las redes.</li>
      </ul>
      <p>No recogemos datos de tus seguidores, no leemos tus mensajes y no vendemos ni compartimos tus datos con anunciantes.</p>

      <h2>Para qué los usamos</h2>
      <p>
        Solo para lo que tú pides: guardar tu cola y publicar cada post en la red y a la hora que elegiste.
        Usamos los permisos de cada red únicamente para publicar contenido en tu propia cuenta y mostrarte el nombre de la cuenta conectada.
      </p>

      <h2>Servicios de terceros</h2>
      <ul>
        <li><b>Supabase</b> guarda tu cuenta, tu cola y tus archivos.</li>
        <li><b>Vercel</b> aloja la app.</li>
        <li><b>Meta (Instagram y Facebook)</b> recibe el contenido que programas para esas redes. Consulta la <a href="https://privacycenter.instagram.com/policy" target="_blank" rel="noreferrer">política de privacidad de Meta</a>.</li>
        <li><b>TikTok</b> recibe el contenido que programas para TikTok. Consulta la <a href="https://www.tiktok.com/legal/privacy-policy" target="_blank" rel="noreferrer">política de privacidad de TikTok</a>.</li>
        <li>
          <b>YouTube:</b> la app usa los Servicios de API de YouTube. Al conectar tu canal aceptas los{" "}
          <a href="https://www.youtube.com/t/terms" target="_blank" rel="noreferrer">Términos de servicio de YouTube</a> y la{" "}
          <a href="https://policies.google.com/privacy" target="_blank" rel="noreferrer">Política de privacidad de Google</a>.
          Puedes retirar el acceso cuando quieras desde la{" "}
          <a href="https://myaccount.google.com/permissions" target="_blank" rel="noreferrer">página de permisos de tu cuenta de Google</a>.
        </li>
      </ul>

      <h2>Cuánto tiempo los guardamos</h2>
      <p>
        Tu contenido se guarda hasta que lo borras de la cola. Los tokens de acceso se guardan mientras la cuenta siga conectada.
        Si cierras tu cuenta, borramos tu contenido, tus tokens y tus datos en un plazo máximo de 30 días.
      </p>

      <h2>Seguridad</h2>
      <p>
        Los archivos se guardan en almacenamiento privado y solo tú puedes verlos. Los tokens de acceso solo los lee el servidor
        y nunca se muestran en el navegador.
      </p>

      <h2>Cómo borrar tus datos</h2>
      <p>
        Puedes borrar cualquier post desde la cola, desconectar una red desde la configuración de esa red, o pedir que borremos
        todo siguiendo las instrucciones en <a href="/eliminar-datos">Eliminar mis datos</a>.
      </p>

      <h2>Contacto</h2>
      <p>Para cualquier pregunta sobre privacidad escribe a {f(BRAND.email, "correo de contacto")}.</p>
    </main>
  );
}
