// Deploy of POS stock documents plan 2 (docs/modules/integration/stock-document/flow.md → Deploy of plan 2).
// Read only: lists, per outlet with stock documents, every client that posted there, latest first.
// The admin confirms the active owner of each outlet and sets it in the "Ubah Client" dialog.
// Usage (apps/api): bun scripts/integration-stock-preflight.ts
import prisma from "../src/config/prisma.js";
import { closeRedisConnection } from "../src/config/redis.js";
import { stockLocationPreflight } from "../src/modules/application/integration-client/integration-client.service.js";

const rows = await stockLocationPreflight();
if (rows.length === 0) {
    console.log("No outlet has stock documents.");
} else {
    console.table(rows.map((row) => ({
        outlet: `${row.outlet_code} (${row.outlet_slug})`,
        client: row.client_code,
        last_document_at: row.last_document_at.toISOString(),
        last_document_id: row.last_document_id,
    })));
}
// The service module opens Redis (auth registry); close it so the process ends.
await closeRedisConnection();
await prisma.$disconnect();
