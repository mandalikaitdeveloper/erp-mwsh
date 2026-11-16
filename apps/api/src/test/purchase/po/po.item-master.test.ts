import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { amendPurchaseOrder } from "../../../modules/application/purchase/po/amend/amend.service.js";
import { cancelPurchaseOrder, createDraft, detail, replaceDraft } from "../../../modules/application/purchase/po/po.service.js";
import type { RequestUser } from "../../../types/index.js";
import { approveAndClearChoices as approvePurchaseOrder, submitCompleteDraft as submitPurchaseOrder } from "./po-gate.fixture.js";
import { createRmItem, rmItems } from "../purchase-item.fixture.js";

// Plan T16 (IM9, IM15, IM25, AC9, AC19 PO half): a PO line references an item of any kind; a DISCONTINUE
// item cannot enter a new line; an item with the FG role takes whole quantities on create, amend, and cancel.

const RUN = Date.now().toString(36).slice(-6);
const PREFIX = `pim-${RUN}-`;
const ACTOR = "po-item-master@test.local";
const system: RequestUser = { id: "po-im-system", role: "superadmin", perms: [], is_system: true, email: ACTOR };
const slugs = { rm: `${PREFIX}rm`, fgOnly: `${PREFIX}fgo`, dual: `${PREFIX}dual`, general: `${PREFIX}gen`, discontinued: `${PREFIX}disc` };
let supplierId = 0;
let warehouseId = "";

async function cleanup(): Promise<void> {
    if (supplierId) {
        await prisma.purchaseOrderChange.deleteMany({ where: { po: { supplier_id: supplierId } } });
        await prisma.purchaseApprovalCorrection.deleteMany({ where: { approval: { purchase_order: { supplier_id: supplierId } } } });
        await prisma.purchaseApproval.deleteMany({ where: { purchase_order: { supplier_id: supplierId } } });
        await prisma.pOWorkOrderAllocation.deleteMany({ where: { po_item: { po: { supplier_id: supplierId } } } });
        await prisma.purchaseOrderItem.deleteMany({ where: { po: { supplier_id: supplierId } } });
        await prisma.purchaseOrder.deleteMany({ where: { supplier_id: supplierId } });
        await prisma.supplierMaterial.deleteMany({ where: { supplier_id: supplierId } });
        await prisma.supplier.delete({ where: { id: supplierId } });
        supplierId = 0;
    }
    await rmItems.deleteMany({ where: { slug: { startsWith: PREFIX } } });
    if (warehouseId) { await prisma.warehouse.deleteMany({ where: { id: warehouseId } }); warehouseId = ""; }
}

beforeEach(async () => {
    await cleanup();
    const supplier = await prisma.supplier.create({ data: { code: `PIM${RUN}`, slug: `${PREFIX}sup`, name: "PO Item Master Supplier", source: "LOCAL", currency: "IDR", updated_by: ACTOR } });
    supplierId = supplier.id;
    const items = [
        await createRmItem({ slug: slugs.rm, sku: `${PREFIX}RM`.toUpperCase(), name: "Only RM", roles: ["RM"] }),
        await createRmItem({ slug: slugs.fgOnly, sku: `${PREFIX}FGO`.toUpperCase(), name: "Only FG", roles: ["FG"] }),
        await createRmItem({ slug: slugs.dual, sku: `${PREFIX}DUAL`.toUpperCase(), name: "FG and RM", roles: ["FG", "RM"] }),
        await createRmItem({ slug: slugs.general, sku: `${PREFIX}GEN`.toUpperCase(), name: "General", roles: [] }),
        await createRmItem({ slug: slugs.discontinued, sku: `${PREFIX}DISC`.toUpperCase(), name: "Discontinued", roles: ["RM"], status: "DISCONTINUE" }),
    ];
    await prisma.supplierMaterial.createMany({ data: items.map((item) => ({ supplier_id: supplierId, currency: "IDR" as const, raw_material_id: item.id, unit_price: 1000, is_preferred: false })) });
    warehouseId = (await prisma.warehouse.create({ data: { slug: `${PREFIX}wh`, name: "PO IM WH", type: ["RAW_MATERIAL"], updated_by: ACTOR } })).id;
});
afterEach(cleanup);

