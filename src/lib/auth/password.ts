/**
 * Password hashing with PBKDF2-SHA256 through Web Crypto. Better Auth's default (scrypt in
 * JavaScript) can run past the CPU limit of a Cloudflare Worker; Web Crypto runs natively.
 *
 * Stored form: `pbkdf2-sha256$<iterations>$<salt base64>$<hash base64>`, so the cost can be
 * raised later without breaking older hashes.
 */

const ITERATIONS = 100_000;
const SALT_BYTES = 16;
const HASH_BITS = 256;
const PREFIX = "pbkdf2-sha256";

const toBase64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));

function fromBase64(text: string): Uint8Array {
  const binary = atob(text);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

async function derive(password: string, salt: Uint8Array, iterations: number) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password.normalize("NFKC")),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations },
    key,
    HASH_BITS,
  );
  return new Uint8Array(bits);
}

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let index = 0; index < a.length; index++) difference |= (a[index] ?? 0) ^ (b[index] ?? 0);
  return difference === 0;
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const hash = await derive(password, salt, ITERATIONS);
  return [PREFIX, ITERATIONS, toBase64(salt), toBase64(hash)].join("$");
}

export async function verifyPassword(input: { hash: string; password: string }): Promise<boolean> {
  const [prefix, rounds, salt, expected] = input.hash.split("$");
  const iterations = Number(rounds);
  if (prefix !== PREFIX || !salt || !expected || !Number.isInteger(iterations) || iterations < 1)
    return false;

  try {
    const actual = await derive(input.password, fromBase64(salt), iterations);
    return sameBytes(actual, fromBase64(expected));
  } catch {
    return false;
  }
}
