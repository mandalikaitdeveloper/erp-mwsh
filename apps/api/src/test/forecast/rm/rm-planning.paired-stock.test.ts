import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import {
    getForecastRm,
    getForecastRmDetail,
} from "../../../modules/application/forecast/rm/internal/rm-forecast.read.shared.js";
import { loadRmPlanningSource } from "../../../modules/application/forecast/rm/internal/rm-planning.source.shared.js";
import { resetDatabase } from "../../setup.js";
import { givePairUnit } from "../../fixtures/pair-unit.js";

// Forecast paired-fg-stock PS1–PS8, AC1–AC6b, AC8; plan notes N2, N3 (plan T4).
const ACTOR = "rm-paired-stock@test.local";
const RM_PREFIX = "PFSRM-";
const FG_PREFIX = "PFSFG-";
const PERIOD = { month: 10, year: 2026 };
const QUERY = { search: RM_PREFIX, start_month: 10, start_year: 2026, horizon: 2 };
const monthDate = (month: number, year: number) => new Date(Date.UTC(year, month - 1, 1));

type FgStatus = "ACTIVE" | "FAVOURITE" | "DISCONTINUE" | "NEW_LAUNCHING";

const pinSetting = (fgForecastActive: boolean, warehousePercentage = 0) => {
    // percentage-settings (T10): the BOM projection reads the scope columns; both scopes take the percentage (sales window 1, n 12).
    const data = {
        fg_forecast_active: fgForecastActive, safety_window_months: 4,
        warehouse_safety_top6_percentage: warehousePercentage, warehouse_safety_top6_sales_window_months: 1, warehouse_safety_top6_application_months: 12,
        warehouse_safety_others_percentage: warehousePercentage, warehouse_safety_others_sales_window_months: 1, warehouse_safety_others_application_months: 12,
    };
    return prisma.forecastSetting.upsert({ where: { id: 1 }, create: { id: 1, ...data }, update: data });
};

beforeEach(async () => {
    await resetDatabase();
    await pinSetting(true);
});
afterAll(async () => {
    await resetDatabase();
});

async function createFG(suffix: string, options: { setting?: boolean; status?: FgStatus } = {}) {
    return prisma.finishGood.create({
        data: {
            code: `${FG_PREFIX}${suffix}`, slug: `${FG_PREFIX}${suffix}`.toLowerCase(), name: `PFS FG ${suffix}`,
            status: options.status ?? "ACTIVE", count_fg_stock_in_rm_planning: options.setting ?? false, updated_by: ACTOR,
        },
    });
}

async function createRM(suffix: string, pairedFgId?: string) {
    return prisma.rawMaterial.create({
        data: {
            barcode: `${RM_PREFIX}${suffix}`, slug: `${RM_PREFIX}${suffix}`.toLowerCase(), name: `PFS RM ${suffix}`, is_others: false,
            unit_id: pairedFgId ? await givePairUnit(pairedFgId) : null, paired_fg_id: pairedFgId ?? null,
        },
    });
}

async function addRecipeLine(fgId: string, rmId: string, quantity: number) {
    await prisma.fGRecipe.upsert({ where: { fg_id: fgId }, create: { fg_id: fgId, updated_by: ACTOR }, update: {} });
    await prisma.fGRecipeItem.create({ data: { fg_id: fgId, rm_id: rmId, quantity: new Prisma.Decimal(quantity) } });
}

async function setForecast(fgId: string, month: number, value: number) {
    await prisma.forecast.create({
        data: {
            fg_id: fgId, month, year: 2026,
            base_forecast: new Prisma.Decimal(value), final_forecast: new Prisma.Decimal(value),
            model_used: "LINEAR_REGRESSION", status: "DRAFT",
            forecast_for: monthDate(month, 2026), generated_in: monthDate(month, 2026),
        },
    });
}

