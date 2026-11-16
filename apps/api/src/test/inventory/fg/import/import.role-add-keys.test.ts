import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import prisma from "../../../../config/prisma.js";
import { bulkUpsertFG, type BulkFGRow } from "../../../../modules/application/inventory/fg/import/bulk/bulk.upsert.js";
import { decideImportRow, IMPORT_ROW_MESSAGE, type ImportTarget } from "../../../../modules/application/inventory/shared/item-import.shared.js";
import { deleteItemLeftovers, deleteItems, itemActor, seedItem } from "../fg-item.fixture.js";

/*
 * api.md "Permission matrix", import rows (IM6): a row that adds a role needs that role's write key; the
 * key of the other role is needed only when the same row edits a shared field (name, category, unit, is_others).
 */

const PREFIX = "FGRK-";
const ACTOR = "fgrk@test.local";
const FG_ONLY_KEYS = [PERMISSIONS.inventory.fgWrite] as const;

let sizeId = 0;
const rowOf = (sku: string, name: string): BulkFGRow => ({
    slug: null, sku, name, gender: "UNISEX", category_id: null, size_id: sizeId, unit_id: null,
    safety_percentage: 0, distribution_percentage: 0, is_others: undefined, z_value: null, lead_time: null, updated_by: ACTOR,
});

const cleanup = async () => {
    await deleteItems({ sku: { startsWith: PREFIX } });
    await deleteItemLeftovers(PREFIX);
};
beforeEach(async () => {
    await cleanup();
    sizeId = (await prisma.finishGoodSize.upsert({ where: { size: 7411 }, update: {}, create: { size: 7411 } })).id;
});
afterAll(async () => {
    await cleanup();
    await prisma.finishGoodSize.deleteMany({ where: { size: 7411 } });
});

describe("FG import row that adds the FG role to an RM-only item", () => {
    test("with the FG key only, a row that edits no shared field adds the role", async () => {
        const item = await seedItem({ sku: `${PREFIX}A`, slug: "fgrk-a", name: "FGRK Same", roles: ["RM"] });

        const result = await prisma.$transaction((tx) => bulkUpsertFG(tx, [rowOf(item.sku, "FGRK Same")], "update", itemActor(ACTOR, FG_ONLY_KEYS)));

        expect(result.skipped).toEqual([]);
        expect(result.saved).toHaveLength(1);
        expect(await prisma.finishGoodDetail.count({ where: { item_id: item.id, removed_at: null } })).toBe(1);
    });

    test("with the FG key only, a row that edits the name is refused for the missing RM key", async () => {
        const item = await seedItem({ sku: `${PREFIX}B`, slug: "fgrk-b", name: "FGRK Old", roles: ["RM"] });

        const result = await prisma.$transaction((tx) => bulkUpsertFG(tx, [rowOf(item.sku, "FGRK New")], "update", itemActor(ACTOR, FG_ONLY_KEYS)));

        expect(result.saved).toHaveLength(0);
        expect(result.skipped).toEqual([{ sku: item.sku, reason: IMPORT_ROW_MESSAGE.writeKeys }]);
        expect(await prisma.finishGoodDetail.count({ where: { item_id: item.id } })).toBe(0);
    });
});

describe("RM import row that adds the RM role to an FG-only item (mirror)", () => {
    const target: ImportTarget = {
        id: "x", sku: "S", slug: "s", name: "Same", category_id: null, unit_id: null, is_others: false,
        deleted: false, fg_row: true, rm_row: false, fg_role: true, rm_role: false,
    };
    const rmOnly = itemActor(ACTOR, [PERMISSIONS.inventory.rmWrite]);

    test("with the RM key only, no shared edit adds the role", () => {
        const decision = decideImportRow("RM", target, "update", rmOnly, { name: "Same", category_id: null, unit_id: null, is_others: undefined });
        expect(decision.kind).toBe("update");
    });

    test("with the RM key only, a changed unit is refused", () => {
        const decision = decideImportRow("RM", target, "update", rmOnly, { name: "Same", category_id: null, unit_id: 3, is_others: undefined });
        expect(decision).toEqual({ kind: "error", reason: IMPORT_ROW_MESSAGE.writeKeys });
    });
});
