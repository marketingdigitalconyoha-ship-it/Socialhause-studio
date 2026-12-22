"use client";
import { toPng } from "html-to-image";
import JSZip from "jszip";
import { jsPDF } from "jspdf";
import { SLIDE_W, SLIDE_H } from "./Slide";

const slug = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "carrusel";

export async function renderAll(nodes: HTMLElement[]): Promise<string[]> {
  await document.fonts.ready;
  const out: string[] = [];
  for (const n of nodes) out.push(await toPng(n, { width: SLIDE_W, height: SLIDE_H, pixelRatio: 1, cacheBust: true }));
  return out;
}

function save(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

export async function exportZip(nodes: HTMLElement[], title: string) {
  const pngs = await renderAll(nodes);
  const zip = new JSZip();
  pngs.forEach((d, i) => zip.file(`${String(i + 1).padStart(2, "0")}-${slug(title)}.png`, d.split(",")[1], { base64: true }));
  save(await zip.generateAsync({ type: "blob" }), `${slug(title)}.zip`);
}

export async function exportPdf(nodes: HTMLElement[], title: string) {
  const pngs = await renderAll(nodes);
  const pdf = new jsPDF({ unit: "px", format: [SLIDE_W, SLIDE_H], orientation: "portrait", hotfixes: ["px_scaling"], compress: true });
  pngs.forEach((d, i) => {
    if (i) pdf.addPage([SLIDE_W, SLIDE_H], "portrait");
    pdf.addImage(d, "PNG", 0, 0, SLIDE_W, SLIDE_H);
  });
  save(pdf.output("blob"), `${slug(title)}.pdf`);
}
