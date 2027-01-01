import { afterAll, afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { Prisma } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import * as s3Lib from "../../../../lib/s3.js";
import { amendPurchaseOrder } from "../../../../modules/application/purchase/po/amend/amend.service.js";
import { reallocatePurchaseOrderTerms } from "../../../../modules/application/purchase/internal/purchase-order.shared.js";
import { list, resolveDetail } from "../../../../modules/application/purchase/po/po.service.js";
import { approvePurchaseOrderRevision } from "../../../../modules/application/purchase/po/revision/revision.service.js";
import { readSignedDocumentPart, type ParsedSignedDocument } from "../../../../modules/application/purchase/po/signed-document/signed-document.upload.shared.js";
import { signedFile } from "../../../fixtures/signed-document.js";
import { cleanupUnitFixtures } from "../../../forecast/sign-off/sign-off.fixtures.js";
import { poItemFixture } from "../po-item.fixture.js";
import { cleanupItemQcPos, ITEM_QC_ACTOR, seedItemAwaitingIncoming, seedItemOrderedPo, seedItemReceipt, type ItemQcPo } from "../po-item-qc.fixture.js";
import { cleanupQcRows } from "../../../qc/qc.fixture.js";
import type { RequestUser } from "../../../../types/index.js";

// T34 (be-revision, BR24, BR25, BR26, BR27, BR28, D19; AC34, AC35, AC36, AC38, AC39): the approve of a waiting `SPLIT`.
// bun test --serial src/test/purchase/po/revision/split-ab.apply.test.ts

const REQUESTER = "sabapply-requester@test.local";
const APPROVER = "sabapply-approver@test.local";
const REASON = "Pisah kiriman";
const BASE = "POL20270110001";
const fixture = poItemFixture("PIQC-");
const user = (id: string, email: string): RequestUser => ({ id, role: "staff", perms: [], email, is_system: true });
const requester = user("sabapply-requester", REQUESTER);
const approver = user("sabapply-approver", APPROVER);
const putSpy = spyOn(s3Lib, "putObject").mockImplementation(async () => {});
const deleteSpy = spyOn(s3Lib, "deleteObject").mockImplementation(async () => {});
afterAll(() => { putSpy.mockRestore(); deleteSpy.mockRestore(); });

const poMine = { supplier: { code: { startsWith: "PIQC-S-" } } };
const mine = { po: poMine };
async function cleanup(): Promise<void> {
    await prisma.purchaseOrderDecisionRequest.deleteMany({ where: mine });
    await prisma.purchaseOrderSignedDocument.deleteMany({ where: mine });
    await prisma.purchaseTrackingPoEta.deleteMany({ where: mine });
    await prisma.purchaseOrderChange.deleteMany({ where: mine });
    await prisma.purchaseOrderRevision.deleteMany({ where: mine });
    await prisma.pOWorkOrderAllocation.deleteMany({ where: { po_item: mine } });
    await prisma.purchaseOrderCharge.deleteMany({ where: mine });
    await prisma.purchaseOrderPayment.deleteMany({ where: mine });
    await prisma.purchaseOrderPaymentTerm.deleteMany({ where: mine });
    await cleanupQcRows();
    await prisma.purchaseTrackingShipmentItem.deleteMany({ where: mine });
    await prisma.purchaseTrackingShipment.deleteMany({ where: mine });
    // PO B restricts PO A (`split_from_po_id`): it goes first.
    await prisma.purchaseOrderItem.deleteMany({ where: { po: { ...poMine, split_from_po_id: { not: null } } } });
    await prisma.purchaseOrder.deleteMany({ where: { ...poMine, split_from_po_id: { not: null } } });
    await cleanupItemQcPos();
    await prisma.purchaseChargeCategory.deleteMany({ where: { slug: { startsWith: "sabapply-" } } });
    await cleanupUnitFixtures();
    await prisma.purchaseOrderNumberSequence.deleteMany({ where: { prefix: { in: ["POL", "POI"] }, period_key: { startsWith: "202" } } });
    await prisma.loggingActivity.deleteMany({ where: { email: { in: [REQUESTER, APPROVER, ITEM_QC_ACTOR] } } });
}
beforeEach(async () => {
    await cleanup();
    putSpy.mockClear();
    deleteSpy.mockClear();
});
afterEach(cleanup);
afterAll(cleanup);

const key = () => crypto.randomUUID();
const pdf = (): Promise<ParsedSignedDocument> => readSignedDocumentPart({ document: signedFile("pdf", { size: 80 }) });
const otherPdf = (): Promise<ParsedSignedDocument> => readSignedDocumentPart({ document: signedFile("pdf", { size: 120 }) });
const day = (value: string) => new Date(`${value}T00:00:00.000Z`);

/** An ORDERED PO of one line of 10,000 at 1,000 (goods 10,000,000), number `POL20270110001`, ETA 2027-02-01, terms 30% DP and 70% at 30 days. */
async function seed(options: { terms?: boolean; lines?: number } = {}): Promise<ItemQcPo> {
    const lines = options.lines ?? 1;
    const po = await seedItemOrderedPo(Array.from({ length: lines }, () => 10_000));
    const total = 10_000_000 * lines;
    for (const id of po.po_item_ids) {
        await prisma.purchaseOrderItem.update({ where: { id }, data: { unit_price_idr: 1000, line_total: 10_000_000, line_total_idr: 10_000_000 } });
    }
    await prisma.purchaseOrder.update({
        where: { id: po.po_id },
        data: {
            po_number: BASE, subtotal_amount: total, subtotal_amount_idr: total, total_amount: total, total_amount_idr: total,
            supplier_payable_amount: total, supplier_payable_amount_idr: total, expected_delivery_date: day("2027-02-01"), po_date: day("2027-01-10"),
        },
    });
    if (options.terms !== false) {
        for (const [index, term] of [{ percent: 30, due: "2027-01-10" }, { percent: 70, due: "2027-02-09" }].entries()) {
            const amount = (total * term.percent) / 100;
            await prisma.purchaseOrderPaymentTerm.create({ data: {
                slug: `sabapply-term-${index}-${crypto.randomUUID().slice(0, 6)}`, po_id: po.po_id, percent_of_total: term.percent, due_date: day(term.due),
                amount, amount_idr: amount, planned_amount: amount, planned_amount_idr: amount, sort_order: index,
            } });
        }
    }
    return po;
}

async function seedCharge(po: ItemQcPo, input: { type: "FIXED" | "PERCENT"; amount: number; percent?: number; label?: string }): Promise<string> {
    const category = await prisma.purchaseChargeCategory.upsert({
        where: { slug: "sabapply-freight" }, update: {}, create: { slug: "sabapply-freight", name: "Ongkir SAB apply", treatment: "LANDED_COST", billed_by: "SUPPLIER" },
    });
    const charge = await prisma.purchaseOrderCharge.create({ data: {
        slug: `sabapply-charge-${crypto.randomUUID().slice(0, 8)}`, po_id: po.po_id, label: input.label ?? "Ongkos kirim", charge_type: input.type,
        percent_value: input.percent ?? null, amount: input.amount, amount_idr: input.amount, sort_order: await prisma.purchaseOrderCharge.count({ where: { po_id: po.po_id } }),
        category_id: category.id, treatment: "LANDED_COST", billed_by: "SUPPLIER",
    } });
    const current = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.po_id }, select: { total_amount: true } });
    const total = current.total_amount.plus(input.amount);
    await prisma.purchaseOrder.update({ where: { id: po.po_id }, data: { total_amount: total, total_amount_idr: total, supplier_payable_amount: total, supplier_payable_amount_idr: total } });
    return charge.slug;
}

