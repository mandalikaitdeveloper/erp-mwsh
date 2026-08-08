import { describe, test, expect, afterAll, afterEach } from "bun:test";
import prisma from "../../../config/prisma.js";
import { fetchBomSalesMap } from "../../../modules/application/forecast/rm/internal/rm-forecast.bom.shared.js";

const PREFIX = "BOM-TEST-";

async function seedBom(opts: {
    quantity?: number;
    useSizeCalc?: boolean;
    fgActive?: boolean;
} = {}) {
    const rm = await prisma.rawMaterial.create({
        data: { barcode: `${PREFIX}RM`, slug: "bom-test-rm", name: "BOM RM", is_others: false, updated_by: "bom-test@local" },
    });
    const size = opts.useSizeCalc ? await prisma.finishGoodSize.create({ data: { size: 2 } }) : null;
    const fg = await prisma.finishGood.create({
        data: {
            code: `${PREFIX}FG`,
            slug: `${PREFIX}FG`.toLowerCase(),
            name: "BOM FG",
            status: opts.fgActive === undefined ? "ACTIVE" : (opts.fgActive ? "ACTIVE" : "PENDING"),
            is_others: false,
            size_id: size?.id ?? null,
            updated_by: "bom-test@local",
        },
    });
    await prisma.fGRecipe.create({ data: { fg_id: fg.id } });
    await prisma.fGRecipeItem.create({
        data: { fg_id: fg.id, rm_id: rm.id, quantity: opts.quantity ?? 2, use_size_calc: opts.useSizeCalc ?? false },
    });
    const channel = await prisma.issuanceChannel.create({ data: { code: `${PREFIX}CH`, name: "BOM CH", created_by: "bom-test@local" } });
    await prisma.fGIssuance.create({ data: { fg_id: fg.id, channel_id: channel.id, year: 2025, month: 12, qty: 100, created_by: "bom-test@local" } });
    await prisma.fGIssuance.create({ data: { fg_id: fg.id, channel_id: channel.id, year: 2025, month: 11, qty: 200, created_by: "bom-test@local" } });
    return { rm, fg };
}

afterEach(async () => {
    await prisma.fGIssuance.deleteMany({ where: { fg: { code: { startsWith: PREFIX } } } });
    await prisma.fGRecipeItem.deleteMany({ where: { rm: { barcode: { startsWith: PREFIX } } } });
    await prisma.fGRecipe.deleteMany({ where: { fg: { code: { startsWith: PREFIX } } } });
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: PREFIX } } });
    await prisma.finishGoodSize.deleteMany({ where: { size: 2 } });
    await prisma.rawMaterial.deleteMany({ where: { barcode: { startsWith: PREFIX } } });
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

    test("skips non-ACTIVE (PENDING) FG recipes entirely", async () => {
        const { rm } = await seedBom({ fgActive: false });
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