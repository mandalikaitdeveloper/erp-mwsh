import { z } from "zod";
import { IntegrationClientStatusEnumSchema } from "@erp/shared/enums";
import { redisClient } from "../config/redis.js";
import { logger } from "./logger.js";

// Generation counter global (spec §6.2): naik setelah setiap mutasi otorisasi; tanpa TTL.
export const INTEGRATION_AUTH_GEN_KEY = "integration:auth-gen";
export const INTEGRATION_REGISTRY_TTL_SEC = 60;
// Penanda "sudah dibangun" agar registry kosong tetap dianggap ada (key palsu tidak memicu rebuild/DB).
const BUILT_FIELD = "__built";

export const IntegrationKeyEntrySchema = z.object({
    keyId: z.string(),
    prefix: z.string(),
    expiresAt: z.string().nullable(),
    client: z.object({
        id: z.string(),
        code: z.string(),
        status: IntegrationClientStatusEnumSchema,
        scopes: z.array(z.string()),
    }),
});
export type IntegrationKeyEntry = z.infer<typeof IntegrationKeyEntrySchema>;

export type IntegrationRegistryLookup =
    | { status: "hit"; entry: IntegrationKeyEntry }
    | { status: "absent" }
    | { status: "unbuilt"; gen: number }
    | { status: "unavailable" };

export const integrationRegistryKey = (gen: number): string => `integration:auth-registry:${gen}`;

const parseEntry = (raw: string): IntegrationKeyEntry | null => {
    try {
        const value: unknown = JSON.parse(raw);
        const parsed = IntegrationKeyEntrySchema.safeParse(value);
        return parsed.success ? parsed.data : null;
    } catch {
        return null;
    }
};

export async function lookupIntegrationRegistry(hash: string): Promise<IntegrationRegistryLookup> {
    try {
        const rawGen = await redisClient.get(INTEGRATION_AUTH_GEN_KEY);
        const gen = rawGen === null ? 0 : Number(rawGen);
        if (!Number.isSafeInteger(gen) || gen < 0) return { status: "unavailable" };
        const [built, raw] = await redisClient.hmget(integrationRegistryKey(gen), BUILT_FIELD, hash);
        if (built === null || built === undefined) return { status: "unbuilt", gen };
        if (raw === null || raw === undefined) return { status: "absent" };
        const entry = parseEntry(raw);
        return entry ? { status: "hit", entry } : { status: "absent" };
    } catch (error) {
        logger.error("Integration auth registry read failed", { error });
        return { status: "unavailable" };
    }
}

// Ditulis di bawah generasi yang dibaca SEBELUM query DB. Penulis terlambat menulis ke generasi lama
// yang tidak dibaca lagi setelah admin INCR (race revoke, F2).
export async function writeIntegrationRegistry(
    gen: number,
    entries: ReadonlyArray<readonly [string, IntegrationKeyEntry]>,
): Promise<void> {
    const key = integrationRegistryKey(gen);
    const fields: Record<string, string> = { [BUILT_FIELD]: "1" };
    for (const [hash, entry] of entries) fields[hash] = JSON.stringify(entry);
    try {
        await redisClient.multi().del(key).hset(key, fields).expire(key, INTEGRATION_REGISTRY_TTL_SEC).exec();
    } catch (error) {
        logger.error("Integration auth registry write failed", { error });
    }
}

// Dipanggil SETELAH commit DB. Bila gagal, status basi dibatasi TTL registry 60 s.
export async function bumpIntegrationAuthGeneration(): Promise<void> {
    try {
        await redisClient.incr(INTEGRATION_AUTH_GEN_KEY);
    } catch (error) {
        logger.error("Integration auth generation bump failed", { error });
    }
}
