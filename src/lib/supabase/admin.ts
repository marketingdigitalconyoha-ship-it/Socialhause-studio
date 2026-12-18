import "server-only";
import { createClient } from "@supabase/supabase-js";

// Cliente con permisos totales. Solo se usa en el servidor (publicador y conexiones).
export function supabaseAdmin() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    (process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SECRET_KEY)!,
    { auth: { persistSession: false } }
  );
}
