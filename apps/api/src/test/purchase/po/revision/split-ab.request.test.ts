import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import app from "../../../../app.js";
import prisma from "../../../../config/prisma.js";
import { encryptAccess } from "../../../../lib/paseto.js";
import { getAllPermissions } from "../../../../lib/permissions.js";
import { amendPurchaseOrder } from "../../../../modules/application/purchase/po/amend/amend.service.js";
import { resolveDetail } from "../../../../modules/application/purchase/po/po.service.js";
import { TEST_SUPERADMIN_ID } from "../../../setup.js";
import { statementsOf } from "../../../fixtures/statements.js";
import { cleanupQcRows } from "../../../qc/qc.fixture.js";
import { cleanupUnitFixtures } from "../../../forecast/sign-off/sign-off.fixtures.js";
import { poItemFixture } from "../po-item.fixture.js";
import { cleanupItemQcPos, seedItemAwaitingIncoming, seedItemOrderedPo, seedItemReceipt, type ItemQcPo } from "../po-item-qc.fixture.js";
import type { RequestUser } from "../../../../types/index.js";

// T33 (be-revision, BR24, BR28, D19, N12; AC33, AC38 request, AC39 request): the Split A/B request. The movable quantity of a line
// is `ordered - cancelled - blocked`; the request stores a PENDING `SPLIT` revision with the resolved line ids, every FIXED charge
// with its mode, and `terms_b`, and changes nothing else.
// bun test --serial src/test/purchase/po/revision/split-ab.request.test.ts

const ACTOR = "split-ab-request@test.local";
const REASON = "Pisah kiriman";
const PREFIX = "PIQC-";
const fixture = poItemFixture(PREFIX);
const SYSTEM: RequestUser = { id: "split-ab-request-system", role: "staff", perms: [], email: ACTOR, is_system: true };
const FREIGHT_SLUG = "sab-freight";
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
    // The QC incoming rows hold the shipments (Restrict), so they go first.
    await cleanupQcRows();
    await prisma.purchaseTrackingShipmentItem.deleteMany({ where: mine });
    await prisma.purchaseTrackingShipment.deleteMany({ where: mine });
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

/** An ORDERED item PO of lines of 10,000 at 1,000 (goods 10,000,000 per line) with no term and no charge. */
async function seed(lines = 1): Promise<ItemQcPo> {
    const po = await seedItemOrderedPo(Array.from({ length: lines }, () => 10_000));
    await prisma.purchaseOrder.update({ where: { id: po.po_id }, data: { expected_delivery_date: new Date("2027-02-01T00:00:00.000Z") } });
    return po;
}

/** A shipment of `quantity` on line 0. `incoming`: the QC incoming that the shipment form creates (active, allocates the same quantity). */
async function seedShipment(po: ItemQcPo, quantity: number, options: { shippedOn?: string | null; incoming?: boolean } = {}): Promise<void> {
    const shipment = await prisma.purchaseTrackingShipment.create({
        data: {
            slug: `sab-ship-${crypto.randomUUID()}`, po_id: po.po_id, transport_method: "SEA", created_by: ACTOR, updated_by: ACTOR,
            shipped_on: options.shippedOn === undefined ? new Date("2027-01-10T00:00:00.000Z") : options.shippedOn === null ? null : new Date(options.shippedOn),
        },
    });
    await prisma.purchaseTrackingShipmentItem.create({ data: { shipment_id: shipment.id, po_id: po.po_id, po_item_id: po.po_item_ids[0]!, quantity } });
    if (options.incoming === true) {
        const incoming = await seedItemAwaitingIncoming(po, quantity);
        await prisma.qCIncoming.update({ where: { id: incoming.id }, data: { tracking_shipment_id: shipment.id } });
    }
}

const splittable = async (po: ItemQcPo, index = 0): Promise<string | null | undefined> => {
    const detail = await resolveDetail(po.po_slug, SYSTEM, false);
    return detail.items?.[index]?.splittable_qty;
};

type AmendBody = Parameters<typeof amendPurchaseOrder>[1];
const bodyOf = (extra: Record<string, unknown>, version: number): AmendBody =>
    ({ expected_version: version, reason: REASON, idempotency_key: crypto.randomUUID(), ...extra }) as never;
