import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { getForecastRmDetail } from "../../../modules/application/forecast/rm/internal/rm-forecast.read.shared.js";
import { arriveShipmentOf, cleanupCoverage, COVERAGE_WAREHOUSE_PREFIX, countLot, receivePhysical, seedCountPo, seedCoverageWarehouse } from "../../qc/incoming/incoming.coverage.fixture.js";
import { countedAs } from "../../qc/incoming/incoming.count-body.fixture.js";
import { jakartaPeriod } from "../../qc/incoming/incoming.fixture.js";
import type { TrackingPoFixture } from "../../purchase/tracking/tracking.fixture.js";
import { restoreForecastSetting, snapshotForecastSetting, type ForecastSettingSnapshot } from "./forecast-setting.snapshot.js";

// README purchase/qc arrival-document BR6 (forecast Open PO excludes the physically received, uncounted quantity)
// and BR8 (Discontinue supply), with AC15-AC18. The forecast read is the RM Recommendation of one RM.
const ACTOR = "rm-open-po.test@test.local";
const FORECAST_NEED = 200;
const STOCK = 50;
const FORECAST_SETTING_ID = 1;
const seededRmIds: string[] = [];
// The RM fixtures use the independent RM engine source; pin the mode so the FG-BOM projection does not zero the need.
let forecastSettingBefore: ForecastSettingSnapshot | undefined;

beforeAll(async () => {
    forecastSettingBefore = await snapshotForecastSetting();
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
    await prisma.rMForecast.deleteMany({ where: { rm_id: { in: seededRmIds } } });
    await cleanupCoverage();
    seededRmIds.length = 0;
};
beforeEach(cleanup);
afterEach(cleanup);

/** The read month, the RM slug, a need of 200 for the month, and GOOD stock of 50 outside QC. */
const seedRmForecast = async (po: TrackingPoFixture) => {
    const rmId = po.rm_ids[0]!;
    seededRmIds.push(rmId);
    const period = jakartaPeriod();
    await prisma.rMForecast.create({
        data: {
            rm_id: rmId, month: period.getUTCMonth() + 1, year: period.getUTCFullYear(),
            base_forecast: FORECAST_NEED, final_forecast: FORECAST_NEED,
            forecast_for: period, generated_in: period, updated_by: ACTOR,
        },
    });
    const tag = crypto.randomUUID().slice(0, 8);
    const stockWarehouse = await prisma.warehouse.create({
        data: { slug: `${COVERAGE_WAREHOUSE_PREFIX}stock-${tag}`, name: `Stok RM ${tag}`, type: ["RAW_MATERIAL"], updated_by: ACTOR },
        select: { id: true },
    });
    await prisma.rMStock.create({
        data: { rm_id: rmId, location_id: stockWarehouse.id, stock_condition: "GOOD", period_month: period, qty: STOCK, updated_by: ACTOR },
    });
    const rm = await prisma.rawMaterial.findUniqueOrThrow({ where: { id: rmId }, select: { slug: true } });
    return { rmId, slug: rm.slug, month: period.getUTCMonth() + 1, year: period.getUTCFullYear() };
};

const readRm = async (po: TrackingPoFixture) => {
    const seeded = await seedRmForecast(po);
    return getForecastRmDetail(prisma, seeded.slug, seeded.month, seeded.year);
};

describe("AC15: a received, uncounted quantity leaves the forecast Open PO (BR6)", () => {
    test("AC15: PO-A with 60 received by Terima Fisik and not counted gives Open 40, Di QC 60, and Recommendation 50", async () => {
        const po = await seedCountPo(100);
        const warehouse = await seedCoverageWarehouse();
        const { incomingSlug } = await arriveShipmentOf(po, 60, warehouse);
        await receivePhysical(po, incomingSlug, 60);

        const rm = await readRm(po);

        expect(rm.open_po_quantity).toBe(40);
        expect(rm.in_qc_quantity).toBe(60);
        expect(rm.recommendation_quantity).toBe(50);
    });
});

describe("AC16: the QC count moves the quantity from Di QC to Open PO (BR6)", () => {
    test("AC16: QC counts 58 of the 60 received, before the QC decision: Open 42, Di QC 58, and Recommendation 50", async () => {
        const po = await seedCountPo(100);
        const warehouse = await seedCoverageWarehouse();
        const { incomingSlug } = await arriveShipmentOf(po, 60, warehouse);
        await receivePhysical(po, incomingSlug, 60);
        await countLot(incomingSlug, countedAs(58, "Kurang 2 saat hitung"));

        const rm = await readRm(po);

        expect(rm.open_po_quantity).toBe(42);
        expect(rm.in_qc_quantity).toBe(58);
        expect(rm.recommendation_quantity).toBe(50);
    });
});

describe("AC17: an arrived shipment that is not received yet stays in Open PO (BR6)", () => {
    test("AC17: SH-01 arrived and not received gives Open 100 and Di QC 0", async () => {
        const po = await seedCountPo(100);
        const warehouse = await seedCoverageWarehouse();
        await arriveShipmentOf(po, 100, warehouse);

        const rm = await readRm(po);

        expect(rm.open_po_quantity).toBe(100);
        expect(rm.in_qc_quantity).toBe(0);
    });
});

describe("AC18: the monthly Open PO excludes the received, uncounted quantity (BR6)", () => {
    test("AC18: with 60 received and not counted, the PO-A month shows 40 kg", async () => {
        const po = await seedCountPo(100);
        const warehouse = await seedCoverageWarehouse();
        const { incomingSlug } = await arriveShipmentOf(po, 60, warehouse);
        await receivePhysical(po, incomingSlug, 60);
        const order = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.po_id }, select: { po_date: true } });

        const rm = await readRm(po);

        const poMonth = order.po_date.getUTCMonth() + 1;
        const poYear = order.po_date.getUTCFullYear();
        expect(rm.open_po_monthly.find((row) => row.year === poYear && row.month === poMonth)?.quantity).toBe(40);
    });
});