const line = (rm_slug: string, ordered_qty: number) => ({ rm_slug, ordered_qty, manual_qty: ordered_qty, manual_reason: "Item master fixture", unit_price: 1000, allocations: [] });
const draftOf = (items: ReturnType<typeof line>[]) => createDraft({ supplier_slug: `${PREFIX}sup`, po_date: new Date(), items }, system, undefined, ACTOR);

async function orderedWith(items: ReturnType<typeof line>[]) {
    const draft = await draftOf(items);
    await prisma.purchaseOrder.update({ where: { slug: draft.slug }, data: { destination_warehouse_id: warehouseId } });
    const submitted = await submitPurchaseOrder(draft.slug, { expected_version: draft.version }, system, ACTOR);
    const approved = await approvePurchaseOrder(draft.slug, { expected_version: submitted.version, expected_exchange_rate_history_id: null }, system, "approver@test.local");
    const poItems = await prisma.purchaseOrderItem.findMany({ where: { po: { slug: draft.slug } }, include: { rm: { select: { slug: true } } } });
    return { slug: draft.slug, version: approved.version, bySlug: new Map(poItems.map((row) => [row.rm.slug, row])) };
}

describe("PO line item kinds (IM15, IM25)", () => {
    test("a PO takes RM-only, FG-only, dual-role, and general lines in one draft; detail shows item_kind and fg_role", async () => {
        const draft = await draftOf([slugs.rm, slugs.fgOnly, slugs.dual, slugs.general].map((slug) => line(slug, 3)));
        const read = await detail(draft.slug, system);
        const rm = new Map((read.items ?? []).map((row) => [row.rm.slug, row.rm]));
        expect(rm.get(slugs.rm)).toMatchObject({ item_kind: "ROLE", fg_role: false });
        expect(rm.get(slugs.fgOnly)).toMatchObject({ item_kind: "ROLE", fg_role: true });
        expect(rm.get(slugs.dual)).toMatchObject({ item_kind: "ROLE", fg_role: true });
        expect(rm.get(slugs.general)).toMatchObject({ item_kind: "GENERAL", fg_role: false });
    });

    test("IM25: an item whose role rows are all removed is still ROLE; GENERAL means no role row ever", async () => {
        const draft = await draftOf([slugs.rm, slugs.dual].map((slug) => line(slug, 3)));
        const itemIds = (await prisma.item.findMany({ where: { slug: { in: [slugs.rm, slugs.dual] } }, select: { id: true } })).map((row) => row.id);
        await prisma.rawMaterialDetail.updateMany({ where: { item_id: { in: itemIds } }, data: { removed_at: new Date() } });
        await prisma.finishGoodDetail.updateMany({ where: { item_id: { in: itemIds } }, data: { removed_at: new Date() } });
        const rm = new Map(((await detail(draft.slug, system)).items ?? []).map((row) => [row.rm.slug, row.rm]));
        expect(rm.get(slugs.rm)).toMatchObject({ item_kind: "ROLE", fg_role: false });
        expect(rm.get(slugs.dual)).toMatchObject({ item_kind: "ROLE", fg_role: false });
    });

    test("a legacy RM slug resolves to its item (IM18)", async () => {
        const item = await prisma.item.findUniqueOrThrow({ where: { slug: slugs.rm } });
        const legacy = `${PREFIX}old-rm`;
        await prisma.itemLegacyRef.create({ data: { source_id: `${PREFIX}ref`, source: "RM", source_slug: legacy, source_code: "OLD", item_id: item.id } });
        try {
            const draft = await draftOf([line(legacy, 2)]);
            expect((await detail(draft.slug, system)).items?.[0]?.rm.slug).toBe(slugs.rm);
        } finally {
            await prisma.itemLegacyRef.deleteMany({ where: { source_id: `${PREFIX}ref` } });
        }
    });

    test("an unknown slug and an item in Trash are refused", async () => {
        await expect(draftOf([line(`${PREFIX}missing`, 1)])).rejects.toMatchObject({ statusCode: 422 });
        await prisma.item.update({ where: { slug: slugs.rm }, data: { deleted_at: new Date() } });
        await expect(draftOf([line(slugs.rm, 1)])).rejects.toMatchObject({ statusCode: 422 });
    });
});

