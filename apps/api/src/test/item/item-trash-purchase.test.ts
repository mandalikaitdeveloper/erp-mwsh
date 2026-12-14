import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import { encryptAccess } from "../../lib/paseto.js";
import { TEST_STAFF_ID } from "../setup.js";
import { cleanupItemQcPos, seedItemOrderedPo } from "../purchase/po/po-item-qc.fixture.js";

// S4-1 T16 (data.md → Delete strategy, D11): a permanent delete of an item with a PO line answers 409 ITEM_HAS_PURCHASE
// before the Restrict FK fails. An item without a PO line still deletes.

const ACTOR = "item-trash-purchase@test.local";

let token = "";
const headers = () => ({ Authorization: `Bearer ${token}`, "Content-Type": "application/json" });
const permanent = (id: string) => app.request(`/api/app/item/rm/${id}/permanent`, { method: "DELETE", headers: headers() });

const trash = async (id: string) => {
    await prisma.item.update({ where: { id }, data: { deleted_at: new Date() } });
};

beforeAll(async () => {
    token = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["item:rm:read", "item:rm:delete"], is_system: false, email: ACTOR });
});
const cleanup = async () => {
    await cleanupItemQcPos();
    await prisma.loggingActivity.deleteMany({ where: { email: ACTOR } });
};
beforeEach(cleanup);
afterAll(cleanup);

describe("item permanent delete with PO lines (S4-1 T16)", () => {
    test("an item with a PO line stays: 409 ITEM_HAS_PURCHASE", async () => {
        const po = await seedItemOrderedPo([5]);
        const id = po.item_ids[0]!;
        await trash(id);

        const response = await permanent(id);

        expect(response.status).toBe(409);
        expect(await response.json()).toMatchObject({ code: "ITEM_HAS_PURCHASE" });
        expect(await prisma.item.count({ where: { id } })).toBe(1);
    });

    test("Clean Trash skips an item with a PO line, deletes a free item, and logs the reason", async () => {
        const po = await seedItemOrderedPo([5, 7]);
        const kept = po.item_ids[0]!;
        const free = po.item_ids[1]!;
        await prisma.purchaseOrderItem.delete({ where: { id: po.po_item_ids[1]! } });
        await trash(kept);
        await trash(free);

        const response = await app.request("/api/app/item/rm/trash", { method: "DELETE", headers: headers() });

        expect(response.status).toBe(200);
        expect(await response.json()).toMatchObject({ data: { count: 1, skipped: 1 } });
        expect(await prisma.item.count({ where: { id: kept } })).toBe(1);
        expect(await prisma.item.count({ where: { id: free } })).toBe(0);
        const log = await prisma.loggingActivity.findFirst({ where: { email: ACTOR, activity: "CLEAN" }, orderBy: { id: "desc" } });
        expect(log?.description ?? "").toContain("purchase 1");
    });

    test("an item without a PO line is deleted", async () => {
        const po = await seedItemOrderedPo([5, 7]);
        const id = po.item_ids[1]!;
        await prisma.purchaseOrderItem.delete({ where: { id: po.po_item_ids[1]! } });
        await trash(id);

        const response = await permanent(id);

        expect(response.status).toBe(200);
        expect(await prisma.item.count({ where: { id } })).toBe(0);
    });
});
