"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/client";

// Recibe el enlace del correo (en cualquier dispositivo) y abre la sesión.
export default function AuthHash() {
  const router = useRouter();
  const [msg, setMsg] = useState("Entrando a tu estudio…");

  useEffect(() => {
    const p = new URLSearchParams(window.location.hash.slice(1));
    const access_token = p.get("access_token");
    const refresh_token = p.get("refresh_token");
    if (!access_token || !refresh_token) {
      setMsg("Ese enlace ya se usó o venció. Pide uno nuevo.");
      return;
    }
    supabaseBrowser()
      .auth.setSession({ access_token, refresh_token })
      .then(({ error }) => {
        if (error) setMsg("Ese enlace ya se usó o venció. Pide uno nuevo.");
        else {
          window.history.replaceState(null, "", "/auth/hash");
          router.replace("/");
          router.refresh();
        }
      });
  }, [router]);

  return (
    <main className="wrap" style={{ maxWidth: 440 }}>
      <div className="card grid">
        <p>{msg}</p>
        {msg.startsWith("Ese") && <a className="btn" href="/login">Pedir otro enlace</a>}
      </div>
    </main>
  );
}
