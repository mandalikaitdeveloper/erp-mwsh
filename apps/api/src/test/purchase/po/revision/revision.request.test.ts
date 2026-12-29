import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import app from "../../../../app.js";
import prisma from "../../../../config/prisma.js";
import { encryptAccess } from "../../../../lib/paseto.js";
import { getAllPermissions } from "../../../../lib/permissions.js";
import { amendPurchaseOrder } from "../../../../modules/application/purchase/po/amend/amend.service.js";
import { TEST_SUPERADMIN_ID } from "../../../setup.js";
import { cleanupUnitFixtures } from "../../../forecast/sign-off/sign-off.fixtures.js";
import { poItemFixture } from "../po-item.fixture.js";
import { cleanupItemQcPos, seedItemOrderedPo, type ItemQcPo } from "../po-item-qc.fixture.js";
import type { RequestUser } from "../../../../types/index.js";

// T31 (be-revision, BR19, BR20, BR21, BR27; AC27, AC28 request, AC29, AC40 immediate part; AB2): the amend is a request.
// A change of the approval group stores a PENDING `AMEND` revision and changes nothing else. A change of only the ETA or of
// same-payable terms applies at once as the next revision, with the snapshots and the `AMENDED` row.
// bun test --serial src/test/purchase/po/revision/revision.request.test.ts

const ACTOR = "revision-request@test.local";
const REASON = "Supplier mundur";
const PREFIX = "PIQC-";
const fixture = poItemFixture(PREFIX);
const SYSTEM: RequestUser = { id: "revision-request-system", role: "staff", perms: [], email: ACTOR, is_system: true };
const today = new Date();
const thisMonth = (day: number): Date => new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), day));
const FREIGHT_SLUG = "rvq-freight";
let superToken = "";

const mine = { po: { supplier: { code: { startsWith: "PIQC-S-" } } } };
async function cleanup(): Promise<void> {
    await prisma.purchaseOrderDecisionRequest.deleteMany({ where: mine });
    await prisma.purchaseTrackingPoEta.deleteMany({ where: mine });
    await prisma.purchaseOrderChange.deleteMany({ where: mine });
    await prisma.purchaseOrderRevision.deleteMany({ where: mine });
    await prisma.pOWorkOrderAllocation.deleteMany({ where: { po_item: mine } });
    await prisma.purchaseOrderCharge.deleteMany({ where: mine });
    await prisma.purchaseOrderPaymentTerm.deleteMany({ where: mine });
    await cleanupItemQcPos();
    await prisma.purchaseChargeCategory.deleteMany({ where: { slug: FREIGHT_SLUG } });
    await cleanupUnitFixtures();
    await prisma.purchaseOrderNumberSequence.deleteMany({ where: { prefix: { in: ["POL", "POI"] }, period_key: { startsWith: "202" } } });
    await prisma.loggingActivity.deleteMany({ where: { email: ACTOR } });
}
beforeAll(async () => {
    superToken = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: getAllPermissions().map((p) => p.key), is_system: true, email: ACTOR });
});
beforeEach(cleanup);
afterEach(cleanup);
afterAll(cleanup);

type Seeded = { po: ItemQcPo; termSlug: string };

/**
 * An ORDERED item PO of one line: 1,000 at 10,000 (total 10,000,000), ETA 2027-02-01. `withTerm` adds one payment term of the
 * whole payable; a request that changes the payable then must send the terms (`AMEND_PAYMENT_TERMS_REQUIRED`).
 */
async function seed(withTerm = false): Promise<Seeded> {
    const po = await seedItemOrderedPo([1000]);
    await prisma.purchaseOrderItem.update({ where: { id: po.po_item_ids[0]! }, data: { unit_price: 10000, unit_price_idr: 10000, line_total: 10_000_000, line_total_idr: 10_000_000 } });
    await prisma.purchaseOrder.update({
        where: { id: po.po_id },
        data: {
            subtotal_amount: 10_000_000, subtotal_amount_idr: 10_000_000, total_amount: 10_000_000, total_amount_idr: 10_000_000,
            supplier_payable_amount: 10_000_000, supplier_payable_amount_idr: 10_000_000, expected_delivery_date: new Date("2027-02-01T00:00:00.000Z"),
        },
    });
    if (!withTerm) return { po, termSlug: "" };
    const term = await prisma.purchaseOrderPaymentTerm.create({
        data: {
            slug: `rvq-term-${crypto.randomUUID().slice(0, 8)}`, po_id: po.po_id, percent_of_total: 100, due_date: new Date("2027-03-01T00:00:00.000Z"),
            amount: 10_000_000, amount_idr: 10_000_000, sort_order: 0, planned_amount: 10_000_000, planned_amount_idr: 10_000_000,
        },
    });
    return { po, termSlug: term.slug };
}

