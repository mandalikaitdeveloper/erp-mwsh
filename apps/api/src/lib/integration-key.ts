import { createHash, randomBytes } from "node:crypto";

// erp_<prefix>_<secret>: prefix = bagian publik (disimpan plaintext), secret = 32 byte base64url (43 char).
const KEY_PATTERN = /^erp_([a-z0-9]{8})_([A-Za-z0-9_-]{43})$/;
const PREFIX_ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";

export type ParsedIntegrationKey = { prefix: string; secret: string };
export type GeneratedIntegrationKey = ParsedIntegrationKey & { apiKey: string; hash: string };

// SHA-256 cukup: secret 256-bit acak tidak bisa di-brute-force; hash lambat hanya membuang CPU per request (spec D11).
export const hashIntegrationSecret = (secret: string): string => createHash("sha256").update(secret).digest("hex");

const randomPrefix = (): string =>
    Array.from(randomBytes(8), (byte) => PREFIX_ALPHABET[byte % PREFIX_ALPHABET.length]).join("");

export const generateIntegrationKey = (): GeneratedIntegrationKey => {
    const prefix = randomPrefix();
    const secret = randomBytes(32).toString("base64url");
    return { prefix, secret, apiKey: `erp_${prefix}_${secret}`, hash: hashIntegrationSecret(secret) };
};

export const parseIntegrationKey = (raw: string): ParsedIntegrationKey | null => {
    const match = KEY_PATTERN.exec(raw);
    if (!match?.[1] || !match[2]) return null;
    return { prefix: match[1], secret: match[2] };
};