async function seedShipment(po: ItemQcPo, quantity: number): Promise<void> {
    const shipment = await prisma.purchaseTrackingShipment.create({
        data: { slug: `sabapply-ship-${crypto.randomUUID()}`, po_id: po.po_id, transport_method: "SEA", created_by: REQUESTER, updated_by: REQUESTER, shipped_on: day("2027-01-10") },
    });
    await prisma.purchaseTrackingShipmentItem.create({ data: { shipment_id: shipment.id, po_id: po.po_id, po_item_id: po.po_item_ids[0]!, quantity } });
    const incoming = await seedItemAwaitingIncoming(po, quantity);
    await prisma.qCIncoming.update({ where: { id: incoming.id }, data: { tracking_shipment_id: shipment.id } });
}

type AmendBody = Parameters<typeof amendPurchaseOrder>[1];
const versionOf = async (poId: string): Promise<number> => (await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: poId }, select: { version: true } })).version;
/** The request of `requester`: the Split A/B request stores a `PENDING` revision. Returns its slug. */
async function requestSplit(poId: string, poSlug: string, itemSlug: string, quantity: number, extra: Record<string, unknown> = {}): Promise<string> {
    const body = { expected_version: await versionOf(poId), reason: REASON, idempotency_key: key(), split_lines: [{ item_slug: itemSlug, quantity }], ...extra } as AmendBody;
    const result = await amendPurchaseOrder(poSlug, body, requester, REQUESTER);
    return result.data.revision_outcome!.revision_slug;
}
const approve = async (poSlug: string, revisionSlug: string, documents: { a?: boolean; b?: boolean } = {}) =>
    approvePurchaseOrderRevision(poSlug, revisionSlug, {
        document: documents.a === false ? null : await pdf(), document_b: documents.b === false ? null : await otherPdf(), idempotency_key: key(),
    }, approver, APPROVER);
