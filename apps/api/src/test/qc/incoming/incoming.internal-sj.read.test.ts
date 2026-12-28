import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import {
    QueryQCIncomingSchema,
    ResponseQCIncomingListRowSchema,
    ResponseQCIncomingSchema,
} from "@erp/shared/qc/incoming/incoming.schema";
import { ResponseQCIssueSchema } from "@erp/shared/qc/issue/issue.schema";
import { ResponsePurchaseTrackingShipmentListSchema, ResponsePurchaseTrackingShipmentSchema } from "@erp/shared/purchase/tracking/tracking.schema";
import * as trackingService from "../../../modules/application/purchase/tracking/tracking.service.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import { changeSupplierBatches } from "../../../modules/application/qc/incoming/incoming.supplier-batch.service.js";
import { internalBatchHead } from "../../../modules/application/qc/incoming/internal/incoming-internal-batch.shared.js";
import * as issueService from "../../../modules/application/qc/issue/issue.service.js";
import { statementsOf } from "../../fixtures/statements.js";
import { seedShipment } from "../../purchase/tracking/tracking.fixture.js";
import { countBody, countItem, MATCHES_SJ, NO_WEIGHT } from "./incoming.count-body.fixture.js";
import { createArrivalWithFile, jakartaDate, pdfFile, SYSTEM_ACTOR } from "./incoming.fixture.js";
import { qcQty, seedItemQcContext, type ItemQcContext } from "../qc-item.fixture.js";
import { receiveBody, type ReceiveRow } from "./incoming.internal-sj.fixture.js";
import { cleanupItemAndPlanIncoming } from "./incoming.item-cleanup.fixture.js";

// bun run --cwd apps/api test src/test/qc/incoming/incoming.internal-sj.read.test.ts
// The mark "Nomor internal" in every reader of the SJ number (final-decision BR67, AC95; api.md → Goods without an SJ number;
// plan T9 and N4): the Incoming list and detail, Goods Issue (the lot reference), and the shipment of PO Tracking. Each select adds
// the column, so no reader gets a new statement (D09). The one exception of N4: the Incoming detail reads the SJ payload of Riwayat
// in one statement, only after a replacement.
beforeEach(cleanupItemAndPlanIncoming);
afterEach(cleanupItemAndPlanIncoming);

const HEAD = internalBatchHead("LOCAL", jakartaDate());
const REAL = "SJ/XII/778";
const YESTERDAY = jakartaDate(-1);

type Received = { ctx: ItemQcContext; slug: string; shipment_slug: string; lots: Array<{ slug: string; version: number; received_qty: number }> };

/**
 * An arrival of PO Tracking without SJ data, received with "Tidak ada nomor SJ" and the internal number `HEAD + suffix`
 * (AC89). With `typed`, the arrival stores that SJ number instead, and the receive uses no mark, but a "Tidak ada batch" line with
 * the internal number equal to it (AC95: equal texts without the mark). Each PO item gets one lot of 60.
 */
const seedReceived = async (suffix: string, input: { items?: number; typed?: string } = {}): Promise<Received> => {
    const items = input.items ?? 1;
    const ctx = await seedItemQcContext({ ordered: Array.from({ length: items }, () => 100) });
    const { incoming, shipment } = input.typed === undefined
        ? await createArrivalWithFile(ctx, { delivery_note_data: false, files: { sj_files: [pdfFile("sj.pdf", "sj")], packing_list_files: [pdfFile("pl.pdf", "pl")] } })
        : await createArrivalWithFile(ctx, { delivery_note_number: input.typed });
    const rows: ReceiveRow[] = Array.from({ length: items }, (_value, index) => (
        input.typed === undefined ? { index, qty: 60, batch: `B-24${index + 11}` } : { index, qty: 60, absent: true as const }
    ));
    const internal = input.typed ?? `${HEAD}${suffix}`;
    const extra = input.typed === undefined ? { delivery_note_number_absent: true as const, internal_batch_number: internal } : { internal_batch_number: internal };
    const received = (await incomingService.receive(incoming.slug, receiveBody(ctx, incoming, rows, extra), SYSTEM_ACTOR)).incoming;
    const lots = received.items!.flatMap((item) => item.lots).map((lot) => ({ slug: lot.slug, version: lot.version, received_qty: lot.received_qty }));
    return { ctx, slug: incoming.slug, shipment_slug: shipment.slug, lots };
};

