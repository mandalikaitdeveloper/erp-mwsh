import { afterAll, afterEach, beforeAll, beforeEach, describe, test, expect } from "bun:test";
import { Prisma } from "@prisma/client";
import { WAREHOUSE_SAFETY_DEFAULTS } from "@erp/shared/forecast/settings/settings.schema";
import prisma from "../../../config/prisma.js";
import {
    buildRMSearchWhere,
    fetchDirectIssuanceMap,
    getForecastRm,
    getForecastRmDetail,
    getForecastRmOpenPo,
} from "../../../modules/application/forecast/rm/internal/rm-forecast.read.shared.js";
import type { ForecastRmReadDb } from "../../../modules/application/forecast/rm/internal/rm-forecast.db.shared.js";
import { resolveRmUsageMap } from "../../../modules/application/forecast/rm/internal/rm-usage.shared.js";
import { updateGlobalSettings } from "../../../modules/application/forecast/settings/settings.service.js";
import { restoreForecastSetting, snapshotForecastSetting, type ForecastSettingSnapshot } from "./forecast-setting.snapshot.js";
import { seedProjection } from "../../prodev/prodev.seed.js";
import { cleanupProdev } from "../../prodev/prodev.fixtures.js";
import {
    cleanupQcRows,
    seedCountCorrection,
    seedCountCorrectionReversal,
    type CoverageReceiptTarget,
} from "../../qc/qc.fixture.js";

describe("buildRMSearchWhere", () => {
    test("filters deleted_at:null and is_others:false", () => {
        const where = buildRMSearchWhere({});
        expect(where.deleted_at).toBeNull();
        expect(where).toHaveProperty("is_others", false);
        expect(where).not.toHaveProperty("is_can_forecast");
    });

    test("adds a name/barcode OR clause when search is provided", () => {
        const where = buildRMSearchWhere({ search: "katun" });
        expect(where.OR).toBeDefined();
        expect(where.OR).toHaveLength(2);
    });

    test("keeps is_others:false when the query does not ask for Others", () => {
        expect(buildRMSearchWhere({})).toHaveProperty("is_others", false);
        expect(buildRMSearchWhere({ is_others: false })).toHaveProperty("is_others", false);
    });

    test("filters is_others:true when the query asks for Others", () => {
        const where = buildRMSearchWhere({ is_others: true });
        expect(where).toHaveProperty("is_others", true);
        expect(where.deleted_at).toBeNull();
    });
});

describe("fetchDirectIssuanceMap", () => {
    test("sums rm_issuances per rm/period across all channels", async () => {
        const db = {
            rMIssuance: {
                groupBy: async () => [
                    { rm_id: "rm-1", year: 2026, month: 8, _sum: { qty: new Prisma.Decimal(40) } },
                    { rm_id: "rm-1", year: 2026, month: 7, _sum: { qty: new Prisma.Decimal(60) } },
                ],
            },
        } as unknown as ForecastRmReadDb;

        const map = await fetchDirectIssuanceMap(db, ["rm-1"], [
            { month: 7, year: 2026 },
            { month: 8, year: 2026 },
        ]);

        expect(map.get("rm-1|2026|8")).toBe(40);
        expect(map.get("rm-1|2026|7")).toBe(60);
    });

    test("returns an empty map when there are no rm ids", async () => {
        const db = {
            rMIssuance: { groupBy: async () => { throw new Error("must not query"); } },
        } as unknown as ForecastRmReadDb;

        const map = await fetchDirectIssuanceMap(db, [], [{ month: 8, year: 2026 }]);
        expect(map.size).toBe(0);
    });
});

const OPEN_PREFIX = "RMOPEN-";
const ACTOR = "rm-open-read@test.local";
const ANCHOR = { year: 2026, month: 8 };

// These fixtures exercise the independent RM engine source; pin the mode so the
// active FG-BOM projection does not zero out an RM with no FG recipe.
const FORECAST_SETTING_ID = 1;
// T06: the file saves the whole settings row before its tests and restores it after them.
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
    // QC coverage rows reference the receipts and warehouses below (RESTRICT FKs).
    await cleanupQcRows();
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: "qc-cov-wh-" } } });
    const rmIds = await prisma.rawMaterial.findMany({
        where: { barcode: { startsWith: OPEN_PREFIX } },
        select: { id: true },
    });
    const rmIdSet = new Set(rmIds.map(({ id }) => id));
    await prisma.pOWorkOrderAllocation.deleteMany({ where: { work_order: { rm_id: { in: [...rmIdSet] } } } });
    await prisma.rMWorkOrder.deleteMany({ where: { rm_id: { in: [...rmIdSet] } } });
    // Prodev Projections reference the RM in their BOM (RESTRICT): remove them before the RM.
    await cleanupProdev();
    const poIds = await prisma.purchaseOrder.findMany({
        where: { items: { some: { rm_id: { in: [...rmIdSet] } } } },
        select: { id: true },
    }).then((rows) => rows.map(({ id }) => id));
    const receiptIds = poIds.length === 0
        ? []
        : await prisma.purchaseReceipt.findMany({
              where: { po_id: { in: poIds } },
              select: { id: true },
          }).then((rows) => rows.map(({ id }) => id));
    const movementIds = receiptIds.length === 0
        ? []
        : await prisma.purchaseReceiptItem.findMany({
              where: { receipt_id: { in: receiptIds } },
              select: { stock_movement_id: true },
          }).then((rows) => rows.flatMap(({ stock_movement_id }) => stock_movement_id === null ? [] : [stock_movement_id]));
    await prisma.purchaseReceiptItem.deleteMany({ where: { receipt_id: { in: receiptIds } } });
    await prisma.purchaseReceipt.deleteMany({ where: { id: { in: receiptIds } } });
    await prisma.stockMovement.deleteMany({ where: { id: { in: movementIds } } });
    await prisma.purchaseOrderChange.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrderItem.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrder.deleteMany({ where: { id: { in: poIds } } });
    await prisma.rMForecast.deleteMany({ where: { rm_id: { in: [...rmIdSet] } } });
    await prisma.rMStock.deleteMany({ where: { rm_id: { in: [...rmIdSet] } } });
    await prisma.supplierMaterial.deleteMany({
        where: { raw_material: { barcode: { startsWith: OPEN_PREFIX } } },
    });
    await prisma.rawMaterial.deleteMany({ where: { barcode: { startsWith: OPEN_PREFIX } } });
    await prisma.supplier.deleteMany({ where: { code: { startsWith: OPEN_PREFIX } } });
    await prisma.unit.deleteMany({ where: { slug: `${OPEN_PREFIX}UNIT`.toLowerCase() } });
    await prisma.warehouse.deleteMany({ where: { slug: `${OPEN_PREFIX}WH`.toLowerCase() } });
};

afterEach(cleanup);
beforeEach(cleanup);

