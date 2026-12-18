import type { NextRequest } from "next/server";
import { requireUser } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { igExchangeCode } from "@/lib/meta";
import { checkState, redirectUri, back } from "@/lib/oauth";

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const { user } = await requireUser();
  if (!user) return back({ error: "Tu sesión expiró. Entra otra vez." });
  if (!(await checkState("instagram", q.get("state")))) return back({ error: "La solicitud expiró. Intenta de nuevo." });
  if (q.get("error")) return back({ error: q.get("error_description") ?? "Cancelaste el permiso." });

  try {
    // Instagram a veces agrega "#_" al final del código.
    const code = (q.get("code") ?? "").replace(/#_$/, "");
    const r = await igExchangeCode(code, redirectUri("instagram"));
    const { error } = await supabaseAdmin().from("connections").upsert({
      user_id: user.id,
      platform: "instagram",
      account_id: r.accountId,
      account_name: r.accountName,
      access_token: r.token,
      expires_at: r.expiresAt,
      updated_at: new Date().toISOString(),
    });
    if (error) throw error;
    return back({ ok: "Instagram" });
  } catch (e) {
    return back({ error: e instanceof Error ? e.message : "Error desconocido" });
  }
}
