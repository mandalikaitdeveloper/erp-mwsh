import { afterAll, afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import { getForecastRm, getForecastRmDetail } from "../../../modules/application/forecast/rm/internal/rm-forecast.read.shared.js";
import { fetchBomSalesMap } from "../../../modules/application/forecast/rm/internal/rm-forecast.bom.shared.js";
import { loadRmPlanningSource } from "../../../modules/application/forecast/rm/internal/rm-planning.source.shared.js";
import { savePlanningOverride, setPlanningHorizon } from "../../../modules/application/forecast/rm/internal/rm-planning.mutation.shared.js";
import { fx } from "./rm-item.fixture.js";
import { seedItem } from "../../inventory/fg/fg-item.fixture.js";
import { givePairUnit } from "../../fixtures/pair-unit.js";

// Plan T13 (IM13, flow.md#rm-planning): RM planning on items. A dual-role item sells itself, its stock is one
// balance counted once, only ACTIVE items plan, and every writer locks the item before it reads the role (N3).
const ACTOR = "rm-item-master@test.local";
const PREFIX = "RMIM-";
const LOCATION = "RMIM-LOC";
const CHANNEL = "RMIM-CH";
const PERIOD = { month: 10, year: 2026 };
const QUERY = { search: PREFIX, start_month: 10, start_year: 2026, horizon: 2 };
const monthDate = (month: number, year: number) => new Date(Date.UTC(year, month - 1, 1));

const pinSetting = (fgForecastActive: boolean) => {
    const data = { fg_forecast_active: fgForecastActive, safety_window_months: 4, warehouse_safety_stock_percentage: 0 };
    return prisma.forecastSetting.upsert({ where: { id: 1 }, create: { id: 1, ...data }, update: data });
};

async function cleanup(): Promise<void> {
    await fx.rawMaterial.deleteMany({ where: { barcode: { startsWith: PREFIX } } });
    await prisma.issuanceChannel.deleteMany({ where: { code: CHANNEL } });
}
beforeEach(async () => {
    await cleanup();
    await pinSetting(true);
});
afterEach(cleanup);
afterAll(async () => {
    await cleanup();
});

let counter = 0;
const sku = (tag: string) => `${PREFIX}${tag}${(counter += 1)}`;

type Roles = Array<"FG" | "RM">;
const item = (tag: string, roles: Roles, status: "ACTIVE" | "NEW_LAUNCHING" | "DISCONTINUE" = "ACTIVE") => {
    const code = sku(tag);
    return seedItem({ sku: code, slug: code.toLowerCase(), name: `RMIM ${code}`, roles, status });
};

const setForecast = (fgId: string, month: number, value: number) =>
    prisma.forecast.create({
        data: {
            fg_id: fgId, month, year: 2026,
            base_forecast: new Prisma.Decimal(value), final_forecast: new Prisma.Decimal(value),
            model_used: "LINEAR_REGRESSION", status: "DRAFT",
            forecast_for: monthDate(month, 2026), generated_in: monthDate(month, 2026),
        },
    });

const setStock = (itemId: string, qty: number) =>
    prisma.itemStock.create({ data: { item_id: itemId, location_id: LOCATION, period_month: monthDate(10, 2026), qty } });

const channel = () => prisma.issuanceChannel.upsert({ where: { code: CHANNEL }, create: { code: CHANNEL, name: "RMIM channel", created_by: ACTOR }, update: {} });

const rowOf = async (slug: string) => (await getForecastRm(prisma, QUERY)).items.find((entry) => entry.rm_slug === slug);

describe("a dual-role item in FG_BOM mode (IM13, AC3)", () => {
    test("AC3: a forecast of 100 and a stock of 40 give a need of 100 and a stock of 40, counted once; list and detail agree", async () => {
        const dual = await item("DUAL", ["FG", "RM"]);
        await setForecast(dual.id, 10, 100);
        await setForecast(dual.id, 11, 0);
        await setStock(dual.id, 40);

        const row = await rowOf(dual.slug);
        const detail = await getForecastRmDetail(prisma, dual.slug, PERIOD.month, PERIOD.year, 2);

        expect(row).toBeDefined();
        for (const entry of [row!, detail]) {
            expect(entry.planning?.source).toBe("FG_BOM");
            expect(entry.planning?.monthly[0]).toMatchObject({ source_need: 100 });
            expect(entry.current_stock).toBe(40);
            expect(entry).not.toHaveProperty("paired_fg_stock");
        }
    });

    test("the stock does not net the own forecast twice: the RM stock is the one balance, the need stays gross", async () => {
        const dual = await item("GROSS", ["FG", "RM"]);
        await setForecast(dual.id, 10, 100);
        await setForecast(dual.id, 11, 100);
        await setStock(dual.id, 150);

        const source = await loadRmPlanningSource(prisma, [dual.id], { ...PERIOD, horizon: 2 });

        expect(source.get(dual.id)!.monthly.map((value) => value.toNumber())).toEqual([100, 100]);
        expect(source.get(dual.id)).not.toHaveProperty("pairedFgStock");
    });

    test("the BOM need of another FG recipe that uses the item is added to its own demand", async () => {
        const dual = await item("COMP", ["FG", "RM"]);
        const gift = await item("GIFT", ["FG"]);
        await setForecast(dual.id, 10, 100);
        await setForecast(gift.id, 10, 30);
        await prisma.fGRecipe.create({ data: { fg_id: gift.id, updated_by: ACTOR } });
        await prisma.fGRecipeItem.create({ data: { fg_id: gift.id, rm_id: dual.id, quantity: 2 } });

        const source = await loadRmPlanningSource(prisma, [dual.id], { ...PERIOD, horizon: 2 });

        // own 100 (gross, line multiplier 1) + gift 30 × 2
        expect(source.get(dual.id)!.monthly[0]!.toNumber()).toBe(160);
    });

    test("a stored recipe line of the item on itself adds nothing (IM14)", async () => {
        const dual = await item("SELF", ["FG", "RM"]);
        await setForecast(dual.id, 10, 100);
        await prisma.fGRecipe.create({ data: { fg_id: dual.id, updated_by: ACTOR } });
        await prisma.fGRecipeItem.create({ data: { fg_id: dual.id, rm_id: dual.id, quantity: 5 } });

        const source = await loadRmPlanningSource(prisma, [dual.id], { ...PERIOD, horizon: 2 });

        expect(source.get(dual.id)!.monthly[0]!.toNumber()).toBe(100);
    });

    test("an RM-only item has no own demand", async () => {
        const rmOnly = await item("RMONLY", ["RM"]);

        const source = await loadRmPlanningSource(prisma, [rmOnly.id], { ...PERIOD, horizon: 2 });

        expect(source.has(rmOnly.id)).toBe(false);
    });
});

describe("usage history of a dual-role item (own usage without a recipe)", () => {
    test("fetchBomSalesMap returns the own issuance when the item has no recipe at all", async () => {
        const dual = await item("OWN", ["FG", "RM"]);
        const ch = await channel();
        await prisma.itemIssuance.create({ data: { item_id: dual.id, channel_id: ch.id, year: 2026, month: 9, qty: 70, created_by: ACTOR } });

        const map = await fetchBomSalesMap(prisma, [dual.id], [{ month: 9, year: 2026 }]);

        expect(map.get(`${dual.id}|2026|9`)).toBe(70);
    });

    test("own sales and the BOM use of other FG add up, and an RM-only item reads only the BOM", async () => {
        const dual = await item("SUM", ["FG", "RM"]);
        const gift = await item("SUMG", ["FG"]);
        const rmOnly = await item("SUMR", ["RM"]);
        const ch = await channel();
        await prisma.fGRecipe.create({ data: { fg_id: gift.id, updated_by: ACTOR } });
        await prisma.fGRecipeItem.createMany({ data: [
            { fg_id: gift.id, rm_id: dual.id, quantity: 2 },
            { fg_id: gift.id, rm_id: rmOnly.id, quantity: 3 },
        ] });
        await prisma.itemIssuance.createMany({ data: [
            { item_id: dual.id, channel_id: ch.id, year: 2026, month: 9, qty: 70, created_by: ACTOR },
            { item_id: gift.id, channel_id: ch.id, year: 2026, month: 9, qty: 10, created_by: ACTOR },
        ] });

        const map = await fetchBomSalesMap(prisma, [dual.id, rmOnly.id], [{ month: 9, year: 2026 }]);

        expect(map.get(`${dual.id}|2026|9`)).toBe(90);
        expect(map.get(`${rmOnly.id}|2026|9`)).toBe(30);
    });

    test("the list row shows the own usage in Riwayat Pemakaian", async () => {
        const dual = await item("HIST", ["FG", "RM"]);
        const ch = await channel();
        await setForecast(dual.id, 10, 5);
        await prisma.itemIssuance.create({ data: { item_id: dual.id, channel_id: ch.id, year: 2026, month: 9, qty: 70, created_by: ACTOR } });

        const row = await rowOf(dual.slug);

        expect(row?.sales_history.find((month) => month.year === 2026 && month.month === 9)?.actual_sales).toBe(70);
    });
});

describe("anchor group member = item balance (BR8)", () => {
    test("the member stock is its one item balance, GOOD outside QC, whoever posted it", async () => {
        const member = await item("MEM", ["FG", "RM"]);
        const anchor = await item("ANC", ["RM"]);
        await givePairUnit(member.id);
        await prisma.rmAnchorGroup.create({
            data: {
                name: `${PREFIX}group`, anchor_unit_label: "lembar", units_per_pack: 100,
                stock_per_anchor_unit: new Prisma.Decimal(1), safety_percentage: new Prisma.Decimal(0),
                items: { create: [
                    { rm_id: anchor.id, role: "ANCHOR" },
                    { rm_id: member.id, role: "MEMBER", yield_per_anchor_unit: new Prisma.Decimal(250) },
                ] },
            },
        });
        await setForecast(member.id, 10, 500);
        await setStock(member.id, 250);

        const source = await loadRmPlanningSource(prisma, [anchor.id, member.id], { ...PERIOD, horizon: 2 });

        expect(source.get(member.id)!.anchor).toMatchObject({ role: "MEMBER", stock: 250, uncovered: [250, 0] });
        expect(source.get(member.id)!.monthly[0]!.toNumber()).toBe(500);
        expect(source.get(anchor.id)!.anchor).toMatchObject({ role: "ANCHOR" });
        expect(source.get(anchor.id)!.monthly[0]!.toNumber()).toBe(1);
        await prisma.rmAnchorGroup.deleteMany({ where: { name: `${PREFIX}group` } });
    });
});

describe("status and role eligibility (IM3, D12)", () => {
    test.each(["NEW_LAUNCHING", "DISCONTINUE"] as const)("an RM item with status %s has no Recommendation row and no detail", async (status) => {
        const gone = await item(status.slice(0, 3), ["FG", "RM"], status);
        const live = await item("LIVE", ["FG", "RM"]);
        await setForecast(gone.id, 10, 100);
        await setForecast(live.id, 10, 100);

        const list = await getForecastRm(prisma, QUERY);

        expect(list.items.map((entry) => entry.rm_slug)).toEqual([live.slug]);
        await expect(getForecastRmDetail(prisma, gone.slug, PERIOD.month, PERIOD.year, 2)).rejects.toMatchObject({ statusCode: 404, code: "ITEM_NOT_FOUND" });
    });

    test("a removed RM role or Trash takes the item out of the list; the FG role alone is not an RM", async () => {
        const roleGone = await item("RGONE", ["FG", "RM"]);
        const trashed = await item("TRASH", ["FG", "RM"]);
        const fgOnly = await item("FGONLY", ["FG"]);
        const live = await item("KEEP", ["RM"]);
        await setForecast(roleGone.id, 10, 10);
        await prisma.rawMaterialDetail.update({ where: { item_id: roleGone.id }, data: { removed_at: new Date() } });
        await prisma.item.update({ where: { id: trashed.id }, data: { deleted_at: new Date() } });
        await prisma.fGRecipe.create({ data: { fg_id: fgOnly.id, updated_by: ACTOR } });
        await prisma.fGRecipeItem.create({ data: { fg_id: fgOnly.id, rm_id: live.id, quantity: 1 } });
        await setForecast(fgOnly.id, 10, 10);

        const list = await getForecastRm(prisma, QUERY);

        expect(list.items.map((entry) => entry.rm_slug)).toEqual([live.slug]);
    });
});

describe("a dual-role item in RM_ENGINE mode (AC5 analogue)", () => {
    test("its need is the stored RM forecast, not its own FG forecast, and its stock is the one balance", async () => {
        await pinSetting(false);
        const dual = await item("ENG", ["FG", "RM"]);
        await setForecast(dual.id, 10, 999);
        await setStock(dual.id, 40);
        await prisma.rMForecast.create({
            data: {
                rm_id: dual.id, month: 10, year: 2026, status: "DRAFT",
                base_forecast: new Prisma.Decimal(321), final_forecast: new Prisma.Decimal(321),
                forecast_for: monthDate(10, 2026), generated_in: monthDate(10, 2026),
            },
        });

        const row = await rowOf(dual.slug);

        expect(row?.planning?.source).toBe("RM_ENGINE");
        expect(row?.planning?.monthly[0]).toMatchObject({ source_need: 321 });
        expect(row?.current_stock).toBe(40);
    });
});

describe("item lock on the planning writers (N3, IM4)", () => {
    test("a role removed while a writer waits on the item lock is seen after the lock: 404 ITEM_NOT_FOUND", async () => {
        const dual = await item("LOCK", ["RM"]);
        let outcome: PromiseSettledResult<unknown> | undefined;
        let write: Promise<unknown> = Promise.resolve();

        await prisma.$transaction(async (tx) => {
            await tx.$queryRaw`SELECT id FROM items WHERE id = ${dual.id} FOR UPDATE`;
            await tx.rawMaterialDetail.update({ where: { item_id: dual.id }, data: { removed_at: new Date() } });
            write = savePlanningOverride(prisma, { rm_slug: dual.slug, month: 10, year: 2026, quantity: 5 }, ACTOR).then(
                (value) => { outcome = { status: "fulfilled", value }; },
                (reason) => { outcome = { status: "rejected", reason }; },
            );
            await new Promise((resolve) => setTimeout(resolve, 400));
            // The writer waits on the held item row: it has not answered yet.
            expect(outcome).toBeUndefined();
        });
        await write;

        expect(outcome?.status).toBe("rejected");
        expect((outcome as PromiseRejectedResult).reason).toMatchObject({ statusCode: 404, code: "ITEM_NOT_FOUND" });
        expect(await prisma.rMNeedOverride.count({ where: { rm_id: dual.id } })).toBe(0);
    });

    test("an unknown slug, a trashed item, and a FG-only item are 404 and write nothing (setPlanningHorizon)", async () => {
        const trashed = await item("TRSH", ["RM"]);
        const fgOnly = await item("FGO", ["FG"]);
        await prisma.item.update({ where: { id: trashed.id }, data: { deleted_at: new Date() } });

        for (const slug of ["rmim-unknown", trashed.slug, fgOnly.slug]) {
            await expect(setPlanningHorizon(prisma, { rm_slugs: [slug], total_need_horizon: 3 }, ACTOR))
                .rejects.toMatchObject({ statusCode: 404, code: "ITEM_NOT_FOUND" });
        }
        expect(await prisma.rawMaterialForecastParam.count({ where: { rm_id: { in: [trashed.id, fgOnly.id] } } })).toBe(0);
    });
});