export const seedOpenForecast = async (
    options: { withMissingReversal?: boolean } = {},
): Promise<{ rmA: string; rmB: string }> => {
    const unit = await prisma.unit.create({
        data: { slug: `${OPEN_PREFIX}UNIT`.toLowerCase(), name: "KG" },
    });
    const rmA = await prisma.rawMaterial.create({
        data: {
            id: "rm-open-a",
            barcode: `${OPEN_PREFIX}A`,
            slug: "rm-open-a",
            name: "RM Open A",
            unit_id: unit.id,
            is_others: false,
        },
    });
    const rmB = await prisma.rawMaterial.create({
        data: {
            id: "rm-open-b",
            barcode: `${OPEN_PREFIX}B`,
            slug: "rm-open-b",
            name: "RM Open B",
            unit_id: unit.id,
            is_others: false,
        },
    });
    const supplier = await prisma.supplier.create({
        data: { code: `${OPEN_PREFIX}SUP`, slug: `${OPEN_PREFIX}sup`.toLowerCase(), name: "Open Supplier", currency: "IDR", updated_by: ACTOR },
    });
    const warehouse = await prisma.warehouse.create({
        data: { slug: `${OPEN_PREFIX}WH`.toLowerCase(), name: "Open Warehouse", type: ["RAW_MATERIAL"], updated_by: ACTOR },
    });

    const seedPo = async (rmId: string, input: {
        slug: string;
        ordered: number;
        cancelled: number;
        status: "ORDERED" | "PARTIALLY_RECEIVED" | "DRAFT" | "CANCELLED" | "RECEIVED";
        poDate: Date;
        version?: number;
    }) => {
        const po = await prisma.purchaseOrder.create({
            data: {
                slug: input.slug,
                po_number: `PO-${input.slug.slice(-6).toUpperCase()}`,
                supplier_id: supplier.id,
                source: "MANUAL",
                status: input.status,
                currency: "IDR",
                exchange_rate: new Prisma.Decimal(1),
                version: input.version ?? 1,
                po_date: input.poDate,
                total_amount: new Prisma.Decimal(input.ordered * 1000),
                total_amount_idr: new Prisma.Decimal(input.ordered * 1000),
                supplier_payable_amount: new Prisma.Decimal(input.ordered * 1000),
                supplier_payable_amount_idr: new Prisma.Decimal(input.ordered * 1000),
                created_by: ACTOR,
                updated_by: ACTOR,
                items: {
                    create: [{
                        slug: `${input.slug}-item`,
                        rm_id: rmId,
                        rm_code_snapshot: null,
                        rm_name_snapshot: "RM Open",
                        rm_uom_snapshot: "KG",
                        ordered_qty: new Prisma.Decimal(input.ordered),
                        cancelled_qty: new Prisma.Decimal(input.cancelled),
                        manual_qty: new Prisma.Decimal(input.ordered),
                        unit_price: new Prisma.Decimal(1000),
                    }],
                },
            },
            include: { items: true },
        });
        return po;
    };

    const seedReceipt = async (
        poId: string,
        poItemId: string,
        qty: number,
        date: Date,
        input: { missingQty?: number; type?: "RECEIPT" | "REVERSAL"; reversalOfItemId?: string } = {},
    ) => {
        const type = input.type ?? "RECEIPT";
        const movement = await prisma.stockMovement.create({
            data: {
                entity_type: "RM",
                entity_id: rmA.id,
                location_id: warehouse.id,
                period_month: new Date("2026-08-01T00:00:00.000Z"),
                type: "IN",
                qty: new Prisma.Decimal(qty),
                qty_before: new Prisma.Decimal(0),
                qty_after: new Prisma.Decimal(qty),
                reason: `${OPEN_PREFIX}rcv`,
                created_by: ACTOR,
            },
        });
        const receipt = await prisma.purchaseReceipt.create({
            data: {
                slug: `${OPEN_PREFIX}rcv-${crypto.randomUUID()}`,
                receipt_number: `${OPEN_PREFIX}RCV-${crypto.randomUUID().slice(0, 8)}`,
                po_id: poId,
                warehouse_id: warehouse.id,
                type,
                receipt_date: date,
                idempotency_key: crypto.randomUUID(),
                request_hash: "b".repeat(64),
                po_version: 2,
                created_by: ACTOR,
            },
        });
        return prisma.purchaseReceiptItem.create({
            data: {
                 slug: `${OPEN_PREFIX}rcv-item-${crypto.randomUUID()}`,
                 receipt_id: receipt.id,
                 po_id: poId,
                 po_item_id: poItemId,
                type,
                qty: new Prisma.Decimal(qty),
                missing_qty: new Prisma.Decimal(input.missingQty ?? 0),
                reversal_of_item_id: input.reversalOfItemId ?? null,
                stock_movement_id: movement.id,
                created_by: ACTOR,
            },
        });
    };

    // RM A: 100 - 20 received - 10 cancelled = 70 open.
    const poA = await seedPo(rmA.id, {
        slug: "po-open-a",
        ordered: 100,
        cancelled: 10,
        status: "PARTIALLY_RECEIVED",
        poDate: new Date("2026-07-01T00:00:00.000Z"),
    });
    await seedReceipt(poA.id, poA.items[0]!.id, 20, new Date("2026-07-10T00:00:00.000Z"));
    if (options.withMissingReversal) {
        const missingReceipt = await seedReceipt(
            poA.id,
            poA.items[0]!.id,
            0,
            new Date("2026-08-11T00:00:00.000Z"),
            { missingQty: 20 },
        );
        await seedReceipt(
            poA.id,
            poA.items[0]!.id,
            0,
            new Date("2026-08-12T00:00:00.000Z"),
            { type: "REVERSAL", missingQty: 5, reversalOfItemId: missingReceipt.id },
        );
    }

    // RM B: 50 - 15 received = 35 open.
    const poB = await seedPo(rmB.id, {
        slug: "po-open-b",
        ordered: 50,
        cancelled: 0,
        status: "PARTIALLY_RECEIVED",
        poDate: new Date("2026-07-01T00:00:00.000Z"),
    });
    await seedReceipt(poB.id, poB.items[0]!.id, 15, new Date("2026-07-10T00:00:00.000Z"));

    // Excluded: DRAFT and CANCELLED and RECEIVED rows.
    await seedPo(rmA.id, {
        slug: "po-open-a-draft",
        ordered: 30,
        cancelled: 0,
        status: "ORDERED",
        poDate: new Date("2026-08-01T00:00:00.000Z"),
    });
    await prisma.purchaseOrder.update({ where: { slug: "po-open-a-draft" }, data: { status: "DRAFT", po_number: null } });
    await seedPo(rmB.id, {
        slug: "po-open-b-cancelled",
        ordered: 10,
        cancelled: 10,
        status: "CANCELLED",
        poDate: new Date("2026-08-01T00:00:00.000Z"),
    });
    const receivedPo = await seedPo(rmA.id, {
        slug: "po-open-a-received",
        ordered: 40,
        cancelled: 0,
        status: "ORDERED",
        poDate: new Date("2026-08-01T00:00:00.000Z"),
    });
    await prisma.purchaseOrder.update({ where: { slug: "po-open-a-received" }, data: { status: "RECEIVED" } });
    await seedReceipt(receivedPo.id, receivedPo.items[0]!.id, 40, new Date("2026-08-05T00:00:00.000Z"));

    // Older still-open PO for RM A: adds 20 to RM A open (total 90).
    const poOld = await seedPo(rmA.id, {
        slug: "po-open-a-old",
        ordered: 20,
        cancelled: 0,
        status: "ORDERED",
        poDate: new Date("2026-05-01T00:00:00.000Z"),
    });

    await prisma.rMForecast.createMany({
        data: [rmA.id, rmB.id].map((rmId) => ({
            rm_id: rmId,
            month: ANCHOR.month,
            year: ANCHOR.year,
            base_forecast: new Prisma.Decimal(0),
            final_forecast: new Prisma.Decimal(0),
            forecast_for: new Date("2026-08-01T00:00:00.000Z"),
            generated_in: new Date("2026-08-01T00:00:00.000Z"),
        })),
    });

    return { rmA: rmA.id, rmB: rmB.id };
};

