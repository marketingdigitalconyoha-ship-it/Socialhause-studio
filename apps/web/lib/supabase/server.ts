import { cookies } from "next/headers";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
type CookieItem = { name: string; value: string; options?: CookieOptions };

export async function supabaseServer() {
  const store = await cookies();
  return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list: CookieItem[]) => {
        try {
          list.forEach(({ name, value, options }) => store.set(name, value, options));
        } catch {
          /* called from a Server Component: the middleware refreshes the session */
        }
      },
    },
  });
}
