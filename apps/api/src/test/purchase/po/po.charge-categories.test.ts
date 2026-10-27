import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { resolveChargeCategories } from "../../../modules/application/purchase/internal/purchase-order.shared.js";
import * as chargeCategoryService from "../../../modules/application/master/charge-category/charge-category.service.js";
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
    test("a PO keeps its own snapshot when Accounting re-classifies a category it already uses", async () => {
        await prisma.purchaseChargeCategory.update({ where: { id: inactiveId }, data: { is_active: true, treatment: "PREPAID_TAX", billed_by: "THIRD_PARTY" } });
        const samePo = await prisma.$transaction((tx) => resolveChargeCategories(tx, [input(`${PREFIX}inactive`)], poId));
        expect(samePo[0]?.category).toEqual({ id: inactiveId, treatment: "INPUT_VAT", billed_by: "SUPPLIER" });
        const newPo = await prisma.$transaction((tx) => resolveChargeCategories(tx, [input(`${PREFIX}inactive`)]));
        expect(newPo[0]?.category).toEqual({ id: inactiveId, treatment: "PREPAID_TAX", billed_by: "THIRD_PARTY" });
    });
    test("a concurrent master delete waits for a PO write that resolved the category, then reports it in use", async () => {
        let release!: () => void;
        const gate = new Promise<void>((resolve) => { release = resolve; });
        let markResolved!: () => void;
        const resolvedSignal = new Promise<void>((resolve) => { markResolved = resolve; });
        const write = prisma.$transaction(async (tx) => {
            const [charge] = await resolveChargeCategories(tx, [input(`${PREFIX}active`)]);
            markResolved();
            await gate;
            await tx.purchaseOrderCharge.create({ data: {
                slug: `${PREFIX}race`, po_id: poId, label: "Race", charge_type: "FIXED", amount: 1, amount_idr: 1, sort_order: 1,
                category_id: charge!.category.id, treatment: charge!.category.treatment, billed_by: charge!.category.billed_by,
            } });
        }, { timeout: 20_000 });
        await resolvedSignal;
        const removal = chargeCategoryService.remove(activeId, ACTOR);
        const removalOutcome = removal.then(() => "deleted", (error: { statusCode?: number; code?: string }) => `${error.statusCode}:${error.code}`);
        await new Promise((resolve) => setTimeout(resolve, 300));
        release();
        await write;
        expect(await removalOutcome).toBe("409:CHARGE_CATEGORY_IN_USE");
    });
});