describe("Forecast RM Open PO batched read", () => {
    test("feeds page-wide Open PO aggregates into list rows with two batched queries", async () => {
        const { rmA } = await seedOpenForecast();
        let rawCalls = 0;
        const db = new Proxy(prisma, {
            get(target, prop, receiver) {
                if (prop === "$queryRaw") {
                    return (...args: Parameters<typeof prisma.$queryRaw>) => {
                        rawCalls += 1;
                        return Reflect.get(target, prop, receiver).apply(target, args);
                    };
                }
                return Reflect.get(target, prop, receiver);
            },
        }) as ForecastRmReadDb;

        const result = await getForecastRm(db, {
            search: OPEN_PREFIX,
            page: 1,
            take: 25,
            start_year: ANCHOR.year,
            start_month: ANCHOR.month,
        });

        const bySlug = new Map(result.items.map((row) => [row.rm_slug, row]));
        expect(bySlug.get("rm-open-a")?.open_po_quantity).toBe(90);
        expect(bySlug.get("rm-open-b")?.open_po_quantity).toBe(35);
        // 2 = scope count + scope page, 1 = agregat Open PO total, 1 = agregat Open PO
        // per bulan, 1 = stok GOOD di luar gudang QC_INCOMING (peran gudang), 1 = stok di QC
        // (HOLD + GOOD, "Di QC"), 1 = cadangan dan suplai selesai Prodev (T11, BR8, BR16), 1 = selisih Work Order
        // vs PO, 1 = catatan RM bulan baca (rm-notes N3), 1 = saldo terakhir untuk "Belum SO bulan ini"
        // (rm-stock BR9). Semuanya batched per halaman (tidak tumbuh per RM; halaman ini berisi dua RM).
        expect(result.items.length).toBeGreaterThanOrEqual(2);
        expect(rawCalls).toBe(10);
        void rmA;
    });

    test("rm-notes AC8: reads the notes of the page in one query for the read month", async () => {
        await seedOpenForecast();
        const rmA = await prisma.rawMaterial.findUniqueOrThrow({ where: { slug: "rm-open-a" } });
        const rmB = await prisma.rawMaterial.findUniqueOrThrow({ where: { slug: "rm-open-b" } });
        await prisma.rmPlanningNote.createMany({
            data: [
                { rm_id: rmA.id, month: ANCHOR.month, year: ANCHOR.year, note: "Catatan A", created_by: "t@test.local", updated_by: "t@test.local" },
                { rm_id: rmB.id, month: ANCHOR.month === 12 ? 1 : ANCHOR.month + 1, year: ANCHOR.year, note: "Bulan lain", created_by: "t@test.local", updated_by: "t@test.local" },
            ],
        });
        let noteCalls = 0;
        const db = new Proxy(prisma, {
            get(target, prop, receiver) {
                if (prop === "$queryRaw") {
                    return (...args: Parameters<typeof prisma.$queryRaw>) => {
                        const sql = args[0] as { strings?: readonly string[] };
                        if (sql.strings?.join("").includes("FROM rm_planning_notes")) noteCalls += 1;
                        return Reflect.get(target, prop, receiver).apply(target, args);
                    };
                }
                return Reflect.get(target, prop, receiver);
            },
        }) as ForecastRmReadDb;

        try {
            const result = await getForecastRm(db, { search: OPEN_PREFIX, page: 1, take: 25, start_year: ANCHOR.year, start_month: ANCHOR.month });

            const bySlug = new Map(result.items.map((row) => [row.rm_slug, row]));
            expect(noteCalls).toBe(1);
            expect(bySlug.get("rm-open-a")?.note?.text).toBe("Catatan A");
            expect(bySlug.get("rm-open-b")?.note).toBeNull();
        } finally {
            await prisma.rmPlanningNote.deleteMany({ where: { rm_id: { in: [rmA.id, rmB.id] } } });
        }
    });

    test("breaks Open PO down by po_date month and reconciles with the total", async () => {
        await seedOpenForecast();
        const result = await getForecastRm(prisma, {
            search: OPEN_PREFIX,
            page: 1,
            take: 25,
            start_year: ANCHOR.year,
            start_month: ANCHOR.month,
        });
        const bySlug = new Map(result.items.map((row) => [row.rm_slug, row]));

        const rowA = bySlug.get("rm-open-a");
        expect(rowA?.open_po_monthly).toEqual([
            { month: 5, year: 2026, quantity: 20 },
            { month: 7, year: 2026, quantity: 70 },
        ]);
        expect(rowA?.open_po_monthly.reduce((sum, m) => sum + m.quantity, 0)).toBe(
            rowA?.open_po_quantity,
        );

        const rowB = bySlug.get("rm-open-b");
        expect(rowB?.open_po_monthly).toEqual([
            { month: 7, year: 2026, quantity: 35 },
        ]);
        expect(rowB?.open_po_monthly.reduce((sum, m) => sum + m.quantity, 0)).toBe(
            rowB?.open_po_quantity,
        );
    });

    test("keeps monthly buckets aligned with the total after missing and reversal netting", async () => {
        await seedOpenForecast({ withMissingReversal: true });
        const result = await getForecastRmDetail(
            prisma,
            "rm-open-a",
            ANCHOR.month,
            ANCHOR.year,
        );
        expect(result.open_po_monthly).toEqual([
            { month: 5, year: 2026, quantity: 20 },
            { month: 7, year: 2026, quantity: 55 },
        ]);
        expect(
            result.open_po_monthly.reduce((sum, m) => sum + m.quantity, 0),
        ).toBe(result.open_po_quantity);
    });

    test("drops PO older than the 24 month history cap from the breakdown but not from the total", async () => {
        const { rmA } = await seedOpenForecast();
        await prisma.purchaseOrder.update({
            where: { slug: "po-open-a-old" },
            data: { po_date: new Date("2023-05-01T00:00:00.000Z") },
        });
        expect(rmA).toBe("rm-open-a");

        const result = await getForecastRmDetail(
            prisma,
            "rm-open-a",
            ANCHOR.month,
            ANCHOR.year,
        );
        expect(result.open_po_quantity).toBe(90);
        expect(result.open_po_monthly).toEqual([
            { month: 7, year: 2026, quantity: 70 },
        ]);
    });

    test("drops PO beyond the 12 month horizon from the breakdown but not from the total", async () => {
        await seedOpenForecast();
        await prisma.purchaseOrder.update({
            where: { slug: "po-open-a-old" },
            data: { po_date: new Date("2028-09-01T00:00:00.000Z") },
        });

        const result = await getForecastRmDetail(
            prisma,
            "rm-open-a",
            ANCHOR.month,
            ANCHOR.year,
        );

        expect(result.open_po_quantity).toBe(90);
        expect(result.open_po_monthly).toEqual([
            { month: 7, year: 2026, quantity: 70 },
        ]);
    });

    test("feeds Open PO aggregate into detail for a single RM", async () => {
        const { rmA } = await seedOpenForecast();
        const result = await getForecastRmDetail(
            prisma,
            "rm-open-a",
            ANCHOR.month,
            ANCHOR.year,
        );
        expect(result.rm_slug).toBe("rm-open-a");
        expect(result.open_po_quantity).toBe(90);
        expect(result.available_stock).toBe(result.net_stock + 90);
        expect(result.recommendation_quantity).toBe(
            Math.max(0, result.total_need - result.net_stock - 90),
        );
    });

    test("nets receipt missing quantities and reversals into Open PO availability", async () => {
        const { rmA } = await seedOpenForecast({ withMissingReversal: true });
        await prisma.rMForecast.update({
            where: { rm_id_month_year: { rm_id: rmA, month: ANCHOR.month, year: ANCHOR.year } },
            data: { base_forecast: 100, final_forecast: 100 },
        });

        const result = await getForecastRmDetail(
            prisma,
            "rm-open-a",
            ANCHOR.month,
            ANCHOR.year,
        );

        expect(rmA).toBe("rm-open-a");
        // 100 - 10 cancelled - 20 received - (20 missing - 5 reversed) + 20 old PO.
        expect(result.open_po_quantity).toBe(75);
        expect(result.available_stock).toBe(75);
        expect(result.recommendation_quantity).toBe(25);
    });
});

