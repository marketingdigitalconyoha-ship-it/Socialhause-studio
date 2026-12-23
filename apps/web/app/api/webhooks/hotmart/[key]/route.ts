import { NextResponse } from "next/server";
import { parseHotmart } from "@/lib/analytics";
import { anonClient } from "@/lib/analytics-deps";

export const dynamic = "force-dynamic";

/** Hotmart postback. Accepted only with this account's secret URL key AND its Hottok; buyer data is never stored. */
export async function POST(req: Request, { params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  if (!/^[a-f0-9]{48}$/.test(key)) return NextResponse.json({ error: "not found" }, { status: 404 });
  const raw = await req.text();
  if (raw.length > 100_000) return NextResponse.json({ error: "too large" }, { status: 413 });
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "invalid" }, { status: 400 });
  }
  const ev = parseHotmart(body, (h) => req.headers.get(h));
  if (!ev) return NextResponse.json({ ok: true, ignored: true }); // not a purchase event (e.g. a test ping without data)
  if (!ev.hottok) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const { error } = await anonClient().rpc("record_hotmart_event", {
    p_key: key, p_hottok: ev.hottok, p_transaction: ev.transaction, p_status: ev.status, p_product_id: ev.productId, p_product_name: ev.productName,
    p_amount: ev.amount, p_currency: ev.currency, p_sck: ev.sck, p_src: ev.src, p_at: ev.at,
  });
  if (error) return NextResponse.json({ error: /forbidden/.test(error.message) ? "forbidden" : "invalid" }, { status: /forbidden/.test(error.message) ? 403 : 400 });
  return NextResponse.json({ ok: true });
}
