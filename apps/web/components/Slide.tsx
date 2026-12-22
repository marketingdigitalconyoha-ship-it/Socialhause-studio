"use client";
import { forwardRef, useLayoutEffect, useRef } from "react";
import { fitFontSize, shrinkToFit } from "@/lib/slide-fit";

export const SLIDE_W = 1080;
export const SLIDE_H = 1350;

export interface Theme {
  bg: string;
  ink: string;
  accent: string;
  soft: string;
  titleFont: string;
  bodyFont: string;
  layout: "center" | "left" | "split";
  handle?: string;
}
export interface SlideData {
  id: string;
  kind: "portada" | "contenido" | "consejo" | "cta";
  title: string;
  body: string;
  bullets: string[];
  image: string | null;
  imageMode: "none" | "fondo" | "arriba";
}

const ff = (f: string) => `"${f}", "Inter", system-ui, sans-serif`;

/** One carousel slide drawn at its real export size (1080×1350). Scale it with CSS for previews. */
const Slide = forwardRef<HTMLDivElement, { slide: SlideData; theme: Theme; index: number; total: number; imageUrl?: string | null; onFit?: (fits: boolean) => void }>(function Slide(
  { slide, theme, index, total, imageUrl, onFit },
  ref,
) {
  const box = useRef<HTMLDivElement>(null);
  // shrink all text until it fits the slide (measured, not guessed)
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const run = () => {
      const r = shrinkToFit((sc) => {
        el.style.setProperty("--fit", String(sc));
        return el.scrollHeight;
      }, el.clientHeight + 1);
      el.style.setProperty("--fit", String(r.scale));
      onFit?.(r.fits);
    };
    run();
    document.fonts?.ready.then(run).catch(() => {});
  }, [slide, theme, imageUrl]);
  const cover = slide.kind === "portada";
  const cta = slide.kind === "cta";
  const bgImage = slide.imageMode === "fondo" && imageUrl;
  const topImage = slide.imageMode === "arriba" && imageUrl;
  const centered = theme.layout === "center" || cover || cta;
  const ink = bgImage ? "#ffffff" : theme.ink;
  const titleBase = cover ? 104 : cta ? 92 : 76;
  const titleSize = fitFontSize(slide.title, titleBase, cover ? 34 : 40);
  const bodyText = slide.body + slide.bullets.join(" ");
  const bodySize = fitFontSize(bodyText, 40, topImage ? 140 : 230);
  const split = theme.layout === "split" && !cover && !cta && !bgImage;

  return (
    <div
      ref={ref}
      style={{
        width: SLIDE_W,
        height: SLIDE_H,
        position: "relative",
        overflow: "hidden",
        background: theme.bg,
        color: ink,
        fontFamily: ff(theme.bodyFont),
        display: "flex",
        flexDirection: "column",
        boxSizing: "border-box",
      }}
    >
      {bgImage && (
        <>
          <img src={imageUrl!} alt="" crossOrigin="anonymous" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} />
          <div style={{ position: "absolute", inset: 0, background: "linear-gradient(180deg, rgba(0,0,0,.15) 0%, rgba(0,0,0,.65) 100%)" }} />
        </>
      )}
      {split && <div style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: 28, background: theme.accent }} />}
      {topImage && (
        <div style={{ height: 600, flex: "none", position: "relative", margin: "72px 88px 0", borderRadius: 36, overflow: "hidden" }}>
          <img src={imageUrl!} alt="" crossOrigin="anonymous" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
        </div>
      )}
      <div
        ref={box}
        style={{
          position: "relative",
          flex: 1,
          minHeight: 0,
          overflow: "hidden",
          display: "flex",
          flexDirection: "column",
          justifyContent: cover || cta || bgImage ? "center" : topImage ? "flex-start" : "center",
          alignItems: centered ? "center" : "flex-start",
          textAlign: centered ? "center" : "left",
          padding: topImage ? "56px 96px 150px" : "120px 96px 170px",
          gap: "calc(36px * var(--fit, 1))",
        }}
      >
        {!cover && !cta && (
          <div style={{ fontSize: 30, fontWeight: 700, letterSpacing: 1, color: bgImage ? "#fff" : theme.accent }}>
            {String(index).padStart(2, "0")}
          </div>
        )}
        {cover && <div style={{ width: 120, height: 10, borderRadius: 10, background: theme.accent }} />}
        <div style={{ fontFamily: ff(theme.titleFont), fontSize: `calc(${titleSize}px * var(--fit, 1))`, lineHeight: 1.04, fontWeight: 700, maxWidth: 900, overflowWrap: "anywhere" }}>{slide.title}</div>
        {slide.body && (
          <div style={{ fontSize: `calc(${bodySize}px * var(--fit, 1))`, lineHeight: 1.35, maxWidth: 860, opacity: 0.92, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{slide.body}</div>
        )}
        {!!slide.bullets.length && (
          <div style={{ display: "flex", flexDirection: "column", gap: 22, maxWidth: 880, alignItems: "flex-start", textAlign: "left" }}>
            {slide.bullets.map((b, i) => (
              <div key={i} style={{ display: "flex", gap: 22, fontSize: `calc(${bodySize}px * var(--fit, 1))`, lineHeight: 1.3, overflowWrap: "anywhere" }}>
                <span style={{ flex: "none", width: 18, height: 18, borderRadius: 9, background: theme.accent, marginTop: `calc(${bodySize * 0.4}px * var(--fit, 1))` }} />
                <span>{b}</span>
              </div>
            ))}
          </div>
        )}
        {cta && (
          <div style={{ marginTop: 12, padding: "26px 54px", borderRadius: 999, background: theme.accent, color: "#fff", fontSize: 40, fontWeight: 700 }}>
            {theme.handle || "Guárdalo y compártelo"}
          </div>
        )}
      </div>
      <div style={{ position: "absolute", left: 96, right: 96, bottom: 64, display: "flex", justifyContent: "space-between", fontSize: 28, opacity: 0.8 }}>
        <span style={{ fontWeight: 600 }}>{theme.handle || ""}</span>
        <span>
          {index + 1}/{total} {index + 1 < total ? "→" : ""}
        </span>
      </div>
    </div>
  );
});
export default Slide;

/** A slide scaled to fit a given width. */
export function SlidePreview(props: { slide: SlideData; theme: Theme; index: number; total: number; imageUrl?: string | null; width: number }) {
  const s = props.width / SLIDE_W;
  return (
    <div style={{ width: props.width, height: SLIDE_H * s, overflow: "hidden", borderRadius: 14, flex: "none" }}>
      <div style={{ transform: `scale(${s})`, transformOrigin: "top left", width: SLIDE_W, height: SLIDE_H }}>
        <Slide {...props} />
      </div>
    </div>
  );
}