const setFgStock = (fgId: string, qty: number, location = "PFS-LOC") =>
    prisma.fGStock.create({ data: { fg_id: fgId, location_id: location, period_month: monthDate(10, 2026), qty } });

const setRmStock = (rmId: string, qty: number, location = "PFS-LOC") =>
    prisma.rMStock.create({ data: { rm_id: rmId, location_id: location, period_month: monthDate(10, 2026), qty } });

const setSetting = (fgId: string, value: boolean) =>
    prisma.finishGood.update({ where: { id: fgId }, data: { count_fg_stock_in_rm_planning: value } });

/**
 * The KEM-GIF shape: RM GIF paired with FG GIF (recipe line 1), and a gift set FG GS15 that also uses GIF (line 1).
 * Both FG: forecast 100 in October, FG stock 30. RM GIF stock 10.
 */
async function seedGiftCard(options: { setting?: boolean; status?: FgStatus } = {}) {
    const gif = await createFG("GIF", options);
    const giftSet = await createFG("GS15");
    const rm = await createRM("GIF", gif.id);
    await addRecipeLine(gif.id, rm.id, 1);
    await addRecipeLine(giftSet.id, rm.id, 1);
    for (const fg of [gif, giftSet]) {
        await setForecast(fg.id, 10, 100);
        await setForecast(fg.id, 11, 0);
        await setFgStock(fg.id, 30);
    }
    await setRmStock(rm.id, 10);
    return { gif, giftSet, rm };
}

const rowOf = async (slug: string) => {
    const list = await getForecastRm(prisma, QUERY);
    const row = list.items.find((item) => item.rm_slug === slug);
    expect(row).toBeDefined();
    return row!;
};