type GapStatus = "ORDERED" | "PARTIALLY_RECEIVED" | "RECEIVED" | "CANCELLED" | "DRAFT" | "PENDING_APPROVAL";

// Seeds one Work Order for rm-open-a in `year`/`month` with one PO allocation per entry in `allocations`.
const seedGapWorkOrder = async (
    rmId: string,
    input: {
        year: number;
        month: number;
        quantity: number;
        woStatus?: "DRAFT" | "APPROVED";
        prodevProjectionId?: string;
        discontinue?: boolean;
        allocations: { status: GapStatus; allocated: number; cancelled?: number }[];
    },
): Promise<void> => {
    const supplier = await prisma.supplier.findFirstOrThrow({ where: { code: `${OPEN_PREFIX}SUP` } });
    const wo = await prisma.rMWorkOrder.create({
        data: {
            rm_id: rmId, year: input.year, month: input.month,
            quantity: new Prisma.Decimal(input.quantity), status: input.woStatus ?? "APPROVED", created_by: ACTOR,
            ...(input.prodevProjectionId ? { source: "PRODEV", prodev_projection_id: input.prodevProjectionId } : {}),
            ...(input.discontinue ? { source: "DISCONTINUE" } : {}),
        },
    });
    for (const [index, alloc] of input.allocations.entries()) {
        const slug = `po-gap-${input.year}-${input.month}-${index}`;
        const po = await prisma.purchaseOrder.create({
            data: {
                slug, po_number: alloc.status === "DRAFT" ? null : `PO-GAP${input.year}${input.month}${index}`,
                supplier_id: supplier.id, source: "MANUAL", status: alloc.status, currency: "IDR",
                exchange_rate: new Prisma.Decimal(1), version: 1,
                po_date: new Date(Date.UTC(input.year, input.month - 1, 5)),
                total_amount: new Prisma.Decimal(1000), total_amount_idr: new Prisma.Decimal(1000),
                supplier_payable_amount: new Prisma.Decimal(1000), supplier_payable_amount_idr: new Prisma.Decimal(1000),
                created_by: ACTOR, updated_by: ACTOR,
                items: {
                    create: [{
                        slug: `${slug}-item`, rm_id: rmId, rm_code_snapshot: null, rm_name_snapshot: "RM Open",
                        rm_uom_snapshot: "KG", ordered_qty: new Prisma.Decimal(alloc.allocated),
                        cancelled_qty: new Prisma.Decimal(0), manual_qty: new Prisma.Decimal(0),
                        unit_price: new Prisma.Decimal(1000),
                    }],
                },
            },
            include: { items: true },
        });
        await prisma.pOWorkOrderAllocation.create({
            data: {
                work_order_id: wo.id, po_item_id: po.items[0]!.id,
                allocated_qty: new Prisma.Decimal(alloc.allocated),
                cancelled_qty: new Prisma.Decimal(alloc.cancelled ?? 0), created_by: ACTOR,
            },
        });
    }
};

const seedGapMatrix = async (rmId: string): Promise<void> => {
    // Anchor Aug 2026: the window runs Aug 2024 (inclusive) to Aug 2027 (exclusive).
    await seedGapWorkOrder(rmId, { year: 2026, month: 7, quantity: 100, allocations: [{ status: "ORDERED", allocated: 40 }] });
    await seedGapWorkOrder(rmId, { year: 2026, month: 6, quantity: 100, allocations: [{ status: "ORDERED", allocated: 100 }] });
    await seedGapWorkOrder(rmId, { year: 2026, month: 5, quantity: 100, allocations: [{ status: "CANCELLED", allocated: 40 }] });
    await seedGapWorkOrder(rmId, { year: 2026, month: 4, quantity: 100, allocations: [{ status: "DRAFT", allocated: 40 }] });
    await seedGapWorkOrder(rmId, { year: 2026, month: 3, quantity: 100, allocations: [{ status: "PENDING_APPROVAL", allocated: 40 }] });
    await seedGapWorkOrder(rmId, { year: 2026, month: 2, quantity: 100, allocations: [{ status: "ORDERED", allocated: 40, cancelled: 40 }] });
    await seedGapWorkOrder(rmId, { year: 2026, month: 1, quantity: 100, allocations: [{ status: "RECEIVED", allocated: 60 }] });
    await seedGapWorkOrder(rmId, { year: 2025, month: 12, quantity: 100, allocations: [{ status: "ORDERED", allocated: 70, cancelled: 30 }] });
    await seedGapWorkOrder(rmId, { year: 2025, month: 11, quantity: 100, woStatus: "DRAFT", allocations: [{ status: "ORDERED", allocated: 40 }] });
    await seedGapWorkOrder(rmId, { year: 2024, month: 7, quantity: 100, allocations: [{ status: "ORDERED", allocated: 40 }] });
    // Two POs for one Work Order: only the ORDERED one counts (30 of 100).
    await seedGapWorkOrder(rmId, {
        year: 2026, month: 8, quantity: 100,
        allocations: [{ status: "ORDERED", allocated: 30 }, { status: "CANCELLED", allocated: 50 }],
    });
};

