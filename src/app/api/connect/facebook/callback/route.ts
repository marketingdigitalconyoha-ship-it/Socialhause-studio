import type { NextRequest } from "next/server";
import { requireUser } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { fbExchangeCode } from "@/lib/meta";
import { checkState, redirectUri, back } from "@/lib/oauth";

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const { user } = await requireUser();
  if (!user) return back({ error: "Tu sesión expiró. Entra otra vez." });
  if (!(await checkState("facebook", q.get("state")))) return back({ error: "La solicitud expiró. Intenta de nuevo." });
  if (q.get("error")) return back({ error: q.get("error_description") ?? "Cancelaste el permiso." });

  try {
    const r = await fbExchangeCode(q.get("code") ?? "", redirectUri("facebook"));
    const { error } = await supabaseAdmin().from("connections").upsert({
      user_id: user.id,
      platform: "facebook",
      account_id: r.accountId,
      account_name: r.accountName,
      access_token: r.token,
      expires_at: null,
      updated_at: new Date().toISOString(),
    });
    if (error) throw error;
    return back({ ok: "Facebook" });
  } catch (e) {
    return back({ error: e instanceof Error ? e.message : "Error desconocido" });
  }
}
