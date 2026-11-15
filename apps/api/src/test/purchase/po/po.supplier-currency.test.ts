import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { createDraft as createDraftService, readCompletenessInput, replaceDraft as replaceDraftService } from "../../../modules/application/purchase/po/po.service.js";
import type { RequestUser } from "../../../types/index.js";
import { rmItems } from "../purchase-item.fixture.js";

const ACTOR = "po-currency@test.local";
const SUPPLIER_SLUG = "po-cur-supplier";
const IDR_RM = { id: "rm-po-cur-idr", slug: "rm-po-cur-idr" };
const USD_RM = { id: "rm-po-cur-usd", slug: "rm-po-cur-usd" };
const systemActor: RequestUser = { id: "po-currency-actor", role: "staff", perms: [], email: ACTOR, is_system: true };
const createDraft = (data: Parameters<typeof createDraftService>[0]) => createDraftService(data, systemActor, undefined, ACTOR);
const replaceDraft = (slug: string, data: Parameters<typeof replaceDraftService>[1]) => replaceDraftService(slug, data, systemActor, undefined, ACTOR);

const NOW = new Date();
const inMonth = (day: number): Date => new Date(Date.UTC(NOW.getUTCFullYear(), NOW.getUTCMonth(), day));
const usdDraft = (items: Array<{ rm_slug: string; unit_price: number; sync_master_price?: boolean }>) => ({
    supplier_slug: SUPPLIER_SLUG, po_date: inMonth(11), currency: "USD" as const, exchange_rate: 16000, exchange_rate_date: inMonth(10),
    items: items.map((item) => ({ ordered_qty: 1, manual_qty: 1, allocations: [], ...item })),
});
const linkOf = (rmId: string) => prisma.supplierMaterial.findFirstOrThrow({ where: { raw_material_id: rmId } });

let supplierId = 0;

async function cleanup() {
    const rmIds = [IDR_RM.id, USD_RM.id];
    await prisma.purchaseOrderChange.deleteMany({ where: { po: { supplier: { slug: SUPPLIER_SLUG } } } });
    await prisma.purchaseOrderItem.deleteMany({ where: { rm_id: { in: rmIds } } });
    await prisma.purchaseOrder.deleteMany({ where: { supplier: { slug: SUPPLIER_SLUG } } });
    await prisma.supplierMaterial.deleteMany({ where: { raw_material_id: { in: rmIds } } });
    await rmItems.deleteMany({ where: { id: { in: rmIds } } });
    await prisma.supplier.deleteMany({ where: { slug: SUPPLIER_SLUG } });
}

beforeEach(async () => {
    await cleanup();
    const supplier = await prisma.supplier.create({
        data: { code: "PO-CUR-SUP", slug: SUPPLIER_SLUG, name: "PO Currency Supplier", source: "LOCAL", currency: "IDR", updated_by: ACTOR },
    });
    supplierId = supplier.id;
    for (const rm of [IDR_RM, USD_RM]) {
        await rmItems.create({ data: { ...rm, barcode: rm.slug.toUpperCase(), name: rm.slug, is_others: false, updated_by: ACTOR } });
    }
    await prisma.supplierMaterial.createMany({
        data: [
            { supplier_id: supplierId, raw_material_id: IDR_RM.id, unit_price: 185000, currency: "IDR", is_preferred: true },
            { supplier_id: supplierId, raw_material_id: USD_RM.id, unit_price: 12.5, currency: "USD", is_preferred: true },
        ],
    });
});
afterEach(cleanup);

async function masterPrices(poSlug: string): Promise<Record<string, number | undefined>> {
    return prisma.$transaction(async (tx) => {
        const po = await tx.purchaseOrder.findUniqueOrThrow({ where: { slug: poSlug }, include: { items: true } });
        const input = await readCompletenessInput(tx, po, po.items, { activeRmIds: new Set(po.items.map((item) => item.rm_id)), destination: "OK", woOpenQty: new Map() });
        const rmBySlug = new Map(po.items.map((item) => [item.slug, item.rm_id]));
        return Object.fromEntries(input.items.map((item) => [rmBySlug.get(item.slug)!, item.masterPrice?.toNumber()]));
    });
}

describe("BR6: per-line master price by link currency", () => {
    test("AC7: a USD draft with an IDR link saves with a manual price and the line has no master price", async () => {
        const po = await createDraft(usdDraft([{ rm_slug: IDR_RM.slug, unit_price: 11 }]));

        expect(po.currency).toBe("USD");
        expect(await masterPrices(po.slug)).toEqual({ [IDR_RM.id]: undefined });
    });

    test("AC7a: an IDR supplier with a USD link gives the USD line its master price on a USD draft", async () => {
        const po = await createDraft(usdDraft([{ rm_slug: USD_RM.slug, unit_price: 12.5 }, { rm_slug: IDR_RM.slug, unit_price: 11 }]));

        expect(await masterPrices(po.slug)).toEqual({ [USD_RM.id]: 12.5, [IDR_RM.id]: undefined });
    });
});

describe("BR7: sync_master_price writes the price and the PO currency", () => {
    test("AC8: a USD draft line with sync makes the IDR link USD with the line price", async () => {
        await createDraft(usdDraft([{ rm_slug: IDR_RM.slug, unit_price: 11.25, sync_master_price: true }]));

        const link = await linkOf(IDR_RM.id);
        expect([link.currency, Number(link.unit_price)]).toEqual(["USD", 11.25]);
    });

    test("AC8: a replace of an IDR draft into USD with sync writes USD to the link", async () => {
        const po = await createDraft({ supplier_slug: SUPPLIER_SLUG, po_date: inMonth(11), items: [{ rm_slug: IDR_RM.slug, ordered_qty: 1, manual_qty: 1, unit_price: 185000, allocations: [] }] });

        await replaceDraft(po.slug, { ...usdDraft([{ rm_slug: IDR_RM.slug, unit_price: 11.5, sync_master_price: true }]), expected_version: po.version });

        const link = await linkOf(IDR_RM.id);
        expect([link.currency, Number(link.unit_price)]).toEqual(["USD", 11.5]);
    });

    test("an IDR draft line with sync on a USD link writes IDR back to the link", async () => {
        await createDraft({ supplier_slug: SUPPLIER_SLUG, po_date: inMonth(11), items: [{ rm_slug: USD_RM.slug, ordered_qty: 1, manual_qty: 1, unit_price: 190000, sync_master_price: true, allocations: [] }] });

        const link = await linkOf(USD_RM.id);
        expect([link.currency, Number(link.unit_price)]).toEqual(["IDR", 190000]);
    });
});
