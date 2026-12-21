import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import * as issueService from "../../../modules/application/qc/issue/issue.service.js";
import { postGoodsIssueBatch } from "../../../modules/application/qc/internal/goods-issue.shared.js";
import { lockItemLotsWithIncomings, nextQcNumbers, serverBusinessDate } from "../../../modules/application/qc/internal/qc.shared.js";
import { ensureQcWarehouse } from "../../fixtures/qc-warehouse.js";
import { cleanupIssueLots, issueInput, jakartaToday, ledgerOf, lotState, SYSTEM_ACTOR, seedCountedLot } from "./issue.item.fixture.js";

// The Goods Issue on ITEM lots (back-merge T7): the item fields of the lot reference (BR29, BR15), one posting group per document (BR2),
// and no FG pair (BR13). The S4-2c exits are not here: they are removed (BR5, AC11).
const cleanup = async () => {
    await cleanupIssueLots();
    await ensureQcWarehouse();
};
beforeEach(cleanup);
afterEach(cleanup);

describe("the lot reference carries the item fields and no RM or FG identity (BR29, BR13)", () => {
    test("a lot of 1 ROLL (factor 500) shows item_unit_qty 500 and no rm, fg, or uom", async () => {
        const lot = await seedCountedLot({ qty: 1, ratio: 500 });
        const created = (await issueService.create(await issueInput(lot, { type: "CONSUMPTION", qty: 1 }), SYSTEM_ACTOR)).issue;
        const detail = await issueService.detail(created.slug, SYSTEM_ACTOR);

        const reference = detail.items![0]!.lot as unknown as Record<string, unknown>;
        expect(reference).toMatchObject({ item: { id: lot.item_id, type: "RM" }, item_unit_ratio: { n: "500", d: "1" }, item_unit_qty: 500 });
        for (const gone of ["rm", "fg", "uom", "paired_fg"]) expect(gone in reference).toBe(false);
        // The issue line carries issued_qty in the item unit (1 line unit × 500/1).
        expect(detail.items![0]!.item_unit_qty).toBe(500);
        expect(await ledgerOf(lot, lot.qc_warehouse_id, "HOLD")).toBe(0);
    });
});

describe("BR15: the quantity of an issue line is an item-unit quantity", () => {
    test("a line unit quantity of more than 2 item-unit decimals is refused with 422 at items.0.qty and nothing posts", async () => {
        const lot = await seedCountedLot({ qty: 10 });
        await prisma.purchaseOrderItem.update({ where: { id: lot.flow.po.po_item_ids[0]! }, data: { item_unit_ratio_n: 1, item_unit_ratio_d: 3 } });
        const before = { lot: await lotState(lot.lot_slug), movements: await prisma.itemStockMovement.count({ where: { item_id: lot.item_id } }) };

        const error = await issueService.create(await issueInput(lot, { type: "CONSUMPTION", qty: 1 }), SYSTEM_ACTOR).then(() => null, (reason: unknown) => reason);

        expect(error).toMatchObject({ statusCode: 422, code: "QC_ITEM_UNIT_QTY_INVALID" });
        expect((error as { details?: Array<{ path: unknown }> }).details?.map((issue) => issue.path)).toEqual([["items", 0, "qty"]]);
        expect(await prisma.qCIssue.count({ where: { items: { some: { lot_id: lot.lot_id } } } })).toBe(0);
        expect({ lot: await lotState(lot.lot_slug), movements: await prisma.itemStockMovement.count({ where: { item_id: lot.item_id } }) }).toEqual(before);
    });
});

describe("BR2: one posting group per document", () => {
    test("two documents of one call post two groups, and each group holds its own movement and audit event", async () => {
        const lot = await seedCountedLot({ qty: 20, good: 20 });
        const version = (await lotState(lot.lot_slug)).version;
        const document = (number: string) => ({
            issue_number: number, type: "CONSUMPTION" as const, purpose: "SAMPLING" as const, purpose_detail: null, occurred_on: new Date(`${jakartaToday()}T00:00:00.000Z`),
            recipient_name: "Lab QC", custodian_location: null, due_date: null, reason: "Sampel uji", notes: null,
        });
        const issues = await prisma.$transaction(async (tx) => {
            const [locked] = await lockItemLotsWithIncomings(tx, [lot.lot_id]);
            const numbers = await nextQcNumbers(tx, "QCG", 2);
            const line = (qty: number) => ({ lot: locked!, expected_version: version, source_condition: "GOOD" as const, qty: new Prisma.Decimal(qty) });
            return postGoodsIssueBatch(tx, [
                { document: document(numbers[0]!), lines: [line(3)] },
                { document: document(numbers[1]!), lines: [line(4)] },
            ], { period: serverBusinessDate().period, actor: SYSTEM_ACTOR });
        });

        expect(issues).toHaveLength(2);
        const events = await prisma.qCAuditEvent.findMany({ where: { issue_id: { in: issues.map(({ id }) => id) }, event_type: "ISSUE_POSTED" }, select: { issue_id: true, posting_group_id: true } });
        expect(new Set(events.map((event) => event.posting_group_id)).size).toBe(2);
        const groups = await prisma.itemStockMovement.findMany({
            where: { posting_group_id: { in: events.map((event) => event.posting_group_id!) } }, select: { posting_group_id: true, qty: true, stock_condition: true },
        });
        expect(groups.map((movement) => [movement.stock_condition, Number(movement.qty)]).sort()).toEqual([["GOOD", 3], ["GOOD", 4]]);
        expect(await ledgerOf(lot, lot.qc_warehouse_id, "GOOD")).toBe(13);
    });
});
