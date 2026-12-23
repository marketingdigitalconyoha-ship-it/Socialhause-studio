"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const I = (d: string) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d={d} />
  </svg>
);
const LINKS = [
  { href: "/biblioteca", label: "Biblioteca", icon: "M4 5h6v6H4zM14 5h6v6h-6zM4 15h6v4H4zM14 15h6v4h-6z" },
  { href: "/nuevo", label: "Transformar videos", icon: "M12 5v14M5 12h14" },
  { href: "/calendario", label: "Calendario", icon: "M4 6h16v14H4zM4 10h16M8 3v5M16 3v5" },
  { href: "/redes", label: "Redes", icon: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18" },
  { href: "/carruseles", label: "Carruseles", icon: "M3 6h4v12H3zM9 4h6v16H9zM17 6h4v12h-4z" },
  { href: "/productos", label: "Productos", icon: "M20 7l-8-4-8 4v10l8 4 8-4zM4 7l8 4 8-4M12 11v10" },
  { href: "/marca", label: "Kit de marca", icon: "M12 3a9 9 0 1 0 0 18c1 0 2-1 1.5-2-.6-1.2.3-2 1.5-2H18a3 3 0 0 0 3-3c0-5-4-11-9-11zM7.5 11h.01M10 7h.01M15 7.5h.01" },
  { href: "/analitica", label: "Analítica", icon: "M4 20V10M10 20V4M16 20v-7M22 20H2" },
  { href: "/enlaces", label: "Enlaces", icon: "M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" },
  { href: "/ventas", label: "Ventas", icon: "M12 2v20M17 6H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" },
  { href: "/musica", label: "Música", icon: "M9 18V5l11-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM20 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z" },
];


export default function Sidebar({ email, isAdmin, unread = 0 }: { email: string; isAdmin: boolean; unread?: number }) {
  const path = usePathname();
  const avisos = { href: "/avisos", label: unread ? `Avisos (${unread})` : "Avisos", icon: "M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0" };
  const base = [...LINKS, avisos];
  const links = isAdmin ? [...base, { href: "/admin", label: "Administración", icon: "M12 3l8 4v5c0 5-3.5 8-8 9-4.5-1-8-4-8-9V7z" }] : base;
  return (
    <aside className="side">
      <Link href="/biblioteca" className="logo">
        SOCIALHAUS<span>.</span>
        <br />
        STUDIO
        <small>Estudio de contenido con IA</small>
      </Link>
      <nav className="nav" aria-label="Principal">
        {links.map((l) => (
          <Link key={l.href} href={l.href} aria-current={path.startsWith(l.href) || (l.href === "/biblioteca" && path.startsWith("/proyectos")) || (l.href === "/productos" && path.startsWith("/campanas")) ? "page" : undefined}>
            {I(l.icon)}
            <span className="label">{l.label}</span>
            {l.href === "/avisos" && unread > 0 && <span className="badge" aria-label={`${unread} avisos sin leer`}>{unread}</span>}
          </Link>
        ))}
      </nav>
      <div className="side-foot">
        <span title={email} style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{email}</span>
        <form action="/salir" method="post">
          <button className="btn line sm" type="submit">Salir</button>
        </form>
      </div>
    </aside>
  );
}
