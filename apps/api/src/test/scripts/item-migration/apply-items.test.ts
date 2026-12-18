import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { runApply } from "../../../../scripts/item-migration/apply.js";
import { createFgCategory, createItemRow, createRmCategory } from "./legacy-fixture.js";
import { csvOf, itemBySku, legacyCategoryNameCount, NOTHING_WRITTEN, resetApplyWorld, seedFg, seedPair, seedRm, stageOneTwoCounts } from "./apply-fixture.js";

beforeEach(resetApplyWorld);
afterEach(resetApplyWorld);

const output = (result: { lines: string[] }): string => result.lines.join("\n");

describe("runApply stage 1: items (BR1, BR2, BR4)", () => {
    test("AC1: an FG code and an RM barcode become an FG item and an RM item", async () => {
        await seedFg("GOR-30");
        await seedRm("BTL-30");

        const result = await runApply(prisma, { mapping: null });

        expect(result.exitCode).toBe(0);
        expect(await itemBySku("GOR-30")).toMatchObject({ type: "FG", status: "ACTIVE", deleted_at: null });
        expect(await itemBySku("BTL-30")).toMatchObject({ type: "RM", status: "ACTIVE", deleted_at: null });
    });

    test("AC2: a soft-deleted RM becomes an item in Trash with the same deleted_at", async () => {
        const deletedAt = new Date("2026-10-01T00:00:00.000Z");
        await seedRm("LBL-OLD", { deleted_at: deletedAt });
        await seedFg("FG-OLD", { deleted_at: deletedAt });

        await runApply(prisma, { mapping: null });

        expect((await itemBySku("LBL-OLD"))?.deleted_at?.toISOString()).toBe(deletedAt.toISOString());
        expect((await itemBySku("FG-OLD"))?.deleted_at?.toISOString()).toBe(deletedAt.toISOString());
    });

    test("AC3 (items part): a paired RM gets no item; one FG item holds the SKU", async () => {
        await seedPair("A30-GOR");

        await runApply(prisma, { mapping: null });

        expect(await prisma.item.findMany({ where: { sku: "A30-GOR" } })).toHaveLength(1);
        expect((await itemBySku("A30-GOR"))?.type).toBe("FG");
        expect(await prisma.item.count()).toBe(1);
    });

    test("AC8: FAVOURITE becomes ACTIVE; NEW_LAUNCHING and DISCONTINUE stay", async () => {
        await seedFg("FAV-50", { status: "FAVOURITE" });
        await seedFg("NEW-60", { status: "NEW_LAUNCHING" });
        await seedFg("OLD-70", { status: "DISCONTINUE" });

        await runApply(prisma, { mapping: null });

        expect((await itemBySku("FAV-50"))?.status).toBe("ACTIVE");
        expect((await itemBySku("NEW-60"))?.status).toBe("NEW_LAUNCHING");
        expect((await itemBySku("OLD-70"))?.status).toBe("DISCONTINUE");
    });

    test("a mapping file gives an RM without a barcode its SKU and a PENDING FG its status", async () => {
        const rm = await seedRm(null, { name: "Botol lama" });
        await seedFg("NEW-50", { status: "PENDING" });

        const result = await runApply(prisma, { mapping: csvOf(`SKU,RM,id:${rm.id},BTL-LAMA`, "STATUS,FG,NEW-50,NEW_LAUNCHING") });

        expect(result.exitCode).toBe(0);
        expect(await itemBySku("BTL-LAMA")).toMatchObject({ type: "RM", name: "Botol lama" });
        expect((await itemBySku("NEW-50"))?.status).toBe("NEW_LAUNCHING");
    });
});

describe("runApply stage 1: categories (BR5)", () => {
    test("AC10: FG category 'Botol' and RM category ' botol ' become one item category", async () => {
        const fgCategory = await createFgCategory("Botol");
        const rmCategory = await createRmCategory(" botol ");
        await seedFg("GOR-30", { category_id: fgCategory });
        await seedRm("BTL-30", { category_id: rmCategory });
        await createRmCategory("Tidak Dipakai");
        const legacyNames = await legacyCategoryNameCount();

        await runApply(prisma, { mapping: null });

        const botol = await prisma.itemCategory.findMany({ where: { name: "Botol" } });
        expect(botol).toHaveLength(1);
        expect((await itemBySku("GOR-30"))?.category_id).toBe(botol[0]!.id);
        expect((await itemBySku("BTL-30"))?.category_id).toBe(botol[0]!.id);
        expect(await prisma.itemCategory.count({ where: { name: "Tidak Dipakai" } })).toBe(1);
        expect(await prisma.itemCategory.count()).toBe(legacyNames);
        expect(await prisma.itemCategory.count({ where: { name: { in: ["Botol", "Tidak Dipakai"] } } })).toBe(2);
    });

    test("two names with the same slug get two categories with different slugs", async () => {
        const first = await createFgCategory("Tutup A/B");
        const second = await createFgCategory("Tutup AB");
        await seedFg("FG-1", { category_id: first });
        await seedFg("FG-2", { category_id: second });

        const result = await runApply(prisma, { mapping: null });

        expect(result.exitCode).toBe(0);
        const slugs = (await prisma.itemCategory.findMany({ where: { name: { startsWith: "Tutup" } } })).map((row) => row.slug);
        expect(new Set(slugs).size).toBe(2);
    });
});