type AmendBody = Parameters<typeof amendPurchaseOrder>[1];
const bodyOf = (extra: Record<string, unknown>, version = 1): AmendBody =>
    ({ expected_version: version, reason: REASON, idempotency_key: crypto.randomUUID(), ...extra }) as never;
const amend = (seeded: Seeded, extra: Record<string, unknown>, version = 1) => amendPurchaseOrder(seeded.po.po_slug, bodyOf(extra, version), SYSTEM, ACTOR);
const line = (seeded: Seeded, fields: Record<string, unknown>) => ({ items: [{ item_slug: seeded.po.po_item_slugs[0]!, ...fields }] });
const revisions = (poId: string) => prisma.purchaseOrderRevision.findMany({ where: { po_id: poId }, orderBy: { requested_at: "asc" } });
const stored = async (seeded: Seeded): Promise<unknown> => {
    const po = await prisma.purchaseOrder.findUniqueOrThrow({
        where: { id: seeded.po.po_id },
        select: { version: true, revision_no: true, status: true, total_amount: true, po_number: true, po_date: true, currency: true, exchange_rate: true, expected_delivery_date: true, vat_exempt: true, no_additional_charges: true },
    });
    const item = await prisma.purchaseOrderItem.findUniqueOrThrow({ where: { id: seeded.po.po_item_ids[0]! }, select: { unit_price: true, ordered_qty: true, unit_id: true, manual_qty: true } });
    const terms = await prisma.purchaseOrderPaymentTerm.findMany({ where: { po_id: seeded.po.po_id }, orderBy: { sort_order: "asc" }, select: { slug: true, amount: true, due_date: true } });
    const charges = await prisma.purchaseOrderCharge.count({ where: { po_id: seeded.po.po_id } });
    return JSON.parse(JSON.stringify({ po, item, terms, charges }));
};
const changesOf = (poId: string, type: string) => prisma.purchaseOrderChange.findMany({ where: { po_id: poId, type: type as never }, orderBy: { created_at: "asc" } });

