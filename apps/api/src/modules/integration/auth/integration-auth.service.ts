import type { Prisma } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import { redisClient } from "../../../config/redis.js";
import { isPrismaNotFoundError } from "../../../lib/prisma-errors.js";
import {
    lookupIntegrationRegistry, writeIntegrationRegistry, type IntegrationKeyEntry,
} from "../../../lib/integration-auth-registry.js";

const USAGE_THROTTLE_SEC = 60;

const ENTRY_SELECT = {
    id: true, key_hash: true, key_prefix: true, expires_at: true,
    client: { select: { id: true, code: true, status: true, scopes: true } },
} satisfies Prisma.IntegrationApiKeySelect;
type EntryRow = Prisma.IntegrationApiKeyGetPayload<{ select: typeof ENTRY_SELECT }>;

const toEntry = (row: EntryRow): IntegrationKeyEntry => ({
    keyId: row.id, prefix: row.key_prefix, expiresAt: row.expires_at?.toISOString() ?? null, client: row.client,
});

// Registry = semua key belum di-revoke (jumlah kecil). Key palsu dijawab dari registry tanpa query DB (spec §6.1).
export const resolveIntegrationKey = async (hash: string): Promise<IntegrationKeyEntry | null> => {
    const lookup = await lookupIntegrationRegistry(hash);
    if (lookup.status === "hit") return lookup.entry;
    if (lookup.status === "absent") return null;
    if (lookup.status === "unbuilt") {
        const rows = await prisma.integrationApiKey.findMany({ where: { revoked_at: null }, select: ENTRY_SELECT });
        await writeIntegrationRegistry(lookup.gen, rows.map((row) => [row.key_hash, toEntry(row)] as const));
        const match = rows.find((row) => row.key_hash === hash);
        return match ? toEntry(match) : null;
    }
    // Redis tidak tersedia: lookup langsung per hash.
    const row = await prisma.integrationApiKey.findFirst({ where: { key_hash: hash, revoked_at: null }, select: ENTRY_SELECT });
    return row ? toEntry(row) : null;
};

// Throttle via Redis SET NX: paling banyak satu UPDATE per key per menit.
export const touchIntegrationKeyUsage = async (keyId: string, ip: string | null): Promise<void> => {
    let first: string | null;
    try {
        first = await redisClient.set(`integration:key-used:${keyId}`, "1", "EX", USAGE_THROTTLE_SEC, "NX");
    } catch {
        // Redis down: lewati catatan penggunaan (best-effort). Kegagalan Redis sudah dilog oleh registry lookup.
        return;
    }
    if (first !== "OK") return;
    try {
        await prisma.integrationApiKey.update({ where: { id: keyId }, data: { last_used_at: new Date(), last_used_ip: ip } });
    } catch (error) {
        if (isPrismaNotFoundError(error)) return;
        throw error;
    }
};