const EXPECTED_GAPS = [
    { month: 12, year: 2025, work_order_quantity: 100, po_quantity: 40 },
    { month: 1, year: 2026, work_order_quantity: 100, po_quantity: 60 },
    { month: 7, year: 2026, work_order_quantity: 100, po_quantity: 40 },
    { month: 8, year: 2026, work_order_quantity: 100, po_quantity: 30 },
];

describe("Forecast RM work order PO gaps", () => {
    test("list read returns only approved Work Order months whose PO quantity differs, sorted", async () => {
        const { rmA, rmB } = await seedOpenForecast();
        await seedGapMatrix(rmA);
        const result = await getForecastRm(prisma, {
            search: OPEN_PREFIX, page: 1, take: 25, start_year: ANCHOR.year, start_month: ANCHOR.month,
        });
        const bySlug = new Map(result.items.map((row) => [row.rm_slug, row]));
        expect(bySlug.get("rm-open-a")?.work_order_po_gaps).toEqual(EXPECTED_GAPS);
        expect(bySlug.get("rm-open-b")?.work_order_po_gaps ?? []).toEqual([]);
        void rmB;
    });

    test("a Prodev Work Order never produces a gap, in the list read and the single-RM read", async () => {
        const { rmA } = await seedOpenForecast();
        await seedGapMatrix(rmA);
        const { projection } = await seedProjection("Gap", [{ key: "GAP", bom: [{ rm: { slug: "rm-open-a" }, quantity: 1 }] }]);
        // Oct 2026 is inside the window and has no General Work Order; the PO quantity (40) differs from 100.
        await seedGapWorkOrder(rmA, {
            year: 2026, month: 10, quantity: 100, prodevProjectionId: projection.id,
            allocations: [{ status: "ORDERED", allocated: 40 }],
        });
        const list = await getForecastRm(prisma, {
            search: OPEN_PREFIX, page: 1, take: 25, start_year: ANCHOR.year, start_month: ANCHOR.month,
        });
        expect(list.items.find((row) => row.rm_slug === "rm-open-a")?.work_order_po_gaps).toEqual(EXPECTED_GAPS);
        const detail = await getForecastRmDetail(prisma, "rm-open-a", ANCHOR.month, ANCHOR.year);
        expect(detail.work_order_po_gaps).toEqual(EXPECTED_GAPS);
    });

    test("a Discontinue Work Order never produces a gap, in the list read and the single-RM read (BR10)", async () => {
        const { rmA } = await seedOpenForecast();
        await seedGapMatrix(rmA);
        // Oct 2026 is inside the window and has no General Work Order; the PO quantity (40) differs from 100.
        await seedGapWorkOrder(rmA, {
            year: 2026, month: 10, quantity: 100, discontinue: true,
            allocations: [{ status: "ORDERED", allocated: 40 }],
        });
        const list = await getForecastRm(prisma, {
            search: OPEN_PREFIX, page: 1, take: 25, start_year: ANCHOR.year, start_month: ANCHOR.month,
        });
        expect(list.items.find((row) => row.rm_slug === "rm-open-a")?.work_order_po_gaps).toEqual(EXPECTED_GAPS);
        const detail = await getForecastRmDetail(prisma, "rm-open-a", ANCHOR.month, ANCHOR.year);
        expect(detail.work_order_po_gaps).toEqual(EXPECTED_GAPS);
    });

    test("single RM read returns the same gaps", async () => {
        const { rmA } = await seedOpenForecast();
        await seedGapMatrix(rmA);
        const result = await getForecastRmDetail(prisma, "rm-open-a", ANCHOR.month, ANCHOR.year);
        expect(result.work_order_po_gaps).toEqual(EXPECTED_GAPS);
    });
});

describe("getForecastRmOpenPo drill-down", () => {
    test("lists only open PO lines inside the requested month", async () => {
        await seedOpenForecast();
        const result = await getForecastRmOpenPo(prisma, "rm-open-a", {
            month: 7,
            year: 2026,
            page: 1,
            take: 25,
        });

        expect(result.total).toBe(1);
        expect(result.items).toHaveLength(1);
        const line = result.items[0]!;
        expect(line.po_slug).toBe("po-open-a");
        expect(line.po_status).toBe("PARTIALLY_RECEIVED");
        expect(line.supplier_name).toBe("Open Supplier");
        expect(line.ordered_qty).toBe(90);
        expect(line.received_qty).toBe(20);
        expect(line.open_qty).toBe(70);
        expect(line.po_date).toBeInstanceOf(Date);
        expect(line).not.toHaveProperty("unit_price");
        expect(line).not.toHaveProperty("currency");
    });

    // BR9: the drill-down orders by the PO sort key, so a mixed-width number keeps its sequence
    // order inside one month. Fixtures write po_number only; the trigger fills po_number_sort.
    test("orders open PO lines by the PO sort key of a mixed-width number", async () => {
        const { rmA } = await seedOpenForecast();
        const supplier = await prisma.supplier.findFirstOrThrow({ where: { code: `${OPEN_PREFIX}SUP` } });
        const seedNumberedPo = async (poNumber: string, tag: string) => {
            await prisma.purchaseOrder.create({
                data: {
                    slug: `${OPEN_PREFIX.toLowerCase()}po-${tag}`, po_number: poNumber, supplier_id: supplier.id,
                    source: "MANUAL", status: "ORDERED", currency: "IDR", exchange_rate: new Prisma.Decimal(1),
                    po_date: new Date("2026-07-01T00:00:00.000Z"),
                    total_amount: new Prisma.Decimal(10_000), total_amount_idr: new Prisma.Decimal(10_000),
                    supplier_payable_amount: new Prisma.Decimal(10_000), supplier_payable_amount_idr: new Prisma.Decimal(10_000),
                    created_by: ACTOR, updated_by: ACTOR,
                    items: {
                        create: [{
                            slug: `${OPEN_PREFIX.toLowerCase()}po-${tag}-item`, rm_id: rmA,
                            rm_code_snapshot: null, rm_name_snapshot: "RM Open", rm_uom_snapshot: "KG",
                            ordered_qty: new Prisma.Decimal(10), cancelled_qty: new Prisma.Decimal(0),
                            manual_qty: new Prisma.Decimal(10), unit_price: new Prisma.Decimal(1000),
                        }],
                    },
                },
            });
        };
        await seedNumberedPo("PO-202607-0123", "num-0123");
        await seedNumberedPo("PO-202607-000124", "num-000124");
        await seedNumberedPo("PO-202607-000050", "num-000050");

        const result = await getForecastRmOpenPo(prisma, "rm-open-a", { month: 7, year: 2026, page: 1, take: 25 });

        expect(result.items.map((row) => row.po_number)).toEqual([
            "PO-202607-000050", "PO-202607-0123", "PO-202607-000124", "PO-OPEN-A",
        ]);
    });

    test("returns an empty page for a month without open PO", async () => {
        await seedOpenForecast();
        const result = await getForecastRmOpenPo(prisma, "rm-open-a", {
            month: 6,
            year: 2026,
            page: 1,
            take: 25,
        });
        expect(result.total).toBe(0);
        expect(result.items).toEqual([]);
    });

    test("preserves the total when the requested page is beyond the last page", async () => {
        await seedOpenForecast();
        const result = await getForecastRmOpenPo(prisma, "rm-open-a", {
            month: 7,
            year: 2026,
            page: 2,
            take: 1,
        });

        expect(result.items).toEqual([]);
        expect(result.total).toBe(1);
    });

    test("throws NotFoundError for an unknown RM slug", async () => {
        await seedOpenForecast();
        await expect(
            getForecastRmOpenPo(prisma, "rm-tidak-ada", { month: 7, year: 2026 }),
        ).rejects.toThrow("RM tidak ditemukan / tidak eligible forecast");
    });
});

