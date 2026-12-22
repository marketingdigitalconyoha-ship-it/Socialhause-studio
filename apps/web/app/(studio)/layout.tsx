import { redirect } from "next/navigation";
import Sidebar from "@/components/Sidebar";
import { supabaseServer } from "@/lib/supabase/server";

export default async function StudioLayout({ children }: { children: React.ReactNode }) {
  const sb = await supabaseServer();
  const {
    data: { user },
  } = await sb.auth.getUser();
  if (!user) redirect("/entrar");
  const [{ data: admin }, { count: unread }] = await Promise.all([
    sb.rpc("is_admin"),
    sb.from("notifications").select("id", { count: "exact", head: true }).is("read_at", null),
  ]);
  return (
    <div className="shell">
      <Sidebar email={user.email ?? ""} isAdmin={!!admin} unread={unread ?? 0} />
      <main className="page">{children}</main>
    </div>
  );
}
