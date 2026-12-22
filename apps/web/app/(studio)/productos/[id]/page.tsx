import { notFound } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import ProductForm from "@/components/ProductForm";

export const dynamic = "force-dynamic";

export default async function Producto({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (id === "nuevo") return <ProductForm product={null} campaigns={[]} />;
  const sb = await supabaseServer();
  const { data: p } = await sb.from("products").select("*").eq("id", id).maybeSingle();
  if (!p) notFound();
  const { data: campaigns } = await sb.from("campaigns").select("id,name,goal,days,created_at").eq("product_id", id).order("created_at", { ascending: false });
  return <ProductForm product={p as any} campaigns={(campaigns as any[]) ?? []} />;
}
