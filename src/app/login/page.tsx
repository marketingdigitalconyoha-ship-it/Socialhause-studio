"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/client";
import { sendLoginLink } from "../actions";

type Mode = "entrar" | "crear" | "enlace";

const ERRORES: Record<string, string> = {
  "Invalid login credentials": "Correo o contraseña incorrectos.",
  "User already registered": "Ya tienes cuenta con ese correo. Toca “Entrar”.",
  "Email not confirmed": "Tu cuenta aún no está confirmada. Revisa tu correo una vez.",
};

export default function Login() {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("entrar");
  const [email, setEmail] = useState("");
  const [pass, setPass] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [ok, setOk] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    setOk("");
    setBusy(true);
    try {
      if (mode === "enlace") {
        const error = await sendLoginLink(email.trim());
        if (error) setErr(error);
        else setOk("Listo: revisa tu correo y toca el enlace.");
        return;
      }
      const sb = supabaseBrowser();
      const { data, error } =
        mode === "crear"
          ? await sb.auth.signUp({ email: email.trim(), password: pass })
          : await sb.auth.signInWithPassword({ email: email.trim(), password: pass });
      if (error) {
        setErr(ERRORES[error.message] ?? error.message);
        return;
      }
      if (!data.session) {
        setOk("Cuenta creada. Revisa tu correo una sola vez para confirmarla y luego entra.");
        return;
      }
      router.replace("/");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  const tab = (m: Mode, label: string) => (
    <button type="button" className={mode === m ? "btn" : "ghost"} style={{ flex: 1 }} onClick={() => { setMode(m); setErr(""); setOk(""); }}>
      {label}
    </button>
  );

  return (
    <main className="wrap" style={{ maxWidth: 440 }}>
      <form className="card grid" onSubmit={submit}>
        <h1 style={{ fontSize: 30 }}>Entra a tu estudio</h1>
        <div style={{ display: "flex", gap: 8 }}>
          {tab("entrar", "Entrar")}
          {tab("crear", "Crear cuenta")}
        </div>
        <label>Correo<input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" /></label>
        {mode !== "enlace" && (
          <label>Contraseña
            <input id="pass" type="password" required minLength={6} value={pass} onChange={(e) => setPass(e.target.value)}
              autoComplete={mode === "crear" ? "new-password" : "current-password"} />
          </label>
        )}
        <button className="btn" disabled={busy}>
          {busy ? "Un momento…" : mode === "crear" ? "Crear mi cuenta" : mode === "enlace" ? "Enviarme un enlace" : "Entrar"}
        </button>
        {mode === "crear" && <p className="hint">Mínimo 6 caracteres. Tu celular puede guardarla para que no la escribas otra vez.</p>}
        {mode !== "enlace" ? (
          <button type="button" className="ghost" onClick={() => { setMode("enlace"); setErr(""); setOk(""); }}>¿Olvidaste tu contraseña? Entra con un enlace</button>
        ) : (
          <button type="button" className="ghost" onClick={() => setMode("entrar")}>Volver a entrar con contraseña</button>
        )}
        {ok && <p className="okc">{ok}</p>}
        {err && <p className="err">{err}</p>}
      </form>
    </main>
  );
}