describe("AC27: an ETA change applies at once", () => {
    test("a change of the ETA with a reason is Rev 1, the Rev 0 snapshot holds the old ETA, and AMENDED holds the revision", async () => {
        const seeded = await seed();

        const result = await amend(seeded, { expected_delivery_date: "2027-02-10" });

        expect(result.data.revision_outcome).toMatchObject({ type: "AMEND", status: "APPLIED", revision_no: 1 });
        const [revision] = await revisions(seeded.po.po_id);
        expect(revision).toMatchObject({ type: "AMEND", status: "APPLIED", needs_approval: false, revision_no: 1, reason: REASON, requested_by: ACTOR, decided_by: ACTOR });
        expect(revision?.slug).toBe(result.data.revision_outcome?.revision_slug);
        const before = revision?.before_snapshot as { header: { expected_delivery_date: string }; lines: Array<{ unit_price: string }> };
        const after = revision?.after_snapshot as { header: { expected_delivery_date: string } };
        expect(before.header.expected_delivery_date).toBe("2027-02-01");
        expect(after.header.expected_delivery_date).toBe("2027-02-10");
        expect(before.lines[0]?.unit_price).toContain("10000");
        expect(revision?.request).toEqual({ after: { expected_delivery_date: "2027-02-10" }, before: { expected_delivery_date: "2027-02-01" } });

        const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: seeded.po.po_id }, select: { revision_no: true, version: true, expected_delivery_date: true } });
        expect(po.revision_no).toBe(1);
        expect(po.version).toBe(2);
        expect(po.expected_delivery_date?.toISOString().slice(0, 10)).toBe("2027-02-10");
        const [amended] = await changesOf(seeded.po.po_id, "AMENDED");
        expect(amended?.after).toMatchObject({ revision_no: 1, revision_slug: revision?.slug, signed_document_slug: null });
        expect(await changesOf(seeded.po.po_id, "REVISION_REQUESTED")).toHaveLength(0);
        // BR20 (tracking): the PO ETA row follows the amend.
        const eta = await prisma.purchaseTrackingPoEta.findMany({ where: { po_id: seeded.po.po_id } });
        expect(eta.map((row) => row.eta_date.toISOString().slice(0, 10))).toContain("2027-02-10");
    });

    test("a change of terms with the same payable applies at once and the AMENDED row still carries the revision", async () => {
        const seeded = await seed(true);

        const result = await amend(seeded, { payment_terms: [{ slug: seeded.termSlug, amount: 10_000_000, due_date: "2027-03-15" }] });

        expect(result.data.revision_outcome).toMatchObject({ status: "APPLIED", revision_no: 1 });
        const [revision] = await revisions(seeded.po.po_id);
        expect(revision).toMatchObject({ status: "APPLIED", needs_approval: false, revision_no: 1 });
        expect(await changesOf(seeded.po.po_id, "PAYMENT_TERMS_AMENDED")).toHaveLength(1);
        const [amended] = await changesOf(seeded.po.po_id, "AMENDED");
        expect(amended?.after).toMatchObject({ revision_no: 1, revision_slug: revision?.slug });
        const terms = await prisma.purchaseOrderPaymentTerm.findMany({ where: { po_id: seeded.po.po_id } });
        expect(terms[0]?.due_date.toISOString().slice(0, 10)).toBe("2027-03-15");
    });

    test("two immediate revisions get Rev 1 and Rev 2", async () => {
        const seeded = await seed();
        await amend(seeded, { expected_delivery_date: "2027-02-10" });
        const second = await amend(seeded, { expected_delivery_date: "2027-02-20" }, 2);
        expect(second.data.revision_outcome).toMatchObject({ status: "APPLIED", revision_no: 2 });
        expect((await revisions(seeded.po.po_id)).map((row) => row.revision_no)).toEqual([1, 2]);
    });
});

describe("AC28: a price change waits for approval", () => {
    test("a price of 9,500 stores one PENDING AMEND row and changes nothing else", async () => {
        const seeded = await seed();
        const before = await stored(seeded);

        const result = await amend(seeded, line(seeded, { unit_price: 9500 }));

        expect(result.data.revision_outcome).toMatchObject({ type: "AMEND", status: "PENDING", revision_no: null });
        expect(result.replayed).toBe(false);
        expect(await stored(seeded)).toEqual(before);
        const rows = await revisions(seeded.po.po_id);
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({ type: "AMEND", status: "PENDING", needs_approval: true, revision_no: null, reason: REASON, requested_by: ACTOR, po_version_at_request: 1, before_snapshot: null, after_snapshot: null });
        expect(rows[0]?.request).toEqual({
            after: { items: [{ line_slug: seeded.po.po_item_slugs[0], unit_price: 9500 }] },
            before: { items: [{ line_slug: seeded.po.po_item_slugs[0], unit_price: 10000, ordered_qty: 1000, unit_id: expect.any(Number) }] },
        });
        // The detail still shows the current price, and the version did not move (BR21).
        expect(result.data.version).toBe(1);
        expect(result.data.items?.[0]?.unit_price).toBe(10000);
        // BR27: one REVISION_REQUESTED row and one activity row; no AMENDED row.
        const requested = await changesOf(seeded.po.po_id, "REVISION_REQUESTED");
        expect(requested).toHaveLength(1);
        expect(requested[0]?.after).toMatchObject({ revision_slug: rows[0]?.slug, type: "AMEND", fields: ["items"] });
        expect(requested[0]?.reason).toBe(REASON);
        expect(await changesOf(seeded.po.po_id, "AMENDED")).toHaveLength(0);
        expect(await prisma.loggingActivity.count({ where: { email: ACTOR } })).toBe(1);
    });

    test("a request that mixes a price and the ETA waits as one revision", async () => {
        const seeded = await seed();
        await amend(seeded, { expected_delivery_date: "2027-02-10", ...line(seeded, { unit_price: 9500 }) });
        const [row] = await revisions(seeded.po.po_id);
        expect(row).toMatchObject({ status: "PENDING" });
        expect(Object.keys((row?.request as { after: object }).after).sort()).toEqual(["expected_delivery_date", "items"]);
    });
});

