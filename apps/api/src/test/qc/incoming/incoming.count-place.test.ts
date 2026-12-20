import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import * as penyerahanService from "../../../modules/application/qc/penyerahan/penyerahan.service.js";
import { loadSupplierCoverage } from "../../../modules/application/purchase/internal/purchase.coverage.shared.js";
import { handOver, pairFg, seedHeldLot, seedWaitingLot } from "../penyerahan/penyerahan.fixture.js";
import { attachReceiveDocuments } from "../qc.fixture.js";
import { countBody, countedAs, countItem, MATCHES_SJ, type CountRow } from "./incoming.count-body.fixture.js";
import { fgBalance, receiveInDirectFlow, seedDirectScenario, seedWarehouse } from "./incoming.direct.fixture.js";
import { balanceOf, cleanupQcIncoming, createInput, jakartaDate, jakartaPeriod, seedQcContext, SYSTEM_ACTOR } from "./incoming.fixture.js";

// lot-release BR1, BR2, BR20: the count, its correction, and the receive correction post at the place of the lot.
beforeEach(cleanupQcIncoming);
afterEach(cleanupQcIncoming);

const detailOf = (slug: string) => incomingService.detail(slug, SYSTEM_ACTOR);
type Incoming = Awaited<ReturnType<typeof detailOf>>;
const lotOf = (incoming: Incoming) => incoming.items!.flatMap((item) => item.lots)[0]!;

/** A received lot without a count, whose stock is HOLD in Gudang QC. Its incoming is a new one (DIRECT). */
const receivedInGudangQc = async (qty: number, kind: "RM" | "FG" = "RM") => {
    const ctx = await seedQcContext({ ordered: [qty] });
    const destination = await seedWarehouse(`Gudang ${kind}`, [kind === "FG" ? "FINISH_GOODS" : "RAW_MATERIAL"]);
    const rmId = ctx.po.rm_ids[0]!;
    const { incoming } = await incomingService.create(createInput(ctx, { items: [{ po_item_slug: ctx.po.po_item_slugs[0]!, sj_qty: qty }] }), SYSTEM_ACTOR);
    await attachReceiveDocuments(incoming.slug);
    await incomingService.receive(incoming.slug, {
        expected_version: 1, expected_po_version: 1, idempotency_key: crypto.randomUUID(), received_on: jakartaDate(),
        items: [{ po_item_slug: ctx.po.po_item_slugs[0]!, received_qty: qty }],
    }, SYSTEM_ACTOR);
    await prisma.qCIncoming.update({ where: { slug: incoming.slug }, data: { coverage_rule: "DIRECT" } });
    await prisma.qCIncomingItem.updateMany({ where: { incoming: { slug: incoming.slug } }, data: { destination_warehouse_id: destination.id, destination_kind: kind } });
    await prisma.qCLot.updateMany({ where: { incoming: { slug: incoming.slug } }, data: { destination_warehouse_id: destination.id } });
    const fgId = kind === "FG" ? (await pairFg(rmId)).id : null;
    const state = async () => {
        const [coverage] = await loadSupplierCoverage(prisma, [ctx.po.po_id]);
        return {
            hold: await balanceOf(rmId, ctx.qcWarehouse.id, "HOLD", jakartaPeriod()) ?? 0,
            destination: (await balanceOf(rmId, destination.id, "GOOD", jakartaPeriod()) ?? 0) + (fgId ? await fgBalance(fgId, destination.id) : 0),
            open: Number(coverage!.open_qty),
        };
    };
    return { slug: incoming.slug, state };
};

