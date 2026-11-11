import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as service from "../../../modules/application/master/charge-category/charge-category.service.js";

const PREFIX = "CC-SVC-";
const ACTOR = "charge-category-service@test.local";
let supplierId = 0;

async function cleanup(): Promise<void> {
    if (supplierId) {
        await prisma.purchaseOrderCharge.deleteMany({ where: { po: { supplier_id: supplierId } } });
        await prisma.purchaseOrder.deleteMany({ where: { supplier_id: supplierId } });
        await prisma.supplier.delete({ where: { id: supplierId } });
        supplierId = 0;
    }
    await prisma.purchaseChargeCategory.deleteMany({ where: { OR: [{ name: { startsWith: PREFIX } }, { slug: { startsWith: "cc-svc-fill-" } }] } });
}
beforeEach(cleanup);
afterEach(cleanup);

const body = (name: string) => ({ name: `${PREFIX}${name}`, treatment: "LANDED_COST" as const, billed_by: "THIRD_PARTY" as const });

describe("charge category service", () => {
    test("creates with a normalized unique slug and defaults", async () => {
        const created = await service.create(body("Freight"), ACTOR);
        expect(created).toMatchObject({ slug: "cc-svc-freight", is_active: true, is_system: false, default_charge_type: null, default_percent_value: null });
        const again = await service.create({ ...body("Freight"), name: `${PREFIX}Freight!` }, ACTOR);
        expect(again.slug).toBe("cc-svc-freight-2");
    });

    test("rejects a duplicate name with a 400", async () => {
        await service.create(body("Dup"), ACTOR);
        await expect(service.create(body("Dup"), ACTOR)).rejects.toMatchObject({ statusCode: 400, message: "Nama jenis biaya sudah digunakan" });
    });

    test("name uniqueness ignores letter case on create and rename", async () => {
        await service.create(body("Case"), ACTOR);
        await expect(service.create(body("CASE"), ACTOR)).rejects.toMatchObject({ statusCode: 400, message: "Nama jenis biaya sudah digunakan" });
        const other = await service.create(body("Other"), ACTOR);
        await expect(service.update(other.id, { name: `${PREFIX}case` }, ACTOR)).rejects.toMatchObject({ statusCode: 400, message: "Nama jenis biaya sudah digunakan" });
        await expect(service.update(other.id, { name: `${PREFIX}OTHER` }, ACTOR)).resolves.toMatchObject({ name: `${PREFIX}OTHER` });
    });

    test("lists active only when requested and sorts by name", async () => {
        await service.create({ ...body("Zeta"), is_active: false }, ACTOR);
        await service.create(body("Alpha"), ACTOR);
        const all = await service.list({ search: PREFIX, sortBy: "name", sortOrder: "asc", page: 1, take: 20 });
        expect(all.items.map((item) => item.name)).toEqual([`${PREFIX}Alpha`, `${PREFIX}Zeta`]);
        const active = await service.list({ search: PREFIX, is_active: true, page: 1, take: 20 });
        expect(active.items.map((item) => item.name)).toEqual([`${PREFIX}Alpha`]);
    });

    test("updates default percent only for PERCENT type and retires via is_active", async () => {
        const created = await service.create(body("PPN"), ACTOR);
        const updated = await service.update(created.id, { default_charge_type: "PERCENT", default_percent_value: 11, is_active: false }, ACTOR);
        expect(updated).toMatchObject({ default_charge_type: "PERCENT", default_percent_value: 11, is_active: false });
        await expect(service.update(created.id, { default_charge_type: "FIXED" }, ACTOR)).rejects.toMatchObject({ statusCode: 422, message: "Persentase default hanya untuk tipe Persentase" });
        const cleared = await service.update(created.id, { default_charge_type: "FIXED", default_percent_value: null }, ACTOR);
        expect(cleared).toMatchObject({ default_charge_type: "FIXED", default_percent_value: null });
    });

    test("system row: name/treatment/billed_by locked, is_active editable, delete refused", async () => {
        const legacy = await prisma.purchaseChargeCategory.findUniqueOrThrow({ where: { slug: "legacy-other" } });
        await expect(service.update(legacy.id, { name: `${PREFIX}Renamed` }, ACTOR)).rejects.toMatchObject({ statusCode: 409, code: "CHARGE_CATEGORY_SYSTEM" });
        await expect(service.remove(legacy.id, ACTOR)).rejects.toMatchObject({ statusCode: 409, code: "CHARGE_CATEGORY_SYSTEM" });
        const toggled = await service.update(legacy.id, { is_active: false }, ACTOR);
        expect(toggled.is_active).toBe(false);
        await service.update(legacy.id, { is_active: true }, ACTOR);
    });

    test("refuses the 201st active category and a reactivation past the limit (409 CHARGE_CATEGORY_LIMIT)", async () => {
        const existingActive = await prisma.purchaseChargeCategory.count({ where: { is_active: true } });
        const fill = 200 - existingActive;
        await prisma.purchaseChargeCategory.createMany({ data: Array.from({ length: fill }, (_, i) => ({ slug: `cc-svc-fill-${i}`, name: `${PREFIX}Fill ${i}`, treatment: "PERIOD_EXPENSE" as const, billed_by: "THIRD_PARTY" as const })) });
        await expect(service.create(body("Overflow"), ACTOR)).rejects.toMatchObject({ statusCode: 409, code: "CHARGE_CATEGORY_LIMIT" });
        const inactive = await service.create({ ...body("Sleeping"), is_active: false }, ACTOR);
        await expect(service.update(inactive.id, { is_active: true }, ACTOR)).rejects.toMatchObject({ statusCode: 409, code: "CHARGE_CATEGORY_LIMIT" });
        await expect(service.update(inactive.id, { name: `${PREFIX}Sleeping 2` }, ACTOR)).resolves.toMatchObject({ is_active: false });
    });

    test("two concurrent creates at 199 active yield exactly one 409 and 200 active (advisory lock)", async () => {
        const existingActive = await prisma.purchaseChargeCategory.count({ where: { is_active: true } });
        await prisma.purchaseChargeCategory.createMany({ data: Array.from({ length: 199 - existingActive }, (_, i) => ({ slug: `cc-svc-fill-${i}`, name: `${PREFIX}Fill ${i}`, treatment: "PERIOD_EXPENSE" as const, billed_by: "THIRD_PARTY" as const })) });
        const results = await Promise.allSettled([service.create(body("Race A"), ACTOR), service.create(body("Race B"), ACTOR)]);
        expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
        expect(results.filter((r) => r.status === "rejected" && (r.reason as { code?: string }).code === "CHARGE_CATEGORY_LIMIT")).toHaveLength(1);
        expect(await prisma.purchaseChargeCategory.count({ where: { is_active: true } })).toBe(200);
    });

    test("a name-only update never re-activates a category that was deactivated meanwhile (no is_active rewrite)", async () => {
        const existingActive = await prisma.purchaseChargeCategory.count({ where: { is_active: true } });
        await prisma.purchaseChargeCategory.createMany({ data: Array.from({ length: 199 - existingActive }, (_, i) => ({ slug: `cc-svc-fill-${i}`, name: `${PREFIX}Fill ${i}`, treatment: "PERIOD_EXPENSE" as const, billed_by: "THIRD_PARTY" as const })) });
        const a = await service.create(body("Active A"), ACTOR); // 200 active
        await service.update(a.id, { is_active: false }, ACTOR); // 199
        await service.create(body("Filler B"), ACTOR); // 200 again
        const renamed = await service.update(a.id, { name: `${PREFIX}Active A renamed` }, ACTOR);
        expect(renamed.is_active).toBe(false);
        expect(await prisma.purchaseChargeCategory.count({ where: { is_active: true } })).toBe(200);
    });

    test("concurrent name update and create at 199 active serialize on the capacity lock", async () => {
        const existingActive = await prisma.purchaseChargeCategory.count({ where: { is_active: true } });
        await prisma.purchaseChargeCategory.createMany({ data: Array.from({ length: 198 - existingActive }, (_, i) => ({ slug: `cc-svc-fill-${i}`, name: `${PREFIX}Fill ${i}`, treatment: "PERIOD_EXPENSE" as const, billed_by: "THIRD_PARTY" as const })) });
        const a = await service.create(body("Race A"), ACTOR); // 199
        const results = await Promise.allSettled([
            service.update(a.id, { name: `${PREFIX}Race A2` }, ACTOR),
            service.create(body("Race B"), ACTOR),
            service.create(body("Race C"), ACTOR),
        ]);
        expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(2);
        expect(await prisma.purchaseChargeCategory.count({ where: { is_active: true } })).toBe(200);
    });

    test("delete is refused while a PO charge references the category", async () => {
        const category = await service.create(body("Used"), ACTOR);
        const supplier = await prisma.supplier.create({ data: { code: "CC-SVC-SUP", slug: "cc-svc-supplier", name: "CC Supplier", source: "LOCAL", currency: "IDR", updated_by: ACTOR } });
        supplierId = supplier.id;
        const po = await prisma.purchaseOrder.create({ data: {
            slug: "cc-svc-po", supplier_id: supplier.id, source: "MANUAL", currency: "IDR", exchange_rate: 1, po_date: new Date("2026-10-01"),
            total_amount: 10, total_amount_idr: 10, subtotal_amount: 0, subtotal_amount_idr: 0, supplier_payable_amount: 0, supplier_payable_amount_idr: 0,
            created_by: ACTOR, updated_by: ACTOR,
        } });
        await prisma.purchaseOrderCharge.create({ data: { slug: "cc-svc-charge", po_id: po.id, label: "Freight", charge_type: "FIXED", amount: 10, amount_idr: 10, sort_order: 0, category_id: category.id, treatment: "LANDED_COST", billed_by: "THIRD_PARTY" } });
        await expect(service.remove(category.id, ACTOR)).rejects.toMatchObject({ statusCode: 409, code: "CHARGE_CATEGORY_IN_USE" });
        const unused = await service.create(body("Unused"), ACTOR);
        await expect(service.remove(unused.id, ACTOR)).resolves.toEqual({ deleted: 1 });
    });
});

