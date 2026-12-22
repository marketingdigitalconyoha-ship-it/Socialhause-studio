import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/** Node only. AES-256-GCM; output "v1:iv:tag:ciphertext" (base64 parts). */
function keyBuf(key: string): Buffer {
  const k = Buffer.from(key, "base64");
  if (k.length !== 32) throw new Error("TOKEN_ENC_KEY debe tener 32 bytes en base64");
  return k;
}

export function encrypt(plain: string, key = process.env.TOKEN_ENC_KEY ?? ""): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", keyBuf(key), iv);
  const ct = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return ["v1", iv.toString("base64"), c.getAuthTag().toString("base64"), ct.toString("base64")].join(":");
}

export function decrypt(blob: string, key = process.env.TOKEN_ENC_KEY ?? ""): string {
  const [v, iv, tag, ct] = blob.split(":");
  if (v !== "v1" || !iv || !tag || !ct) throw new Error("Token cifrado con formato desconocido");
  const d = createDecipheriv("aes-256-gcm", keyBuf(key), Buffer.from(iv, "base64"));
  d.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([d.update(Buffer.from(ct, "base64")), d.final()]).toString("utf8");
}