describe("the approval group: one case per field (api.md → Revision classification)", () => {
    const unitCase = async (): Promise<Seeded> => {
        const { conversionId, units } = await fixture.createConversion("RVQ", "PCS", [["PCS", 500, "ROLL", 1]]);
        const tag = crypto.randomUUID().slice(0, 8);
        const base = await seed();
        const item = await fixture.createRm({ sku: `${PREFIX}${tag}-U`, unit: "PCS", conversionId });
        const supplier = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: base.po.po_id }, select: { supplier_id: true } });
        await fixture.linkSupplier(item.id, supplier.supplier_id, 1000);
        const unitName = (await prisma.unit.findUniqueOrThrow({ where: { id: units.PCS! } })).name;
        await prisma.purchaseOrderItem.update({
            where: { id: base.po.po_item_ids[0]! },
            data: { item_id: item.id, unit_id: units.PCS!, rm_uom_snapshot: unitName, rm_code_snapshot: item.sku, item_unit_ratio_n: 1, item_unit_ratio_d: 1 },
        });
        // The new unit is ROLL: 1,000 PCS become 2 ROLL at 5,000,000 each (the same total).
        Object.assign(base, { rollUnitId: units.ROLL });
        return base;
    };
    type Case = { field: string; key: string; terms?: boolean; setup?: (seeded: Seeded) => Promise<void>; body: (seeded: Seeded) => Record<string, unknown> };
    const cases: Case[] = [
        { field: "price", key: "items", body: (s) => line(s, { unit_price: 9500 }) },
        { field: "quantity", key: "items", body: (s) => line(s, { ordered_qty: 900 }) },
        {
            field: "currency", key: "currency", terms: true,
            body: (s) => ({ currency: "USD", exchange_rate: 16000, ...line(s, { unit_price: 1 }), charges: [], payment_terms: [{ slug: s.termSlug, amount: 1000, due_date: "2027-03-01" }] }),
        },
        {
            field: "rate", key: "exchange_rate",
            setup: async (s) => { await prisma.purchaseOrder.update({ where: { id: s.po.po_id }, data: { currency: "USD", exchange_rate: 16000 } }); },
            body: () => ({ exchange_rate: 16500 }),
        },
        {
            field: "charges", key: "charges", terms: true,
            setup: async () => { await prisma.purchaseChargeCategory.create({ data: { slug: FREIGHT_SLUG, name: "Ongkir RVQ", treatment: "LANDED_COST", billed_by: "SUPPLIER" } }); },
            body: (s) => ({ charges: [{ label: "Ongkir", charge_type: "FIXED", fixed_amount: 5000, category_slug: FREIGHT_SLUG }], payment_terms: [{ slug: s.termSlug, amount: 10_005_000, due_date: "2027-03-01" }] }),
        },
        { field: "no charges", key: "no_additional_charges", body: () => ({ no_additional_charges: true }) },
        { field: "VAT", key: "vat_exempt", body: () => ({ vat_exempt: true }) },
        { field: "PO date", key: "po_date", body: () => ({ po_date: thisMonth(2) }) },
        { field: "PO number", key: "po_number_change", body: () => ({ po_number_change: { mode: "MANUAL", sequence: "005" } }) },
        {
            field: "payable-changing terms", key: "payment_terms", terms: true,
            body: (s) => ({ ...line(s, { unit_price: 9500 }), payment_terms: [{ slug: s.termSlug, amount: 9_500_000, due_date: "2027-03-01" }] }),
        },
    ];
    for (const { field, key, terms, setup, body } of cases) {
        test(`${field} gives PENDING and stores ${key}`, async () => {
            const seeded = await seed(terms === true);
            await setup?.(seeded);
            const before = await stored(seeded);

            const result = await amend(seeded, body(seeded));

            expect(result.data.revision_outcome).toMatchObject({ status: "PENDING", revision_no: null });
            expect(await stored(seeded)).toEqual(before);
            const [row] = await revisions(seeded.po.po_id);
            const request = row?.request as { after: Record<string, unknown>; before: Record<string, unknown> };
            expect(Object.keys(request.after)).toContain(key);
            // Every changed key has a stored before value.
            expect(Object.keys(request.before).sort()).toEqual(Object.keys(request.after).sort());
        });
    }

    test("a unit change gives PENDING and stores the unit of the line", async () => {
        const seeded = await unitCase();
        const rollUnitId = (seeded as unknown as { rollUnitId: number }).rollUnitId;
        const before = await stored(seeded);

        const result = await amend(seeded, line(seeded, { unit_id: rollUnitId, ordered_qty: 2, unit_price: 5_000_000 }));

        expect(result.data.revision_outcome).toMatchObject({ status: "PENDING", revision_no: null });
        expect(await stored(seeded)).toEqual(before);
        const [row] = await revisions(seeded.po.po_id);
        const request = row?.request as { after: { items: Array<{ unit_id: number }> } };
        expect(request.after.items[0]?.unit_id).toBe(rollUnitId);
    });

    test("a request with the stored value of a field is not a change: ETA equal and price equal give 422", async () => {
        const seeded = await seed();
        await expect(amend(seeded, { expected_delivery_date: "2027-02-01", ...line(seeded, { unit_price: 10000 }) }))
            .rejects.toMatchObject({ statusCode: 422, message: "Tidak ada perubahan pada PO" });
        expect(await revisions(seeded.po.po_id)).toHaveLength(0);
    });

    test("a request with no change gives 422 Tidak ada perubahan pada PO and stores nothing", async () => {
        const seeded = await seed();
        await expect(amend(seeded, { vat_exempt: false })).rejects.toMatchObject({ statusCode: 422, message: "Tidak ada perubahan pada PO" });
        expect(await revisions(seeded.po.po_id)).toHaveLength(0);
        expect(await changesOf(seeded.po.po_id, "REVISION_REQUESTED")).toHaveLength(0);
    });
});