describe("Open PO readers with QC count corrections (R1-F4)", () => {
    // Adds one legacy-shape receipt row for an RM B PO and returns its coverage target.
    const addReceipt = async (poId: string, poItemId: string, qty: number): Promise<CoverageReceiptTarget> => {
        const warehouse = await prisma.warehouse.findUniqueOrThrow({ where: { slug: `${OPEN_PREFIX}WH`.toLowerCase() } });
        const receipt = await prisma.purchaseReceipt.create({
            data: {
                slug: `${OPEN_PREFIX}rcv-${crypto.randomUUID()}`,
                receipt_number: `${OPEN_PREFIX}Q-${crypto.randomUUID().slice(0, 8)}`,
                po_id: poId,
                warehouse_id: warehouse.id,
                type: "RECEIPT",
                receipt_date: new Date("2026-08-10T00:00:00.000Z"),
                idempotency_key: crypto.randomUUID(),
                request_hash: "c".repeat(64),
                po_version: 2,
                created_by: ACTOR,
            },
        });
        const item = await prisma.purchaseReceiptItem.create({
            data: {
                slug: `${OPEN_PREFIX}rcv-item-${crypto.randomUUID()}`,
                receipt_id: receipt.id,
                po_id: poId,
                po_item_id: poItemId,
                type: "RECEIPT",
                qty: new Prisma.Decimal(qty),
                created_by: ACTOR,
            },
        });
        return {
            po_id: poId,
            po_item_id: poItemId,
            rm_id: "rm-open-b",
            destination_warehouse_id: warehouse.id,
            receipt_id: receipt.id,
            receipt_item_id: item.id,
            received_qty: qty,
        };
    };

    const readBoth = async () => {
        const list = await getForecastRm(prisma, { search: OPEN_PREFIX, page: 1, take: 25, start_year: ANCHOR.year, start_month: ANCHOR.month });
        const row = list.items.find((item) => item.rm_slug === "rm-open-b");
        const detail = await getForecastRmDetail(prisma, "rm-open-b", ANCHOR.month, ANCHOR.year);
        return {
            aggregate: row?.open_po_quantity,
            monthlySum: row?.open_po_monthly.reduce((sum, bucket) => sum + bucket.quantity, 0),
            detailAggregate: detail.open_po_quantity,
            detailMonthlySum: detail.open_po_monthly.reduce((sum, bucket) => sum + bucket.quantity, 0),
        };
    };

    test("aggregate and monthly Open PO stay equal for receipt 100, count -2, follow-up +2, and a reversed correction", async () => {
        // RM A keeps the legacy missing and missing reversal rows; RM B carries the QC corrections.
        await seedOpenForecast({ withMissingReversal: true });
        const supplier = await prisma.supplier.findFirstOrThrow({ where: { code: `${OPEN_PREFIX}SUP` } });
        const po = await prisma.purchaseOrder.create({
            data: {
                slug: "po-open-b-qc",
                po_number: "PO-OPEN-B-QC",
                supplier_id: supplier.id,
                source: "MANUAL",
                status: "PARTIALLY_RECEIVED",
                currency: "IDR",
                exchange_rate: new Prisma.Decimal(1),
                version: 1,
                po_date: new Date("2026-08-01T00:00:00.000Z"),
                total_amount: new Prisma.Decimal(100000),
                total_amount_idr: new Prisma.Decimal(100000),
                supplier_payable_amount: new Prisma.Decimal(100000),
                supplier_payable_amount_idr: new Prisma.Decimal(100000),
                created_by: ACTOR,
                updated_by: ACTOR,
                items: { create: [{
                    slug: "po-open-b-qc-item",
                    rm_id: "rm-open-b",
                    rm_code_snapshot: null,
                    rm_name_snapshot: "RM Open",
                    rm_uom_snapshot: "KG",
                    ordered_qty: new Prisma.Decimal(100),
                    cancelled_qty: new Prisma.Decimal(0),
                    manual_qty: new Prisma.Decimal(100),
                    unit_price: new Prisma.Decimal(1000),
                }] },
            },
            include: { items: true },
        });
        const poItemId = po.items[0]!.id;
        const expectBoth = async (openOfQcPo: number) => {
            const both = await readBoth();
            // RM B base: po-open-b keeps 35 open in July.
            expect(both).toEqual({
                aggregate: 35 + openOfQcPo,
                monthlySum: 35 + openOfQcPo,
                detailAggregate: 35 + openOfQcPo,
                detailMonthlySum: 35 + openOfQcPo,
            });
        };

        const first = await addReceipt(po.id, poItemId, 100);
        await expectBoth(0);
        await seedCountCorrection(first, 98);
        await expectBoth(2);
        const drill = await getForecastRmOpenPo(prisma, "rm-open-b", { month: 8, year: 2026, page: 1, take: 25 });
        expect(drill.items.find((line) => line.po_slug === "po-open-b-qc")).toMatchObject({ ordered_qty: 100, received_qty: 98, open_qty: 2 });
        const followUp = await addReceipt(po.id, poItemId, 2);
        await expectBoth(0);
        const secondCount = await seedCountCorrection(followUp, 0);
        await expectBoth(2);
        await seedCountCorrectionReversal(secondCount);
        await expectBoth(0);

        // RM A keeps the legacy missing meaning: 100 - 10 - 20 - (20 - 5) + 20 old PO.
        const rmA = await getForecastRmDetail(prisma, "rm-open-a", ANCHOR.month, ANCHOR.year);
        expect(rmA.open_po_quantity).toBe(75);
        expect(rmA.open_po_monthly.reduce((sum, bucket) => sum + bucket.quantity, 0)).toBe(75);
    });
});

