import { afterAll, afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../../config/prisma.js";
import { isNumberTakenError } from "../../../../modules/application/purchase/internal/purchase-order.shared.js";
import { cleanupUnitFixtures } from "../../../forecast/sign-off/sign-off.fixtures.js";
import { cleanupItemQcPos, seedItemOrderedPo, type ItemQcPo } from "../po-item-qc.fixture.js";

// T34 (be-revision, BR26; data.md → Series guard): `purchase_order_numbers_series_guard()` of the migration
// `20261231070100_po_transaction_control_core` exempts the POs of one split family, refuses another PO that holds the same series
// value, and takes the advisory lock `7302003`. The test writes through `purchase_orders.po_number`, which fires the registry trigger.
// bun test --serial src/test/purchase/po/revision/split-ab.series-guard.test.ts

const BASE = "POL20270110001";
const ACTOR = "sabguard@test.local";

async function cleanup(): Promise<void> {
    // PO B restricts PO A through `split_from_po_id`; none of these POs uses it, so the shared fixture cleanup is enough.
    await cleanupItemQcPos();
    await cleanupUnitFixtures();
    await prisma.purchaseOrderNumberSequence.deleteMany({ where: { prefix: { in: ["POL", "POI"] }, period_key: { startsWith: "202" } } });
}
beforeEach(cleanup);
afterEach(cleanup);
afterAll(cleanup);

const seedPo = (): Promise<ItemQcPo> => seedItemOrderedPo([10]);
const rename = (poId: string, data: { po_number: string; split_base_number?: string; split_suffix?: string }) =>
    prisma.purchaseOrder.update({ where: { id: poId }, data: { ...data, updated_by: ACTOR } });
const refusalOf = async (run: Promise<unknown>): Promise<unknown> => {
    try {
        await run;
    } catch (error) {
        return error;
    }
    throw new Error("The write did not refuse");
};

describe("the series guard exempts a split family and refuses another PO", () => {
    test("PO A is renamed to <base>-A and PO B takes <base>-B in the same family: both pass", async () => {
        const a = await seedPo();
        const b = await seedPo();
        await rename(a.po_id, { po_number: BASE });
        await rename(a.po_id, { po_number: `${BASE}-A`, split_base_number: BASE, split_suffix: "A" });

        await rename(b.po_id, { po_number: `${BASE}-B`, split_base_number: BASE, split_suffix: "B" });

        const rows = await prisma.purchaseOrderNumber.findMany({ where: { series_key: { not: null }, po_number: { startsWith: BASE } }, orderBy: { po_number: "asc" }, select: { po_number: true, po_id: true, current_po_id: true, series_value: true } });
        expect(rows.map((row) => [row.po_number, row.po_id === a.po_id ? "A" : "B", row.current_po_id !== null, row.series_value])).toEqual([
            [BASE, "A", false, 1], [`${BASE}-A`, "A", true, 1], [`${BASE}-B`, "B", true, 1],
        ]);
    });

    test("another PO that is not in the family and asks for the same series value is refused with 23505", async () => {
        const a = await seedPo();
        const other = await seedPo();
        await rename(a.po_id, { po_number: `${BASE}-A`, split_base_number: BASE, split_suffix: "A" });

        const failure = await refusalOf(rename(other.po_id, { po_number: `${BASE}-C` }));

        expect(isNumberTakenError(failure)).toBe(true);
        expect((await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: other.po_id }, select: { po_number: true } })).po_number).not.toBe(`${BASE}-C`);
    });

    test("a PO with another split base is not in the family and is refused too", async () => {
        const a = await seedPo();
        const other = await seedPo();
        await rename(a.po_id, { po_number: `${BASE}-A`, split_base_number: BASE, split_suffix: "A" });

        const failure = await refusalOf(rename(other.po_id, { po_number: `${BASE}-B`, split_base_number: "POL20270110002", split_suffix: "B" }));

        expect(isNumberTakenError(failure)).toBe(true);
    });

    test("an insert of a series value takes the advisory lock 7302003 (a transaction of the same session sees it in pg_locks)", async () => {
        const a = await seedPo();
        const lockSeen = await prisma.$transaction(async (tx) => {
            await tx.purchaseOrder.update({ where: { id: a.po_id }, data: { po_number: BASE, updated_by: ACTOR } });
            const rows = await tx.$queryRaw<Array<{ held: number }>>`
                SELECT COUNT(*)::int AS held FROM pg_locks WHERE locktype = 'advisory' AND classid = 7302003 AND pid = pg_backend_pid() AND granted`;
            return rows[0]?.held ?? 0;
        });

        expect(lockSeen).toBeGreaterThan(0);
    });
});
