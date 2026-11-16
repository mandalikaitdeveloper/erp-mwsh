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

// SSO client secret for the token endpoint (N2): erpsso_<prefix>_<secret>. Same prefix, secret, and hash as an API key,
// with its own pattern, so parseIntegrationKey refuses it and the Integration API auth path stays as it was (BR10).
const SSO_SECRET_PATTERN = /^erpsso_([a-z0-9]{8})_([A-Za-z0-9_-]{43})$/;

export type GeneratedSsoSecret = ParsedIntegrationKey & { clientSecret: string; hash: string };

export const generateSsoSecret = (): GeneratedSsoSecret => {
    const prefix = randomPrefix();
    const secret = randomBytes(32).toString("base64url");
    return { prefix, secret, clientSecret: `erpsso_${prefix}_${secret}`, hash: hashIntegrationSecret(secret) };
};

export const parseSsoSecret = (raw: string): ParsedIntegrationKey | null => {
    const match = SSO_SECRET_PATTERN.exec(raw);
    if (!match?.[1] || !match[2]) return null;
    return { prefix: match[1], secret: match[2] };
};