// Issuance-mode fixtures (README common data, RM usage BR8-BR11). Every RM and FG
// uses the RMUSE prefix so the cleanup removes only these rows.
const USAGE_PREFIX = "RMUSE-";
const USAGE_ACTOR = "rm-usage-read@test.local";
const USAGE_ANCHOR = { year: 2026, month: 11 };
const USAGE_PERIOD = { year: 2026, month: 10 };

type UsageFixture = {
    box: string;
    safe: string;
    tape: string;
    rec: string;
    disc: string;
    chAll: number;
    chOff: number;
};

const setFgForecastActive = (active: boolean) =>
    prisma.forecastSetting.upsert({
        where: { id: FORECAST_SETTING_ID },
        create: { id: FORECAST_SETTING_ID, fg_forecast_active: active },
        update: { fg_forecast_active: active },
    });

const cleanupUsageFixtures = async (): Promise<void> => {
    const rmIds = (await prisma.rawMaterial.findMany({
        where: { barcode: { startsWith: USAGE_PREFIX } },
        select: { id: true },
    })).map(({ id }) => id);
    const fgIds = (await prisma.finishGood.findMany({
        where: { code: { startsWith: USAGE_PREFIX } },
        select: { id: true },
    })).map(({ id }) => id);
    await prisma.rMForecast.deleteMany({ where: { rm_id: { in: rmIds } } });
    await prisma.rMSafetyStock.deleteMany({ where: { rm_id: { in: rmIds } } });
    await prisma.rMIssuance.deleteMany({ where: { rm_id: { in: rmIds } } });
    await prisma.rawMaterialForecastParam.deleteMany({ where: { rm_id: { in: rmIds } } });
    await prisma.fGIssuance.deleteMany({ where: { fg_id: { in: fgIds } } });
    await prisma.fGRecipeItem.deleteMany({ where: { fg_id: { in: fgIds } } });
    await prisma.fGRecipe.deleteMany({ where: { fg_id: { in: fgIds } } });
    await prisma.finishGood.deleteMany({ where: { id: { in: fgIds } } });
    await prisma.rawMaterial.deleteMany({ where: { id: { in: rmIds } } });
    await prisma.issuanceChannel.deleteMany({ where: { code: { startsWith: "RMUSE_" } } });
};

const seedUsageRm = (key: string, isOthers: boolean) =>
    prisma.rawMaterial.create({
        data: {
            barcode: `${USAGE_PREFIX}${key.toUpperCase()}`,
            slug: `rmuse-${key}`,
            name: `RMUSE ${key}`,
            is_others: isOthers,
            updated_by: USAGE_ACTOR,
        },
    });

const seedUsageFg = (key: string, status: "ACTIVE" | "DISCONTINUE") =>
    prisma.finishGood.create({
        data: {
            code: `${USAGE_PREFIX}FG-${key}`,
            slug: `rmuse-fg-${key.toLowerCase()}`,
            name: `RMUSE FG ${key}`,
            status,
            updated_by: USAGE_ACTOR,
        },
    });

const seedUsageRecipe = async (fgId: string, rmId: string, quantity: number): Promise<void> => {
    await prisma.fGRecipe.create({ data: { fg_id: fgId, updated_by: USAGE_ACTOR } });
    await prisma.fGRecipeItem.create({ data: { fg_id: fgId, rm_id: rmId, quantity, use_size_calc: false } });
};

const seedUsageFixtures = async (): Promise<UsageFixture> => {
    const chAll = await prisma.issuanceChannel.create({ data: { code: "RMUSE_ALL", name: "RMUSE ALL", created_by: USAGE_ACTOR } });
    const chOff = await prisma.issuanceChannel.create({ data: { code: "RMUSE_OFF", name: "RMUSE OFF", created_by: USAGE_ACTOR } });
    const box = await seedUsageRm("box", false);
    const safe = await seedUsageRm("safe", false);
    const tape = await seedUsageRm("tape", true);
    const rec = await seedUsageRm("rec", true);
    const disc = await seedUsageRm("disc", true);

    // BOX: RM Issuance 2026-10 of 100 (ALL) and 200 (OFFLINE); FG-A 700 through the BOM (AC17, AC22).
    const fgA = await seedUsageFg("A", "ACTIVE");
    await seedUsageRecipe(fgA.id, box.id, 1);
    await prisma.fGIssuance.create({ data: { fg_id: fgA.id, channel_id: chAll.id, year: 2026, month: 10, qty: 700, created_by: USAGE_ACTOR } });
    await prisma.rMIssuance.create({ data: { rm_id: box.id, channel_id: chAll.id, year: 2026, month: 10, qty: 100, created_by: USAGE_ACTOR } });
    await prisma.rMIssuance.create({ data: { rm_id: box.id, channel_id: chOff.id, year: 2026, month: 10, qty: 200, created_by: USAGE_ACTOR } });

    // SAFE: RM Issuance only, 2026-07..10 = 1,000, 1,000, 1,200, 800 (AC20).
    for (const [month, qty] of [[7, 1000], [8, 1000], [9, 1200], [10, 800]] as const) {
        await prisma.rMIssuance.create({ data: { rm_id: safe.id, channel_id: chAll.id, year: 2026, month, qty, created_by: USAGE_ACTOR } });
    }

    // TAPE: Others with RM Issuance 2026-10 of 40 and no recipe (AC21, AC23).
    await prisma.rMIssuance.create({ data: { rm_id: tape.id, channel_id: chAll.id, year: 2026, month: 10, qty: 40, created_by: USAGE_ACTOR } });

    // REC: Others in the recipe of ACTIVE FG-B, 2 per unit, FG Issuance 50 per month (AC34).
    const fgB = await seedUsageFg("B", "ACTIVE");
    await seedUsageRecipe(fgB.id, rec.id, 2);
    for (const month of [7, 8, 9, 10]) {
        await prisma.fGIssuance.create({ data: { fg_id: fgB.id, channel_id: chAll.id, year: 2026, month, qty: 50, created_by: USAGE_ACTOR } });
    }

    // DISC: Others only in the recipe of a DISCONTINUE FG (AC34).
    const fgD = await seedUsageFg("D", "DISCONTINUE");
    await seedUsageRecipe(fgD.id, disc.id, 1);
    await prisma.fGIssuance.create({ data: { fg_id: fgD.id, channel_id: chAll.id, year: 2026, month: 10, qty: 30, created_by: USAGE_ACTOR } });

    return { box: box.id, safe: safe.id, tape: tape.id, rec: rec.id, disc: disc.id, chAll: chAll.id, chOff: chOff.id };
};

const seedStoredRmForecast = (rmId: string, month: number, year: number, base: number) =>
    prisma.rMForecast.create({
        data: {
            rm_id: rmId,
            month,
            year,
            base_forecast: base,
            final_forecast: base,
            forecast_for: new Date(Date.UTC(year, month - 1, 1)),
            generated_in: new Date(Date.UTC(2026, 10, 1)),
            is_actionable: true,
            updated_by: USAGE_ACTOR,
        },
    });

