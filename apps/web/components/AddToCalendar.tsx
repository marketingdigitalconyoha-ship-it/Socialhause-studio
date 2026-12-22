"use client";
import { useState } from "react";
import Link from "next/link";

/** Adds an approved video or a carousel to the calendar as an unscheduled post. */
export default function AddToCalendar({ kind, id, small = true }: { kind: "output" | "carousel"; id: string; small?: boolean }) {
  const [state, setState] = useState<"idle" | "busy" | "done" | string>("idle");
  async function add() {
    setState("busy");
    const res = await fetch("/api/calendar/add", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ kind, id }) });
    const j = await res.json().catch(() => ({}));
    setState(res.ok ? "done" : j.error || "No pudimos agregarlo.");
  }
  if (state === "done") return <Link className={`btn ghost ${small ? "sm" : ""}`} href="/calendario">En el calendario ✓</Link>;
  return (
    <>
      <button className={`btn line ${small ? "sm" : ""}`} onClick={add} disabled={state === "busy"}>{state === "busy" ? "Agregando…" : "Agregar al calendario"}</button>
      {state !== "idle" && state !== "busy" && <span className="small" style={{ color: "var(--err)" }}>{state}</span>}
    </>
  );
}
