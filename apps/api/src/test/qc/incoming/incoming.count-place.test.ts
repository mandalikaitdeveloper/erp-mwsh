import { afterAll, afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import * as penyerahanService from "../../../modules/application/qc/penyerahan/penyerahan.service.js";
import { loadSupplierCoverage } from "../../../lib/purchase-coverage/coverage.js";
import { itemBalance } from "../../fixtures/transfer.js";
import { cleanupItemQcPos } from "../../purchase/po/po-item-qc.fixture.js";
import { cleanupPenyerahan, handOver, seedHeldLot, seedWaitingLot } from "../penyerahan/penyerahan.fixture.js";
import { countBody, countedAs, countItem, MATCHES_SJ, NO_WEIGHT, type CountRow } from "./incoming.count-body.fixture.js";
import { SYSTEM_ACTOR } from "./incoming.fixture.js";
import { cleanupItemFlow, placeLotAtDestination, seedReceivedFlow, stockOf, type ItemFlow } from "./incoming.item-flow.fixture.js";

// lot-release BR1, BR2, BR20 on items (T6f): the count, its correction, and the receive correction post at the place of the lot.
// The FG pair of main is gone (BR13): the case "a lot for an FG warehouse counts its RM in Gudang QC, and only whole numbers" has no pair to test.
// Its whole-number rule on an FG item line is the case AC5 of `incoming.count.test.ts` (count 10.5 answers 422 QC_ITEM_UNIT_QTY_INVALID).
const cleanup = async () => {
    // The count corrections of these cases own coverage rows, which `cleanupItemFlow` removes before `cleanupPenyerahan` removes the corrections.
    await cleanupItemFlow();
    await cleanupPenyerahan();
    await cleanupItemQcPos();
};
beforeEach(cleanup);
afterEach(cleanup);
afterAll(cleanup);

const detailOf = (slug: string) => incomingService.detail(slug, SYSTEM_ACTOR);
type Incoming = Awaited<ReturnType<typeof detailOf>>;
const lotOf = (incoming: Incoming) => incoming.items!.flatMap((item) => item.lots)[0]!;
const holdAt = async (itemId: string, warehouseId: string) => (await itemBalance(itemId, warehouseId, "HOLD")).qty;

/** A received lot without a count, whose stock is HOLD in Gudang QC. Its incoming is a new one (DIRECT). */
const receivedInGudangQc = async (qty: number) => {
    const flow = await seedReceivedFlow({ batches: [qty], coverage_rule: "DIRECT" });
    const state = async () => {
        const [coverage] = await loadSupplierCoverage(prisma, [flow.po.po_id]);
        return {
            hold: await stockOf(flow, flow.po.qc_warehouse_id, "HOLD"),
            destination: await stockOf(flow, flow.po.warehouse_id, "GOOD"),
            open: Number(coverage!.open_qty),
        };
    };
    return { slug: flow.incoming_slug, state, flow };
};

const count = async (slug: string, row: CountRow) => {
    const incoming = await detailOf(slug);
    return incomingService.recordCounts(slug, countBody(incoming, [countItem(lotOf(incoming), { ...row, ...NO_WEIGHT })]), SYSTEM_ACTOR);
};
const correct = async (slug: string, kind: "COUNT" | "RECEIVE" | "DECISION", replacement?: CountRow) => {
    const incoming = await detailOf(slug);
    const lot = lotOf(incoming);
    return incomingService.correct(slug, {
        expected_version: incoming.version, expected_po_version: incoming.po.version, idempotency_key: crypto.randomUUID(), correction_kind: kind, reason: "Salah catat",
        source_event_slug: kind === "COUNT" ? lot.counts.at(-1)!.slug : kind === "RECEIVE" ? lot.slug : lot.decisions.at(-1)!.slug,
        ...(replacement && { count_items: [countItem(lot, { ...replacement, ...NO_WEIGHT })] }),
    }, SYSTEM_ACTOR);
};

describe("a lot in Gudang QC", () => {
    test("AC2: a count of 990 leaves HOLD 990 in Gudang QC and Open 10; the destination warehouse holds 0", async () => {
        const lot = await receivedInGudangQc(1000);
        expect(await lot.state()).toEqual({ hold: 1000, destination: 0, open: 0 });
        await count(lot.slug, countedAs(990));
        expect(await lot.state()).toEqual({ hold: 990, destination: 0, open: 10 });
    });

    test("a count correction moves the same HOLD back, also with a new count", async () => {
        const lot = await receivedInGudangQc(1000);
        await count(lot.slug, countedAs(990));
        await correct(lot.slug, "COUNT", countedAs(995));
        expect(await lot.state()).toEqual({ hold: 995, destination: 0, open: 5 });
        await correct(lot.slug, "COUNT");
        expect(await lot.state()).toEqual({ hold: 1000, destination: 0, open: 0 });
    });

    test("a receive correction takes the HOLD out of Gudang QC", async () => {
        const lot = await receivedInGudangQc(1000);
        await correct(lot.slug, "RECEIVE");
        expect(await lot.state()).toEqual({ hold: 0, destination: 0, open: 1000 });
    });
});

describe("what keeps the count and the receipt of a lot", () => {
    test("a lot on a quality HOLD refuses a RECEIVE correction; its count can be corrected (final-decision BR28)", async () => {
        const lot = await seedHeldLot();
        await expect(correct(lot.incoming_slug, "RECEIVE")).rejects.toMatchObject({ code: "QC_DOWNSTREAM_EXISTS" });
        expect(await holdAt(lot.item_id, lot.qc_warehouse_id)).toBe(100);
        await correct(lot.incoming_slug, "COUNT", countedAs(98));
        expect(await holdAt(lot.item_id, lot.qc_warehouse_id)).toBe(98);
    });

    test("AC21: a Penyerahan refuses the correction with its number; after the reversals the count can be corrected", async () => {
        const lot = await seedWaitingLot({ good: 100 });
        const document = await handOver([{ lot, qty: 40 }]);
        for (const kind of ["COUNT", "RECEIVE"] as const) {
            await expect(correct(lot.incoming_slug, kind)).rejects.toMatchObject({
                code: "QC_DOWNSTREAM_EXISTS", message: `Lot sudah diserahkan dengan ${document.handover_number}. Batalkan penyerahan itu dulu.`,
            });
        }
        await penyerahanService.reverse(document.slug, { expected_version: document.version, idempotency_key: crypto.randomUUID(), reason: "Salah gudang" }, SYSTEM_ACTOR);
        await expect(correct(lot.incoming_slug, "COUNT")).rejects.toMatchObject({ code: "QC_DOWNSTREAM_EXISTS" });
        await correct(lot.incoming_slug, "DECISION");
        await correct(lot.incoming_slug, "COUNT", countedAs(98));
        expect(await holdAt(lot.item_id, lot.qc_warehouse_id)).toBe(98);
    });
});

test("S2 AB8: a direct lot with a stored place still counts and corrects at its destination", async () => {
    const flow: ItemFlow = await seedReceivedFlow({ batches: [60], coverage_rule: "DIRECT" });
    await placeLotAtDestination(flow);
    const stock = async () => [await stockOf(flow, flow.po.warehouse_id, "GOOD"), await stockOf(flow, flow.po.qc_warehouse_id, "HOLD")];
    await count(flow.incoming_slug, countedAs(58));
    expect(await stock()).toEqual([58, 0]);
    await correct(flow.incoming_slug, "COUNT", MATCHES_SJ);
    expect(await stock()).toEqual([60, 0]);
    await correct(flow.incoming_slug, "COUNT");
    await correct(flow.incoming_slug, "RECEIVE");
    expect(await stock()).toEqual([0, 0]);
});
