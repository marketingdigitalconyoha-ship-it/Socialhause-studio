"use client";
import { useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";

export default function Login() {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [err, setErr] = useState(
    typeof window !== "undefined" && new URLSearchParams(window.location.search).get("error")
      ? "Ese enlace ya se usó o venció. Pide uno nuevo."
      : ""
  );

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setState("sending");
    const { error } = await supabaseBrowser().auth.signInWithOtp({
      email,
      options: { emailRedirectTo: `${window.location.origin}/auth/callback` },
    });
    if (error) {
      setErr(error.message);
      setState("error");
    } else setState("sent");
  }

  return (
    <main className="wrap" style={{ maxWidth: 440 }}>
      <form className="card grid" onSubmit={send}>
        <h1 style={{ fontSize: 30 }}>Entra a tu estudio</h1>
        <p className="hint">Te mandamos un enlace a tu correo. Sin contraseñas.</p>
        <label>Correo<input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" /></label>
        <button className="btn" disabled={state === "sending"}>{state === "sending" ? "Enviando…" : "Enviarme el enlace"}</button>
        {state === "sent" && <p className="okc">Listo: revisa tu correo y abre el enlace (funciona desde cualquier dispositivo).</p>}
        {err && state !== "sent" && <p className="err">{err}</p>}
      </form>
    </main>
  );
}