const versionOf = async (po: ItemQcPo): Promise<number> => (await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.po_id }, select: { version: true } })).version;
const split = async (po: ItemQcPo, extra: Record<string, unknown>) => amendPurchaseOrder(po.po_slug, bodyOf(extra, await versionOf(po)), SYSTEM, ACTOR);
const splitLines = (po: ItemQcPo, quantity: number) => ({ split_lines: [{ item_slug: po.po_item_slugs[0]!, quantity }] });
const revisions = (poId: string) => prisma.purchaseOrderRevision.findMany({ where: { po_id: poId }, orderBy: { requested_at: "asc" } });
const refusal = async (run: Promise<unknown>): Promise<{ status: number; code: string; details: unknown }> => {
    try {
        await run;
    } catch (error) {
        const failure = error as { statusCode: number; code: string; details?: unknown };
        return { status: failure.statusCode, code: failure.code, details: failure.details };
    }
    throw new Error("The call did not refuse");
};

async function seedFixedCharge(po: ItemQcPo, amount: number): Promise<string> {
    const category = await prisma.purchaseChargeCategory.create({ data: { slug: FREIGHT_SLUG, name: "Ongkir SAB", treatment: "LANDED_COST", billed_by: "SUPPLIER" } });
    const charge = await prisma.purchaseOrderCharge.create({
        data: {
            slug: `sab-charge-${crypto.randomUUID().slice(0, 8)}`, po_id: po.po_id, label: "Ongkos kirim", charge_type: "FIXED", amount, amount_idr: amount,
            sort_order: 0, category_id: category.id, treatment: "LANDED_COST", billed_by: "SUPPLIER",
        },
    });
    const total = 10_000_000 + amount;
    await prisma.purchaseOrder.update({
        where: { id: po.po_id },
        data: { total_amount: total, total_amount_idr: total, supplier_payable_amount: total, supplier_payable_amount_idr: total },
    });
    return charge.slug;
}

describe("AC33, D19, N12: the movable quantity of a line (items[].splittable_qty)", () => {
    test("2,000 received and a 3,000 shipment with its active QC incoming: 5,000 (coverage 5,000 + no shipment on top)", async () => {
        const po = await seed();
        await seedItemReceipt(po, { qty: 2000 });
        await seedShipment(po, 3000, { incoming: true });

        expect(await splittable(po)).toBe("5000");
    });

    test("2,000 received and an old 3,000 shipment without a QC incoming: 5,000 (coverage 2,000 + shipment 3,000)", async () => {
        const po = await seed();
        await seedItemReceipt(po, { qty: 2000 });
        await seedShipment(po, 3000);

        expect(await splittable(po)).toBe("5000");
    });

    test("a 3,000 shipment whose 3,000 QC incoming is active blocks 3,000 once, not 6,000", async () => {
        const po = await seed();
        await seedShipment(po, 3000, { incoming: true });

        expect(await splittable(po)).toBe("7000");
    });

    test("a shipment row without shipped_on and without an incoming still blocks its quantity", async () => {
        const po = await seed();
        await seedShipment(po, 3000, { shippedOn: null });

        expect(await splittable(po)).toBe("7000");
    });

    test("2,000 received without any shipment plus 3,000 on a shipment without an incoming blocks 5,000, not 3,000", async () => {
        const po = await seed();
        await seedItemReceipt(po, { qty: 2000 });
        await seedShipment(po, 3000, { shippedOn: null });

        expect(await splittable(po)).toBe("5000");
    });

    test("a cancelled quantity is not movable and a PO without a block shows the open quantity", async () => {
        const po = await seed();
        await prisma.purchaseOrderItem.update({ where: { id: po.po_item_ids[0]! }, data: { cancelled_qty: 1000 } });

        expect(await splittable(po)).toBe("9000");
    });

    test("null outside ORDERED and PARTIALLY_RECEIVED", async () => {
        const po = await seed();
        await prisma.purchaseOrder.update({ where: { id: po.po_id }, data: { status: "RECEIVED" } });

        expect(await splittable(po)).toBeNull();
    });

    test("D09: the statement count of a detail does not depend on the number of lines", async () => {
        const one = await seed(1);
        const oneCount = await statementsOf(() => resolveDetail(one.po_slug, SYSTEM, false));
        const three = await seed(3);
        const threeCount = await statementsOf(() => resolveDetail(three.po_slug, SYSTEM, false));

        expect(threeCount).toBe(oneCount);
    });
});

