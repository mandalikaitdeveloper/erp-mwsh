import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { getForecastRmDetail } from "../../../modules/application/forecast/rm/internal/rm-forecast.read.shared.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import { seedDirectScenario, receiveRequest, type Scenario } from "../../qc/incoming/incoming.direct.fixture.js";
import { cleanupQcIncoming, jakartaPeriod, SYSTEM_ACTOR } from "../../qc/incoming/incoming.fixture.js";
import { restoreForecastSetting, snapshotForecastSetting, type ForecastSettingSnapshot } from "./forecast-setting.snapshot.js";

// README qc arrival-document BR21 (forecast: a DIRECT incoming counts as stock of its destination, not Open PO and not
// "Di QC"), BR6 (the uncounted subtraction stays for old-flow incomings only), with AC38.
// Scenario of AC33 (directs): RM-1 ordered 100 kg, 60 kg received DIRECT into Gudang RM A. Other GOOD stock of RM-1
// in Gudang RM B is 50 kg. The RM need of the month is 200 kg (safety 200 kg in the Recommendation formula of AC38).
const ACTOR = "rm-open-po.direct@test.local";
const FORECAST_NEED = 200;
const OTHER_STOCK = 50;
const RECEIVED = 60;
const FORECAST_SETTING_ID = 1;
let forecastSettingBefore: ForecastSettingSnapshot | undefined;

beforeAll(async () => {
    forecastSettingBefore = await snapshotForecastSetting();
    // Pin the independent RM engine source, as the neighbor RM Open PO suites do.
    await prisma.forecastSetting.upsert({
        where: { id: FORECAST_SETTING_ID },
        create: { id: FORECAST_SETTING_ID, fg_forecast_active: false },
        update: { fg_forecast_active: false },
    });
});
afterAll(async () => {
    if (forecastSettingBefore !== undefined) await restoreForecastSetting(forecastSettingBefore);
});

const cleanup = async (): Promise<void> => {
    await prisma.rMForecast.deleteMany({ where: { updated_by: ACTOR } });
    await prisma.rMStock.deleteMany({ where: { updated_by: ACTOR } });
    await cleanupQcIncoming();
};
beforeEach(cleanup);
afterEach(cleanup);

/** Receives the 60 kg of RM-1 DIRECT, adds the other 50 kg of GOOD stock and the 200 kg need of the read month. */
const seedDirectRm = async (): Promise<{ s: Scenario; slug: string; month: number; year: number }> => {
    const s = await seedDirectScenario();
    await incomingService.receive(s.incoming.slug, receiveRequest(s, [{ index: 0, qty: RECEIVED }]), SYSTEM_ACTOR);
    const period = jakartaPeriod();
    const rmId = s.po.rm_ids[0]!;
    await prisma.rMStock.create({
        data: { rm_id: rmId, location_id: s.gudangRmB.id, stock_condition: "GOOD", period_month: period, qty: OTHER_STOCK, updated_by: ACTOR },
    });
    await prisma.rMForecast.create({
        data: {
            rm_id: rmId, month: period.getUTCMonth() + 1, year: period.getUTCFullYear(),
            base_forecast: FORECAST_NEED, final_forecast: FORECAST_NEED,
            forecast_for: period, generated_in: period, updated_by: ACTOR,
        },
    });
    const rm = await prisma.rawMaterial.findUniqueOrThrow({ where: { id: rmId }, select: { slug: true } });
    return { s, slug: rm.slug, month: period.getUTCMonth() + 1, year: period.getUTCFullYear() };
};

describe("AC38: a DIRECT receipt counts as stock of its destination in the RM Recommendation (BR21)", () => {
    test("AC38: RM-1 with 60 kg DIRECT at Gudang RM A and 50 kg other stock gives stock 110, Open PO 40, Di QC 0, and Recommendation 50", async () => {
        const { slug, month, year } = await seedDirectRm();

        const rm = await getForecastRmDetail(prisma, slug, month, year);

        expect(rm.current_stock).toBe(110);
        expect(rm.open_po_quantity).toBe(40);
        expect(rm.in_qc_quantity).toBeDefined();
        expect(rm.in_qc_quantity).toBe(0);
        // max(0, 200 − 110 − 40 − 0) = 50 kg
        expect(rm.recommendation_quantity).toBe(50);
    });

    test("AC38 (BR6 guard): the DIRECT receipt is not subtracted from Open PO, so Open PO is 40 and not 40 − 60", async () => {
        const { slug, month, year } = await seedDirectRm();

        const rm = await getForecastRmDetail(prisma, slug, month, year);

        expect(rm.open_po_quantity).toBe(40);
        expect(rm.open_po_quantity).not.toBe(40 - RECEIVED);
    });
});
