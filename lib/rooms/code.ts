/** Room codes: 5 characters, no O/0/I/1 (matches the rooms.code check). */
export const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const CODE_LENGTH = 5;
const CODE_RE = /^[A-HJ-NP-Z2-9]{5}$/;

/** `bytes` must be random; 32 symbols means each byte maps evenly with & 31. */
export function codeFromBytes(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < CODE_LENGTH; i++) out += CODE_ALPHABET[bytes[i] & 31];
  return out;
}

export function generateCode(): string {
  return codeFromBytes(crypto.getRandomValues(new Uint8Array(CODE_LENGTH)));
}

/** Uppercase and trim what someone typed; null when it can't be a code. */
export function normalizeCode(raw: string): string | null {
  const code = raw.trim().toUpperCase();
  return CODE_RE.test(code) ? code : null;
}