const refusal = async (run: Promise<unknown>): Promise<{ status: number; code: string; details: unknown }> => {
    try {
        await run;
    } catch (error) {
        const failure = error as { statusCode: number; code: string; details?: unknown };
        return { status: failure.statusCode, code: failure.code, details: failure.details };
    }
    throw new Error("The call did not refuse");
};
const childOf = async (poId: string) => prisma.purchaseOrder.findFirstOrThrow({
    where: { split_from_po_id: poId }, orderBy: { split_suffix: "desc" },
    include: { items: true, charges: { orderBy: { sort_order: "asc" } }, payment_terms: { orderBy: { sort_order: "asc" } } },
});
const poOf = async (id: string) => prisma.purchaseOrder.findUniqueOrThrow({ where: { id }, include: { items: true, charges: { orderBy: { sort_order: "asc" } }, payment_terms: { orderBy: { sort_order: "asc" } } } });

describe("AC34, BR24, BR25, BR26, BR27: the approve with both documents", () => {
    test("renames PO A, creates PO B with the moved quantity, allocations newest first, terms, ETA, documents, and history rows", async () => {
        const po = await seed();
        await seedItemReceipt(po, { qty: 2000 });
        await seedShipment(po, 3000);
        // 2,000 manual, 6,000 on the older WO, 2,000 on the newer WO: a move of 5,000 takes manual 2,000, newer 2,000, older 1,000.
        const older = await fixture.createWorkOrder(po.item_ids[0]!, 1, 2027, 6000);
        const newer = await fixture.createWorkOrder(po.item_ids[0]!, 2, 2027, 2000);
        await prisma.purchaseOrderItem.update({ where: { id: po.po_item_ids[0]! }, data: { manual_qty: 2000 } });
        await prisma.pOWorkOrderAllocation.createMany({ data: [
            { work_order_id: older.id, po_item_id: po.po_item_ids[0]!, allocated_qty: 6000, created_by: ITEM_QC_ACTOR },
            { work_order_id: newer.id, po_item_id: po.po_item_ids[0]!, allocated_qty: 2000, created_by: ITEM_QC_ACTOR },
        ] });
        const revisionSlug = await requestSplit(po.po_id, po.po_slug, po.po_item_slugs[0]!, 5000);

        const result = await approve(po.po_slug, revisionSlug);

        expect(result.replayed).toBe(false);
        const a = await poOf(po.po_id);
        const b = await childOf(po.po_id);
        expect(a).toMatchObject({ po_number: `${BASE}-A`, split_base_number: BASE, split_suffix: "A", status: "PARTIALLY_RECEIVED", revision_no: 1, version: 3 });
        expect(a.items[0]!.ordered_qty.toString()).toBe("5000");
        expect(a.items[0]!.manual_qty.toString()).toBe("0");
        expect(b).toMatchObject({
            po_number: `${BASE}-B`, split_base_number: BASE, split_suffix: "B", split_from_po_id: po.po_id, status: "ORDERED", revision_no: 0, version: 1,
            supplier_id: a.supplier_id, currency: "IDR", ordered_by: APPROVER, destination_warehouse_id: a.destination_warehouse_id,
        });
        expect(b.exchange_rate.toString()).toBe(a.exchange_rate.toString());
        expect(b.items).toHaveLength(1);
        expect(b.items[0]).toMatchObject({ item_id: po.item_ids[0]!, unit_id: a.items[0]!.unit_id });
        expect(b.items[0]!.ordered_qty.toString()).toBe("5000");
        expect(b.items[0]!.manual_qty.toString()).toBe("2000");
        expect(b.items[0]!.unit_price.toString()).toBe("1000");
        expect(b.total_amount.toString()).toBe("5000000");
        expect(a.total_amount.toString()).toBe("5000000");
        // The terms: 30% DP and 70% at 30 days on each payable.
        expect(b.payment_terms.map((term) => [term.percent_of_total.toString(), term.amount.toString(), term.due_date.toISOString().slice(0, 10)])).toEqual([
            ["30", "1500000", "2027-01-10"], ["70", "3500000", "2027-02-09"],
        ]);
        expect(a.payment_terms.map((term) => term.amount.toString())).toEqual(["1500000", "3500000"]);
        // The allocations: newest first, in the same WOs.
        const moved = await prisma.pOWorkOrderAllocation.findMany({ where: { po_item_id: b.items[0]!.id }, orderBy: { work_order_id: "asc" } });
        expect(moved.map((row) => [row.work_order_id, row.allocated_qty.toString()])).toEqual([[older.id, "1000"], [newer.id, "2000"]]);
        const kept = await prisma.pOWorkOrderAllocation.findMany({ where: { po_item_id: a.items[0]!.id } });
        expect(kept.map((row) => [row.work_order_id, row.allocated_qty.toString()])).toEqual([[older.id, "5000"]]);
        expect(await prisma.purchaseTrackingPoEta.findUnique({ where: { po_id: b.id } })).toMatchObject({ initial_eta_date: day("2027-02-01"), eta_date: day("2027-02-01") });
        // Documents.
        const docs = await prisma.purchaseOrderSignedDocument.findMany({ where: { po_id: { in: [a.id, b.id] }, is_active: true } });
        expect(docs.map((doc) => [doc.po_id === a.id ? "A" : "B", doc.source, doc.revision_no]).sort()).toEqual([["A", "SPLIT_ORIGIN", 1], ["B", "SPLIT_CHILD", 0]]);
        expect(putSpy).toHaveBeenCalledTimes(2);
        // The revision, the history rows, and the activity log.
        const revision = await prisma.purchaseOrderRevision.findUniqueOrThrow({ where: { slug: revisionSlug } });
        expect(revision).toMatchObject({ status: "APPLIED", revision_no: 1, child_po_id: b.id, decided_by: APPROVER });
        const applied = await prisma.purchaseOrderChange.findFirstOrThrow({ where: { po_id: a.id, type: "SPLIT_APPLIED" } });
        expect(applied.reason).toBe(REASON);
        expect(applied.after).toMatchObject({ po_number: `${BASE}-A`, split_to: { po_id: b.id, slug: b.slug, po_number: `${BASE}-B` }, revision_no: 1 });
        expect(applied.before).toMatchObject({ po_number: BASE });
        const created = await prisma.purchaseOrderChange.findFirstOrThrow({ where: { po_id: b.id, type: "SPLIT_CREATED" } });
        expect(created.before).toEqual({ version: 0 });
        expect(created.after).toMatchObject({ split_from: { po_id: a.id, slug: a.slug, po_number: `${BASE}-A` }, terms_b_mode: "COPY_PATTERN" });
        expect(await prisma.loggingActivity.count({ where: { email: APPROVER, description: { contains: "Split" } } })).toBe(1);
        // The detail of A and the search by the retired number.
        const detail = await resolveDetail(po.po_slug, approver, false);
        expect(detail.po_number).toBe(`${BASE}-A`);
        const found = await list({ search: BASE, page: 1, take: 25 } as never, approver);
        expect(found.items.map((item) => item.po_number).sort()).toEqual([`${BASE}-A`, `${BASE}-B`]);
        // Σ(allocated − cancelled) per WO is the same before and after (PU2 BR12).
        const sums = await prisma.pOWorkOrderAllocation.groupBy({ by: ["work_order_id"], where: { work_order_id: { in: [older.id, newer.id] } }, _sum: { allocated_qty: true } });
        expect(sums.map((row) => [row.work_order_id, row._sum.allocated_qty?.toString()]).sort()).toEqual([[older.id, "6000"], [newer.id, "2000"]].sort());
    });
});

