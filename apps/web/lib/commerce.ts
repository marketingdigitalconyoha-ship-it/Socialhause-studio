export const MAX_PHOTOS = 8;
export const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

export interface ProductInput {
  name: string;
  price: number | null;
  currency: string;
  description: string;
  benefits: string[];
  audience: string;
  buy_url: string;
  promotion: string;
  photos: string[];
}

export function validateProduct(p: ProductInput): string | null {
  if (!p.name.trim()) return "Escribe el nombre del producto.";
  if (p.name.length > 120) return "El nombre es demasiado largo.";
  if (p.price != null && (!Number.isFinite(p.price) || p.price < 0)) return "El precio debe ser un número igual o mayor que 0.";
  if (!/^[A-Z]{3}$/.test(p.currency)) return "Elige una moneda.";
  if (p.buy_url && !/^https:\/\//i.test(p.buy_url)) return "El enlace de compra debe empezar con https://";
  if (p.photos.length > MAX_PHOTOS) return `Puedes subir hasta ${MAX_PHOTOS} fotos.`;
  if (p.description.length > 2000 || p.audience.length > 400 || p.promotion.length > 300) return "Algún texto es demasiado largo.";
  if (p.benefits.length > 12) return "Escribe hasta 12 beneficios.";
  return null;
}

export function validatePhoto(f: { type: string; size: number }): string | null {
  if (!["image/jpeg", "image/png", "image/webp"].includes(f.type)) return "Las fotos deben ser JPG, PNG o WebP.";
  if (f.size > MAX_PHOTO_BYTES) return "Cada foto debe pesar menos de 5 MB.";
  return null;
}

export const CURRENCIES = ["USD", "DOP", "MXN", "COP", "EUR", "ARS", "CLP", "PEN"] as const;
