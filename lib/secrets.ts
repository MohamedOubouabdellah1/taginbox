import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
function key() {
  const raw = Buffer.from(process.env.TOKEN_ENCRYPTION_KEY || "", "base64");
  if (raw.length !== 32)
    throw Error("TOKEN_ENCRYPTION_KEY must be 32 bytes in base64");
  return raw;
}
export function seal(text: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const body = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64");
}
export function unseal(sealed: string) {
  const raw = Buffer.from(sealed, "base64");
  const decipher = createDecipheriv("aes-256-gcm", key(), raw.subarray(0, 12), {
    authTagLength: 16,
  });
  decipher.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([
    decipher.update(raw.subarray(28)),
    decipher.final(),
  ]).toString("utf8");
}
export function same(a: string, b: string) {
  const digest = (v: string) => createHash("sha256").update(v).digest();
  return timingSafeEqual(digest(a), digest(b));
}
export function signed(body: string, secret: string, signature: string | null) {
  if (!secret || !signature) return false;
  return same(
    createHmac("sha256", secret).update(body).digest("hex"),
    signature,
  );
}