describe("po-date-lock BR8: the PO date of a revision split", () => {
    test("po-date-lock BR8: a revision split gives PO B the PO date of PO A", async () => {
        const po = await seed();

        await approve(po.po_slug, await requestSplit(po.po_id, po.po_slug, po.po_item_slugs[0]!, 3000));

        expect((await poOf(po.po_id)).po_date).toEqual(day("2027-01-10"));
        expect((await childOf(po.po_id)).po_date).toEqual(day("2027-01-10"));
    });
});

describe("AC35, BR26: a later split takes the next letter", () => {
    test("a second split of A gives -C", async () => {
        const po = await seed();
        await approve(po.po_slug, await requestSplit(po.po_id, po.po_slug, po.po_item_slugs[0]!, 3000));
        await approve(po.po_slug, await requestSplit(po.po_id, po.po_slug, po.po_item_slugs[0]!, 2000));

        const numbers = (await prisma.purchaseOrder.findMany({ where: { split_base_number: BASE }, orderBy: { split_suffix: "asc" }, select: { po_number: true } })).map((row) => row.po_number);
        expect(numbers).toEqual([`${BASE}-A`, `${BASE}-B`, `${BASE}-C`]);
        expect((await poOf(po.po_id)).items[0]!.ordered_qty.toString()).toBe("5000");
    });

    test("the letter Z used in the family is 409 PO_REVISION_GUARD_FAILED with details.code PO_SPLIT_LETTER_LIMIT at the approve", async () => {
        const po = await seed();
        const revisionSlug = await requestSplit(po.po_id, po.po_slug, po.po_item_slugs[0]!, 1000);
        await prisma.purchaseOrder.update({ where: { id: po.po_id }, data: { split_base_number: BASE, split_suffix: "Z" } });

        const failure = await refusal(approve(po.po_slug, revisionSlug));

        expect(failure).toMatchObject({ status: 409, code: "PO_REVISION_GUARD_FAILED", details: { code: "PO_SPLIT_LETTER_LIMIT" } });
        expect(await prisma.purchaseOrder.count({ where: { split_from_po_id: po.po_id } })).toBe(0);
        expect(deleteSpy).toHaveBeenCalledTimes(2);
    });

    test("a legacy number that ends in -X and no longer fits VarChar(20) with -B is refused at the approve", async () => {
        const po = await seed();
        const revisionSlug = await requestSplit(po.po_id, po.po_slug, po.po_item_slugs[0]!, 1000);
        await prisma.purchaseOrder.update({ where: { id: po.po_id }, data: { po_number: "POL20270110001-X-12" } });

        const failure = await refusal(approve(po.po_slug, revisionSlug));

        expect(failure).toMatchObject({ status: 409, code: "PO_REVISION_GUARD_FAILED", details: { code: "PO_SPLIT_LETTER_LIMIT" } });
    });
});

