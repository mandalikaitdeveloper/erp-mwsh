import prisma from "../../config/prisma.js";
import { generateIntegrationKey, type GeneratedIntegrationKey } from "../../lib/integration-key.js";

export const INTEGRATION_TEST_CODE_PREFIX = "it_";

type FixtureOptions = {
    code: string;
    scopes?: string[];
    status?: "ACTIVE" | "SUSPENDED";
    expiresAt?: Date | null;
    revoked?: boolean;
};

// Menulis langsung ke DB tanpa INCR generasi — test yang sudah membangun registry harus flushRedis/bump sendiri.
export async function createIntegrationClientWithKey(opts: FixtureOptions): Promise<{
    clientId: string; keyId: string; key: GeneratedIntegrationKey; authHeader: { Authorization: string };
}> {
    const client = await prisma.integrationClient.create({
        data: {
            code: `${INTEGRATION_TEST_CODE_PREFIX}${opts.code}`,
            name: opts.code,
            scopes: opts.scopes ?? ["integration:catalog:read"],
            status: opts.status ?? "ACTIVE",
            created_by: "fixture@test.local",
        },
    });
    const key = generateIntegrationKey();
    const row = await prisma.integrationApiKey.create({
        data: {
            client_id: client.id, key_prefix: key.prefix, key_hash: key.hash, label: "fixture",
            expires_at: opts.expiresAt ?? null, revoked_at: opts.revoked ? new Date() : null, created_by: "fixture@test.local",
        },
    });
    return { clientId: client.id, keyId: row.id, key, authHeader: { Authorization: `Bearer ${key.apiKey}` } };
}

export async function cleanupIntegrationClients(): Promise<void> {
    // Restrict FKs: assignment rows and stock documents go before their clients.
    await prisma.integrationStockLocation.deleteMany({ where: { client: { code: { startsWith: INTEGRATION_TEST_CODE_PREFIX } } } });
    await prisma.integrationStockDocument.deleteMany({ where: { client: { code: { startsWith: INTEGRATION_TEST_CODE_PREFIX } } } });
    await prisma.integrationApiKey.deleteMany({ where: { client: { code: { startsWith: INTEGRATION_TEST_CODE_PREFIX } } } });
    await prisma.integrationClient.deleteMany({ where: { code: { startsWith: INTEGRATION_TEST_CODE_PREFIX } } });
}
