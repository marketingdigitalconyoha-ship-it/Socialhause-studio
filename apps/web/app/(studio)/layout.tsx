import { redirect } from "next/navigation";
import Sidebar from "@/components/Sidebar";
import { supabaseServer } from "@/lib/supabase/server";

export default async function StudioLayout({ children }: { children: React.ReactNode }) {
  const sb = await supabaseServer();
  const {
    data: { user },
  } = await sb.auth.getUser();
  if (!user) redirect("/entrar");
  const { data: admin } = await sb.rpc("is_admin");
  return (
    <div className="shell">
      <Sidebar email={user.email ?? ""} isAdmin={!!admin} />
      <main className="page">{children}</main>
    </div>
  );
}