describe("AC36, BR25: both documents are required", () => {
    test("a missing document_b is 422 SIGNED_DOCUMENT_REQUIRED and nothing applies", async () => {
        const po = await seed();
        const revisionSlug = await requestSplit(po.po_id, po.po_slug, po.po_item_slugs[0]!, 3000);

        const failure = await refusal(approve(po.po_slug, revisionSlug, { b: false }));

        expect(failure).toMatchObject({ status: 422, code: "SIGNED_DOCUMENT_REQUIRED" });
        expect(await prisma.purchaseOrderRevision.findUniqueOrThrow({ where: { slug: revisionSlug }, select: { status: true } })).toEqual({ status: "PENDING" });
        expect(await prisma.purchaseOrder.count({ where: { split_from_po_id: po.po_id } })).toBe(0);
        expect((await poOf(po.po_id)).po_number).toBe(BASE);
        expect(putSpy).not.toHaveBeenCalled();
    });

    test("a missing document of PO A is 422 SIGNED_DOCUMENT_REQUIRED too", async () => {
        const po = await seed();
        const revisionSlug = await requestSplit(po.po_id, po.po_slug, po.po_item_slugs[0]!, 3000);

        expect(await refusal(approve(po.po_slug, revisionSlug, { a: false }))).toMatchObject({ status: 422, code: "SIGNED_DOCUMENT_REQUIRED" });
        expect(putSpy).not.toHaveBeenCalled();
    });
});