describe("runApply stage 1: item fields (BR6)", () => {
    test("AC11: plan_purchase is true for an FG with a live paired RM and false for the others", async () => {
        await seedPair("A30-GOR");
        await seedFg("B30-SUN");
        await seedRm("BTL-30");

        await runApply(prisma, { mapping: null });

        expect((await itemBySku("A30-GOR"))?.plan_purchase).toBe(true);
        expect((await itemBySku("B30-SUN"))?.plan_purchase).toBe(false);
        expect((await itemBySku("BTL-30"))?.plan_purchase).toBe(false);
    });

    test("fields come from the old master: name, unit, description, is_others, size, gender, min_stock, actor", async () => {
        const fg = await seedFg("GOR-30", { name: "Gor 30", description: "Parfum gor", is_others: true, gender: "WOMEN" });
        const rm = await seedRm("BTL-30", { name: "Botol 30", min_stock: 12.5, is_others: true });

        await runApply(prisma, { mapping: null });

        expect(await itemBySku("GOR-30")).toMatchObject({
            name: "Gor 30", description: "Parfum gor", is_others: true, gender: "WOMEN", size_id: fg.size_id, unit_id: fg.unit_id,
            min_stock: null, unit_conversion_id: null, updated_by: "system:item-migration",
        });
        const rmItem = await itemBySku("BTL-30");
        expect(rmItem).toMatchObject({ name: "Botol 30", is_others: true, size_id: null, gender: null, description: null, unit_id: rm.unit_id });
        expect(Number(rmItem?.min_stock)).toBe(12.5);
    });

    test("an item id equals no old FG or RM id", async () => {
        const fg = await seedFg("GOR-30");
        const rm = await seedRm("BTL-30");

        await runApply(prisma, { mapping: null });

        const ids = (await prisma.item.findMany({ select: { id: true } })).map((row) => row.id);
        expect(ids).not.toContain(fg.id);
        expect(ids).not.toContain(rm.id);
    });
});

describe("runApply: refusals and blockers write nothing", () => {
    test("a SKU collision is a blocker: exit 1, nothing written", async () => {
        await seedFg("A10M-GOR");
        await seedRm("A10M-GOR");

        const result = await runApply(prisma, { mapping: null });

        expect(result.exitCode).toBe(1);
        expect(output(result)).toContain("SKU A10M-GOR dipakai FG dan RM");
        expect(await stageOneTwoCounts()).toEqual(NOTHING_WRITTEN);
    });

    test("a precondition refusal (an item row exists) stops before any write", async () => {
        await seedFg("GOR-30");
        await createItemRow({ sku: "ITEM-1" });

        const result = await runApply(prisma, { mapping: null });

        expect(result.exitCode).toBe(1);
        expect(output(result)).toContain("Tabel item sudah berisi: items");
        expect(await prisma.item.count()).toBe(1);
    });

    test("a second apply refuses because the first one filled the item tables", async () => {
        await seedFg("GOR-30");
        expect((await runApply(prisma, { mapping: null })).exitCode).toBe(0);

        const second = await runApply(prisma, { mapping: null });

        expect(second.exitCode).toBe(1);
        expect(output(second)).toContain("Tabel item sudah berisi: items");
        expect(await prisma.item.count()).toBe(1);
    });

    test("an FG without a size, category, or unit stops the run with its SKU and writes nothing", async () => {
        await seedFg("NO-SIZE", { size_id: null });
        await seedRm("NO-CAT", { category_id: null });

        const result = await runApply(prisma, { mapping: null });

        expect(result.exitCode).toBe(1);
        expect(output(result)).toContain("NO-SIZE");
        expect(output(result)).toContain("NO-CAT");
        expect(await stageOneTwoCounts()).toEqual(NOTHING_WRITTEN);
    });
});

describe("runApply report (BR13)", () => {
    test("AC23: item counts of source and target are equal (scaled fixture: 37 FG, 46 RM, 7 paired)", async () => {
        for (let index = 1; index <= 37; index += 1) await seedFg(`FG-${index}`);
        for (let index = 1; index <= 7; index += 1) {
            const fg = await prisma.finishGood.findUniqueOrThrow({ where: { code: `FG-${index}` } });
            await seedRm(`FG-${index}`, { paired_fg_id: fg.id, unit_id: fg.unit_id });
        }
        for (let index = 1; index <= 39; index += 1) await seedRm(`RM-${index}`);

        const result = await runApply(prisma, { mapping: null });

        expect(result.exitCode).toBe(0);
        expect(result.report.mode).toBe("APPLY");
        expect(result.report.counts).toMatchObject({ fg: 37, rm: 46, rm_paired: 7, items: 76, items_fg: 37, items_rm: 39 });
        const totals = new Map((result.report.control_totals ?? []).map((total) => [total.name, total]));
        expect(totals.get("items")).toMatchObject({ source: "76", target: "76" });
        expect(totals.get("items_fg")).toMatchObject({ source: "37", target: "37" });
        expect(totals.get("items_rm")).toMatchObject({ source: "39", target: "39" });
        expect((result.report.control_totals ?? []).every((total) => total.source === total.target)).toBe(true);
        expect(result.lines.join("\n")).toContain("items");
    });

    test("one activity log row 'Migrasi item dari FG/RM' is written by the run (S02)", async () => {
        await seedFg("GOR-30");

        await runApply(prisma, { mapping: null });

        const rows = await prisma.loggingActivity.findMany({ where: { email: "system:item-migration" } });
        expect(rows).toHaveLength(1);
        expect(rows[0]!.activity).toBe("CREATE");
        expect(rows[0]!.description).toContain("Migrasi item dari FG/RM");
    });
});
