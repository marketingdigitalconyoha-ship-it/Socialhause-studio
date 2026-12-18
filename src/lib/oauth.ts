import "server-only";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";

const site = () => (process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/$/, "");
export const redirectUri = (net: string) => `${site()}/api/connect/${net}/callback`;

export async function newState(net: string) {
  const state = crypto.randomUUID();
  (await cookies()).set(`oauth_${net}`, state, { httpOnly: true, secure: true, sameSite: "lax", maxAge: 600, path: "/" });
  return state;
}

export async function checkState(net: string, got: string | null) {
  const store = await cookies();
  const want = store.get(`oauth_${net}`)?.value;
  store.delete(`oauth_${net}`);
  return !!got && got === want;
}

export const back = (q: Record<string, string>) =>
  NextResponse.redirect(`${site()}/conexiones?${new URLSearchParams(q)}`);
