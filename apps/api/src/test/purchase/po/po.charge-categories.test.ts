import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { resolveChargeCategories } from "../../../modules/application/purchase/po/po.service.js";
import { LEGACY_CHARGE_CATEGORY_SLUG } from "../../setup.js";

const PREFIX = "cc-resolve-";
const ACTOR = "cc-resolve@test.local";
let supplierId = 0;
let activeId = 0;
let inactiveId = 0;
let poId = "";

async function cleanup() {
    if (supplierId) {
        await prisma.purchaseOrderCharge.deleteMany({ where: { po: { supplier_id: supplierId } } });
        await prisma.purchaseOrder.deleteMany({ where: { supplier_id: supplierId } });
        await prisma.supplier.delete({ where: { id: supplierId } });
        supplierId = 0;
    }
    await prisma.purchaseChargeCategory.deleteMany({ where: { slug: { startsWith: PREFIX } } });
}
beforeEach(async () => {
    await cleanup();
    activeId = (await prisma.purchaseChargeCategory.create({ data: { slug: `${PREFIX}active`, name: "CC Resolve Active", treatment: "LANDED_COST", billed_by: "THIRD_PARTY" } })).id;
    inactiveId = (await prisma.purchaseChargeCategory.create({ data: { slug: `${PREFIX}inactive`, name: "CC Resolve Inactive", treatment: "INPUT_VAT", billed_by: "SUPPLIER", is_active: false } })).id;
    const supplier = await prisma.supplier.create({ data: { code: "CC-RES-SUP", slug: `${PREFIX}supplier`, name: "CC Resolve Supplier", source: "LOCAL", currency: "IDR", updated_by: ACTOR } });
    supplierId = supplier.id;
    const po = await prisma.purchaseOrder.create({ data: {
        slug: `${PREFIX}po`, supplier_id: supplier.id, source: "MANUAL", currency: "IDR", exchange_rate: 1, po_date: new Date("2026-10-01"),
        total_amount: 0, total_amount_idr: 0, supplier_payable_amount: 0, supplier_payable_amount_idr: 0, created_by: ACTOR, updated_by: ACTOR,
    } });
    poId = po.id;
    await prisma.purchaseOrderCharge.create({ data: { slug: `${PREFIX}charge`, po_id: po.id, label: "Old", charge_type: "FIXED", amount: 1, amount_idr: 1, sort_order: 0, category_id: inactiveId, treatment: "INPUT_VAT", billed_by: "SUPPLIER" } });
});
afterEach(cleanup);

const input = (category_slug: string) => ({ label: "X", charge_type: "FIXED" as const, fixed_amount: 10, category_slug });

describe("resolveChargeCategories", () => {
    test("attaches the master snapshot to each input in order", async () => {
        const resolved = await prisma.$transaction((tx) => resolveChargeCategories(tx, [input(`${PREFIX}active`), input(LEGACY_CHARGE_CATEGORY_SLUG)]));
        expect(resolved.map((charge) => charge.category)).toEqual([
            { id: activeId, treatment: "LANDED_COST", billed_by: "THIRD_PARTY" },
            expect.objectContaining({ treatment: "LANDED_COST", billed_by: "SUPPLIER" }),
        ]);
    });
    test("unknown slug → validation error on charges.<i>.category_slug", async () => {
        await expect(prisma.$transaction((tx) => resolveChargeCategories(tx, [input(`${PREFIX}active`), input("does-not-exist")])))
            .rejects.toMatchObject({ statusCode: 422, details: [{ path: ["charges", 1, "category_slug"], message: "Jenis biaya tidak ditemukan" }] });
    });
    test("inactive slug is rejected for a new PO but accepted when this PO already uses it", async () => {
        await expect(prisma.$transaction((tx) => resolveChargeCategories(tx, [input(`${PREFIX}inactive`)])))
            .rejects.toMatchObject({ statusCode: 422, details: [{ path: ["charges", 0, "category_slug"], message: "Jenis biaya sudah nonaktif" }] });
        const resolved = await prisma.$transaction((tx) => resolveChargeCategories(tx, [input(`${PREFIX}inactive`)], poId));
        expect(resolved[0]?.category.id).toBe(inactiveId);
    });
});
