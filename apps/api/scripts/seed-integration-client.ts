// Dev helper: membuat (atau memakai ulang) satu client integrasi lalu menerbitkan API key baru
// lewat service admin yang sama dengan UI (validasi scope, batas 2 key aktif, bump registry Redis).
// Plaintext key hanya dicetak sekali di stdout — simpan sendiri.
// Usage (apps/api): SEED_TARGET_DB=<nama-db> bun scripts/seed-integration-client.ts [code] [name]
import { INTEGRATION_SCOPES } from "@erp/shared/integration/scope";
import prisma from "../src/config/prisma.js";
import { closeRedisConnection } from "../src/config/redis.js";
import { NotFoundError } from "../src/lib/errors.js";
import { assertSeedTarget } from "../src/lib/seed-guard.js";
import { create, createKey, detail } from "../src/modules/application/integration-client/integration-client.service.js";

const targetDb = assertSeedTarget(process.env.DATABASE_URL, process.env.SEED_TARGET_DB);
const code = process.argv[2] ?? "dev_pos";
const name = process.argv[3] ?? "Dev POS (lokal)";
const ACTOR = "seed@flamboyan.local";

const client = await detail(code).catch((error: unknown) => {
    if (!(error instanceof NotFoundError)) throw error;
    return create({ code, name, scopes: [...INTEGRATION_SCOPES] }, ACTOR).then((result) => result.client);
});
const key = await createKey(code, { label: `seed ${new Date().toISOString()}` }, ACTOR);

console.log(`Database      : ${targetDb}`);
console.log(`Client        : ${client.code} (${client.name}) status=${client.status} scopes=${client.scopes.join(",")}`);
console.log(`Key prefix    : ${key.key_prefix}`);
console.log(`API key (once): ${key.api_key}`);
console.log(`Coba          : curl -H "Authorization: Bearer ${key.api_key}" http://localhost:3000/api/integration/v1/catalog/outlets?take=5`);

await closeRedisConnection();
await prisma.$disconnect();
