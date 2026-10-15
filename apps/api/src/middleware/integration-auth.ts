import type { Context, MiddlewareHandler } from "hono";
import { getConnInfo } from "hono/bun";
import { ForbiddenError, UnauthorizedError } from "../lib/errors.js";
import { hashIntegrationSecret, parseIntegrationKey, type ParsedIntegrationKey } from "../lib/integration-key.js";
import type { IntegrationKeyEntry } from "../lib/integration-auth-registry.js";
import { logger } from "../lib/logger.js";
import { resolveIntegrationKey, touchIntegrationKeyUsage } from "../modules/integration/auth/integration-auth.service.js";
import type { IntegrationClientContext } from "../types/index.js";

const INTEGRATION_PREFIX = "/api/integration/";

type KeyCheck =
    | { ok: true; entry: IntegrationKeyEntry }
    | { ok: false; reason: "malformed" | "unknown_key" | "prefix_mismatch" | "expired" };

// Skema auth tidak sensitif huruf besar-kecil (RFC 7235).
const BEARER = /^bearer\s+(\S+)$/i;

export const bearerIntegrationKey = (header: string | undefined): ParsedIntegrationKey | null => {
    const token = header ? BEARER.exec(header.trim())?.[1] : undefined;
    return token ? parseIntegrationKey(token) : null;
};

const checkKey = async (header: string | undefined): Promise<KeyCheck> => {
    const parsed = bearerIntegrationKey(header);
    if (!parsed) return { ok: false, reason: "malformed" };
    const entry = await resolveIntegrationKey(hashIntegrationSecret(parsed.secret));
    if (!entry) return { ok: false, reason: "unknown_key" };
    if (entry.prefix !== parsed.prefix) return { ok: false, reason: "prefix_mismatch" };
    if (entry.expiresAt && Date.parse(entry.expiresAt) <= Date.now()) return { ok: false, reason: "expired" };
    return { ok: true, entry };
};

// Limiter global (sebelum block check) dilewati HANYA untuk key terverifikasi milik client ACTIVE.
// Key palsu, key client suspended, dan request tanpa key tetap dihitung per IP (spec §6.3, R2-F1/F3).
export const isVerifiedIntegrationRequest = async (c: Context): Promise<boolean> => {
    if (!c.req.path.startsWith(INTEGRATION_PREFIX)) return false;
    const check = await checkKey(c.req.header("Authorization"));
    return check.ok && check.entry.client.status === "ACTIVE";
};

export const authenticateIntegration: MiddlewareHandler<{ Variables: { integrationClient: IntegrationClientContext } }> = async (c, next) => {
    const check = await checkKey(c.req.header("Authorization"));
    if (!check.ok) {
        // Satu pesan untuk semua penolakan 401 — alasan rinci hanya di log server.
        logger.warn("Integration auth rejected", { reason: check.reason });
        throw new UnauthorizedError("Invalid API key", "INTEGRATION_UNAUTHORIZED");
    }
    const { entry } = check;
    if (entry.client.status !== "ACTIVE") {
        throw new ForbiddenError("Integration client suspended", "INTEGRATION_CLIENT_SUSPENDED");
    }

    c.set("integrationClient", { id: entry.client.id, code: entry.client.code, scopes: entry.client.scopes, keyId: entry.keyId });

    let ip: string | null = null;
    try {
        ip = getConnInfo(c).remote.address ?? null;
    } catch {
        ip = null;
    }
    void touchIntegrationKeyUsage(entry.keyId, ip).catch((error: unknown) => {
        logger.error("Integration key usage update failed", { error, keyId: entry.keyId });
    });

    await next();
};