const count = async (slug: string, row: CountRow) => {
    const incoming = await detailOf(slug);
    return incomingService.recordCounts(slug, countBody(incoming, [countItem(lotOf(incoming), row)]), SYSTEM_ACTOR);
};
const correct = async (slug: string, kind: "COUNT" | "RECEIVE" | "DECISION", replacement?: CountRow) => {
    const incoming = await detailOf(slug);
    const lot = lotOf(incoming);
    return incomingService.correct(slug, {
        expected_version: incoming.version, expected_po_version: incoming.po.version, idempotency_key: crypto.randomUUID(), correction_kind: kind, reason: "Salah catat",
        source_event_slug: kind === "COUNT" ? lot.counts.at(-1)!.slug : kind === "RECEIVE" ? lot.slug : lot.decisions.at(-1)!.slug,
        ...(replacement && { count_items: [countItem(lot, replacement)] }),
    }, SYSTEM_ACTOR);
};

describe("a lot in Gudang QC", () => {
    test("AC2: a count of 990 leaves HOLD 990 in Gudang QC and Open 10; the RM warehouse holds 0", async () => {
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

    test("a lot for an FG warehouse counts its RM in Gudang QC, and only whole numbers", async () => {
        const lot = await receivedInGudangQc(100, "FG");
        await expect(count(lot.slug, countedAs(99.5))).rejects.toMatchObject({ code: "QC_FG_QTY_NOT_WHOLE" });
        await count(lot.slug, countedAs(99));
        expect(await lot.state()).toEqual({ hold: 99, destination: 0, open: 1 });
    });
});

describe("what keeps the count and the receipt of a lot", () => {
    test("a lot on a quality HOLD refuses a RECEIVE correction; its count can be corrected (final-decision BR28)", async () => {
        const lot = await seedHeldLot();
        await expect(correct(lot.incoming.slug, "RECEIVE")).rejects.toMatchObject({ code: "QC_DOWNSTREAM_EXISTS" });
        expect(await balanceOf(lot.rmId, lot.ctx.qcWarehouse.id, "HOLD", jakartaPeriod())).toBe(100);
        await correct(lot.incoming.slug, "COUNT", countedAs(98));
        expect(await balanceOf(lot.rmId, lot.ctx.qcWarehouse.id, "HOLD", jakartaPeriod())).toBe(98);
    });

    test("AC21: a Penyerahan refuses the correction with its number; after the reversals the count can be corrected", async () => {
        const lot = await seedWaitingLot({ good: 100 });
        const document = await handOver([{ lot, qty: 40 }]);
        for (const kind of ["COUNT", "RECEIVE"] as const) {
            await expect(correct(lot.incoming.slug, kind)).rejects.toMatchObject({
                code: "QC_DOWNSTREAM_EXISTS", message: `Lot sudah diserahkan dengan ${document.handover_number}. Batalkan penyerahan itu dulu.`,
            });
        }
        await penyerahanService.reverse(document.slug, { expected_version: document.version, idempotency_key: crypto.randomUUID(), reason: "Salah gudang" }, SYSTEM_ACTOR);
        await expect(correct(lot.incoming.slug, "COUNT")).rejects.toMatchObject({ code: "QC_DOWNSTREAM_EXISTS" });
        await correct(lot.incoming.slug, "DECISION");
        await correct(lot.incoming.slug, "COUNT", countedAs(98));
        expect(await balanceOf(lot.rmId, lot.ctx.qcWarehouse.id, "HOLD", jakartaPeriod())).toBe(98);
    });
});

test("S2 AB8: a direct lot with a stored place still counts and corrects at its destination", async () => {
    const s = await seedDirectScenario();
    await receiveInDirectFlow(s, [{ index: 0, qty: 60 }]);
    const stock = async () => [await balanceOf(s.po.rm_ids[0]!, s.gudangRmA.id, "GOOD", jakartaPeriod()), await balanceOf(s.po.rm_ids[0]!, s.qcWarehouse.id, "HOLD", jakartaPeriod())];
    await count(s.incoming.slug, countedAs(58));
    expect(await stock()).toEqual([58, null]);
    await correct(s.incoming.slug, "COUNT", MATCHES_SJ);
    expect(await stock()).toEqual([60, null]);
    await correct(s.incoming.slug, "COUNT");
    await correct(s.incoming.slug, "RECEIVE");
    expect(await stock()).toEqual([0, null]);
});
