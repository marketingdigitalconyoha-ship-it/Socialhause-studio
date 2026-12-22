export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="auth">
      <section className="auth-art">
        <div className="logo" style={{ color: "#fff" }}>
          SOCIALHAUS<span>.</span> STUDIO
        </div>
        <h1>
          Sube tus videos.
          <br />
          Recibe <em>seis</em> listos para publicar.
        </h1>
        <ul>
          <li>Transcripción y cortes automáticos</li>
          <li>Subtítulos animados con tu marca</li>
          <li>Gancho, CTA y formato 9:16</li>
          <li>Tu espacio privado: nadie más ve tus videos</li>
        </ul>
      </section>
      <section className="auth-form">{children}</section>
    </div>
  );
}
