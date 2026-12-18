import type { Metadata } from "next";
import Link from "next/link";
import "@fontsource/inter/400.css";
import "@fontsource/inter/600.css";
import "@fontsource/inter/700.css";
import "@fontsource/syne/700.css";
import "@fontsource/syne/800.css";
import "./globals.css";
import { BRAND } from "@/lib/brand";

export const metadata: Metadata = {
  title: BRAND.name,
  description: "Programa y publica tu contenido en Instagram, Facebook, TikTok y YouTube Shorts desde un solo lugar.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <body>
        <header className="top">
          <Link href="/" className="logo">{BRAND.name}</Link>
          <nav className="nav">
            <Link href="/">Cola</Link>
            <Link href="/nuevo">Nuevo post</Link>
            <Link href="/conexiones">Conexiones</Link>
          </nav>
        </header>
        {children}
        <footer className="foot">
          <span>© {new Date().getFullYear()} {BRAND.name}</span>
          <Link href="/terminos">Términos</Link>
          <Link href="/privacidad">Privacidad</Link>
          <Link href="/eliminar-datos">Eliminar mis datos</Link>
        </footer>
      </body>
    </html>
  );
}