describe("AC33, AC38, AC39: the request", () => {
    test("6,000 is 422 PO_SPLIT_QTY_EXCEEDED with details.lines and nothing is stored", async () => {
        const po = await seed();
        await seedItemReceipt(po, { qty: 2000 });
        await seedShipment(po, 3000, { incoming: true });

        const failure = await refusal(split(po, splitLines(po, 6000)));

        expect(failure).toMatchObject({ status: 422, code: "PO_SPLIT_QTY_EXCEEDED" });
        expect(failure.details).toEqual({ lines: [{ item_slug: po.po_item_slugs[0]!, max_quantity: "5000" }] });
        expect(await revisions(po.po_id)).toHaveLength(0);
    });

    test("5,000 stores a PENDING SPLIT with the resolved line id, KEEP_ON_A for the FIXED charge, and COPY_PATTERN terms", async () => {
        const po = await seed();
        await seedItemReceipt(po, { qty: 2000 });
        await seedShipment(po, 3000, { incoming: true });
        const chargeSlug = await seedFixedCharge(po, 500_000);
        const chargeId = (await prisma.purchaseOrderCharge.findUniqueOrThrow({ where: { slug: chargeSlug }, select: { id: true } })).id;
        const before = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.po_id }, select: { version: true, status: true, po_number: true } });

        const result = await split(po, splitLines(po, 5000));

        expect(result.data.revision_outcome).toMatchObject({ type: "SPLIT", status: "PENDING", revision_no: null });
        const [revision] = await revisions(po.po_id);
        expect(revision).toMatchObject({ type: "SPLIT", status: "PENDING", needs_approval: true, reason: REASON, requested_by: ACTOR });
        expect(revision?.slug).toBe(result.data.revision_outcome?.revision_slug);
        expect(revision?.request).toEqual({
            lines: [{ line_slug: po.po_item_slugs[0]!, quantity: "5000.00" }],
            charges: [{ charge_id: chargeId, mode: "KEEP_ON_A" }],
            terms_b: { mode: "COPY_PATTERN" },
        });
        const after = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.po_id }, select: { version: true, status: true, po_number: true } });
        expect(after).toEqual(before);
        const line = await prisma.purchaseOrderItem.findUniqueOrThrow({ where: { id: po.po_item_ids[0]! }, select: { ordered_qty: true } });
        expect(line.ordered_qty.toString()).toBe("10000");
        expect(await prisma.purchaseOrderChange.count({ where: { po_id: po.po_id, type: "REVISION_REQUESTED" } })).toBe(1);
    });

    test("a chosen mode of a FIXED charge is stored with its charge id (AC38)", async () => {
        const po = await seed();
        const chargeSlug = await seedFixedCharge(po, 500_000);
        const chargeId = (await prisma.purchaseOrderCharge.findUniqueOrThrow({ where: { slug: chargeSlug }, select: { id: true } })).id;

        await split(po, { ...splitLines(po, 4000), split_charges: [{ charge_slug: chargeSlug, mode: "DIVIDE" }] });

        const [revision] = await revisions(po.po_id);
        expect((revision?.request as { charges: unknown }).charges).toEqual([{ charge_id: chargeId, mode: "DIVIDE" }]);
    });

    test("unknown line slug and unknown charge slug are 422", async () => {
        const po = await seed();

        const line = await refusal(split(po, { split_lines: [{ item_slug: "no-such-line", quantity: 10 }] }));
        const charge = await refusal(split(po, { ...splitLines(po, 10), split_charges: [{ charge_slug: "no-such-charge", mode: "MOVE_TO_B" }] }));

        expect(line.status).toBe(422);
        expect(charge.status).toBe(422);
        expect(await revisions(po.po_id)).toHaveLength(0);
    });

    test("MANUAL terms that do not sum to the PO B payable are 422; terms that sum to it are stored (AC39)", async () => {
        const po = await seed();
        // PO B holds 5,000 at 1,000 = 5,000,000 and no charge.
        const wrong = await refusal(split(po, { ...splitLines(po, 5000), terms_b: { mode: "MANUAL", payment_terms: [{ amount: 4_000_000, due_date: "2027-03-01" }] } }));
        expect(wrong.status).toBe(422);
        expect(await revisions(po.po_id)).toHaveLength(0);

        await split(po, { ...splitLines(po, 5000), terms_b: { mode: "MANUAL", payment_terms: [{ amount: 5_000_000, due_date: "2027-03-01" }] } });

        const [revision] = await revisions(po.po_id);
        expect((revision?.request as { terms_b: unknown }).terms_b).toEqual({ mode: "MANUAL", payment_terms: [{ amount: 5_000_000, due_date: "2027-03-01" }] });
    });

    test("the PO B payable of the MANUAL check follows the charge mode (a charge moved to B is part of it)", async () => {
        const po = await seed();
        const chargeSlug = await seedFixedCharge(po, 500_000);

        const withoutCharge = await refusal(split(po, {
            ...splitLines(po, 5000), split_charges: [{ charge_slug: chargeSlug, mode: "MOVE_TO_B" }],
            terms_b: { mode: "MANUAL", payment_terms: [{ amount: 5_000_000, due_date: "2027-03-01" }] },
        }));
        expect(withoutCharge.status).toBe(422);

        await split(po, {
            ...splitLines(po, 5000), split_charges: [{ charge_slug: chargeSlug, mode: "MOVE_TO_B" }],
            terms_b: { mode: "MANUAL", payment_terms: [{ amount: 5_500_000, due_date: "2027-03-01" }] },
        });
        expect(await revisions(po.po_id)).toHaveLength(1);
    });

    test("a split while a revision waits is 409 PO_REVISION_PENDING", async () => {
        const po = await seed();
        await split(po, splitLines(po, 100));

        const failure = await refusal(split(po, splitLines(po, 200)));

        expect(failure).toMatchObject({ status: 409, code: "PO_REVISION_PENDING" });
    });

    test("a PO of a split family refuses a po_number_change with 422 PO_SPLIT_NUMBER_LOCKED", async () => {
        const po = await seed();
        await prisma.purchaseOrder.update({ where: { id: po.po_id }, data: { split_base_number: "POL20270110001", split_suffix: "A" } });

        const failure = await refusal(split(po, { po_number_change: { mode: "MANUAL", sequence: "005" } }));

        expect(failure).toMatchObject({ status: 422, code: "PO_SPLIT_NUMBER_LOCKED" });
    });

    test("the letter Z used in the family is 422 PO_SPLIT_LETTER_LIMIT at the request", async () => {
        const po = await seed();
        await prisma.purchaseOrder.update({ where: { id: po.po_id }, data: { split_base_number: "POL20270110001", split_suffix: "Z" } });

        const failure = await refusal(split(po, splitLines(po, 100)));

        expect(failure).toMatchObject({ status: 422, code: "PO_SPLIT_LETTER_LIMIT" });
    });
});

