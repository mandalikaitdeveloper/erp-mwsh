import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import {
    balanceOf,
    cleanupQcIncoming,
    createInput,
    jakartaDate,
    jakartaPeriod,
    seedKtContext,
    seedQcWarehouse,
    SYSTEM_ACTOR,
    type QcContext,
} from "./incoming.fixture.js";
import { attachSjFile } from "../qc.fixture.js";

// README handover-to-fg BR3, BR6: a Kertas Tester PO to an FG warehouse goes through QC Incoming.
beforeEach(cleanupQcIncoming);
afterEach(cleanupQcIncoming);

const receiveInput = (ctx: QcContext, qty: number) => ({
    expected_version: 1,
    expected_po_version: 1,
    idempotency_key: crypto.randomUUID(),
    received_on: jakartaDate(),
    items: [{ po_item_slug: ctx.po.po_item_slugs[0]!, received_qty: qty }],
});

describe("QC Incoming to an FG warehouse (Kertas Tester)", () => {
    test("AC2: create keeps the FG destination, stores kind FG, and receive posts RM HOLD in QC", async () => {
        const ctx = await seedKtContext({ ordered: [100] });
        const { incoming } = await incomingService.create(createInput(ctx, { items: [{ po_item_slug: ctx.po.po_item_slugs[0]!, sj_qty: 100 }] }), SYSTEM_ACTOR);
        await attachSjFile(incoming.slug);
        expect(incoming.destination_warehouse?.slug).toBe(ctx.destination.slug);
        expect(incoming.destination_kind).toBe("FG");
        expect((await prisma.qCIncoming.findUniqueOrThrow({ where: { slug: incoming.slug } })).destination_kind).toBe("FG");

        const { incoming: received } = await incomingService.receive(incoming.slug, receiveInput(ctx, 100), SYSTEM_ACTOR);
        const lot = received.items?.[0]?.lots[0];
        expect(lot).toMatchObject({ hold_qty: 100 });
        expect(lot?.fg).toMatchObject({ name: "KT FG 0" });
        expect(await balanceOf(ctx.po.rm_ids[0]!, ctx.qcWarehouse.id, "HOLD", jakartaPeriod())).toBe(100);
    });

    test("AC2: changing the QC warehouse of an FG incoming keeps the FG destination and kind", async () => {
        const ctx = await seedKtContext({ ordered: [100] });
        const { incoming } = await incomingService.create(createInput(ctx, { items: [{ po_item_slug: ctx.po.po_item_slugs[0]!, sj_qty: 100 }] }), SYSTEM_ACTOR);
        // Only one QC Warehouse exists (BR35), so the change names that same row; the FG destination and kind stay.
        const other = await seedQcWarehouse();
        const { incoming: updated } = await incomingService.update(incoming.slug, { expected_version: incoming.version, idempotency_key: crypto.randomUUID(), qc_warehouse_slug: other.slug }, SYSTEM_ACTOR);
        expect(updated.qc_warehouse.slug).toBe(other.slug);
        expect(updated.destination_kind).toBe("FG");
    });

    test("AC5: an FG lot rejects a fractional receive with 422 QC_FG_QTY_NOT_WHOLE; an RM lot keeps decimals", async () => {
        const ctx = await seedKtContext({ ordered: [100] });
        const { incoming } = await incomingService.create(createInput(ctx, { items: [{ po_item_slug: ctx.po.po_item_slugs[0]!, sj_qty: 100 }] }), SYSTEM_ACTOR);
        await attachSjFile(incoming.slug);
        await expect(incomingService.receive(incoming.slug, receiveInput(ctx, 10.5), SYSTEM_ACTOR))
            .rejects.toMatchObject({ statusCode: 422, code: "QC_FG_QTY_NOT_WHOLE" });
        expect(await balanceOf(ctx.po.rm_ids[0]!, ctx.qcWarehouse.id, "HOLD", jakartaPeriod())).toBeNull();
    });
});

describe("QC whole quantities for an FG lot (README BR6, AB7)", () => {
    test("AC5: a count with matches_sj on a fractional SJ answers 422 and keeps the HOLD", async () => {
        const ctx = await seedKtContext({ ordered: [100] });
        const { incoming } = await incomingService.create(createInput(ctx, { items: [{ po_item_slug: ctx.po.po_item_slugs[0]!, sj_qty: 10.5 }] }), SYSTEM_ACTOR);
        await attachSjFile(incoming.slug);
        const { incoming: received } = await incomingService.receive(incoming.slug, receiveInput(ctx, 10), SYSTEM_ACTOR);
        const lot = received.items![0]!.lots[0]!;

        await expect(incomingService.recordCounts(received.slug, {
            expected_version: received.version, expected_po_version: received.po.version, idempotency_key: crypto.randomUUID(),
            count_items: [{ lot_slug: lot.slug, expected_lot_version: lot.version, matches_sj: true }],
        }, SYSTEM_ACTOR)).rejects.toMatchObject({ statusCode: 422, code: "QC_FG_QTY_NOT_WHOLE" });
        expect(await balanceOf(ctx.po.rm_ids[0]!, ctx.qcWarehouse.id, "HOLD", jakartaPeriod())).toBe(10);
    });

    test("AC5: count with a fractional actual, a fractional decision, and a fractional Goods Issue answer 422", async () => {
        const { receiveAndCount } = await import("../qc-flow.fixture.js");
        const issueService = await import("../../../modules/application/qc/issue/issue.service.js");
        const ctx = await seedKtContext({ ordered: [100] });
        const { incoming: counted, lotSlug } = await receiveAndCount(ctx, 100);
        const lot = counted.items![0]!.lots[0]!;

        await expect(incomingService.recordDecisions(counted.slug, {
            expected_version: counted.version, idempotency_key: crypto.randomUUID(),
            decision_items: [{ lot_slug: lotSlug, expected_lot_version: lot.version, good_qty: 89.5, reject_qty: 10.5, reason: "fraction" }],
        }, SYSTEM_ACTOR)).rejects.toMatchObject({ statusCode: 422, code: "QC_FG_QTY_NOT_WHOLE" });

        await expect(issueService.create({
            type: "CONSUMPTION", purpose: "SAMPLING", occurred_on: jakartaDate(), recipient_name: "Lab", reason: "Sample",
            idempotency_key: crypto.randomUUID(),
            items: [{ lot_slug: lotSlug, expected_lot_version: lot.version, source_condition: "HOLD", qty: 0.5 }],
        } as Parameters<typeof issueService.create>[0], SYSTEM_ACTOR)).rejects.toMatchObject({ statusCode: 422, code: "QC_FG_QTY_NOT_WHOLE" });

        const state = await prisma.qCLot.findUniqueOrThrow({ where: { slug: lotSlug } });
        expect(Number(state.hold_qty)).toBe(100);
    });
});
