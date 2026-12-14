import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { createDraft, detail, replaceDraft } from "../../../modules/application/purchase/po/po.service.js";
import { approvePurchaseOrderData as approvePurchaseOrder, submitCompleteDraft as submitPurchaseOrder } from "./po-gate.fixture.js";
import { poItemFixture, type PoItemRef } from "./po-item.fixture.js";
import type { RequestUser } from "../../../types/index.js";
import { givePairUnit } from "../../fixtures/pair-unit.js";

// Purchase receipt flow BR7 (AC11): a PO has no destination warehouse. QC picks it at the handover; a sent slug is ignored (plan N5).
const PREFIX = `PDW${Date.now().toString(36).slice(-6)}-`;
const items = poItemFixture(PREFIX);
let rmItem: PoItemRef;
const ACTOR_EMAIL = "po-destination@example.test";
const systemActor: RequestUser = { id: "system", role: "staff", perms: [], email: ACTOR_EMAIL, is_system: true };
const fixture = { supplier: "", standard: "", qc: "", fg: "", both: "", kt: "", ktFg: "" };

async function cleanup(): Promise<void> {
    const suppliers = await prisma.supplier.findMany({ where: { code: { startsWith: PREFIX } }, select: { id: true } });
    const supplierIds = suppliers.map((supplier) => supplier.id);
    const pos = await prisma.purchaseOrder.findMany({ where: { supplier_id: { in: supplierIds } }, select: { id: true } });
    const poIds = pos.map((po) => po.id);
    await prisma.purchaseApprovalCorrection.deleteMany({ where: { approval: { purchase_order_id: { in: poIds } } } });
    await prisma.purchaseApproval.deleteMany({ where: { purchase_order_id: { in: poIds } } });
    await prisma.purchaseOrderChange.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrderPaymentTerm.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrderCharge.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrderItem.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrder.deleteMany({ where: { id: { in: poIds } } });
    await items.cleanup();
    await prisma.supplierMaterial.deleteMany({ where: { supplier_id: { in: supplierIds } } });
    await prisma.supplier.deleteMany({ where: { id: { in: supplierIds } } });
    await prisma.rawMaterial.deleteMany({ where: { barcode: { startsWith: PREFIX } } });
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: PREFIX } } });
    await prisma.warehouse.deleteMany({ where: { name: { startsWith: PREFIX } } });
}

beforeEach(async () => {
    await cleanup();
    const supplier = await prisma.supplier.create({ data: { code: PREFIX, slug: PREFIX.toLowerCase(), name: PREFIX, source: "LOCAL", updated_by: ACTOR_EMAIL } });
    rmItem = await items.createItem(`${PREFIX}RM`);
    await items.linkSupplier(rmItem.id, supplier.id, 1000);
    const standard = await prisma.warehouse.create({ data: { slug: `${PREFIX}std`.toLowerCase(), name: `${PREFIX}standard`, type: ["RAW_MATERIAL"] } });
    const qc = await prisma.warehouse.create({ data: { slug: `${PREFIX}qc`.toLowerCase(), name: `${PREFIX}qc`, type: ["RAW_MATERIAL"], stock_role: "QC_INCOMING" } });
    const fg = await prisma.warehouse.create({ data: { slug: `${PREFIX}fg`.toLowerCase(), name: `${PREFIX}fg`, type: ["FINISH_GOODS"] } });
    const both = await prisma.warehouse.create({ data: { slug: `${PREFIX}both`.toLowerCase(), name: `${PREFIX}both`, type: ["RAW_MATERIAL", "FINISH_GOODS"] } });
    const ktFg = await prisma.finishGood.create({ data: { code: `${PREFIX}KTFG`, slug: `${PREFIX}ktfg`.toLowerCase(), name: `${PREFIX}KT FG`, status: "ACTIVE", updated_by: ACTOR_EMAIL } });
    const kt = await prisma.rawMaterial.create({ data: { slug: `${PREFIX}kt`.toLowerCase(), barcode: `${PREFIX}KT`, name: `${PREFIX}KT`, unit_id: await givePairUnit(ktFg.id), paired_fg_id: ktFg.id, updated_by: ACTOR_EMAIL } });
    await prisma.supplierMaterial.create({ data: { supplier_id: supplier.id, currency: supplier.currency, raw_material_id: kt.id, unit_price: 1000, min_buy: 1, lead_time: 7, is_preferred: false } });
    Object.assign(fixture, { supplier: supplier.slug, standard: standard.slug, qc: qc.slug, fg: fg.slug, both: both.slug, kt: kt.slug, ktFg: ktFg.code });
});