/** Counts each lot with the received quantity, so Goods Issue can take it from HOLD. */
const countAll = async (received: Received): Promise<void> => {
    for (const lot of received.lots) {
        const current = await incomingService.detail(received.slug, SYSTEM_ACTOR);
        const fresh = current.items!.flatMap((item) => item.lots).find((candidate) => candidate.slug === lot.slug)!;
        await incomingService.recordCounts(received.slug, countBody(current, [countItem(fresh, { ...MATCHES_SJ, ...NO_WEIGHT })]), SYSTEM_ACTOR);
    }
};

/** A Goods Issue of 1 from HOLD of each lot of the Incoming. */
const issueOf = async (received: Received) => {
    const current = await incomingService.detail(received.slug, SYSTEM_ACTOR);
    const lots = current.items!.flatMap((item) => item.lots);
    const { issue } = await issueService.create({
        type: "CONSUMPTION", purpose: "SAMPLING", occurred_on: jakartaDate(), recipient_name: "Lab QC", reason: "Sampel uji",
        idempotency_key: crypto.randomUUID(),
        items: lots.map((lot) => ({ lot_slug: lot.slug, expected_lot_version: lot.version, source_condition: "HOLD" as const, qty: 1 })),
    }, SYSTEM_ACTOR);
    return issue.slug;
};

const replace = (received: Received, expected: string) => changeSupplierBatches(received.slug, {
    idempotency_key: crypto.randomUUID(), sj: { expected_delivery_note_number: expected, delivery_note_number: REAL, delivery_note_date: YESTERDAY },
}, SYSTEM_ACTOR);

/** The SJ number and the mark that each reader shows for the Incoming, each answer parsed with its shared schema. */
const readersOf = async (received: Received, issueSlug: string) => {
    const detail = ResponseQCIncomingSchema.parse(await incomingService.detail(received.slug, SYSTEM_ACTOR));
    const page = await incomingService.list(QueryQCIncomingSchema.parse({ po_slug: received.ctx.po.po_slug }), SYSTEM_ACTOR);
    const row = ResponseQCIncomingListRowSchema.parse(page.items.find((candidate) => candidate.slug === received.slug));
    const issue = ResponseQCIssueSchema.parse(await issueService.detail(issueSlug, SYSTEM_ACTOR));
    const shipment = ResponsePurchaseTrackingShipmentSchema.parse(
        await trackingService.getShipment(received.ctx.po.po_slug, received.shipment_slug, SYSTEM_ACTOR),
    );
    const shipments = ResponsePurchaseTrackingShipmentListSchema.parse(
        await trackingService.listShipments(received.ctx.po.po_slug, { page: 1, take: 25 }, SYSTEM_ACTOR),
    );
    const listed = shipments.items.find((candidate) => candidate.slug === received.shipment_slug)!;
    const mark = (value: { delivery_note_number?: string | null | undefined; delivery_note_number_internal?: boolean | undefined }) => [value.delivery_note_number ?? null, value.delivery_note_number_internal];
    return {
        detail: mark(detail),
        list: mark(row),
        issue: (issue.items ?? []).map((item) => mark(item.lot)),
        shipment: mark(shipment),
        shipment_list: mark(listed),
        shipment_date: shipment.delivery_note_date ? new Date(shipment.delivery_note_date).toISOString().slice(0, 10) : null,
    };
};