describe("paired FG stock in RM planning (FG_BOM)", () => {
    test("AC1: RM 0 + FG 890 counts 890 once the setting is on; list and detail carry paired_fg_stock (N3)", async () => {
        const gif = await createFG("GIF");
        const giftSet = await createFG("GS15");
        const rm = await createRM("GIF", gif.id);
        await addRecipeLine(gif.id, rm.id, 1);
        await addRecipeLine(giftSet.id, rm.id, 1);
        await setForecast(giftSet.id, 10, 1000);
        await setFgStock(gif.id, 890);

        const off = await rowOf(rm.slug);
        await setSetting(gif.id, true);
        const on = await rowOf(rm.slug);
        const detail = await getForecastRmDetail(prisma, rm.slug, 10, 2026, 2);

        expect(off.current_stock).toBe(0);
        expect(off.paired_fg_stock).toBeUndefined();
        expect(off.recommendation_quantity).toBe(1000);
        for (const row of [on, detail]) {
            expect(row.current_stock).toBe(890);
            expect(row.paired_fg_stock).toEqual({ fg_code: gif.code, rm_stock: 0, fg_stock: 890 });
            expect(row.recommendation_quantity).toBe(110);
            expect(row.net_stock).toBe(890);
        }
    });

    test("AC2, AC3: the paired line uses the gross forecast, the gift set line stays net, the FG stock counts once", async () => {
        const { gif, rm } = await seedGiftCard();

        const off = await rowOf(rm.slug);
        await setSetting(gif.id, true);
        const on = await rowOf(rm.slug);

        // Off: GIF net 100 − 30 = 70, GS15 net 70; stock RM 10.
        expect(off.planning!.monthly[0]!.source_need).toBe(140);
        expect(off.current_stock).toBe(10);
        // On: GIF gross 100 (not 70), GS15 still net 70 (AC2); stock RM 10 + FG 30 = 40 (AC3).
        expect(on.planning!.monthly[0]!.source_need).toBe(170);
        expect(on.current_stock).toBe(40);
        expect(on.paired_fg_stock).toEqual({ fg_code: gif.code, rm_stock: 10, fg_stock: 30 });
        expect(on.planning!.recommendation_quantity).toBe(130);
    });

    test("PS3: the FG contribution uses the paired line multiplier; no recipe line gives 0", async () => {
        const fg = await createFG("MULTI", { setting: true });
        const rm = await createRM("MULTI", fg.id);
        await addRecipeLine(fg.id, rm.id, 2);
        await addRecipeLine(fg.id, rm.id, 0.5);
        await setFgStock(fg.id, 40);
        // The paired FG has no line for its RM; another FG uses the RM, so the row is listed.
        const lone = await createFG("LONE", { setting: true });
        const loneRm = await createRM("LONE", lone.id);
        const user = await createFG("USER");
        await addRecipeLine(user.id, loneRm.id, 1);
        await setFgStock(lone.id, 40);

        const multi = await rowOf(rm.slug);
        const noLine = await rowOf(loneRm.slug);

        expect(multi.paired_fg_stock).toEqual({ fg_code: fg.code, rm_stock: 0, fg_stock: 100 });
        expect(multi.current_stock).toBe(100);
        expect(noLine.paired_fg_stock).toEqual({ fg_code: lone.code, rm_stock: 0, fg_stock: 0 });
        expect(noLine.current_stock).toBe(0);
    });

    test("AC3a: Toko, Gudang, and the safety line stay the same on both lines; only the paired line reads the gross forecast", async () => {
        await pinSetting(true, 20);
        const fg = await createFG("SAFE");
        const paired = await createRM("SAFE", fg.id);
        const other = await createRM("X");
        await addRecipeLine(fg.id, paired.id, 1);
        await addRecipeLine(fg.id, other.id, 2);
        await prisma.forecast.create({
            data: {
                fg_id: fg.id, month: 10, year: 2026, base_forecast: 1000, final_forecast: 1000, model_used: "PERCENTAGE", status: "DRAFT",
                forecast_for: monthDate(10, 2026), generated_in: monthDate(10, 2026),
            },
        });
        await prisma.fGSafetyStock.create({
            data: { fg_id: fg.id, month: 10, year: 2026, mean_absolute_error: 0, safety_stock_quantity: 50, safety_stock_ratio: 0, z_value_used: 1.65 },
        });
        const channel = await prisma.issuanceChannel.create({ data: { code: "PFS_CH", name: "PFS actual", created_by: ACTOR } });
        await prisma.fGIssuance.create({ data: { fg_id: fg.id, channel_id: channel.id, year: 2026, month: 9, qty: 800, created_by: ACTOR } });
        await setFgStock(fg.id, 500);
        const outlet = new Map([[fg.code, 120]]);
        const period = { ...PERIOD, horizon: 2 };

        const off = await loadRmPlanningSource(prisma, [paired.id, other.id], period, outlet);
        await setSetting(fg.id, true);
        const on = await loadRmPlanningSource(prisma, [paired.id, other.id], period, outlet);

        // Off: net 1000 + Toko 120 + Gudang 160 − stock 500 = 780. On (paired line): gross 1280.
        expect(off.get(paired.id)!.monthly[0]!.toNumber()).toBe(780);
        expect(on.get(paired.id)!.monthly[0]!.toNumber()).toBe(1280);
        expect(on.get(paired.id)!.safety.toNumber()).toBe(off.get(paired.id)!.safety.toNumber());
        expect(on.get(paired.id)!.safety.toNumber()).toBe(50);
        expect(on.get(other.id)!.monthly.map(String)).toEqual(off.get(other.id)!.monthly.map(String));
        expect(on.get(other.id)!.monthly[0]!.toNumber()).toBe(1560);
        expect(on.get(other.id)!.safety.toNumber()).toBe(100);
    });

    test("AC4: an anchor group member with its FG setting on keeps the same row (PS2)", async () => {
        const fg = await createFG("KT");
        const member = await createRM("KT", fg.id);
        const anchor = await createRM("KA");
        await addRecipeLine(fg.id, member.id, 1);
        await setForecast(fg.id, 10, 500);
        await setForecast(fg.id, 11, 500);
        await setFgStock(fg.id, 200);
        await setRmStock(member.id, 70);
        await prisma.rmAnchorGroup.create({
            data: {
                name: "PFS Kertas Tester", anchor_unit_label: "lembar", units_per_pack: 100, stock_per_anchor_unit: new Prisma.Decimal(2),
                safety_percentage: new Prisma.Decimal(0),
                items: { create: [{ rm_id: anchor.id, role: "ANCHOR" }, { rm_id: member.id, role: "MEMBER", yield_per_anchor_unit: new Prisma.Decimal(250) }] },
            },
        });

        const off = await getForecastRm(prisma, QUERY);
        await setSetting(fg.id, true);
        const on = await getForecastRm(prisma, QUERY);

        expect(on.items).toEqual(off.items);
        expect(on.items.every((row) => row.paired_fg_stock === undefined)).toBe(true);
    });

    test.each(["DISCONTINUE", "NEW_LAUNCHING", "TRASH"] as const)("AC6: a %s paired FG leaves the RM stock only", async (state) => {
        const { gif, rm } = await seedGiftCard({ setting: true });
        await prisma.finishGood.update({
            where: { id: gif.id },
            data: state === "TRASH" ? { deleted_at: new Date() } : { status: state },
        });

        const row = await rowOf(rm.slug);

        expect(row.current_stock).toBe(10);
        expect(row.paired_fg_stock).toBeUndefined();
    });

    test("PS1: a FAVOURITE paired FG counts like an ACTIVE one", async () => {
        const { gif, rm } = await seedGiftCard({ setting: true, status: "FAVOURITE" });

        const row = await rowOf(rm.slug);

        expect(row.paired_fg_stock).toEqual({ fg_code: gif.code, rm_stock: 10, fg_stock: 30 });
    });

    test("AC6b: the setting has no effect without a paired RM; after the pair the RM row counts the FG stock", async () => {
        const fg = await createFG("SOLO", { setting: true });
        const rm = await createRM("SOLO");
        await addRecipeLine(fg.id, rm.id, 1);
        await setForecast(fg.id, 10, 100);
        await setFgStock(fg.id, 30);
        await setRmStock(rm.id, 10);

        const before = await rowOf(rm.slug);
        await prisma.rawMaterial.update({ where: { id: rm.id }, data: { unit_id: await givePairUnit(fg.id), paired_fg_id: fg.id } });
        const after = await rowOf(rm.slug);

        expect(before.current_stock).toBe(10);
        expect(before.paired_fg_stock).toBeUndefined();
        expect(before.planning!.monthly[0]!.source_need).toBe(70);
        expect(after.current_stock).toBe(40);
        expect(after.paired_fg_stock).toEqual({ fg_code: fg.code, rm_stock: 10, fg_stock: 30 });
        expect(after.planning!.monthly[0]!.source_need).toBe(100);
    });

    test("PS6: a lot counts in Di QC before the QC handover and in the FG contribution after it, never in both", async () => {
        const { gif, rm } = await seedGiftCard({ setting: true });
        const qc = await prisma.warehouse.create({ data: { slug: "pfs-qc-wh", name: "PFS QC", type: ["RAW_MATERIAL"], stock_role: "QC_INCOMING" } });
        await prisma.rMStock.create({ data: { rm_id: rm.id, location_id: qc.id, stock_condition: "GOOD", period_month: monthDate(10, 2026), qty: 50 } });

        const beforeHandover = await rowOf(rm.slug);
        // The handover posts RM −50 in QC and FG +50 of the paired FG.
        await prisma.rMStock.deleteMany({ where: { rm_id: rm.id, location_id: qc.id } });
        await setFgStock(gif.id, 50, "PFS-FG-WH");
        const afterHandover = await rowOf(rm.slug);

        expect(beforeHandover.in_qc_quantity).toBe(50);
        expect(beforeHandover.paired_fg_stock).toEqual({ fg_code: gif.code, rm_stock: 10, fg_stock: 30 });
        expect(afterHandover.in_qc_quantity).toBe(0);
        expect(afterHandover.paired_fg_stock).toEqual({ fg_code: gif.code, rm_stock: 10, fg_stock: 80 });
        expect((beforeHandover.in_qc_quantity ?? 0) + beforeHandover.current_stock).toBe((afterHandover.in_qc_quantity ?? 0) + afterHandover.current_stock);
    });

    test("PS8: a read writes no forecast, override, Work Order, PO, or FG row", async () => {
        const { gif, rm } = await seedGiftCard({ setting: true });
        const snapshot = () => Promise.all([
            prisma.rMForecast.count(), prisma.rMNeedOverride.count(), prisma.rMWorkOrder.count(), prisma.purchaseOrder.count(),
            prisma.finishGood.findUniqueOrThrow({ where: { id: gif.id }, select: { updated_at: true, count_fg_stock_in_rm_planning: true } }),
        ]);
        const before = await snapshot();

        await getForecastRm(prisma, QUERY);
        await getForecastRmDetail(prisma, rm.slug, 10, 2026, 2);

        expect(await snapshot()).toEqual(before);
    });
});

