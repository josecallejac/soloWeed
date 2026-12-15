import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const scrypt = promisify(scryptCallback);
const KEY_LENGTH = 64;

export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  const derivedKey = (await scrypt(password, salt, KEY_LENGTH)) as Buffer;

  return `${salt}:${derivedKey.toString("hex")}`;
}

export async function verifyPassword(password: string, passwordHash: string) {
  const parts = passwordHash.split(":");
  if (parts.length !== 2) return false;
  const [salt, storedKey] = parts;

  if (!salt || !storedKey || !/^[0-9a-f]+$/i.test(storedKey) || storedKey.length !== KEY_LENGTH * 2) {
    return false;
  }

  const storedBuffer = Buffer.from(storedKey, "hex");
  if (storedBuffer.length !== KEY_LENGTH) return false;

  const derivedKey = (await scrypt(password, salt, KEY_LENGTH)) as Buffer;

  return storedBuffer.length === derivedKey.length && timingSafeEqual(storedBuffer, derivedKey);
}

export function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}
