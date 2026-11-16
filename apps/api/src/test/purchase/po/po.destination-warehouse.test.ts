import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { createDraft, detail, replaceDraft } from "../../../modules/application/purchase/po/po.service.js";
import { submitCompleteDraft as submitPurchaseOrder } from "./po-gate.fixture.js";
import type { RequestUser } from "../../../types/index.js";
import { createRmItem, rmItems } from "../purchase-item.fixture.js";

// S05 Langkah 4: a PO destination must be a STANDARD RAW_MATERIAL warehouse; QC_INCOMING is not a destination.
const PREFIX = `PDW${Date.now().toString(36).slice(-6)}-`;
const ACTOR_EMAIL = "po-destination@example.test";
const systemActor: RequestUser = { id: "system", role: "staff", perms: [], email: ACTOR_EMAIL, is_system: true };
const fixture = { supplier: "", rm: "", standard: "", qc: "", fg: "", both: "", kt: "", fgOnly: "", general: "" };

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
    await prisma.supplierMaterial.deleteMany({ where: { supplier_id: { in: supplierIds } } });
    await prisma.supplier.deleteMany({ where: { id: { in: supplierIds } } });
    await rmItems.deleteMany({ where: { barcode: { startsWith: PREFIX } } });
    await prisma.warehouse.deleteMany({ where: { name: { startsWith: PREFIX } } });
}

beforeEach(async () => {
    await cleanup();
    const supplier = await prisma.supplier.create({ data: { code: PREFIX, slug: PREFIX.toLowerCase(), name: PREFIX, source: "LOCAL", updated_by: ACTOR_EMAIL } });
    const rm = await rmItems.create({ data: { slug: `${PREFIX}rm`.toLowerCase(), barcode: `${PREFIX}RM`, name: `${PREFIX}RM`, updated_by: ACTOR_EMAIL } });
    await prisma.supplierMaterial.create({ data: { supplier_id: supplier.id, currency: supplier.currency, raw_material_id: rm.id, unit_price: 1000, min_buy: 1, lead_time: 7, is_preferred: true } });
    const standard = await prisma.warehouse.create({ data: { slug: `${PREFIX}std`.toLowerCase(), name: `${PREFIX}standard`, type: ["RAW_MATERIAL"] } });
    const qc = await prisma.warehouse.create({ data: { slug: `${PREFIX}qc`.toLowerCase(), name: `${PREFIX}qc`, type: ["RAW_MATERIAL"], stock_role: "QC_INCOMING" } });
    const fg = await prisma.warehouse.create({ data: { slug: `${PREFIX}fg`.toLowerCase(), name: `${PREFIX}fg`, type: ["FINISH_GOODS"] } });
    const both = await prisma.warehouse.create({ data: { slug: `${PREFIX}both`.toLowerCase(), name: `${PREFIX}both`, type: ["RAW_MATERIAL", "FINISH_GOODS"] } });
    // IM15: a dual-role item and an FG-only item may go to an FG warehouse; an RM-only and a general item may not.
    const kt = await createRmItem({ slug: `${PREFIX}kt`.toLowerCase(), sku: `${PREFIX}KT`, name: `${PREFIX}KT`, roles: ["FG", "RM"], updated_by: ACTOR_EMAIL });
    const fgOnly = await createRmItem({ slug: `${PREFIX}fgo`.toLowerCase(), sku: `${PREFIX}FGO`, name: `${PREFIX}FGO`, roles: ["FG"], updated_by: ACTOR_EMAIL });
    const general = await createRmItem({ slug: `${PREFIX}gen`.toLowerCase(), sku: `${PREFIX}GEN`, name: `${PREFIX}GEN`, roles: [], updated_by: ACTOR_EMAIL });
    for (const extra of [kt, fgOnly, general]) {
        await prisma.supplierMaterial.create({ data: { supplier_id: supplier.id, currency: supplier.currency, raw_material_id: extra.id, unit_price: 1000, min_buy: 1, lead_time: 7, is_preferred: false } });
    }
    Object.assign(fixture, { supplier: supplier.slug, rm: rm.slug, standard: standard.slug, qc: qc.slug, fg: fg.slug, both: both.slug, kt: kt.slug, fgOnly: fgOnly.slug, general: general.slug });
});

afterEach(cleanup);

const draftBody = (destination: string) => ({
    supplier_slug: fixture.supplier,
    destination_warehouse_slug: destination,
    po_date: new Date(),
    items: [{ rm_slug: fixture.rm, ordered_qty: 1, manual_qty: 1, manual_reason: "Destination fixture", unit_price: 1000, allocations: [] }],
});