describe("AC38, BR28: the FIXED charge choices and the PERCENT charge", () => {
    /** Goods 10,000,000 on one line: 4,000 move (B goods 4,000,000, A goods 6,000,000). */
    async function splitWithCharge(mode: "KEEP_ON_A" | "MOVE_TO_B" | "DIVIDE" | null) {
        const po = await seed({ terms: false });
        const chargeSlug = await seedCharge(po, { type: "FIXED", amount: 500_000 });
        const extra = mode === null ? {} : { split_charges: [{ charge_slug: chargeSlug, mode }] };
        await approve(po.po_slug, await requestSplit(po.po_id, po.po_slug, po.po_item_slugs[0]!, 4000, extra));
        return { a: await poOf(po.po_id), b: await childOf(po.po_id) };
    }
    const amounts = (charges: Array<{ amount: Prisma.Decimal }>) => charges.map((charge) => charge.amount.toString());

    test("DIVIDE gives B 200,000 and A 300,000", async () => {
        const { a, b } = await splitWithCharge("DIVIDE");
        expect(amounts(b.charges)).toEqual(["200000"]);
        expect(amounts(a.charges)).toEqual(["300000"]);
        expect(b.supplier_payable_amount.toString()).toBe("4200000");
        expect(a.supplier_payable_amount.toString()).toBe("6300000");
    });

    test("MOVE_TO_B gives B 500,000 and A none", async () => {
        const { a, b } = await splitWithCharge("MOVE_TO_B");
        expect(amounts(b.charges)).toEqual(["500000"]);
        expect(a.charges).toHaveLength(0);
        expect(a.supplier_payable_amount.toString()).toBe("6000000");
    });

    test("the default keeps 500,000 on A and B has none", async () => {
        const { a, b } = await splitWithCharge(null);
        expect(amounts(a.charges)).toEqual(["500000"]);
        expect(b.charges).toHaveLength(0);
        expect(b.total_amount.toString()).toBe("4000000");
    });

    test("a PERCENT charge applies to each PO on its own value", async () => {
        const po = await seed({ terms: false });
        await seedCharge(po, { type: "PERCENT", amount: 1_000_000, percent: 10, label: "Biaya 10%" });
        await approve(po.po_slug, await requestSplit(po.po_id, po.po_slug, po.po_item_slugs[0]!, 4000));
        const a = await poOf(po.po_id);
        const b = await childOf(po.po_id);
        expect([a, b].map((row) => [row.charges[0]!.charge_type, row.charges[0]!.percent_value?.toString(), row.charges[0]!.amount.toString()])).toEqual([
            ["PERCENT", "10", "600000"], ["PERCENT", "10", "400000"],
        ]);
    });
});

describe("AC39, BR24: the terms of PO B", () => {
    test("MANUAL 100% at 45 days gives B one term and A re-plans its unpaid terms", async () => {
        const po = await seed();
        const revisionSlug = await requestSplit(po.po_id, po.po_slug, po.po_item_slugs[0]!, 4000, {
            terms_b: { mode: "MANUAL", payment_terms: [{ amount: 4_000_000, due_date: "2027-02-24" }] },
        });

        await approve(po.po_slug, revisionSlug);

        const b = await childOf(po.po_id);
        expect(b.payment_terms.map((term) => [term.percent_of_total.toString(), term.amount.toString(), term.due_date.toISOString().slice(0, 10)])).toEqual([["100", "4000000", "2027-02-24"]]);
        const a = await poOf(po.po_id);
        expect(a.payment_terms.map((term) => term.amount.toString())).toEqual(["1800000", "4200000"]);
        expect(await prisma.purchaseOrderChange.findFirstOrThrow({ where: { po_id: b.id, type: "SPLIT_CREATED" } })).toMatchObject({ after: { terms_b_mode: "MANUAL" } });
    });

    test("a PAID term of A stays and the other term takes the rest of the new payable", async () => {
        const po = await seed();
        await prisma.purchaseOrderPayment.create({ data: {
            slug: `sabapply-pay-${crypto.randomUUID().slice(0, 8)}`, po_id: po.po_id, amount: 3_000_000, amount_idr: 3_000_000, paid_on: day("2027-01-11"), idempotency_key: key(), created_by: REQUESTER,
        } });
        await prisma.$transaction(async (tx) => { await reallocatePurchaseOrderTerms(tx, { id: po.po_id, exchange_rate: new Prisma.Decimal(1) }); });
        const revisionSlug = await requestSplit(po.po_id, po.po_slug, po.po_item_slugs[0]!, 4000);

        await approve(po.po_slug, revisionSlug);

        const a = await poOf(po.po_id);
        expect(a.payment_terms.map((term) => [term.status, term.amount.toString(), term.paid_amount.toString()])).toEqual([["PAID", "3000000", "3000000"], ["UNPAID", "3000000", "0"]]);
        expect(a.payment_status).toBe("PARTIALLY_PAID");
    });
});

