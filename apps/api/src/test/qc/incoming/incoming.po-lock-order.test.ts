import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import type { SignOffUnit } from "../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { useApprovalRelease } from "../../fixtures/recommendation-release.js";
import { withSupplierShareHeld } from "../../forecast/recommendation/recommendation.po-lock-probe.js";
import { KEY, cleanupT27, codeOf, tokenWith } from "../../forecast/recommendation/recommendation.fixtures.js";
import { approvedUnitOnLine, postRevise, reviseBody } from "../../forecast/recommendation/recommendation.revise.fixtures.js";
import { SYSTEM_ACTOR } from "./incoming.fixture.js";
import { countedAs, countItem, NO_WEIGHT } from "./incoming.count-body.fixture.js";
import {
    arriveShipmentOf,
    cleanupCoverage,
    countLot,
    incomingOf,
    receivePhysical,
    seedCountPo,
    seedCoverageWarehouse,
    type IncomingView,
} from "./incoming.coverage.fixture.js";

// T32 (be-core): the supplier-first lock order of the QC `lockPurchaseOrder` through the production writers (N16, N18, SD6, P2-R9-F1, P2-R27-F1).
// A second connection holds the supplier row of the PO `FOR SHARE`. The writer (a receipt through `incoming.receive.service.ts`, or a QC count
// correction through `incoming.service.ts`) starts and waits for it. A third connection locks the PO row `FOR UPDATE NOWAIT` and succeeds, so the
// waiting writer holds no PO row. The revise of a unit with an allocation on that PO then runs, takes the PO row after the supplier row, and commits.
// The second connection releases, the writer commits, and no transaction answers 40P01. The unit of this file sits in 2071.
const YEAR = 2071;
const unit: SignOffUnit = { scope: "RM_GROUP", group: "FFO", month: 1, year: YEAR };

let submitToken: string;
const cleanup = async () => {
    await prisma.pOWorkOrderAllocation.deleteMany({ where: { created_by: "t32.fixture@wosg.test" } });
    await cleanupCoverage();
    await cleanupT27();
    await prisma.recommendationActionRequest.deleteMany({ where: { idempotency_scope: { startsWith: "recommendation:" } } });
};
beforeAll(async () => {
    await cleanup();
    submitToken = await tokenWith([KEY.submit]);
});
beforeEach(cleanup);
afterEach(cleanup);
afterAll(cleanup);

const supplierOf = async (poId: string): Promise<number> => (await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: poId }, select: { supplier_id: true } })).supplier_id;

/** A COUNT PO of two lines: line 0 (600) is the goods of the writer; line 1 (50) is cancelled, so the unit that links it has open quantity 0 (BR15). */
async function poWithSettledLine() {
    const po = await seedCountPo(600, 50);
    await prisma.purchaseOrderItem.update({ where: { id: po.po_item_ids[1]! }, data: { cancelled_qty: 50 } });
    const warehouse = await seedCoverageWarehouse();
    const { incomingSlug } = await arriveShipmentOf(po, 600, warehouse);
    return { po, incomingSlug };
}

const correctionWith = (counted: IncomingView, replacement: ReturnType<typeof countedAs>): incomingService.CorrectIncomingInput => {
    const lot = counted.items![0]!.lots[0]!;
    return {
        expected_version: counted.version,
        expected_po_version: counted.po.version,
        idempotency_key: crypto.randomUUID(),
        correction_kind: "COUNT" as const,
        source_event_slug: lot.counts.at(-1)!.slug,
        reason: "Salah hitung",
        count_items: [countItem(lot, { ...replacement, ...NO_WEIGHT })],
    };
};

describe("the QC lockPurchaseOrder takes the supplier row before the PO row", () => {
    useApprovalRelease();

    test("a receipt through incoming.receive.service waits on the supplier row and holds no PO row; the revise runs and commits meanwhile; the receipt then commits, no 40P01", async () => {
        const { po, incomingSlug } = await poWithSettledLine();
        const { approver } = await approvedUnitOnLine(unit, po.po_item_ids[1]!, 10);

        const run = await withSupplierShareHeld(
            { supplierId: await supplierOf(po.po_id), poId: po.po_id },
            () => receivePhysical(po, incomingSlug, 600),
            async () => {
                const res = await postRevise(reviseBody(unit, approver.id), submitToken);
                return { status: res.status, code: res.status === 200 ? undefined : await codeOf(res) };
            },
        );

        expect(run.probe).toEqual({ ok: true });
        expect(run.during).toEqual({ status: 200, code: undefined });
        expect(run.settled).toMatchObject({ ok: true });
        expect((await incomingOf(incomingSlug)).items![0]!.lots).toHaveLength(1);
    });

    test("a QC count correction through incoming.service waits on the supplier row and holds no PO row; the revise runs and commits meanwhile; the correction then commits, no 40P01", async () => {
        const { po, incomingSlug } = await poWithSettledLine();
        await receivePhysical(po, incomingSlug, 600);
        const counted = await countLot(incomingSlug, countedAs(580, "Kurang 20"));
        const { approver } = await approvedUnitOnLine(unit, po.po_item_ids[1]!, 10);

        const run = await withSupplierShareHeld(
            { supplierId: await supplierOf(po.po_id), poId: po.po_id },
            () => incomingService.correct(incomingSlug, correctionWith(counted, countedAs(590, "Salah hitung")), SYSTEM_ACTOR),
            async () => {
                const res = await postRevise(reviseBody(unit, approver.id), submitToken);
                return { status: res.status, code: res.status === 200 ? undefined : await codeOf(res) };
            },
        );

        expect(run.probe).toEqual({ ok: true });
        expect(run.during).toEqual({ status: 200, code: undefined });
        expect(run.settled).toMatchObject({ ok: true });
        const lot = (await incomingOf(incomingSlug)).items![0]!.lots[0]!;
        expect(lot.counts.map((count) => [count.actual_qty, count.reversed])).toEqual([[580, true], [590, false]]);
    });
});
