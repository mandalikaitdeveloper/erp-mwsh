import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { createDraft as createDraftService, readCompletenessInput, replaceDraft as replaceDraftService } from "../../../modules/application/purchase/po/po.service.js";
import { poItemFixture, type PoItemRef } from "./po-item.fixture.js";
import type { RequestUser } from "../../../types/index.js";

const ACTOR = "po-currency@test.local";
const SUPPLIER_SLUG = "po-cur-supplier";
const fixture = poItemFixture("POCUR-");
let IDR_RM: PoItemRef;
let USD_RM: PoItemRef;
const systemActor: RequestUser = { id: "po-currency-actor", role: "staff", perms: [], email: ACTOR, is_system: true };
const createDraft = (data: Parameters<typeof createDraftService>[0]) => createDraftService(data, systemActor, undefined, ACTOR);
const replaceDraft = (slug: string, data: Parameters<typeof replaceDraftService>[1]) => replaceDraftService(slug, data, systemActor, undefined, ACTOR);

const NOW = new Date();
const inMonth = (day: number): Date => new Date(Date.UTC(NOW.getUTCFullYear(), NOW.getUTCMonth(), day));
const usdDraft = (items: Array<{ rm: PoItemRef; unit_price: number; sync_master_price?: boolean }>) => ({
    supplier_slug: SUPPLIER_SLUG, po_date: inMonth(11), currency: "USD" as const, exchange_rate: 16000, exchange_rate_date: inMonth(10),
    items: items.map(({ rm, ...line }) => fixture.itemLine(rm, { ordered_qty: 1, manual_qty: 1, allocations: [], ...line })),
});
const linkOf = (itemId: string) => prisma.itemSupplier.findFirstOrThrow({ where: { item_id: itemId } });

let supplierId = 0;

async function cleanup() {
    await prisma.purchaseTrackingPoEta.deleteMany({ where: { po: { supplier: { slug: SUPPLIER_SLUG } } } });
    await prisma.purchaseOrderChange.deleteMany({ where: { po: { supplier: { slug: SUPPLIER_SLUG } } } });
    await prisma.purchaseOrderItem.deleteMany({ where: { po: { supplier: { slug: SUPPLIER_SLUG } } } });
    await prisma.purchaseOrder.deleteMany({ where: { supplier: { slug: SUPPLIER_SLUG } } });
    await fixture.cleanup();
    await prisma.supplier.deleteMany({ where: { slug: SUPPLIER_SLUG } });
}

beforeEach(async () => {
    await cleanup();
    const supplier = await prisma.supplier.create({
        data: { code: "PO-CUR-SUP", slug: SUPPLIER_SLUG, name: "PO Currency Supplier", source: "LOCAL", currency: "IDR", updated_by: ACTOR },
    });
    supplierId = supplier.id;
    IDR_RM = await fixture.createItem("POCUR-IDR");
    USD_RM = await fixture.createItem("POCUR-USD");
    await fixture.linkSupplier(IDR_RM.id, supplierId, 185000, "IDR");
    await fixture.linkSupplier(USD_RM.id, supplierId, 12.5, "USD");
});
afterEach(cleanup);

async function masterPrices(poSlug: string): Promise<Record<string, number | undefined>> {
    return prisma.$transaction(async (tx) => {
        const po = await tx.purchaseOrder.findUniqueOrThrow({ where: { slug: poSlug }, include: { items: true } });
        const input = await readCompletenessInput(tx, po, po.items, { activeRmIds: new Set(po.items.map((item) => item.item_id ?? "")), woOpenQty: new Map() });
        const rmBySlug = new Map(po.items.map((item) => [item.slug, item.item_id]));
        return Object.fromEntries(input.items.map((item) => [rmBySlug.get(item.slug)!, item.masterPrice?.toNumber()]));
    });
}

describe("BR6: per-line master price by link currency", () => {
    test("AC7: a USD draft with an IDR link saves with a manual price and the line has no master price", async () => {
        const po = await createDraft(usdDraft([{ rm: IDR_RM, unit_price: 11 }]));

        expect(po.currency).toBe("USD");
        expect(await masterPrices(po.slug)).toEqual({ [IDR_RM.id]: undefined });
    });

    test("AC7a: an IDR supplier with a USD link gives the USD line its master price on a USD draft", async () => {
        const po = await createDraft(usdDraft([{ rm: USD_RM, unit_price: 12.5 }, { rm: IDR_RM, unit_price: 11 }]));

        expect(await masterPrices(po.slug)).toEqual({ [USD_RM.id]: 12.5, [IDR_RM.id]: undefined });
    });
});

describe("BR7: sync_master_price writes the price and the PO currency", () => {
    test("AC8: a USD draft line with sync makes the IDR link USD with the line price", async () => {
        await createDraft(usdDraft([{ rm: IDR_RM, unit_price: 11.25, sync_master_price: true }]));

        const link = await linkOf(IDR_RM.id);
        expect([link.currency, Number(link.unit_price)]).toEqual(["USD", 11.25]);
    });

    test("AC8: a replace of an IDR draft into USD with sync writes USD to the link", async () => {
        const po = await createDraft({ supplier_slug: SUPPLIER_SLUG, po_date: inMonth(11), items: [fixture.itemLine(IDR_RM, { ordered_qty: 1, manual_qty: 1, unit_price: 185000, allocations: [] })] });

        await replaceDraft(po.slug, { ...usdDraft([{ rm: IDR_RM, unit_price: 11.5, sync_master_price: true }]), expected_version: po.version });

        const link = await linkOf(IDR_RM.id);
        expect([link.currency, Number(link.unit_price)]).toEqual(["USD", 11.5]);
    });

    test("an IDR draft line with sync on a USD link writes IDR back to the link", async () => {
        await createDraft({ supplier_slug: SUPPLIER_SLUG, po_date: inMonth(11), items: [fixture.itemLine(USD_RM, { ordered_qty: 1, manual_qty: 1, unit_price: 190000, sync_master_price: true, allocations: [] })] });

        const link = await linkOf(USD_RM.id);
        expect([link.currency, Number(link.unit_price)]).toEqual(["IDR", 190000]);
    });
});