describe("the route", () => {
    const patch = (po: ItemQcPo, payload: unknown) => app.request(`/api/app/purchase/po/${po.po_slug}/amend`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${superToken}`, "Content-Type": "application/json" },
        body: JSON.stringify(payload),
    });

    test("split_lines with another change field is 400 on split_lines", async () => {
        const po = await seed();

        const response = await patch(po, bodyOf({ ...splitLines(po, 100), expected_delivery_date: "2027-02-10" }, 1));

        expect(response.status).toBe(400);
        expect(JSON.stringify(await response.json())).toContain("split_lines");
    });

    test("200 with a PENDING SPLIT outcome and a 422 code on the wire for 6,000", async () => {
        const po = await seed();
        await seedShipment(po, 3000, { incoming: true });

        const over = await patch(po, bodyOf(splitLines(po, 8000), 1));
        expect(over.status).toBe(422);
        expect(((await over.json()) as { code?: string }).code).toBe("PO_SPLIT_QTY_EXCEEDED");

        const accepted = await patch(po, bodyOf(splitLines(po, 7000), 1));
        expect(accepted.status).toBe(200);
        expect(((await accepted.json()) as { data: { revision_outcome: { type: string; status: string } } }).data.revision_outcome).toMatchObject({ type: "SPLIT", status: "PENDING" });
    });
});