afterEach(cleanup);

const itemsOf = (refs: PoItemRef[]) =>
    refs.map((ref) => items.itemLine(ref, { ordered_qty: 1, manual_qty: 1, manual_reason: "Destination fixture", unit_price: 1000, allocations: [] }));
const draftBody = (destination?: string, refs: PoItemRef[] = [rmItem]) => ({
    supplier_slug: fixture.supplier,
    ...(destination === undefined ? {} : { destination_warehouse_slug: destination }),
    po_date: new Date(),
    items: itemsOf(refs),
});
const storedDestination = async (slug: string) => (await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug }, select: { destination_warehouse_id: true } })).destination_warehouse_id;

describe("PO without destination warehouse (BR7, AC11)", () => {
    test("AC11: a draft saves, submits, and is approved without any destination", async () => {
        const draft = await createDraft(draftBody(), systemActor, undefined, ACTOR_EMAIL);
        expect(draft.destination_warehouse).toBeNull();
        const po = await detail(draft.slug, systemActor);
        const submitted = await submitPurchaseOrder(draft.slug, { expected_version: po.version }, systemActor, ACTOR_EMAIL);
        const approved = await approvePurchaseOrder(draft.slug, { expected_version: submitted.version, expected_exchange_rate_history_id: null }, systemActor, "approver@example.test");
        expect(approved.status).toBe("ORDERED");
        expect(approved.destination_warehouse).toBeNull();
    });

    test.each([
        ["a STANDARD RM warehouse", () => fixture.standard],
        ["a QC_INCOMING warehouse", () => fixture.qc],
        ["an unknown slug", () => `${PREFIX}missing`.toLowerCase()],
    ])("AC11: create ignores a sent destination_warehouse_slug (%s)", async (_label, slug) => {
        const draft = await createDraft(draftBody(slug()), systemActor, undefined, ACTOR_EMAIL);
        expect(draft.destination_warehouse).toBeNull();
        expect(await storedDestination(draft.slug)).toBeNull();
    });

    test("AC11: replace ignores a sent destination_warehouse_slug and keeps the stored value", async () => {
        const draft = await createDraft(draftBody(), systemActor, undefined, ACTOR_EMAIL);
        const po = await detail(draft.slug, systemActor);
        const replaced = await replaceDraft(draft.slug, { ...draftBody(fixture.qc), expected_version: po.version }, systemActor, undefined, ACTOR_EMAIL);
        expect(replaced.destination_warehouse).toBeNull();
        expect(await storedDestination(draft.slug)).toBeNull();
    });

    test("an old PO keeps its stored destination readable after a replace that sends another slug", async () => {
        const draft = await createDraft(draftBody(), systemActor, undefined, ACTOR_EMAIL);
        const standard = await prisma.warehouse.findUniqueOrThrow({ where: { slug: fixture.standard }, select: { id: true } });
        await prisma.purchaseOrder.update({ where: { slug: draft.slug }, data: { destination_warehouse_id: standard.id } });
        const po = await detail(draft.slug, systemActor);
        const replaced = await replaceDraft(draft.slug, { ...draftBody(fixture.both), expected_version: po.version }, systemActor, undefined, ACTOR_EMAIL);
        expect(replaced.destination_warehouse?.slug).toBe(fixture.standard);
    });

    test("BR8 moved to the handover: a PO with a non-paired item still saves and submits without a destination", async () => {
        // KEPT RED (T9 part 2, N4): the paired FG of a KT RM exists on old RM rows only, and an old RM draft cannot be
        // created through the service any more. Listed in the T9 report for the owner of the legacy RM paths.
        const oldLine = (rm_slug: string) => ({ rm_slug, ordered_qty: 1, manual_qty: 1, manual_reason: "Destination fixture", unit_price: 1000, allocations: [] });
        const draft = await createDraft({ ...draftBody(fixture.fg), items: [oldLine(fixture.kt), oldLine(`${PREFIX}rm`.toLowerCase())] } as never, systemActor, undefined, ACTOR_EMAIL);
        const po = await detail(draft.slug, systemActor);
        await expect(submitPurchaseOrder(draft.slug, { expected_version: po.version }, systemActor, ACTOR_EMAIL)).resolves.toBeDefined();
        expect(draft.items?.find((item) => item.rm?.slug === fixture.kt)?.rm?.paired_fg).toMatchObject({ code: fixture.ktFg });
    });
});
