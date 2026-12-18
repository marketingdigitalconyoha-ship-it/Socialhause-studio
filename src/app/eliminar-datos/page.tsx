import { BRAND } from "@/lib/brand";

export const metadata = { title: `Eliminar mis datos · ${BRAND.name}` };

export default function EliminarDatos() {
  return (
    <main className="wrap legal">
      <h1>Eliminar mis datos</h1>
      <p>Puedes borrar tus datos de {BRAND.name} de estas formas:</p>
      <ol>
        <li><b>Un post:</b> en la cola, toca “Borrar”. Se elimina el post y su archivo.</li>
        <li>
          <b>Una red conectada:</b> quita el acceso desde la red. En Instagram: Configuración → Apps y sitios web. En Facebook:
          Configuración → Integraciones comerciales. En Google: tu{" "}
          <a href="https://myaccount.google.com/permissions" target="_blank" rel="noreferrer">página de permisos</a>.
        </li>
        <li>
          <b>Todo:</b> escribe a {BRAND.email || "[correo de contacto]"} desde el correo con el que entras, con el asunto
          “Eliminar mis datos”. Borramos tu cuenta, tu contenido y tus tokens en un plazo máximo de 30 días y te confirmamos por correo.
        </li>
      </ol>
    </main>
  );
}