describe("PO destination warehouse role", () => {
    test("a STANDARD RAW_MATERIAL warehouse is a valid destination", async () => {
        const draft = await createDraft(draftBody(fixture.standard), systemActor, undefined, ACTOR_EMAIL);
        expect(draft.destination_warehouse?.slug).toBe(fixture.standard);
    });

    test("create rejects a QC_INCOMING destination", async () => {
        await expect(createDraft(draftBody(fixture.qc), systemActor, undefined, ACTOR_EMAIL)).rejects.toMatchObject({ statusCode: 422 });
        expect(await prisma.purchaseOrder.count({ where: { supplier: { code: PREFIX } } })).toBe(0);
    });

    test("replace rejects a QC_INCOMING destination", async () => {
        const draft = await createDraft(draftBody(fixture.standard), systemActor, undefined, ACTOR_EMAIL);
        const po = await detail(draft.slug, systemActor);
        await expect(replaceDraft(draft.slug, { ...draftBody(fixture.qc), expected_version: po.version }, systemActor, undefined, ACTOR_EMAIL))
            .rejects.toMatchObject({ statusCode: 422 });
        expect((await detail(draft.slug, systemActor)).destination_warehouse?.slug).toBe(fixture.standard);
    });
});

describe("PO destination FG warehouse for Kertas Tester (README BR1, BR2)", () => {
    const ktBody = (destination: string, rmSlugs: string[] = [fixture.kt]) => ({
        ...draftBody(destination),
        items: rmSlugs.map((rm_slug) => ({ rm_slug, ordered_qty: 1, manual_qty: 1, manual_reason: "Destination fixture", unit_price: 1000, allocations: [] })),
    });

    test("AC1: a PO of paired RM only may go to an FG warehouse, saves, submits, and shows the pair", async () => {
        const draft = await createDraft(ktBody(fixture.fg), systemActor, undefined, ACTOR_EMAIL);
        expect(draft.destination_warehouse?.slug).toBe(fixture.fg);
        expect(draft.items?.[0]?.rm).toMatchObject({ item_kind: "ROLE", fg_role: true });
        const po = await detail(draft.slug, systemActor);
        await expect(submitPurchaseOrder(draft.slug, { expected_version: po.version }, systemActor, ACTOR_EMAIL)).resolves.toBeDefined();
    });

    test("AB1: an FG warehouse with a non-paired item answers 422 PO_FG_DESTINATION_ITEM on create and replace", async () => {
        await expect(createDraft(ktBody(fixture.fg, [fixture.kt, fixture.rm]), systemActor, undefined, ACTOR_EMAIL))
            .rejects.toMatchObject({ statusCode: 422, code: "PO_FG_DESTINATION_ITEM" });
        const draft = await createDraft(ktBody(fixture.fg), systemActor, undefined, ACTOR_EMAIL);
        const po = await detail(draft.slug, systemActor);
        await expect(replaceDraft(draft.slug, { ...ktBody(fixture.fg, [fixture.kt, fixture.rm]), expected_version: po.version }, systemActor, undefined, ACTOR_EMAIL))
            .rejects.toMatchObject({ statusCode: 422, code: "PO_FG_DESTINATION_ITEM" });
    });

    test("BR2: submit rechecks the pair when it was removed after the draft", async () => {
        const draft = await createDraft(ktBody(fixture.fg), systemActor, undefined, ACTOR_EMAIL);
        const kt = await prisma.item.findUniqueOrThrow({ where: { slug: fixture.kt } });
        await prisma.finishGoodDetail.update({ where: { item_id: kt.id }, data: { removed_at: new Date() } });
        const po = await detail(draft.slug, systemActor);
        await expect(submitPurchaseOrder(draft.slug, { expected_version: po.version }, systemActor, ACTOR_EMAIL))
            .rejects.toMatchObject({ statusCode: 422, code: "PO_FG_DESTINATION_ITEM" });
    });

    test("AC19 (PO half): an FG-only item saves on an FG warehouse and shows fg_role; a general item is refused there", async () => {
        const draft = await createDraft(ktBody(fixture.fg, [fixture.fgOnly]), systemActor, undefined, ACTOR_EMAIL);
        expect(draft.items?.[0]?.rm).toMatchObject({ item_kind: "ROLE", fg_role: true });
        await expect(createDraft(ktBody(fixture.fg, [fixture.general]), systemActor, undefined, ACTOR_EMAIL))
            .rejects.toMatchObject({ statusCode: 422, code: "PO_FG_DESTINATION_ITEM" });
    });

    test("IM15, IM25: a PO line takes an RM-only, an FG-only, and a general item on an RM warehouse; fg_role tells them apart", async () => {
        const draft = await createDraft(ktBody(fixture.standard, [fixture.rm, fixture.fgOnly, fixture.general]), systemActor, undefined, ACTOR_EMAIL);
        const bySlug = new Map((draft.items ?? []).map((item) => [item.rm.slug, item.rm]));
        expect(bySlug.get(fixture.rm)).toMatchObject({ item_kind: "ROLE", fg_role: false });
        expect(bySlug.get(fixture.fgOnly)).toMatchObject({ item_kind: "ROLE", fg_role: true });
        expect(bySlug.get(fixture.general)).toMatchObject({ item_kind: "GENERAL", fg_role: false });
    });

    test("a warehouse that is RM and FG stays an RM destination and accepts any item", async () => {
        const draft = await createDraft(ktBody(fixture.both, [fixture.kt, fixture.rm]), systemActor, undefined, ACTOR_EMAIL);
        expect(draft.destination_warehouse?.slug).toBe(fixture.both);
    });
});