describe("AC9: a DISCONTINUE item (IM15)", () => {
    test("create answers 422 ITEM_DISCONTINUED and writes no PO", async () => {
        await expect(draftOf([line(slugs.rm, 1), line(slugs.discontinued, 1)])).rejects.toMatchObject({ statusCode: 422, code: "ITEM_DISCONTINUED" });
        expect(await prisma.purchaseOrder.count({ where: { supplier_id: supplierId } })).toBe(0);
    });

    test("replace refuses a new DISCONTINUE line; an open PO keeps the line it already holds", async () => {
        const draft = await draftOf([line(slugs.rm, 2)]);
        const po = await detail(draft.slug, system);
        await expect(replaceDraft(draft.slug, { supplier_slug: `${PREFIX}sup`, po_date: new Date(), expected_version: po.version, items: [line(slugs.rm, 2), line(slugs.discontinued, 1)] }, system, undefined, ACTOR))
            .rejects.toMatchObject({ statusCode: 422, code: "ITEM_DISCONTINUED" });

        await prisma.item.update({ where: { slug: slugs.rm }, data: { status: "DISCONTINUE" } });
        const kept = await replaceDraft(draft.slug, { supplier_slug: `${PREFIX}sup`, po_date: new Date(), expected_version: po.version, items: [line(slugs.rm, 4)] }, system, undefined, ACTOR);
        expect(kept.items?.[0]?.ordered_qty).toBe(4);
    });
});

describe("IM9: whole quantities for an item with the FG role", () => {
    test("create refuses 2.5 for an FG-only and a dual-role item, and takes it for RM-only and general items", async () => {
        for (const slug of [slugs.fgOnly, slugs.dual]) {
            await expect(draftOf([line(slug, 2.5)])).rejects.toMatchObject({ statusCode: 422, code: "STOCK_QTY_NOT_WHOLE" });
        }
        expect(await prisma.purchaseOrder.count({ where: { supplier_id: supplierId } })).toBe(0);
        await expect(draftOf([line(slugs.rm, 2.5), line(slugs.general, 2.5)])).resolves.toBeDefined();
        await expect(draftOf([line(slugs.fgOnly, 2)])).resolves.toBeDefined();
    });

    test("replace refuses a fractional FG line", async () => {
        const draft = await draftOf([line(slugs.fgOnly, 2)]);
        const po = await detail(draft.slug, system);
        await expect(replaceDraft(draft.slug, { supplier_slug: `${PREFIX}sup`, po_date: new Date(), expected_version: po.version, items: [line(slugs.fgOnly, 2.5)] }, system, undefined, ACTOR))
            .rejects.toMatchObject({ statusCode: 422, code: "STOCK_QTY_NOT_WHOLE" });
    });

    test("amend refuses a fractional quantity of an FG line and keeps the PO", async () => {
        const po = await orderedWith([line(slugs.fgOnly, 6), line(slugs.rm, 6)]);
        const fgLine = po.bySlug.get(slugs.fgOnly)!;
        const rmLine = po.bySlug.get(slugs.rm)!;
        await expect(amendPurchaseOrder(po.slug, { expected_version: po.version, reason: "Pecahan", items: [{ item_slug: fgLine.slug, ordered_qty: 7.5 }] }, system, ACTOR))
            .rejects.toMatchObject({ statusCode: 422, code: "STOCK_QTY_NOT_WHOLE" });
        expect((await prisma.purchaseOrderItem.findUniqueOrThrow({ where: { id: fgLine.id } })).ordered_qty.toFixed(2)).toBe("6.00");

        const { data } = await amendPurchaseOrder(po.slug, { expected_version: po.version, reason: "RM pecahan boleh", items: [{ item_slug: rmLine.slug, ordered_qty: 7.5 }] }, system, ACTOR);
        expect(data.version).toBe(po.version + 1);
    });

    test("cancel refuses a fractional cancel quantity of an FG line and takes a whole one", async () => {
        const po = await orderedWith([line(slugs.fgOnly, 6)]);
        const fgLine = po.bySlug.get(slugs.fgOnly)!;
        const cancellation = (qty: number) => ({ item_slug: fgLine.slug, cancel_qty: qty, manual_cancel_qty: qty, allocation_cancellations: [] });
        await expect(cancelPurchaseOrder(po.slug, { expected_version: po.version, reason: "Pecahan", cancellations: [cancellation(1.5)] }, system, ACTOR))
            .rejects.toMatchObject({ statusCode: 422, code: "STOCK_QTY_NOT_WHOLE" });
        const cancelled = await cancelPurchaseOrder(po.slug, { expected_version: po.version, reason: "Bulat", cancellations: [cancellation(2)] }, system, ACTOR);
        expect(cancelled.version).toBe(po.version + 1);
    });
});
