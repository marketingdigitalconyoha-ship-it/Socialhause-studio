import { notFound } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import CarouselEditor from "@/components/CarouselEditor";

export const dynamic = "force-dynamic";

export default async function Editor({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const sb = await supabaseServer();
  const { data: c } = await sb.from("carousels").select("id,title,style,product_id,slides,theme,caption,hashtags,status,needs_real_testimonial,export_paths,exported_at").eq("id", id).maybeSingle();
  if (!c) notFound();
  let photos: string[] = [];
  if (c.product_id) {
    const { data: p } = await sb.from("products").select("photos").eq("id", c.product_id).maybeSingle();
    photos = (p?.photos as string[]) ?? [];
  }
  return <CarouselEditor initial={c as any} productPhotos={photos} />;
}
