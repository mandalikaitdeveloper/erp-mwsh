import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { TEST_SUPERADMIN_ID } from "../../setup.js";
import { cleanupLegacyFixtures, createWarehouse, wipeLegacyWorld } from "./legacy-fixture.js";

// The CI `test:serial` job shares one database across test files (L573). The legacy fixture wipe must remove only the legacy
// world: LEGACY documents and the frozen tables. A shared master row (a size) or an ITEM document of another file stays.

const OTHER_SIZE = 900_500; // inside the old fixture range: a range-based delete would remove it
const created: { transfer: string[]; opname: string[]; size: number[]; conditionDocument: string[] } = { transfer: [], opname: [], size: [], conditionDocument: [] };

beforeEach(cleanupLegacyFixtures);
afterEach(async () => {
    await prisma.stockTransfer.deleteMany({ where: { id: { in: created.transfer } } });
    await prisma.stockOpname.deleteMany({ where: { id: { in: created.opname } } });
    await prisma.finishGoodSize.deleteMany({ where: { id: { in: created.size } } });
    await prisma.stockConditionDocument.deleteMany({ where: { id: { in: created.conditionDocument } } });
    created.conditionDocument.length = 0;
    created.transfer.length = 0;
    created.opname.length = 0;
    created.size.length = 0;
    await cleanupLegacyFixtures();
});

describe("wipeLegacyWorld scope", () => {
    test("keeps an ITEM transfer, an ITEM opname, and a shared size that another file created", async () => {
        const warehouse = await createWarehouse();
        const other = await createWarehouse();
        const size = await prisma.finishGoodSize.create({ data: { size: OTHER_SIZE } });
        created.size.push(size.id);
        const transfer = await prisma.stockTransfer.create({
            data: {
                slug: `scope-tr-${crypto.randomUUID()}`, document_number: `SCOPE-TR-${Date.now()}`, entity_type: "FG", stock_domain: "ITEM", status: "DRAFT",
                source_warehouse_id: warehouse, destination_warehouse_id: other, created_by_id: TEST_SUPERADMIN_ID, created_by: "scope-test",
            },
        });
        created.transfer.push(transfer.id);
        const opname = await prisma.stockOpname.create({
            data: {
                slug: `scope-op-${crypto.randomUUID()}`, document_number: `SCOPE-OP-${Date.now()}`, warehouse_id: warehouse, stock_domain: "ITEM", status: "PLANNED",
                scheduled_on: new Date("2026-12-01T00:00:00.000Z"), tolerance_pct: 0, pic_account_id: TEST_SUPERADMIN_ID, created_by_id: TEST_SUPERADMIN_ID,
                create_idempotency_key: crypto.randomUUID(), create_request_hash: "scope-hash",
            },
        });
        created.opname.push(opname.id);

        await wipeLegacyWorld();

        expect(await prisma.stockTransfer.count({ where: { id: transfer.id } })).toBe(1);
        expect(await prisma.stockOpname.count({ where: { id: opname.id } })).toBe(1);
        expect(await prisma.finishGoodSize.count({ where: { id: size.id } })).toBe(1);
    });

    test("keeps a stock condition document that another file created", async () => {
        const suffix = crypto.randomUUID();
        const document = await prisma.stockConditionDocument.create({
            data: {
                slug: `scope-cd-${suffix}`, document_number: `SCD-${suffix.slice(0, 8)}`, operation: "RECLASSIFY", entity_type: "FG", entity_id: crypto.randomUUID(),
                location_type: "WAREHOUSE", location_id: crypto.randomUUID(), from_condition: "GOOD", to_condition: "REJECT", qty: 1,
                occurred_on: new Date("2026-12-01T00:00:00.000Z"), reason: "scope test", posting_group_id: crypto.randomUUID(),
                idempotency_scope: "scope-test", idempotency_key: crypto.randomUUID(), request_hash: "scope-hash", created_by: "scope-test",
            },
        });
        created.conditionDocument.push(document.id);

        await wipeLegacyWorld();

        expect(await prisma.stockConditionDocument.count({ where: { id: document.id } })).toBe(1);
    });
});
