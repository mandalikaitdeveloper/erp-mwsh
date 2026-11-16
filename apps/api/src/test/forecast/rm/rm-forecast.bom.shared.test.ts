import { describe, test, expect, afterAll, afterEach } from "bun:test";
import prisma from "../../../config/prisma.js";
import { fx } from "./rm-item.fixture.js";
import { fetchBomSalesMap } from "../../../modules/application/forecast/rm/internal/rm-forecast.bom.shared.js";

const PREFIX = "BOM-TEST-";
let fixtureSequence = 0;
const createdSizeIds: number[] = [];

async function seedBom(opts: {
    quantity?: number;
    useSizeCalc?: boolean;
    fgStatus?: "ACTIVE" | "DISCONTINUE" | "NEW_LAUNCHING";
    fgOthers?: boolean;
    fgDeleted?: boolean;
    issuanceQty?: number;
    fgSize?: number;
    recipeItems?: Array<{ quantity: number; useSizeCalc: boolean }>;
} = {}) {
    const fixture = `${PREFIX}${fixtureSequence++}-`;
    const rm = await fx.rawMaterial.create({
        data: { barcode: `${fixture}RM`, slug: `${fixture}rm`.toLowerCase(), name: "BOM RM", is_others: false, updated_by: "bom-test@local" },
    });
    const items = opts.recipeItems ?? [{ quantity: opts.quantity ?? 2, useSizeCalc: opts.useSizeCalc ?? false }];
    let size = null;
    if (items.some((item) => item.useSizeCalc)) {
        const fgSize = opts.fgSize ?? 2;
        size = await prisma.finishGoodSize.findFirst({ where: { size: fgSize } });
        if (!size) {
            size = await prisma.finishGoodSize.create({ data: { size: fgSize } });
            createdSizeIds.push(size.id);
        }
    }
    const fg = await fx.finishGood.create({
        data: {
            code: `${fixture}FG`,
            slug: `${fixture}FG`.toLowerCase(),
            name: "BOM FG",
            status: opts.fgStatus ?? "ACTIVE",
            is_others: opts.fgOthers ?? false,
            size_id: size?.id ?? null,
            updated_by: "bom-test@local",
        },
    });
    await prisma.fGRecipe.create({ data: { fg_id: fg.id } });
    await prisma.fGRecipeItem.createMany({
        data: items.map((item) => ({ fg_id: fg.id, rm_id: rm.id, quantity: item.quantity, use_size_calc: item.useSizeCalc })),
    });
    const channel = await prisma.issuanceChannel.create({ data: { code: `${fixture}CH`, name: "BOM CH", created_by: "bom-test@local" } });
    await fx.fGIssuance.create({ data: { fg_id: fg.id, channel_id: channel.id, year: 2025, month: 12, qty: opts.issuanceQty ?? 100, created_by: "bom-test@local" } });
    await fx.fGIssuance.create({ data: { fg_id: fg.id, channel_id: channel.id, year: 2025, month: 11, qty: 200, created_by: "bom-test@local" } });
    if (opts.fgDeleted) {
        await fx.finishGood.update({ where: { id: fg.id }, data: { deleted_at: new Date() } });
    }
    return { rm, fg };
}

afterEach(async () => {
    await fx.fGIssuance.deleteMany({ where: { fg: { item: { sku: { startsWith: PREFIX } } } } });
    await prisma.fGRecipeItem.deleteMany({ where: { rm: { item: { sku: { startsWith: PREFIX } } } } });
    await prisma.fGRecipe.deleteMany({ where: { fg: { item: { sku: { startsWith: PREFIX } } } } });
    await fx.finishGood.deleteMany({ where: { code: { startsWith: PREFIX } } });
    if (createdSizeIds.length > 0) {
        await prisma.finishGoodSize.deleteMany({ where: { id: { in: createdSizeIds } } });
        createdSizeIds.length = 0;
    }
    await fx.rawMaterial.deleteMany({ where: { barcode: { startsWith: PREFIX } } });
    await prisma.issuanceChannel.deleteMany({ where: { code: { startsWith: PREFIX } } });
});

afterAll(async () => {
    await prisma.$disconnect();
});

describe("fetchBomSalesMap", () => {
    test("explodes FG issuance through recipe quantity per period", async () => {
        const { rm } = await seedBom({ quantity: 2 });
        const map = await fetchBomSalesMap(prisma, [rm.id], [
            { year: 2025, month: 10 },
            { year: 2025, month: 11 },
            { year: 2025, month: 12 },
        ]);
        expect(map.get(`${rm.id}|2025|11`)).toBe(400); // 200 * 2
        expect(map.get(`${rm.id}|2025|12`)).toBe(200); // 100 * 2
        expect(map.get(`${rm.id}|2025|10`)).toBeUndefined();
    });

    test("applies the fg.size multiplier when use_size_calc is true", async () => {
        const { rm } = await seedBom({ quantity: 1, useSizeCalc: true });
        const map = await fetchBomSalesMap(prisma, [rm.id], [{ year: 2025, month: 11 }]);
        expect(map.get(`${rm.id}|2025|11`)).toBe(400); // 200 * 1 * 2 (size)
    });

    test.each([false, true])("sums duplicate RM recipe rows for %s FG", async (fgOthers) => {
        const { rm } = await seedBom({
            fgOthers,
            fgSize: 100,
            issuanceQty: 10,
            recipeItems: [
                { quantity: 1, useSizeCalc: true },
                { quantity: 1, useSizeCalc: false },
                { quantity: 5, useSizeCalc: false },
            ],
        });
        const map = await fetchBomSalesMap(prisma, [rm.id], [{ year: 2025, month: 12 }]);
        expect(map.get(`${rm.id}|2025|12`)).toBe(1060); // 10 * (1 * 100 + 1 + 5)
    });

    test("skips soft-deleted FG recipes", async () => {
        const { rm } = await seedBom({ fgDeleted: true });
        const map = await fetchBomSalesMap(prisma, [rm.id], [{ year: 2025, month: 11 }]);
        expect(map.size).toBe(0);
    });

    test("skips an FG whose FG role was removed (IM7)", async () => {
        const { rm, fg } = await seedBom({ quantity: 2 });
        await prisma.finishGoodDetail.update({ where: { item_id: fg.id }, data: { removed_at: new Date() } });
        const map = await fetchBomSalesMap(prisma, [rm.id], [{ year: 2025, month: 11 }]);
        expect(map.size).toBe(0);
    });

    test.each(["DISCONTINUE", "NEW_LAUNCHING"] as const)("skips %s FG recipes entirely", async (status) => {
        const { rm } = await seedBom({ fgStatus: status });
        const map = await fetchBomSalesMap(prisma, [rm.id], [{ year: 2025, month: 11 }]);
        expect(map.size).toBe(0);
    });

    test("returns empty map for unknown RM ids", async () => {
        const map = await fetchBomSalesMap(prisma, ["00000000-0000-0000-0000-000000000001"], [
            { year: 2025, month: 11 },
        ]);
        expect(map.size).toBe(0);
    });
});
