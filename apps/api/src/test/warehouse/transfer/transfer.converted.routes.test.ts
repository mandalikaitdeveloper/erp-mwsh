import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { ResponseStockTransferSchema } from "../../../modules/application/warehouse/transfer/transfer.schema.js";
import { resetTransferPolicy } from "../../fixtures/system-warehouse.js";
import { cleanupTransferFixtures, seedTransferFixture, type TransferFixture } from "../../fixtures/transfer.js";
import { TEST_STAFF_ID } from "../../setup.js";

// S12f BR34, AC65: a converted transfer (ITEM header, lines that name an item, no rm_id or fg_id) is read through the item master only.
// The frozen finish_goods and raw_materials tables are not read: the arch test frozen-legacy-tables proves it for every module file.

const P = PERMISSIONS.warehouse;
const SLUG = "trf-t-converted-202610-00001";
let fx: TransferFixture;

const token = () => encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: [P.transferRead, P.read], is_system: false, email: "staff@test.local" });
const detail = (slug: string, authorization: string | null) =>
    app.request(`/api/app/warehouse/transfer/${slug}`, { headers: authorization ? { Authorization: `Bearer ${authorization}` } : {} });

beforeEach(async () => { await cleanupTransferFixtures(); await resetTransferPolicy(); fx = await seedTransferFixture(); });
afterEach(async () => { await cleanupTransferFixtures(); await resetTransferPolicy(); });

async function convertedTransfer() {
    const created = await prisma.stockTransfer.create({
        data: {
            slug: SLUG, document_number: SLUG.toUpperCase(), entity_type: "RM", stock_domain: "ITEM", status: "COMPLETED",
            source_warehouse_id: fx.source.id, destination_warehouse_id: fx.destination.id, created_by_id: TEST_STAFF_ID, created_by: "staff@test.local",
            send_posting_group_id: crypto.randomUUID(), sent_by_id: TEST_STAFF_ID, sent_by: "staff@test.local", sent_at: new Date(),
        },
        select: { id: true },
    });
    await prisma.stockTransferItem.createMany({
        data: [
            { transfer_id: created.id, stock_domain: "ITEM", item_id: fx.itemRm.id, item_type: "RM", stock_condition: "GOOD", requested_qty: 100, prepared_qty: 100, sent_qty: 100, received_qty: 100 },
            { transfer_id: created.id, stock_domain: "ITEM", item_id: fx.itemFg.id, item_type: "FG", stock_condition: "GOOD", requested_qty: 20, prepared_qty: 20, sent_qty: 20, received_qty: 20 },
        ],
    });
    return created;
}

describe("GET /warehouse/transfer/:slug of a converted transfer (AC65, BR34)", () => {
    test("answers 200 with two lines that show the item SKU and name", async () => {
        await convertedTransfer();

        const res = await detail(SLUG, await token());

        expect(res.status).toBe(200);
        const body = (await res.json()) as { data: unknown };
        const parsed = ResponseStockTransferSchema.parse(body.data);
        expect(parsed.stock_domain).toBe("ITEM");
        const lines = (parsed.items ?? []).map((line) => ({ item: line.item, requested_qty: line.requested_qty, received_qty: line.received_qty }));
        expect(lines).toHaveLength(2);
        expect(lines).toContainEqual({ item: expect.objectContaining({ sku: fx.itemRm.sku, name: `TRF-T ${fx.itemRm.sku}` }), requested_qty: 100, received_qty: 100 });
        expect(lines).toContainEqual({ item: expect.objectContaining({ sku: fx.itemFg.sku, name: `TRF-T ${fx.itemFg.sku}` }), requested_qty: 20, received_qty: 20 });
    });

    test("answers 401 without a token", async () => {
        await convertedTransfer();

        expect((await detail(SLUG, null)).status).toBe(401);
    });
});