describe("AC29, AC40: one waiting revision, and an immediate revision while one waits", () => {
    test("AC29: a second approval-group revision gives 409 PO_REVISION_PENDING and changes nothing", async () => {
        const seeded = await seed();
        await amend(seeded, line(seeded, { unit_price: 9500 }));
        const before = await stored(seeded);

        await expect(amend(seeded, line(seeded, { ordered_qty: 900 }))).rejects.toMatchObject({ statusCode: 409, code: "PO_REVISION_PENDING" });

        expect(await stored(seeded)).toEqual(before);
        expect(await revisions(seeded.po.po_id)).toHaveLength(1);
        expect(await changesOf(seeded.po.po_id, "REVISION_REQUESTED")).toHaveLength(1);
    });

    test("AC40: an ETA change while a price revision waits applies as the next revision and the waiting row stays", async () => {
        const seeded = await seed();
        const waiting = await amend(seeded, line(seeded, { unit_price: 9500 }));

        const result = await amend(seeded, { expected_delivery_date: "2027-02-10" });

        expect(result.data.revision_outcome).toMatchObject({ status: "APPLIED", revision_no: 1 });
        const rows = await revisions(seeded.po.po_id);
        expect(rows.map((row) => [row.status, row.revision_no])).toEqual([["PENDING", null], ["APPLIED", 1]]);
        expect(rows[0]?.slug).toBe(waiting.data.revision_outcome?.revision_slug);
        const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: seeded.po.po_id }, select: { revision_no: true, expected_delivery_date: true } });
        expect(po.revision_no).toBe(1);
        expect(po.expected_delivery_date?.toISOString().slice(0, 10)).toBe("2027-02-10");
        const line0 = await prisma.purchaseOrderItem.findUniqueOrThrow({ where: { id: seeded.po.po_item_ids[0]! }, select: { unit_price: true } });
        expect(line0.unit_price.toString()).toBe("10000");
    });
});