describe("paired FG stock with a Model M1 row (rm-model-safety AC16)", () => {
    // README common data with FG opening stock 250: FG X period 11/2026, M1 row LINEAR_REGRESSION and the first
    // month of its run, Base M1 200, % sistem 35, % manual 5, Manual Ratio 10, Final M1 300, M2 90, M3 95, M4 95.
    // S = 80, M1 read 220. PS1 on: paired RM Q (1 per FG, RM stock 100) reads the gross months; RM R (2 per FG) the net.
    test("AC16: RM Q need 220, 90, 95, 95, Safety Stock 80, stock RM 100 + FG 250, Net Stock 270; RM R need 0, 120, 190, 190 and Safety Stock 160 (before T6: RM Q 300, 90, 95, 95, Safety Stock 0, Net Stock 350; RM R 100, 180, 190, 190 and 0)", async () => {
        const fg = await createFG("MSX", { setting: true });
        const rmQ = await createRM("MSQ", fg.id);
        const rmR = await createRM("MSR");
        await addRecipeLine(fg.id, rmQ.id, 1);
        await addRecipeLine(fg.id, rmR.id, 2);
        await prisma.forecast.create({
            data: {
                fg_id: fg.id, month: 11, year: 2026, base_forecast: 200, final_forecast: 300, additional_ratio: 10,
                model_used: "LINEAR_REGRESSION", is_actionable: true, status: "DRAFT",
                forecast_for: monthDate(11, 2026), generated_in: monthDate(11, 2026),
            },
        });
        for (const [month, year, final] of [[12, 2026, 90], [1, 2027, 95], [2, 2027, 95]] as const) {
            await prisma.forecast.create({
                data: {
                    fg_id: fg.id, month, year, base_forecast: final, final_forecast: final, model_used: "LINEAR_REGRESSION", status: "DRAFT",
                    forecast_for: monthDate(month, year), generated_in: monthDate(11, 2026),
                },
            });
        }
        await prisma.fGSafetyStock.create({
            data: {
                fg_id: fg.id, month: 11, year: 2026, mean_absolute_error: 0, z_value_used: 1.65,
                safety_stock_quantity: 70, safety_stock_ratio: 35, additional_ratio: 5,
            },
        });
        await prisma.fGStock.create({ data: { fg_id: fg.id, location_id: "PFS-LOC", period_month: monthDate(11, 2026), qty: 250 } });
        await prisma.rMStock.create({ data: { rm_id: rmQ.id, location_id: "PFS-LOC", period_month: monthDate(11, 2026), qty: 100 } });

        const list = await getForecastRm(prisma, { search: `${RM_PREFIX}MS`, start_month: 11, start_year: 2026, horizon: 4 });
        const rowQ = list.items.find((item) => item.rm_slug === rmQ.slug);
        const rowR = list.items.find((item) => item.rm_slug === rmR.slug);

        expect(rowQ?.planning?.monthly.map((month) => month.source_need)).toEqual([220, 90, 95, 95]);
        expect(rowQ?.planning?.safety_stock).toBe(80);
        expect(rowQ?.current_stock).toBe(350);
        expect(rowQ?.paired_fg_stock).toEqual({ fg_code: fg.code, rm_stock: 100, fg_stock: 250 });
        expect(rowQ?.net_stock).toBe(270);
        expect(rowR?.planning?.monthly.map((month) => month.source_need)).toEqual([0, 120, 190, 190]);
        expect(rowR?.planning?.safety_stock).toBe(160);
    });
});