const usageListQuery = (overrides: { search: string; is_others: boolean }) => ({
    start_month: USAGE_ANCHOR.month,
    start_year: USAGE_ANCHOR.year,
    horizon: 1,
    page: 1,
    take: 50,
    ...overrides,
});

describe("resolveRmUsageMap — usage parts by FG Forecast mode (BR8, BR11)", () => {
    let fixture: UsageFixture;
    beforeEach(async () => {
        await cleanupUsageFixtures();
        fixture = await seedUsageFixtures();
    });
    afterEach(cleanupUsageFixtures);

    test("inactive: RM Issuance of every channel plus the BOM usage, for a regular and an Others RM (AC17, AC21)", async () => {
        const usage = await resolveRmUsageMap(prisma, [fixture.box, fixture.tape], [USAGE_PERIOD], "RM_ISSUANCE_AND_BOM");

        expect(usage.get(`${fixture.box}|2026|10`)).toEqual({ rm_issuance: 300, bom_usage: 700 });
        expect(usage.get(`${fixture.tape}|2026|10`)).toEqual({ rm_issuance: 40, bom_usage: 0 });
    });

    test("active: the BOM usage only, and RM Issuance is zero for every RM (AC22, BR11)", async () => {
        await setFgForecastActive(true);
        const usage = await resolveRmUsageMap(prisma, [fixture.box, fixture.tape, fixture.rec], [USAGE_PERIOD], "BOM_ONLY");

        expect(usage.get(`${fixture.box}|2026|10`)).toEqual({ rm_issuance: 0, bom_usage: 700 });
        expect(usage.get(`${fixture.tape}|2026|10`)).toEqual({ rm_issuance: 0, bom_usage: 0 });
        expect(usage.get(`${fixture.rec}|2026|10`)).toEqual({ rm_issuance: 0, bom_usage: 100 });
    });
});

describe("Forecast RM usage follows FG Forecast mode (BR8, BR9, BR11)", () => {
    let fixture: UsageFixture;
    beforeEach(async () => {
        await cleanupUsageFixtures();
        fixture = await seedUsageFixtures();
    });
    afterEach(async () => {
        await cleanupUsageFixtures();
        await setFgForecastActive(false);
    });

    test("inactive: the history column shows RM Issuance plus BOM, with both parts (AC17)", async () => {
        await setFgForecastActive(false);
        const [item] = (await getForecastRm(prisma, usageListQuery({ search: "RMUSE-BOX", is_others: false }))).items;

        const entry = item?.sales_history.find((h) => h.year === 2026 && h.month === 10);
        expect(entry).toMatchObject({ actual_sales: 1000, rm_issuance: 300, bom_usage: 700 });
    });

    test("inactive: the safety average of a regular RM uses the BR8 usage of the window (AC20)", async () => {
        await setFgForecastActive(false);
        const [item] = (await getForecastRm(prisma, usageListQuery({ search: "RMUSE-SAFE", is_others: false }))).items;

        expect(item?.effective_safety_stock).toBe(1000);
    });

    test("inactive: an Others RM shows its RM Issuance as usage, with the RM part and no BOM part (AC21)", async () => {
        await setFgForecastActive(false);
        const [item] = (await getForecastRm(prisma, usageListQuery({ search: "RMUSE-TAPE", is_others: true }))).items;

        const entry = item?.sales_history.find((h) => h.year === 2026 && h.month === 10);
        expect(entry).toMatchObject({ actual_sales: 40, rm_issuance: 40, bom_usage: 0 });
    });

    test("active: the history column shows the BOM usage only and no RM part (AC22)", async () => {
        await setFgForecastActive(true);
        const [item] = (await getForecastRm(prisma, usageListQuery({ search: "RMUSE-BOX", is_others: false }))).items;

        const entry = item?.sales_history.find((h) => h.year === 2026 && h.month === 10);
        expect(entry).toMatchObject({ actual_sales: 700, rm_issuance: 0, bom_usage: 700 });
    });

    test("active: an Others RM in an ACTIVE recipe reads BOM usage 100 and plans from FG_BOM (AC34, AC35)", async () => {
        await setFgForecastActive(true);
        const rm = await getForecastRmDetail(prisma, "rmuse-rec", USAGE_ANCHOR.month, USAGE_ANCHOR.year);

        const entry = rm.sales_history.find((h) => h.year === 2026 && h.month === 10);
        expect(entry).toMatchObject({ actual_sales: 100, rm_issuance: 0, bom_usage: 100 });
        expect(rm.planning?.source).toBe("FG_BOM");
    });

    test("active: the Others list reports FG_BOM for an Others RM in an ACTIVE recipe; inactive keeps the Others mapper with no planning overlay (AC34)", async () => {
        await setFgForecastActive(true);
        const [active] = (await getForecastRm(prisma, usageListQuery({ search: "RMUSE-REC", is_others: true }))).items;
        expect(active?.planning?.source).toBe("FG_BOM");

        await setFgForecastActive(false);
        const [inactive] = (await getForecastRm(prisma, usageListQuery({ search: "RMUSE-REC", is_others: true }))).items;
        expect(inactive?.planning).toBeUndefined();
    });

    test("active: the detail of an Others RM outside every ACTIVE or FAVOURITE recipe answers 404 (AC23, BR11)", async () => {
        await seedStoredRmForecast(fixture.tape, USAGE_ANCHOR.month, USAGE_ANCHOR.year, 40);
        await setFgForecastActive(true);

        await expect(getForecastRmDetail(prisma, "rmuse-tape", USAGE_ANCHOR.month, USAGE_ANCHOR.year))
            .rejects.toMatchObject({ statusCode: 404 });
        await expect(getForecastRmDetail(prisma, "rmuse-disc", USAGE_ANCHOR.month, USAGE_ANCHOR.year))
            .rejects.toMatchObject({ statusCode: 404 });
    });

    test("settings save changes no issuance row and no stored forecast (AC24, BR12)", async () => {
        await seedStoredRmForecast(fixture.box, USAGE_ANCHOR.month, USAGE_ANCHOR.year, 555);
        const issuanceBefore = await prisma.rMIssuance.count({ where: { rm_id: fixture.box } });

        const settingBefore = await snapshotForecastSetting();
        try {
            const settings = { forecast_method: "MODEL" as const, use_lead_time: true, sales_history_months: 3, safety_window_months: 4, warehouse_safety: WAREHOUSE_SAFETY_DEFAULTS };
            await updateGlobalSettings({ ...settings, fg_forecast_active: true }, USAGE_ACTOR);
            await updateGlobalSettings({ ...settings, fg_forecast_active: false }, USAGE_ACTOR);

            expect(await prisma.rMIssuance.count({ where: { rm_id: fixture.box } })).toBe(issuanceBefore);
            const stored = await prisma.rMForecast.findFirst({ where: { rm_id: fixture.box, month: USAGE_ANCHOR.month, year: USAGE_ANCHOR.year } });
            expect(Number(stored?.base_forecast)).toBe(555);
        } finally {
            await restoreForecastSetting(settingBefore);
        }
    });
});