describe("the existing guards refuse at request time", () => {
    test("a quantity below the received quantity gives its 422 and stores nothing", async () => {
        const seeded = await seed();
        await amend(seeded, { expected_delivery_date: "2027-02-10" });
        await prisma.purchaseOrderItem.update({ where: { id: seeded.po.po_item_ids[0]! }, data: { cancelled_qty: 950 } });
        await expect(amend(seeded, line(seeded, { ordered_qty: 900 }), 2)).rejects.toMatchObject({ statusCode: 422, message: expect.stringContaining("Qty minimal") });
        expect(await revisions(seeded.po.po_id)).toHaveLength(1);
    });

    test("a currency change without the prices of every line gives AMEND_CURRENCY_REQUIRES_ALL_PRICES", async () => {
        const seeded = await seed();
        await expect(amend(seeded, { currency: "USD", exchange_rate: 16000 })).rejects.toMatchObject({ code: "AMEND_CURRENCY_REQUIRES_ALL_PRICES" });
        expect(await revisions(seeded.po.po_id)).toHaveLength(0);
    });

    test("a price change that changes the payable without the terms gives AMEND_PAYMENT_TERMS_REQUIRED", async () => {
        const seeded = await seed(true);
        await expect(amend(seeded, line(seeded, { unit_price: 9500 }))).rejects.toMatchObject({ code: "AMEND_PAYMENT_TERMS_REQUIRED" });
        expect(await revisions(seeded.po.po_id)).toHaveLength(0);
    });

    test("a currency change on a PO with a paid term gives AMEND_CURRENCY_PAID_TERM_EXISTS", async () => {
        const seeded = await seed(true);
        await prisma.purchaseOrderPaymentTerm.update({ where: { slug: seeded.termSlug }, data: { paid_amount: 1000, paid_amount_idr: 1000 } });
        await expect(amend(seeded, { currency: "USD", exchange_rate: 16000, ...line(seeded, { unit_price: 1 }), charges: [] })).rejects.toMatchObject({ code: "AMEND_CURRENCY_PAID_TERM_EXISTS" });
        expect(await revisions(seeded.po.po_id)).toHaveLength(0);
    });

    test("a stale version gives 409 STALE_PURCHASE_ORDER_VERSION", async () => {
        const seeded = await seed();
        await expect(amend(seeded, { expected_delivery_date: "2027-02-10" }, 7)).rejects.toMatchObject({ statusCode: 409, code: "STALE_PURCHASE_ORDER_VERSION" });
    });

    test("a Draft PO gives 422 and a missing PO gives 404", async () => {
        const seeded = await seed();
        await prisma.purchaseOrder.update({ where: { id: seeded.po.po_id }, data: { status: "DRAFT" } });
        await expect(amend(seeded, { expected_delivery_date: "2027-02-10" })).rejects.toMatchObject({ statusCode: 422 });
        await expect(amendPurchaseOrder("missing-po", bodyOf({ expected_delivery_date: "2027-02-10" }), SYSTEM, ACTOR)).rejects.toMatchObject({ statusCode: 404 });
    });

    test("the 101st revision gives 422 PO_REVISION_LIMIT, immediate or waiting", async () => {
        const seeded = await seed();
        await prisma.purchaseOrderRevision.createMany({
            data: Array.from({ length: 100 }, () => ({
                slug: `rvq-old-${crypto.randomUUID().slice(0, 12)}`, po_id: seeded.po.po_id, type: "AMEND" as const, status: "WITHDRAWN" as const, needs_approval: true,
                reason: "x", request: {}, po_version_at_request: 1, requested_by: ACTOR, decided_by: ACTOR, decided_at: new Date(), close_reason: "x",
            })),
        });
        await expect(amend(seeded, { expected_delivery_date: "2027-02-10" })).rejects.toMatchObject({ statusCode: 422, code: "PO_REVISION_LIMIT" });
        await expect(amend(seeded, line(seeded, { unit_price: 9500 }))).rejects.toMatchObject({ statusCode: 422, code: "PO_REVISION_LIMIT" });
    });
});