describe("D19, BR22: the guards at the approve", () => {
    test("a movable quantity that fell since the request is 409 PO_REVISION_GUARD_FAILED with details.code PO_SPLIT_QTY_EXCEEDED", async () => {
        const po = await seed();
        const revisionSlug = await requestSplit(po.po_id, po.po_slug, po.po_item_slugs[0]!, 6000);
        await seedItemReceipt(po, { qty: 6000 });

        const failure = await refusal(approve(po.po_slug, revisionSlug));

        expect(failure).toMatchObject({ status: 409, code: "PO_REVISION_GUARD_FAILED", details: { code: "PO_SPLIT_QTY_EXCEEDED" } });
        expect(await prisma.purchaseOrderRevision.findUniqueOrThrow({ where: { slug: revisionSlug }, select: { status: true } })).toEqual({ status: "PENDING" });
        expect(await prisma.purchaseOrder.count({ where: { split_from_po_id: po.po_id } })).toBe(0);
        expect(deleteSpy).toHaveBeenCalledTimes(2);
    });

    test("the lock steps of N6 run in order, 1 to 7, with the family locked in step 4", async () => {
        const po = await seed();
        const revisionSlug = await requestSplit(po.po_id, po.po_slug, po.po_item_slugs[0]!, 3000);
        const steps: number[] = [];

        await approvePurchaseOrderRevision(po.po_slug, revisionSlug, { document: await pdf(), document_b: await otherPdf(), idempotency_key: key() }, approver, APPROVER, { onStep: (step) => { steps.push(step); } });

        expect(steps).toEqual([1, 2, 3, 4, 5, 6, 7]);
    });

    test("the same key twice returns the stored result and writes nothing again", async () => {
        const po = await seed();
        const revisionSlug = await requestSplit(po.po_id, po.po_slug, po.po_item_slugs[0]!, 3000);
        const input = { document: await pdf(), document_b: await otherPdf(), idempotency_key: key() };

        await approvePurchaseOrderRevision(po.po_slug, revisionSlug, input, approver, APPROVER);
        const again = await approvePurchaseOrderRevision(po.po_slug, revisionSlug, input, approver, APPROVER);

        expect(again.replayed).toBe(true);
        expect(await prisma.purchaseOrder.count({ where: { split_from_po_id: po.po_id } })).toBe(1);
        expect(await prisma.purchaseOrderChange.count({ where: { po_id: po.po_id, type: "SPLIT_APPLIED" } })).toBe(1);
    });
});

describe("two lines: the lines that stay and the lines that move", () => {
    test("one moved line and one untouched line: B has one line and A keeps both", async () => {
        const po = await seed({ lines: 2, terms: false });
        await approve(po.po_slug, await requestSplit(po.po_id, po.po_slug, po.po_item_slugs[1]!, 2500));

        const a = await poOf(po.po_id);
        const b = await childOf(po.po_id);
        expect(a.items.map((line) => line.ordered_qty.toString()).sort()).toEqual(["10000", "7500"]);
        expect(b.items.map((line) => [line.item_id, line.ordered_qty.toString()])).toEqual([[po.item_ids[1]!, "2500"]]);
        expect(a.total_amount.toString()).toBe("17500000");
        expect(b.total_amount.toString()).toBe("2500000");
    });
});
