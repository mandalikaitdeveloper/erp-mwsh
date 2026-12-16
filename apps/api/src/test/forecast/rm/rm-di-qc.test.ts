import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { loadQcFgLotStock, loadQcRmStock } from "../../../modules/application/forecast/internal/forecast.stock.shared.js";
import { getForecastRmDetail } from "../../../modules/application/forecast/rm/internal/rm-forecast.read.shared.js";
import { cleanupQcIncoming, jakartaPeriod, seedKtContext } from "../../qc/incoming/incoming.fixture.js";
import { handOver, seedWaitingLot } from "../../qc/penyerahan/penyerahan.fixture.js";
import { receiveAndCount, type CountedLot } from "../../qc/qc-flow.fixture.js";
import { restoreForecastSetting, snapshotForecastSetting, type ForecastSettingSnapshot } from "./forecast-setting.snapshot.js";

// "Di QC" of the RM Recommendation for lots in Gudang QC (docs/modules/qc/lot-release BR4, BR21).
const ACTOR = "rm-di-qc.test@test.local";
const FORECAST_SETTING_ID = 1;
// The RM fixtures use the independent RM engine source; pin the mode so the FG-BOM projection does not zero the need.
let settingBefore: ForecastSettingSnapshot | undefined;
beforeAll(async () => {
    settingBefore = await snapshotForecastSetting();
    await prisma.forecastSetting.upsert({ where: { id: FORECAST_SETTING_ID }, create: { id: FORECAST_SETTING_ID, fg_forecast_active: false }, update: { fg_forecast_active: false } });
});
afterAll(async () => {
    if (settingBefore !== undefined) await restoreForecastSetting(settingBefore);
});
const cleanup = async () => {
    await prisma.rMForecast.deleteMany({ where: { updated_by: ACTOR } });
    await cleanupQcIncoming();
};
beforeEach(cleanup);
afterEach(cleanup);

/** The month of the posting, moved by `shift` months. */
const monthOf = (shift = 0) => {
    const date = jakartaPeriod();
    date.setUTCMonth(date.getUTCMonth() + shift);
    return { date, month: date.getUTCMonth() + 1, year: date.getUTCFullYear() };
};

test("AC4: the GOOD in Gudang QC lowers the recommendation as Di QC, and after its Penyerahan as stock", async () => {
    const lot = await seedWaitingLot({ qty: 1000, good: 997, reject: 3 });
    const { date, month, year } = monthOf();
    await prisma.rMForecast.create({ data: { rm_id: lot.rmId, month, year, base_forecast: 2000, final_forecast: 2000, forecast_for: date, generated_in: date, updated_by: ACTOR } });
    const { slug } = await prisma.rawMaterial.findUniqueOrThrow({ where: { id: lot.rmId }, select: { slug: true } });
    const read = () => getForecastRmDetail(prisma, slug, month, year);

    expect(await read()).toMatchObject({ open_po_quantity: 0, in_qc_quantity: 997, recommendation_quantity: 1003 });
    await handOver([{ lot, qty: 997 }]);
    expect(await read()).toMatchObject({ open_po_quantity: 0, in_qc_quantity: 0, recommendation_quantity: 1003 });
});

test("AC25: a lot without a later posting stays Di QC in the next months, and it is not there before its receipt", async () => {
    const lot = await seedWaitingLot({ qty: 1000, good: 997, reject: 3 });
    const read = async (shift: number) => {
        const { month, year } = monthOf(shift);
        return (await loadQcRmStock(prisma, [lot.rmId], month, year)).get(lot.rmId);
    };
    expect([await read(-1), await read(0), await read(1), await read(13)]).toEqual([undefined, 997, 997, 997]);
});

describe("a Kertas Tester in Gudang QC and one in the direct flow (handover-to-fg BR11)", () => {
    const place = async (lot: Omit<CountedLot, "ctx">, kind: "RM" | "FG", stock_place: "QC_WAREHOUSE" | "DESTINATION" | null) => {
        // A new incoming has its kind on the item only.
        await prisma.qCIncoming.update({ where: { slug: lot.incoming.slug }, data: { coverage_rule: "DIRECT", destination_kind: null, destination_warehouse_id: null } });
        const { destination_warehouse_id } = await prisma.qCLot.findUniqueOrThrow({ where: { id: lot.lotId } });
        await prisma.qCIncomingItem.updateMany({ where: { incoming: { slug: lot.incoming.slug } }, data: { destination_kind: kind, destination_warehouse_id } });
        await prisma.qCLot.update({ where: { id: lot.lotId }, data: { stock_place } });
    };

    test("AC27: an old direct lot for an RM warehouse does not lower the value; a lot for an RM warehouse in Gudang QC does", async () => {
        const ctx = await seedKtContext({ ordered: [200] });
        const rmId = ctx.po.rm_ids[0]!;
        const waiting = await receiveAndCount(ctx, 100);
        const direct = await receiveAndCount(ctx, 100);
        await place(waiting, "FG", "QC_WAREHOUSE");
        const { date, month, year } = monthOf();
        // The stock of the direct lot is in its RM warehouse, so Gudang QC holds 100 only.
        await prisma.rMStock.updateMany({ where: { rm_id: rmId, location_id: ctx.qcWarehouse.id, stock_condition: "HOLD", period_month: date }, data: { qty: 100 } });
        const read = async () => (await loadQcFgLotStock(prisma, [rmId], month, year)).get(rmId);

        for (const stockPlace of ["DESTINATION", null] as const) {
            await place(direct, "RM", stockPlace);
            expect(await read()).toBe(100);
        }
        await place(direct, "RM", "QC_WAREHOUSE");
        expect(await read()).toBe(0);
    });
});