describe("replay and conflict on po:<po id>:amend:<actor id> (AB2, S11)", () => {
    test("the same key and body return the first response and write nothing more, for a waiting and an applied revision", async () => {
        const seeded = await seed();
        const waitingBody = bodyOf(line(seeded, { unit_price: 9500 }));
        const first = await amendPurchaseOrder(seeded.po.po_slug, waitingBody, SYSTEM, ACTOR);
        const replay = await amendPurchaseOrder(seeded.po.po_slug, waitingBody, SYSTEM, ACTOR);
        expect(replay.replayed).toBe(true);
        expect(replay.data.revision_outcome).toEqual(first.data.revision_outcome!);
        expect(await revisions(seeded.po.po_id)).toHaveLength(1);

        const appliedBody = bodyOf({ expected_delivery_date: "2027-02-10" });
        const applied = await amendPurchaseOrder(seeded.po.po_slug, appliedBody, SYSTEM, ACTOR);
        const appliedReplay = await amendPurchaseOrder(seeded.po.po_slug, appliedBody, SYSTEM, ACTOR);
        expect(appliedReplay.replayed).toBe(true);
        expect(appliedReplay.data.revision_outcome).toEqual(applied.data.revision_outcome!);
        expect(await revisions(seeded.po.po_id)).toHaveLength(2);
        expect(await changesOf(seeded.po.po_id, "AMENDED")).toHaveLength(1);
        expect(await changesOf(seeded.po.po_id, "REVISION_REQUESTED")).toHaveLength(1);
        expect(await prisma.loggingActivity.count({ where: { email: ACTOR } })).toBe(2);
        const keys = await prisma.purchaseOrderDecisionRequest.findMany({ where: { po_id: seeded.po.po_id } });
        expect(keys.map((row) => row.idempotency_scope).sort()).toEqual([`po:${seeded.po.po_id}:amend:${SYSTEM.id}`, `po:${seeded.po.po_id}:amend:${SYSTEM.id}`]);
    });

    test("the same key with another body gives 409 IDEMPOTENCY_CONFLICT", async () => {
        const seeded = await seed();
        const key = crypto.randomUUID();
        await amendPurchaseOrder(seeded.po.po_slug, { ...bodyOf(line(seeded, { unit_price: 9500 })), idempotency_key: key }, SYSTEM, ACTOR);
        await expect(amendPurchaseOrder(seeded.po.po_slug, { ...bodyOf(line(seeded, { unit_price: 9400 })), idempotency_key: key }, SYSTEM, ACTOR))
            .rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
        expect(await revisions(seeded.po.po_id)).toHaveLength(1);
    });
});

describe("the route (api.md → Revision classification)", () => {
    const patch = (seeded: Seeded, payload: unknown, token: string | null = superToken) => app.request(`/api/app/purchase/po/${seeded.po.po_slug}/amend`, {
        method: "PATCH",
        headers: { ...(token === null ? {} : { Authorization: `Bearer ${token}` }), "Content-Type": "application/json" },
        body: JSON.stringify(payload),
    });

    test("401 without a token", async () => {
        const seeded = await seed();
        expect((await patch(seeded, bodyOf({ expected_delivery_date: "2027-02-10" }), null)).status).toBe(401);
    });

    test("200 with revision_outcome for a waiting and an applied revision; 409 for a second waiting one", async () => {
        const seeded = await seed();
        const waiting = await patch(seeded, bodyOf(line(seeded, { unit_price: 9500 })));
        expect(waiting.status).toBe(200);
        const json = (await waiting.json()) as { data: { revision_outcome: { status: string; revision_no: number | null } } };
        expect(json.data.revision_outcome).toMatchObject({ status: "PENDING", revision_no: null });
        const second = await patch(seeded, bodyOf(line(seeded, { ordered_qty: 900 })));
        expect(second.status).toBe(409);
        expect(((await second.json()) as { code?: string }).code ?? "").toBe("PO_REVISION_PENDING");
        const applied = await patch(seeded, bodyOf({ expected_delivery_date: "2027-02-10" }));
        expect(applied.status).toBe(200);
        expect(((await applied.json()) as { data: { revision_outcome: { revision_no: number } } }).data.revision_outcome.revision_no).toBe(1);
    });
});