describe("paired FG stock in RM planning (RM_ENGINE)", () => {
    test("AC5: the need stays the stored RM forecast and the stock is RM + FG (PS5)", async () => {
        await pinSetting(false);
        const { gif, rm } = await seedGiftCard({ setting: true });
        for (const month of [10, 11]) {
            await prisma.rMForecast.create({
                data: {
                    rm_id: rm.id, month, year: 2026, base_forecast: 300, final_forecast: 300, status: "DRAFT",
                    forecast_for: monthDate(month, 2026), generated_in: monthDate(10, 2026),
                },
            });
        }

        const row = await rowOf(rm.slug);
        const detail = await getForecastRmDetail(prisma, rm.slug, 10, 2026, 2);

        for (const item of [row, detail]) {
            expect(item.planning!.source).toBe("RM_ENGINE");
            expect(item.planning!.monthly.map((month) => month.source_need)).toEqual([300, 300]);
            expect(item.current_stock).toBe(40);
            expect(item.paired_fg_stock).toEqual({ fg_code: gif.code, rm_stock: 10, fg_stock: 30 });
        }
    });
});

describe("paired FG stock batch read (AC8, N2)", () => {
    const createCountingDatabase = <T extends object>(database: T): { db: T; callCount: () => number } => {
        let calls = 0;
        const wrap = <U extends object>(target: U): U =>
            new Proxy(target, {
                get(current, property, receiver): unknown {
                    const value: unknown = Reflect.get(current, property, receiver);
                    if (typeof value === "function") {
                        return (...args: unknown[]) => {
                            calls += 1;
                            return Reflect.apply(value, current, args);
                        };
                    }
                    return typeof value === "object" && value !== null ? wrap(value) : value;
                },
            });
        return { db: wrap(database), callCount: () => calls };
    };

    const countPageQueries = async () => {
        const counting = createCountingDatabase(prisma);
        const page = await getForecastRm(counting.db, { ...QUERY, take: 100 });
        return { calls: counting.callCount(), rows: page.items.length };
    };

    const seedPairs = async (count: number, setting: boolean) => {
        for (let index = 0; index < count; index += 1) {
            const fg = await createFG(`N${index}`, { setting });
            const rm = await createRM(`N${index}`, fg.id);
            await addRecipeLine(fg.id, rm.id, 1);
            await setFgStock(fg.id, 10);
        }
    };

    test("the paired FG stock read does not grow with the number of rows", async () => {
        await seedPairs(1, false);
        const none = await countPageQueries();
        await resetDatabase();
        await pinSetting(true);
        await seedPairs(1, true);
        const one = await countPageQueries();
        await resetDatabase();
        await pinSetting(true);
        await seedPairs(6, true);
        const many = await countPageQueries();

        expect([none.rows, one.rows, many.rows]).toEqual([1, 1, 6]);
        // One FG stock read for the page; the pair query runs in every case.
        expect(one.calls - none.calls).toBe(1);
        expect(many.calls).toBe(one.calls);
    });
});
