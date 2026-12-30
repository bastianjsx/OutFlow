import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { env } from "../../config/env.js";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;
const TAG_LENGTH = 16;
const key = Buffer.from(env.GMAIL_TOKEN_KEY, "hex");

// The user ID is part of the check, so a token copied to another user cannot be decrypted.
export function encryptToken(token: string, userId: string) {
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, key, iv, { authTagLength: TAG_LENGTH });
  cipher.setAAD(Buffer.from(userId));
  const encrypted = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString("base64");
}

export function decryptToken(value: string, userId: string) {
  const data = Buffer.from(value, "base64");
  const iv = data.subarray(0, IV_LENGTH);
  const tag = data.subarray(IV_LENGTH, IV_LENGTH + TAG_LENGTH);
  const decipher = createDecipheriv(ALGORITHM, key, iv, { authTagLength: TAG_LENGTH });
  decipher.setAAD(Buffer.from(userId));
  decipher.setAuthTag(tag);
  const encrypted = data.subarray(IV_LENGTH + TAG_LENGTH);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString("utf8");
}
