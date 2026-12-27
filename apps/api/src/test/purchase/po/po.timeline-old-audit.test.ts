import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import type { Prisma } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import { detail } from "../../../modules/application/purchase/po/po.service.js";
import type { RequestUser } from "../../../types/index.js";
import { poItemFixture, type PoItemRef } from "./po-item.fixture.js";

// S12e (release BR22, AC36–AC38, AB7): the PO detail reads an AMENDED audit item entry that `main` wrote
// as {item_slug, rm_name, unit_price, ordered_qty?}. The SKU and unit come from the line snapshot of the same PO.

const RUN = Date.now().toString(36).slice(-6);
const CODE = `POA${RUN}`;
const SLUG = `poa-${RUN}`;
const ACTOR = "poa@test.local";
const fixture = poItemFixture(`POA${RUN}-`);
const system: RequestUser = { id: "system", role: "staff", perms: [], email: ACTOR, is_system: true };
let supplierId = 0;
let item: PoItemRef;

async function cleanup(): Promise<void> {
    const pos = await prisma.purchaseOrder.findMany({ where: { supplier: { code: CODE } }, select: { id: true } });
    const poIds = pos.map((po) => po.id);
    await prisma.purchaseTrackingPoEta.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrderChange.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrderItem.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrder.deleteMany({ where: { id: { in: poIds } } });
    await fixture.cleanup();
    await prisma.supplier.deleteMany({ where: { code: CODE } });
}

async function draftWithLine(suffix: string, sku: string, unitName: string): Promise<{ slug: string; id: string; lineSlug: string }> {
    const po = await prisma.purchaseOrder.create({
        data: {
            slug: `${SLUG}-${suffix}`, supplier_id: supplierId, source: "MANUAL", status: "DRAFT", currency: "IDR",
            exchange_rate: 1, po_date: new Date("2026-11-10T00:00:00.000Z"), total_amount: 1000, total_amount_idr: 1000,
            supplier_payable_amount: 1000, supplier_payable_amount_idr: 1000, created_by: ACTOR, updated_by: ACTOR,
        },
    });
    const line = await prisma.purchaseOrderItem.create({
        data: {
            slug: `${po.slug}-line`, po_id: po.id, item_id: item.id, item_type: "RM", unit_id: item.unitId,
            item_unit_ratio_n: 1, item_unit_ratio_d: 1, rm_code_snapshot: sku, rm_name_snapshot: `name ${sku}`,
            rm_uom_snapshot: unitName, ordered_qty: 1, manual_qty: 0, unit_price: 1000,
        },
    });
    return { slug: po.slug, id: po.id, lineSlug: line.slug };
}

async function amended(poId: string, before: Prisma.InputJsonValue, after: Prisma.InputJsonValue): Promise<void> {
    await prisma.purchaseOrderChange.create({
        data: { po_id: poId, type: "AMENDED", reason: "Koreksi harga dari main", before, after, created_by: ACTOR },
    });
}

beforeEach(async () => {
    await cleanup();
    const supplier = await prisma.supplier.create({ data: { code: CODE, slug: SLUG, name: `POA ${RUN}`, source: "LOCAL", currency: "IDR" } });
    supplierId = supplier.id;
    item = await fixture.createItem(`POA${RUN}-RM`);
});
afterAll(cleanup);

describe("S12e BR22: AMENDED audit entries written by main", () => {
    test("AC36: an old entry shows the line SKU and unit snapshots and the old name; the stored row is unchanged", async () => {
        const po = await draftWithLine("p", "STK-X", "Pcs");
        const oldAfter = { version: 3, expected_delivery_date: null, items: [{ item_slug: po.lineSlug, rm_name: "STICKER X", unit_price: 2.3 }] };
        await amended(po.id, { version: 2, expected_delivery_date: null }, oldAfter);

        const response = await detail(po.slug, system);

        const entry = response.timeline?.find((row) => row.type === "AMENDED");
        expect(entry?.after).toMatchObject({ items: [{ item_slug: po.lineSlug, sku: "STK-X", item_name: "STICKER X", unit_name: "Pcs", unit_price: 2.3 }] });
        const stored = await prisma.purchaseOrderChange.findFirstOrThrow({ where: { po_id: po.id, type: "AMENDED" } });
        expect(stored.after).toEqual(oldAfter);
    });

    test("AC36: an old entry keeps its ordered quantity", async () => {
        const po = await draftWithLine("q", "STK-Q", "KG");
        await amended(po.id,
            { version: 2, expected_delivery_date: null, items: [{ item_slug: po.lineSlug, rm_name: "Q", unit_price: 1, ordered_qty: 5 }] },
            { version: 3, expected_delivery_date: null, items: [{ item_slug: po.lineSlug, rm_name: "Q", unit_price: 1, ordered_qty: 7 }] });

        const response = await detail(po.slug, system);

        const entry = response.timeline?.find((row) => row.type === "AMENDED");
        expect(entry?.before).toMatchObject({ items: [{ sku: "STK-Q", unit_name: "KG", ordered_qty: 5 }] });
        expect(entry?.after).toMatchObject({ items: [{ sku: "STK-Q", unit_name: "KG", ordered_qty: 7 }] });
    });

    test("AC37: an old entry whose slug no line of the PO has shows the name with empty SKU and unit", async () => {
        const po = await draftWithLine("r", "STK-R", "Pcs");
        await amended(po.id, { version: 2, expected_delivery_date: null },
            { version: 3, expected_delivery_date: null, items: [{ item_slug: "gone-line", rm_name: "Y", unit_price: 1 }] });

        const response = await detail(po.slug, system);

        const entry = response.timeline?.find((row) => row.type === "AMENDED");
        expect(entry?.after).toMatchObject({ items: [{ item_slug: "gone-line", sku: "", item_name: "Y", unit_name: "", unit_price: 1 }] });
    });

    test("AB7: an old entry that names a line of another PO takes no snapshot of that PO", async () => {
        const other = await draftWithLine("other", "STK-OTHER", "Box");
        const po = await draftWithLine("s", "STK-S", "Pcs");
        await amended(po.id, { version: 2, expected_delivery_date: null },
            { version: 3, expected_delivery_date: null, items: [{ item_slug: other.lineSlug, rm_name: "Z", unit_price: 1 }] });

        const response = await detail(po.slug, system);

        const entry = response.timeline?.find((row) => row.type === "AMENDED");
        expect(entry?.after).toMatchObject({ items: [{ item_slug: other.lineSlug, sku: "", item_name: "Z", unit_name: "" }] });
    });

    test("AC38: an entry with neither rm_name nor item_name still refuses", async () => {
        const po = await draftWithLine("t", "STK-T", "Pcs");
        await amended(po.id, { version: 2, expected_delivery_date: null },
            { version: 3, expected_delivery_date: null, items: [{ item_slug: po.lineSlug, unit_price: 1 }] });

        await expect(detail(po.slug, system)).rejects.toThrow();
    });
});