describe("the mark Nomor internal in every reader (BR67, AC95)", () => {
    test("AC95: the list, the detail, Goods Issue, and PO Tracking show the internal number with the mark; after the replacement of AC96 the real number without it", async () => {
        const received = await seedReceived("005");
        await countAll(received);
        const issueSlug = await issueOf(received);
        const internal = `${HEAD}005`;
        const marked = [internal, true];

        expect(await readersOf(received, issueSlug)).toEqual({
            detail: marked, list: marked, issue: [marked], shipment: marked, shipment_list: marked, shipment_date: jakartaDate(),
        });

        await replace(received, internal);

        const real = [REAL, false];
        expect(await readersOf(received, issueSlug)).toEqual({
            detail: real, list: real, issue: [real], shipment: real, shipment_list: real, shipment_date: YESTERDAY,
        });
    });

    test("AC95: an Incoming with the stored SJ number SJ-01 shows no mark, also when its internal number is SJ-01", async () => {
        const received = await seedReceived("", { typed: "SJ-01" });
        await countAll(received);
        const issueSlug = await issueOf(received);
        const plain = ["SJ-01", false];

        expect(await readersOf(received, issueSlug)).toEqual({
            detail: plain, list: plain, issue: [plain], shipment: plain, shipment_list: plain, shipment_date: jakartaDate(),
        });
    });

    test("a shipment without a QC Incoming shows no SJ number and no mark", async () => {
        const ctx = await seedItemQcContext({ ordered: [100] });
        const po = { ...ctx.po, category: "LOCAL" as const, supplier_slug: "", supplier_name: "" };
        const shipment = await seedShipment(po, { items: [{ index: 0, qty: 60 }] });

        const read = ResponsePurchaseTrackingShipmentSchema.parse(await trackingService.getShipment(ctx.po.po_slug, shipment.slug, SYSTEM_ACTOR));

        expect([read.delivery_note_number, read.delivery_note_number_internal]).toEqual([null, false]);
    });
});

describe("query count (D09)", () => {
    test("N4 exception: the detail reads the SJ payload in one statement only after a replacement; a batch change adds none", async () => {
        const received = await seedReceived("010");
        const detail = () => incomingService.detail(received.slug, SYSTEM_ACTOR);
        const before = await statementsOf(detail);

        await changeSupplierBatches(received.slug, {
            idempotency_key: crypto.randomUUID(), lots: [{ lot_slug: received.lots[0]!.slug, expected_supplier_batch: "B-2411", supplier_batch: "B-2499" }],
        }, SYSTEM_ACTOR);
        const afterBatchChange = await statementsOf(detail);
        await replace(received, `${HEAD}010`);
        const afterReplacement = await statementsOf(detail);

        expect([afterBatchChange, afterReplacement]).toEqual([before, before + 1]);
    });

    test("Goods Issue: a detail of two lots takes as many statements as a detail of one lot", async () => {
        const one = await seedReceived("006");
        const two = await seedReceived("007", { items: 2 });
        await countAll(one);
        await countAll(two);
        const oneSlug = await issueOf(one);
        const twoSlug = await issueOf(two);

        expect((await issueService.detail(twoSlug, SYSTEM_ACTOR)).items!.map((item) => item.lot.delivery_note_number_internal)).toEqual([true, true]);
        expect(await statementsOf(() => issueService.detail(twoSlug, SYSTEM_ACTOR))).toBe(await statementsOf(() => issueService.detail(oneSlug, SYSTEM_ACTOR)));
    });

    test("PO Tracking: a list of three shipments takes as many statements as a list of one", async () => {
        const one = await seedReceived("008");
        const three = await seedReceived("009");
        const po = { ...three.ctx.po, category: "LOCAL" as const, supplier_slug: "", supplier_name: "" };
        await seedShipment(po, { items: [{ index: 0, qty: 10 }] });
        await seedShipment(po, { items: [{ index: 0, qty: 10 }] });
        const list = (received: Received) => trackingService.listShipments(received.ctx.po.po_slug, { page: 1, take: 25 }, SYSTEM_ACTOR);

        expect((await list(three)).items.map((shipment) => shipment.delivery_note_number_internal).sort()).toEqual([false, false, true]);
        expect(await statementsOf(() => list(three))).toBe(await statementsOf(() => list(one)));
    });
});
