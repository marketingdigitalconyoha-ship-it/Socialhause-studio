"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { supabaseBrowser } from "@/lib/supabase/client";

export default function AuthForm({ mode }: { mode: "entrar" | "registro" }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [msg, setMsg] = useState<{ kind: "err" | "ok"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const sb = supabaseBrowser();
  const redirectTo = typeof window !== "undefined" ? `${window.location.origin}/auth/callback` : undefined;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    if (mode === "registro") {
      const { error } = await sb.auth.signUp({ email, password, options: { emailRedirectTo: redirectTo } });
      setBusy(false);
      if (error) return setMsg({ kind: "err", text: traducir(error.message) });
      return setMsg({ kind: "ok", text: "Te enviamos un correo para confirmar tu cuenta. Ábrelo y vuelve aquí." });
    }
    const { error } = await sb.auth.signInWithPassword({ email, password });
    setBusy(false);
    if (error) return setMsg({ kind: "err", text: traducir(error.message) });
    router.replace("/biblioteca");
    router.refresh();
  }

  async function magic() {
    if (!email) return setMsg({ kind: "err", text: "Escribe tu correo primero." });
    setBusy(true);
    const { error } = await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: redirectTo, shouldCreateUser: mode === "registro" } });
    setBusy(false);
    setMsg(error ? { kind: "err", text: traducir(error.message) } : { kind: "ok", text: "Revisa tu correo: te enviamos un enlace para entrar." });
  }

  return (
    <>
      <div>
        <h2>{mode === "entrar" ? "Entra a tu estudio" : "Crea tu estudio"}</h2>
        <p className="muted" style={{ marginTop: 8 }}>
          {mode === "entrar" ? "Qué bueno verte de nuevo." : "Empiezas con tu espacio vacío y privado."}
        </p>
      </div>
      <form className="form" onSubmit={submit}>
        <label className="f">
          Correo
          <input className="i" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className="f">
          Contraseña
          <input className="i" type="password" autoComplete={mode === "entrar" ? "current-password" : "new-password"} minLength={8} required value={password} onChange={(e) => setPassword(e.target.value)} />
          {mode === "registro" && <span>Mínimo 8 caracteres.</span>}
        </label>
        {msg && <div className={`alert ${msg.kind}`}>{msg.text}</div>}
        <button className="btn" disabled={busy}>{mode === "entrar" ? "Entrar" : "Crear mi cuenta"}</button>
        <button type="button" className="btn line" onClick={magic} disabled={busy}>
          Recibir un enlace por correo
        </button>
      </form>
      <p className="small muted">
        {mode === "entrar" ? (
          <>¿No tienes cuenta? <Link href="/registro">Regístrate</Link></>
        ) : (
          <>¿Ya tienes cuenta? <Link href="/entrar">Entra</Link></>
        )}
      </p>
    </>
  );
}

function traducir(m: string): string {
  if (/invalid login/i.test(m)) return "Correo o contraseña incorrectos.";
  if (/already registered/i.test(m)) return "Ese correo ya tiene una cuenta. Entra con él.";
  if (/email not confirmed/i.test(m)) return "Confirma tu correo antes de entrar.";
  if (/rate limit/i.test(m)) return "Demasiados intentos. Espera un momento.";
  return "No pudimos completar esto. Intenta de nuevo.";
}
