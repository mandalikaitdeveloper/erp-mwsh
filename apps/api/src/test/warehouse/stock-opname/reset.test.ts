import { describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { resetDatabase, TEST_SUPERADMIN_ID } from "../../setup.js";

describe("resetDatabase with stock opname rows", () => {
    test("removes decisions, items, and opnames before the warehouses and accounts they restrict (L144)", async () => {
        const warehouse = await prisma.warehouse.create({ data: { slug: "sorst-wh", name: "SORST", type: ["FINISH_GOODS"] } });
        const opname = await prisma.stockOpname.create({
            data: {
                slug: "so-reset-1", document_number: "SO-999904-00001", warehouse_id: warehouse.id, stock_domain: "LEGACY", status: "WAITING_APPROVAL",
                scheduled_on: new Date("2026-11-20T00:00:00.000Z"), stock_period: new Date("2026-11-01T00:00:00.000Z"),
                count_month: new Date("2026-11-01T00:00:00.000Z"), tolerance_pct: 0, pic_account_id: TEST_SUPERADMIN_ID,
                created_by_id: TEST_SUPERADMIN_ID, create_idempotency_key: crypto.randomUUID(), create_request_hash: "0".repeat(64),
            },
        });
        await prisma.stockOpnameItem.create({
            data: { stock_opname_id: opname.id, entity_type: "FG", entity_id: crypto.randomUUID(), system_qty: 1, counted_qty: 1, counted_by_id: TEST_SUPERADMIN_ID },
        });
        await prisma.stockOpnameDecision.create({ data: { stock_opname_id: opname.id, type: "RETURN", round: 1, note: "x", decided_by_id: TEST_SUPERADMIN_ID } });

        await resetDatabase();

        expect(await prisma.stockOpnameDecision.count()).toBe(0);
        expect(await prisma.stockOpnameItem.count()).toBe(0);
        expect(await prisma.stockOpname.count()).toBe(0);
        expect(await prisma.warehouse.count({ where: { slug: "sorst-wh" } })).toBe(0);
    });
});
