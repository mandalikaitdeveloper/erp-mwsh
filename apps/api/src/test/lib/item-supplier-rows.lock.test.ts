import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../config/prisma.js";
import { ForbiddenError } from "../../lib/errors.js";
import { resolveItemSupplierRows } from "../../lib/item-supplier-rows.js";

// IM19/D14: the supplier rows are locked FOR SHARE before the classification check, so a supplier that
// turns fragrance while the writer waits is checked on its committed, post-lock classification.

const CODE = "ISRLOCK";
const SLUG = "isr-lock-supplier";
const cleanup = () => prisma.supplier.deleteMany({ where: { code: CODE } });
beforeEach(cleanup);
afterAll(cleanup);

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe("resolveItemSupplierRows lock", () => {
    test("a supplier switched to fragrance while the writer waits is refused for an actor without fragrance access", async () => {
        const supplier = await prisma.supplier.create({
            data: { code: CODE, slug: SLUG, name: "ISR Lock", source: "LOCAL", currency: "IDR", is_fragrance: false, updated_by: "isr@test.local" },
        });
        let release: () => void = () => {};
        const gate = new Promise<void>((resolve) => { release = resolve; });
        let switched: () => void = () => {};
        const switchedAt = new Promise<void>((resolve) => { switched = resolve; });
        const holder = prisma.$transaction(async (tx) => {
            await tx.supplier.update({ where: { id: supplier.id }, data: { is_fragrance: true } });
            switched();
            await gate;
        });
        await switchedAt;

        const writer = prisma.$transaction((tx) => resolveItemSupplierRows(
            tx,
            [{ supplier_slug: SLUG, currency: "IDR", unit_price: 1 }],
            { can: (key) => key === "supplier:read" },
        ));
        const settled = writer.then(() => "done" as const, () => "done" as const);
        expect(await Promise.race([settled, sleep(300).then(() => "waiting" as const)])).toBe("waiting");
        release();
        await holder;

        await expect(writer).rejects.toBeInstanceOf(ForbiddenError);
    });
});