// po-discount BR1, AC9: a partial update is checked on the merged row.
describe("charge category treatment DISCOUNT", () => {
    const validation = { statusCode: 422, code: "VALIDATION_ERROR" };

    test("create accepts DISCOUNT billed by the supplier and refuses it billed by a third party", async () => {
        const created = await service.create({ name: `${PREFIX}Diskon`, treatment: "DISCOUNT", billed_by: "SUPPLIER" }, ACTOR);

        expect(created).toMatchObject({ treatment: "DISCOUNT", billed_by: "SUPPLIER" });
        await expect(service.create({ name: `${PREFIX}Diskon Bea`, treatment: "DISCOUNT", billed_by: "THIRD_PARTY" }, ACTOR)).rejects.toMatchObject(validation);
    });

    test("a partial update that sets only the treatment of a THIRD_PARTY row to DISCOUNT is 422 and the row is unchanged", async () => {
        const category = await service.create({ name: `${PREFIX}Bea`, treatment: "LANDED_COST", billed_by: "THIRD_PARTY" }, ACTOR);

        await expect(service.update(category.id, { treatment: "DISCOUNT" }, ACTOR)).rejects.toMatchObject(validation);

        expect(await service.detail(category.id)).toMatchObject({ treatment: "LANDED_COST", billed_by: "THIRD_PARTY" });
    });

    test("a partial update that sets only billed_by of a DISCOUNT row to THIRD_PARTY is 422", async () => {
        const category = await service.create({ name: `${PREFIX}Diskon 2`, treatment: "DISCOUNT", billed_by: "SUPPLIER" }, ACTOR);

        await expect(service.update(category.id, { billed_by: "THIRD_PARTY" }, ACTOR)).rejects.toMatchObject(validation);
    });

    test("a partial update that sets the treatment of a SUPPLIER row to DISCOUNT saves", async () => {
        const category = await service.create({ name: `${PREFIX}Diskon 3`, treatment: "LANDED_COST", billed_by: "SUPPLIER" }, ACTOR);

        expect(await service.update(category.id, { treatment: "DISCOUNT" }, ACTOR)).toMatchObject({ treatment: "DISCOUNT", billed_by: "SUPPLIER" });
    });
});
