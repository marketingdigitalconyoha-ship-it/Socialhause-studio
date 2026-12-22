export const FONTS = [
  "Montserrat",
  "Poppins",
  "Inter",
  "Lato",
  "Raleway",
  "Nunito",
  "Josefin Sans",
  "Archivo Black",
  "Bebas Neue",
  "Playfair Display",
  "DM Serif Display",
  "Cormorant Garamond",
] as const;

const HEX = /^#[0-9a-f]{6}$/i;
export const MB = 1024 * 1024;

export interface BrandInput {
  primary_color: string;
  text_color: string;
  font: string;
  handle: string;
  tone: string;
  audience: string;
}

export function validateBrand(b: BrandInput, logo?: { type: string; size: number }): string | null {
  if (!HEX.test(b.primary_color) || !HEX.test(b.text_color)) return "Elige un color válido (formato #RRGGBB).";
  if (!(FONTS as readonly string[]).includes(b.font)) return "Elige una tipografía de la lista.";
  if (b.handle.length > 40 || b.tone.length > 200 || b.audience.length > 200) return "Algún texto es demasiado largo.";
  if (logo) {
    if (!["image/png", "image/svg+xml"].includes(logo.type)) return "El logo debe ser PNG o SVG.";
    if (logo.size > 2 * MB) return "El logo debe pesar menos de 2 MB.";
  }
  return null;
}

export function validateMusic(file: { name: string; type: string; size: number }, rights: boolean): string | null {
  if (!rights) return "Confirma que tienes los derechos para usar esta pista.";
  if (!(file.type === "audio/mpeg" || /\.mp3$/i.test(file.name))) return "La música debe ser un archivo MP3.";
  if (file.size > 20 * MB) return "La pista debe pesar menos de 20 MB.";
  return null;
}
