import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { ResponseTableReportSchema, type ResponseTableReportDTO } from "@erp/shared/report/report.schema";
import { env } from "../../../config/env.js";
import prisma from "../../../config/prisma.js";
import { redisClient } from "../../../config/redis.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { rateLimitRequestKey } from "../../../middleware/rate.limit.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../setup.js";
import { cleanupItemStock, monthKey, newItem, newWarehouse, post, postStock, setReserved, tokenWith } from "./stock.fixture.js";

// POST /api/app/warehouse/item-stock/{fg,rm}/report/{csv,print} and .../summary/report/{csv,print} (BR36).
// Covers AC49, AC50, AC51, AC52, AC53, AC55, AC61, AB10, AB13, AB14 (the limiter), and the 401 and 403 of every
// report route. Each describe owns its prefix; cleanupItemStock removes the rows of that prefix.
// The Daftar report exports the live balance and has no month (item-stock-live BR13, AC16). The Ringkasan report is
// the movement report (BR7, BR13): Saldo Awal, Masuk, Keluar, Saldo Akhir, Tersedia of a month range. A test moves a
// movement to a past month with one UPDATE of created_at in the test database (BR4: no API takes a date).

const FG_READ = "warehouse:item-stock:fg:read";
const RM_READ = "warehouse:item-stock:rm:read";
const BASE = "/api/app/warehouse/item-stock";
const STAFF_EMAIL = "staff@test.local";
const BOM = "﻿";
const CRLF = "\r\n";

const P = "rpt-";
const SBY = `${P}gfg-sby`;
const CBB = `${P}gfg-cbb`;
const GOR = `${P}GOR`;
const DAFTAR_CSV = `${BASE}/fg/report/csv`;
const DAFTAR_PRINT = `${BASE}/fg/report/print`;
const RINGKASAN_CSV = `${BASE}/fg/summary/report/csv`;
const RINGKASAN_PRINT = `${BASE}/fg/summary/report/print`;

const csv = async (path: string, body: unknown, token: string): Promise<string> => {
    const res = await post(path, body, token);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/csv; charset=utf-8");
    // ignoreBOM keeps the UTF-8 byte order mark in the text. Response.text() would strip it and hide a missing BOM (AC49).
    return new TextDecoder("utf-8", { ignoreBOM: true }).decode(await res.arrayBuffer());
};

const printed = async (path: string, body: unknown, token: string): Promise<ResponseTableReportDTO> => {
    const res = await post(path, body, token);
    expect(res.status).toBe(200);
    return ResponseTableReportSchema.parse((await res.json()).data);
};

const lines = (rows: string[]): string => BOM + rows.join(CRLF) + CRLF;

describe("Daftar report: CSV and print (BR36, AC49, AC50, AC53, AB13)", () => {
    // GOR-30: SBY GOOD 10, CBB GOOD 4 (total 14). GOR-10: CBB REJECT 2. GOR-5: SBY GOOD 3, then GOOD 1 on the same
    // live row (total 4). ABC-6 matches no search below.
    beforeAll(async () => {
        await cleanupItemStock(P);
        const sby = await newWarehouse({ slug: SBY, name: "RPT Sidoarjo", types: ["FINISH_GOODS"] });
        const cbb = await newWarehouse({ slug: CBB, name: "RPT Cibubur", types: ["FINISH_GOODS"] });
        const gor30 = await newItem("FG", `${GOR}-30`, `${P}Gor 30`);
        const gor10 = await newItem("FG", `${GOR}-10`, `${P}Gor 10`);
        const gor5 = await newItem("FG", `${GOR}-5`, `${P}Gor 5`);
        const abc6 = await newItem("FG", `${P}ABC-6`, `${P}Abc 6`);
        await postStock(sby, [{ itemId: gor30, itemType: "FG", delta: 10 }]);
        await postStock(sby, [{ itemId: gor5, itemType: "FG", delta: 3 }]);
        await postStock(sby, [{ itemId: gor5, itemType: "FG", delta: 1 }]);
        await postStock(cbb, [{ itemId: gor30, itemType: "FG", delta: 4 }]);
        await postStock(cbb, [{ itemId: gor10, itemType: "FG", condition: "REJECT", delta: 2 }]);
        await postStock(sby, [{ itemId: abc6, itemType: "FG", delta: 6 }]);
    });

    afterAll(async () => {
        await cleanupItemStock(P);
    });

    const daftar = { search: GOR };
    const columns = ["sku", "name", `location_${SBY}`, "good_qty", "reject_qty", "total_qty"];

    test("AC16 and AC49: CSV holds the live balances of the 3 matching rows, the visible columns in table order, raw numbers, a BOM, and CRLF, and no month value", async () => {
        const text = await csv(DAFTAR_CSV, { query: daftar, columns }, await tokenWith([FG_READ]));

        expect(text).toBe(lines([
            "SKU,Nama,RPT Sidoarjo,Good,Gudang Reject Saldo,Total",
            `${GOR}-10,${P}Gor 10,0,0,2,2`,
            `${GOR}-30,${P}Gor 30,10,14,0,14`,
            `${GOR}-5,${P}Gor 5,4,4,0,4`,
        ]));
        expect(text).not.toMatch(/\b20\d{2}-\d{2}\b/);
        expect(text.toLowerCase()).not.toContain("bulan");
    });

    test("a filter or a hidden column gives a different file (AC49)", async () => {
        const token = await tokenWith([FG_READ]);
        const shown = ["sku", "name", "total_qty"];
        const base = await csv(DAFTAR_CSV, { query: daftar, columns: shown }, token);

        const rejectOnly = await csv(DAFTAR_CSV, { query: { ...daftar, stock_condition: "REJECT" }, columns: shown }, token);
        const moreColumns = await csv(DAFTAR_CSV, { query: daftar, columns }, token);

        expect(rejectOnly).not.toBe(base);
        expect(moreColumns).not.toBe(base);
    });

    test("BR13: a report query with period_month answers 422 on every Daftar report route, and writes no activity row", async () => {
        const token = await tokenWith([FG_READ, RM_READ]);
        const count = () => prisma.loggingActivity.count({ where: { email: STAFF_EMAIL, description: { startsWith: "Laporan stok item" } } });
        const before = await count();

        for (const path of [DAFTAR_CSV, DAFTAR_PRINT, `${BASE}/rm/report/csv`, `${BASE}/rm/report/print`]) {
            expect((await post(path, { query: { ...daftar, period_month: "2026-11" }, columns }, token)).status).toBe(422);
        }
        expect(await count()).toBe(before);
    });

    test("the stock condition filter narrows the report rows like the screen (AC49, AC63)", async () => {
        const text = await csv(DAFTAR_CSV, { query: { ...daftar, stock_condition: "REJECT" }, columns: ["sku", "reject_qty"] }, await tokenWith([FG_READ]));

        expect(text).toBe(lines(["SKU,Gudang Reject Saldo", `${GOR}-10,2`]));
    });

    test("without columns the server picks the screen columns in table order (AB13)", async () => {
        const text = await csv(DAFTAR_CSV, { query: daftar }, await tokenWith([FG_READ]));

        expect(text).toBe(lines([
            "SKU,Nama,RPT Cibubur,RPT Sidoarjo,Good,Good Dipesan,Good Tersedia,Good Kurang,Gudang Reject Saldo,Gudang Reject Dipesan,Gudang Return Saldo,Gudang Return Dipesan,Total",
            `${GOR}-10,${P}Gor 10,2,0,0,0,0,0,2,0,0,0,2`,
            `${GOR}-30,${P}Gor 30,4,10,14,0,14,0,0,0,0,0,14`,
            `${GOR}-5,${P}Gor 5,0,4,4,0,4,0,0,0,0,0,4`,
        ]));
    });

    test("print JSON holds the same 3 rows with the same visible columns (AC50)", async () => {
        const report = await printed(DAFTAR_PRINT, { query: daftar, columns }, await tokenWith([FG_READ]));

        expect(report.columns.map((column) => column.label)).toEqual(["SKU", "Nama", "RPT Sidoarjo", "Good", "Gudang Reject Saldo", "Total"]);
        expect(report.total).toBe(3);
        expect(report.rows).toEqual([
            { sku: `${GOR}-10`, name: `${P}Gor 10`, [`location_${SBY}`]: 0, good_qty: 0, reject_qty: 2, total_qty: 2 },
            { sku: `${GOR}-30`, name: `${P}Gor 30`, [`location_${SBY}`]: 10, good_qty: 14, reject_qty: 0, total_qty: 14 },
            { sku: `${GOR}-5`, name: `${P}Gor 5`, [`location_${SBY}`]: 4, good_qty: 4, reject_qty: 0, total_qty: 4 },
        ]);
    });

    test("a report writes one activity row without SKU or quantity (AC53, S02)", async () => {
        const count = () => prisma.loggingActivity.count({ where: { email: STAFF_EMAIL, description: { startsWith: "Laporan stok item" } } });
        const before = await count();

        await csv(DAFTAR_CSV, { query: daftar, columns }, await tokenWith([FG_READ]));

        expect((await count()) - before).toBe(1);
        const row = await prisma.loggingActivity.findFirst({
            where: { email: STAFF_EMAIL, description: { startsWith: "Laporan stok item" } },
            orderBy: { id: "desc" },
        });
        expect(row!.description).not.toContain(P);
    });

    test("a body with scope, selected_ids, an unknown column, a Warehouse outside the view, or a query page answers 422 (AB13)", async () => {
        const token = await tokenWith([FG_READ]);
        const bodies = [
            { query: daftar, scope: "ALL" },
            { query: daftar, selected_ids: ["00000000-0000-4000-8000-000000000001"] },
            { query: daftar, columns: ["password"] },
            { query: daftar, columns: [`location_${P}missing`] },
            { query: { ...daftar, page: 2 } },
        ];
        for (const body of bodies) {
            expect((await post(DAFTAR_CSV, body, token)).status).toBe(422);
            expect((await post(DAFTAR_PRINT, body, token)).status).toBe(422);
        }
    });
});

describe("Ringkasan report: CSV and print (BR7, BR13, BR36, AC16)", () => {
    const M0 = monthKey(0);
    const M1 = monthKey(-1);

    // GOR-30: SBY GOOD 10, CBB GOOD 4 now. GOR-10: CBB REJECT 2 now. GOR-5: SBY GOOD 3 last month, then GOOD 1 now.
    beforeAll(async () => {
        await cleanupItemStock(P);
        const sby = await newWarehouse({ slug: SBY, name: "RPT Sidoarjo", types: ["FINISH_GOODS"] });
        const cbb = await newWarehouse({ slug: CBB, name: "RPT Cibubur", types: ["FINISH_GOODS"] });
        const gor30 = await newItem("FG", `${GOR}-30`, `${P}Gor 30`);
        const gor10 = await newItem("FG", `${GOR}-10`, `${P}Gor 10`);
        const gor5 = await newItem("FG", `${GOR}-5`, `${P}Gor 5`);
        await postStock(sby, [{ itemId: gor30, itemType: "FG", delta: 10 }]);
        await postStock(cbb, [{ itemId: gor30, itemType: "FG", delta: 4 }]);
        await postStock(cbb, [{ itemId: gor10, itemType: "FG", condition: "REJECT", delta: 2 }]);
        await postStock(sby, [{ itemId: gor5, itemType: "FG", delta: 3 }]);
        // A test fixture moves this movement to last month in the test database; no API takes a date (BR4).
        await prisma.$executeRaw`UPDATE item_stock_movements SET created_at = ${`${M1}-05T05:00:00.000`}::timestamp WHERE item_id = ${gor5}`;
        await postStock(sby, [{ itemId: gor5, itemType: "FG", delta: 1 }]);
    });

    afterAll(async () => {
        await cleanupItemStock(P);
    });

    const range = { search: GOR, period_month: M0, period_month_to: M0 };
    const allColumns = ["sku", "name", "opening", "in", "out", "closing", "available"];

    test("BR13: the CSV holds the 3 matching rows with the movement columns in table order, raw numbers, a BOM, and CRLF", async () => {
        const text = await csv(RINGKASAN_CSV, { query: range, columns: allColumns }, await tokenWith([FG_READ]));

        expect(text).toBe(lines([
            "SKU,Nama,Saldo Awal,Masuk,Keluar,Saldo Akhir,Tersedia",
            `${GOR}-10,${P}Gor 10,0,2,0,2,0`,
            `${GOR}-30,${P}Gor 30,0,14,0,14,14`,
            `${GOR}-5,${P}Gor 5,3,1,0,4,4`,
        ]));
        expect(text).not.toMatch(/\bperiod_\d{4}/);
    });

    test("a hidden column gives a different file, in the order of the request (AC49)", async () => {
        const text = await csv(RINGKASAN_CSV, { query: range, columns: ["sku", "closing", "available"] }, await tokenWith([FG_READ]));

        expect(text).toBe(lines(["SKU,Saldo Akhir,Tersedia", `${GOR}-10,2,0`, `${GOR}-30,14,14`, `${GOR}-5,4,4`]));
    });

    test("the print JSON holds the same 3 rows and the default columns (AC50)", async () => {
        const report = await printed(RINGKASAN_PRINT, { query: range }, await tokenWith([FG_READ]));

        expect(report.columns.map((column) => column.key)).toEqual(allColumns);
        expect(report.columns.map((column) => column.label)).toEqual(["SKU", "Nama", "Saldo Awal", "Masuk", "Keluar", "Saldo Akhir", "Tersedia"]);
        expect(report.total).toBe(3);
        expect(report.rows.map((row) => row.sku)).toEqual([`${GOR}-10`, `${GOR}-30`, `${GOR}-5`]);
        expect(report.rows[2]).toMatchObject({ opening: 3, in: 1, out: 0, closing: 4, available: 4 });
    });

    test("a range over two months reads the opening before the first month: GOR-5 shows 0, 4, 0, 4", async () => {
        const report = await printed(RINGKASAN_PRINT, { query: { ...range, period_month: M1 } }, await tokenWith([FG_READ]));

        expect(report.rows[2]).toMatchObject({ sku: `${GOR}-5`, opening: 0, in: 4, out: 0, closing: 4, available: 4 });
    });

    test("without a month the report covers the current month", async () => {
        const report = await printed(RINGKASAN_PRINT, { query: { search: GOR } }, await tokenWith([FG_READ]));

        expect(report.rows[2]).toMatchObject({ sku: `${GOR}-5`, opening: 3, in: 1, closing: 4 });
    });

    test("S7c1: a range that ends before the current month has no Tersedia: null in print and an empty cell in the CSV", async () => {
        const past = { search: GOR, period_month: M1, period_month_to: M1 };
        const token = await tokenWith([FG_READ]);

        const report = await printed(RINGKASAN_PRINT, { query: past }, token);
        const text = await csv(RINGKASAN_CSV, { query: past, columns: ["sku", "closing", "available"] }, token);

        expect(report.rows.map((row) => row.available)).toEqual([null, null, null]);
        expect(report.rows[2]).toMatchObject({ sku: `${GOR}-5`, opening: 0, in: 3, out: 0, closing: 3, available: null });
        expect(text).toBe(lines(["SKU,Saldo Akhir,Tersedia", `${GOR}-10,0,`, `${GOR}-30,0,`, `${GOR}-5,3,`]));
    });

    test("the sort of the screen applies to the report", async () => {
        const report = await printed(RINGKASAN_PRINT, { query: { ...range, sortBy: "sku", sortOrder: "desc" } }, await tokenWith([FG_READ]));

        expect(report.rows.map((row) => row.sku)).toEqual([`${GOR}-5`, `${GOR}-30`, `${GOR}-10`]);
    });

    test("a report writes one activity row without SKU or quantity (AC53, S02)", async () => {
        const count = () => prisma.loggingActivity.count({ where: { email: STAFF_EMAIL, description: { startsWith: "Laporan stok item FG: Ringkasan" } } });
        const before = await count();

        await csv(RINGKASAN_CSV, { query: range }, await tokenWith([FG_READ]));

        expect((await count()) - before).toBe(1);
    });

    test("a body with scope, selected_ids, a page, an unknown column, an unknown key, or a bad range answers 422 and writes no activity row (AB13, AB5)", async () => {
        const token = await tokenWith([FG_READ]);
        const count = () => prisma.loggingActivity.count({ where: { email: STAFF_EMAIL, description: { startsWith: "Laporan stok item" } } });
        const before = await count();
        const bodies = [
            { query: range, scope: "ALL" },
            { query: range, selected_ids: ["00000000-0000-4000-8000-000000000001"] },
            { query: { ...range, page: 2 } },
            { query: range, columns: ["password"] },
            { query: range, columns: ["period_2026-12_total"] },
            { query: { ...range, period_month: monthKey(-12) } },
            // One month only: the service defaults the other to the current month and checks the 12-month cap again.
            { query: { search: GOR, period_month: monthKey(-12) } },
            { query: { ...range, period_month: monthKey(1), period_month_to: monthKey(1) } },
            { query: { ...range, period_month: M0, period_month_to: M1 } },
        ];
        for (const body of bodies) {
            expect((await post(RINGKASAN_CSV, body, token)).status).toBe(422);
            expect((await post(RINGKASAN_PRINT, body, token)).status).toBe(422);
        }
        expect(await count()).toBe(before);
    });
});

describe("RM report: CSV and print with 2-decimal quantities (BR36, AC49, AC50, AC55)", () => {
    const R = "rmr-";
    const PRD = `${R}grm-prd`;
    const FO = `${R}FO-AAA`;
    const RM_READ_TOKEN = () => tokenWith([RM_READ]);
    const daftar = { search: R };
    const range = { search: R, period_month: monthKey(0), period_month_to: monthKey(0) };

    // FO-AAA at PRD: GOOD 3.75 and REJECT 0.5. The Warehouse total is 4.25.
    beforeAll(async () => {
        await cleanupItemStock(R);
        const prd = await newWarehouse({ slug: PRD, name: "RMR Produksi", types: ["RAW_MATERIAL"] });
        const fo = await newItem("RM", FO, `${R}Fo AAA`);
        await postStock(prd, [{ itemId: fo, itemType: "RM", delta: "3.75" }]);
        await postStock(prd, [{ itemId: fo, itemType: "RM", condition: "REJECT", delta: "0.5" }]);
    });

    afterAll(async () => {
        await cleanupItemStock(R);
    });

    test("the RM Daftar CSV keeps two decimals in every quantity column (AC49)", async () => {
        const text = await csv(`${BASE}/rm/report/csv`, {
            query: daftar,
            columns: ["sku", "name", `location_${PRD}`, "good_qty", "reject_qty", "total_qty"],
        }, await RM_READ_TOKEN());

        expect(text).toBe(lines([
            "SKU,Nama,RMR Produksi,Good,REJECT,Total",
            `${FO},${R}Fo AAA,4.25,3.75,0.5,4.25`,
        ]));
    });

    test("the RM Daftar print holds the same two-decimal values in the table schema (AC50)", async () => {
        const report = await printed(`${BASE}/rm/report/print`, { query: daftar, columns: ["sku", "good_qty", "reject_qty", "total_qty"] }, await RM_READ_TOKEN());

        expect(report.columns.map((column) => column.label)).toEqual(["SKU", "Good", "REJECT", "Total"]);
        expect(report.rows).toEqual([{ sku: FO, good_qty: 3.75, reject_qty: 0.5, total_qty: 4.25 }]);
    });

    test("the RM Ringkasan CSV keeps two decimals in the movement columns (BR13)", async () => {
        const text = await csv(`${BASE}/rm/summary/report/csv`, {
            query: range,
            columns: ["sku", "name", "opening", "in", "out", "closing", "available"],
        }, await RM_READ_TOKEN());

        expect(text).toBe(lines([
            "SKU,Nama,Saldo Awal,Masuk,Keluar,Saldo Akhir,Tersedia",
            `${FO},${R}Fo AAA,0,4.25,0,4.25,3.75`,
        ]));
    });

    test("the RM Ringkasan print holds the movement cells with two decimals (BR13)", async () => {
        const report = await printed(`${BASE}/rm/summary/report/print`, { query: range }, await RM_READ_TOKEN());

        expect(report.rows).toEqual([{
            sku: FO,
            name: `${R}Fo AAA`,
            opening: 0,
            in: 4.25,
            out: 0,
            closing: 4.25,
            available: 3.75,
        }]);
    });
});

describe("Daftar report: Dipesan, Tersedia, Kurang of GOOD (BR51, BR55, AC110)", () => {
    const R = "rrv-";
    const PRD = `${R}grm-prd`;
    const KDN = `${R}grm-kdn`;
    const AAA = `${R}FO-AAA`;
    const TWO = `${R}FO-TWO`;
    const daftar = { search: R };
    const flat = ["sku", "good_qty", "good_reserved_qty", "good_available_qty", "good_shortage_qty", "reject_qty", "total_qty"];

    const reserve = (itemId: string, warehouseId: string, qty: number) => prisma.itemStockBalance.updateMany({
        where: { item_id: itemId, warehouse_id: warehouseId, stock_condition: "GOOD" },
        data: { reserved_qty: qty },
    });

    // AC110: FO-AAA at PRD has GOOD 10, Dipesan 8, REJECT 3. N4: FO-TWO is short at PRD (6, Dipesan 8) and has room at KDN (10, Dipesan 4).
    beforeAll(async () => {
        await cleanupItemStock(R);
        const prd = await newWarehouse({ slug: PRD, name: "RRV Produksi", types: ["RAW_MATERIAL"] });
        const kdn = await newWarehouse({ slug: KDN, name: "RRV Kedung", types: ["RAW_MATERIAL"] });
        const aaa = await newItem("RM", AAA, `${R}Fo AAA`);
        const two = await newItem("RM", TWO, `${R}Fo TWO`);
        await postStock(prd, [{ itemId: aaa, itemType: "RM", delta: 10 }, { itemId: aaa, itemType: "RM", condition: "REJECT", delta: 3 }]);
        await postStock(prd, [{ itemId: two, itemType: "RM", delta: 6 }]);
        await postStock(kdn, [{ itemId: two, itemType: "RM", delta: 10 }]);
        await reserve(aaa, prd, 8);
        await reserve(two, prd, 8);
        await reserve(two, kdn, 4);
    });

    afterAll(async () => {
        await cleanupItemStock(R);
    });

    test("AC110: the CSV shows Good 10, Good Dipesan 8, Good Tersedia 2, Good Kurang 0, and REJECT 3 in the order of the contract", async () => {
        const text = await csv(`${BASE}/rm/report/csv`, { query: daftar, columns: flat }, await tokenWith([RM_READ]));

        expect(text).toBe(lines([
            "SKU,Good,Good Dipesan,Good Tersedia,Good Kurang,REJECT,Total",
            `${AAA},10,8,2,0,3,13`,
            `${TWO},16,12,6,2,0,16`,
        ]));
    });

    test("AC110: the print JSON holds the same numbers and the labels of the CSV", async () => {
        const report = await printed(`${BASE}/rm/report/print`, { query: daftar, columns: flat }, await tokenWith([RM_READ]));

        expect(report.columns.map((column) => column.label)).toEqual(["SKU", "Good", "Good Dipesan", "Good Tersedia", "Good Kurang", "REJECT", "Total"]);
        expect(report.rows).toEqual([
            { sku: AAA, good_qty: 10, good_reserved_qty: 8, good_available_qty: 2, good_shortage_qty: 0, reject_qty: 3, total_qty: 13 },
            { sku: TWO, good_qty: 16, good_reserved_qty: 12, good_available_qty: 6, good_shortage_qty: 2, reject_qty: 0, total_qty: 16 },
        ]);
    });

    test("without columns the server picks the three new columns after Good, before REJECT (AB13)", async () => {
        const report = await printed(`${BASE}/rm/report/print`, { query: daftar }, await tokenWith([RM_READ]));

        expect(report.columns.map((column) => column.key)).toEqual([
            "sku", "name", `location_${KDN}`, `location_${PRD}`,
            "good_qty", "good_reserved_qty", "good_available_qty", "good_shortage_qty", "reject_qty", "total_qty",
        ]);
    });

    test("N4: the report adds the values of each Warehouse, and the Lokasi filter limits the sums to one Warehouse", async () => {
        const token = await tokenWith([RM_READ]);

        const all = await printed(`${BASE}/rm/report/print`, { query: daftar, columns: flat }, token);
        const kdn = await printed(`${BASE}/rm/report/print`, { query: { ...daftar, location_slug: KDN }, columns: flat }, token);

        expect(all.rows[1]).toMatchObject({ sku: TWO, good_available_qty: 6, good_shortage_qty: 2 });
        expect(kdn.rows).toEqual([{ sku: TWO, good_qty: 10, good_reserved_qty: 4, good_available_qty: 6, good_shortage_qty: 0, reject_qty: 0, total_qty: 10 }]);
    });
});

describe("the 50,000 row cap (AC51, AB14)", () => {
    const BULK = `${P}bulk`;
    const template = `${P}tpl-FG`;
    const search = { query: { search: BULK }, columns: ["sku"] };

    // One statement inserts the rows, copying the attributes of a template item (FG needs its size).
    const seedBulk = async (count: number): Promise<void> => {
        await newItem("FG", template, `${P}Tpl`);
        await prisma.$executeRaw`
            INSERT INTO items (id, sku, type, name, category_id, unit_id, status, size_id, gender, is_others, plan_purchase, version, created_at, updated_at)
            SELECT gen_random_uuid()::text, ${BULK}::text || '-' || lpad(g::text, 6, '0'), 'FG'::"ItemType", 'Bulk ' || g::text,
                   t.category_id, t.unit_id, 'ACTIVE'::"ItemStatus", t.size_id, t.gender, false, false, 1, now(), now()
            FROM generate_series(1, ${count}::int) AS g
            CROSS JOIN (SELECT category_id, unit_id, size_id, gender FROM items WHERE sku = ${template}) AS t`;
    };

    beforeAll(async () => {
        await cleanupItemStock(BULK);
        await seedBulk(50_000);
    });

    afterAll(async () => {
        await cleanupItemStock(BULK);
        await cleanupItemStock(P);
    });

    test("50,000 rows succeed and 50,001 rows answer 400 with the fixed text (AC51)", async () => {
        const token = await tokenWith([FG_READ]);
        const full = await printed(DAFTAR_PRINT, search, token);
        expect(full.total).toBe(50_000);

        await newItem("FG", `${BULK}-extra`, "Bulk extra");
        const res = await post(DAFTAR_CSV, search, token);
        expect(res.status).toBe(400);
        expect(((await res.json()) as { message: string }).message).toBe("Data terlalu besar. Persempit filter; maksimal 50.000 baris.");
    });

    // The 50,001 items make the count pass the cap, so the report refuses before it reads any movement (S18).
    test("the Ringkasan report refuses 50,001 rows with the same 400 (AC51)", async () => {
        await newItem("FG", `${BULK}-extra-2`, "Bulk extra 2");

        const summary = await post(RINGKASAN_CSV, { query: { search: BULK } }, await tokenWith([FG_READ]));

        expect(summary.status).toBe(400);
        expect(((await summary.json()) as { message: string }).message).toBe("Data terlalu besar. Persempit filter; maksimal 50.000 baris.");
    });

    test("the Ringkasan report of exactly 50,000 items answers 200 with one row per item", async () => {
        // The extra items of the two tests above are trashed, so 50,000 live items stay in the view.
        await prisma.item.updateMany({ where: { sku: { in: [`${BULK}-extra`, `${BULK}-extra-2`] } }, data: { deleted_at: new Date() } });

        const report = await printed(RINGKASAN_PRINT, { query: { search: BULK }, columns: ["sku", "closing"] }, await tokenWith([FG_READ]));

        expect(report.total).toBe(50_000);
        expect(report.rows[0]).toEqual({ sku: `${BULK}-000001`, closing: 0 });
    }, 120_000);
});

describe("formula cells in the CSV of both tabs (AC52, AB10)", () => {
    const ESC = `${P}esc`;

    beforeAll(async () => {
        await cleanupItemStock(ESC);
        await newItem("FG", `${ESC}-1`, "=SUM(A1)");
        await newItem("FG", `${ESC}-2`, "+1+1");
        await newItem("FG", `${ESC}-3`, "-2+3");
        await newItem("FG", `${ESC}-4`, "@cmd");
    });

    afterAll(async () => {
        await cleanupItemStock(ESC);
    });

    const expected = [
        "SKU,Nama",
        `${ESC}-1,'=SUM(A1)`,
        `${ESC}-2,'+1+1`,
        `${ESC}-3,'-2+3`,
        `${ESC}-4,'@cmd`,
    ];

    test("the Daftar CSV escapes a name that starts with a formula character (AC52, AB10)", async () => {
        const text = await csv(DAFTAR_CSV, { query: { search: ESC, sortBy: "sku" }, columns: ["sku", "name"] }, await tokenWith([FG_READ]));

        expect(text).toBe(lines(expected));
    });

    test("the Ringkasan CSV escapes a name that starts with a formula character (AC52, AB10)", async () => {
        const text = await csv(RINGKASAN_CSV, { query: { search: ESC, sortBy: "sku" }, columns: ["sku", "name"] }, await tokenWith([FG_READ]));

        expect(text).toBe(lines(expected));
    });
});

describe("report rate limit (AB14, S15)", () => {
    test("the 31st report in a minute answers 429 for one account", async () => {
        const previous = env.NODE_ENV;
        const accountKey = rateLimitRequestKey("warehouse-item-stock-report", `account:${TEST_STAFF_ID}`);
        const ipKey = rateLimitRequestKey("warehouse-item-stock-report-ip", "ip:127.0.0.1");
        await redisClient.del(accountKey);
        await redisClient.del(ipKey);
        env.NODE_ENV = "production";
        try {
            const token = await tokenWith([FG_READ]);
            const body = { query: { search: `${P}limit` } };
            for (let index = 0; index < 30; index++) {
                expect((await post(DAFTAR_CSV, body, token)).status).toBe(200);
            }
            expect((await post(DAFTAR_CSV, body, token)).status).toBe(429);
        } finally {
            env.NODE_ENV = previous;
            await redisClient.del(accountKey);
            await redisClient.del(ipKey);
        }
    });

    test("the address budget counts two accounts behind one address: the thirty-first report answers 429", async () => {
        const previous = env.NODE_ENV;
        const accountKeys = [TEST_STAFF_ID, TEST_SUPERADMIN_ID].map((id) => rateLimitRequestKey("warehouse-item-stock-report", `account:${id}`));
        const ipKey = rateLimitRequestKey("warehouse-item-stock-report-ip", "ip:127.0.0.1");
        await redisClient.del(...accountKeys, ipKey);
        env.NODE_ENV = "production";
        try {
            const tokens = [
                await tokenWith([FG_READ]),
                await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "staff", email: "second-account@test.local", perms: [FG_READ], is_system: false }),
            ];
            const body = { query: { search: `${P}ip` } };
            for (let index = 0; index < 30; index++) {
                expect((await post(DAFTAR_CSV, body, tokens[index % 2]!)).status).toBe(200);
            }
            // The first account has 15 reports, so only the address budget refuses this one.
            expect((await post(DAFTAR_CSV, body, tokens[0]!)).status).toBe(429);
        } finally {
            env.NODE_ENV = previous;
            await redisClient.del(...accountKeys, ipKey);
        }
    });
});

describe("report routes: authentication and permission (BR36, S01)", () => {
    const ROUTES = [
        { path: DAFTAR_CSV, own: FG_READ, other: RM_READ },
        { path: DAFTAR_PRINT, own: FG_READ, other: RM_READ },
        { path: RINGKASAN_CSV, own: FG_READ, other: RM_READ },
        { path: RINGKASAN_PRINT, own: FG_READ, other: RM_READ },
        { path: `${BASE}/rm/report/csv`, own: RM_READ, other: FG_READ },
        { path: `${BASE}/rm/report/print`, own: RM_READ, other: FG_READ },
        { path: `${BASE}/rm/summary/report/csv`, own: RM_READ, other: FG_READ },
        { path: `${BASE}/rm/summary/report/print`, own: RM_READ, other: FG_READ },
    ] as const;

    for (const route of ROUTES) {
        describe(`POST ${route.path}`, () => {
            test("401 without a token", async () => {
                expect((await post(route.path, {})).status).toBe(401);
            });

            test("403 without an item stock key", async () => {
                expect((await post(route.path, {}, await tokenWith(["warehouse:read"]))).status).toBe(403);
            });

            test("403 for the key of the other item type", async () => {
                expect((await post(route.path, {}, await tokenWith([route.other]))).status).toBe(403);
            });
        });
    }
});

describe("S06: a report body over 16 MiB answers 413 before validation (api.md, Endpoints)", () => {
    test("one Daftar and one Ringkasan report answer 413 PAYLOAD_TOO_LARGE and write no activity row", async () => {
        const token = await tokenWith([FG_READ]);
        const oversized = { query: { search: "x".repeat(17 * 1024 * 1024) } };
        const count = () => prisma.loggingActivity.count({ where: { email: STAFF_EMAIL, description: { startsWith: "Laporan stok item" } } });
        const before = await count();

        const daftar = await post(DAFTAR_CSV, oversized, token);
        const ringkasan = await post(RINGKASAN_PRINT, oversized, token);

        expect(daftar.status).toBe(413);
        expect(((await daftar.json()) as { code: string }).code).toBe("PAYLOAD_TOO_LARGE");
        expect(ringkasan.status).toBe(413);
        expect(await count()).toBe(before);
    }, 180_000);
});

// S7e (BR75, AC142): the three new report keys of Gudang Reject and Gudang Return in the CSV and the print JSON.
describe("Daftar report: Gudang Reject and Gudang Return columns (S7e, BR75, AC142)", () => {
    const G = "rsg-";
    const SBY = `${G}gfg-sby`;
    const GOR = `${G}GOR-30`;
    const REJ = `${G}REJ-40`;
    const daftar = { search: G };
    const columns = ["sku", "good_qty", "good_reserved_qty", "good_available_qty", "reject_qty", "reject_reserved_qty", "return_qty", "return_reserved_qty", "total_qty"];

    beforeAll(async () => {
        await cleanupItemStock(G);
        const sby = await newWarehouse({ slug: SBY, name: "RSG Sidoarjo", types: ["FINISH_GOODS"] });
        const gor = await newItem("FG", GOR, `${G}Gor 30`);
        const rej = await newItem("FG", REJ, `${G}Rej 40`);
        await postStock(sby, [{ itemId: gor, itemType: "FG", delta: 7 }]);
        await postStock(sby, [{ itemId: gor, itemType: "FG", condition: "RETURN", delta: 3 }]);
        await postStock(sby, [{ itemId: gor, itemType: "FG", condition: "REJECT", delta: 2 }]);
        await postStock(sby, [{ itemId: rej, itemType: "FG", condition: "REJECT", delta: 4 }]);
        await postStock(sby, [{ itemId: rej, itemType: "FG", condition: "RETURN", delta: 1 }]);
        await setReserved(gor, sby, "GOOD", 4);
        await setReserved(rej, sby, "REJECT", 3);
    });

    afterAll(async () => {
        await cleanupItemStock(G);
    });

    test("AC142: the CSV labels Gudang Reject Dipesan, Gudang Return Saldo, and Gudang Return Dipesan, with the Daftar numbers", async () => {
        const text = await csv(`${BASE}/fg/report/csv`, { query: daftar, columns }, await tokenWith([FG_READ]));

        expect(text).toBe(lines([
            "SKU,Good,Good Dipesan,Good Tersedia,Gudang Reject Saldo,Gudang Reject Dipesan,Gudang Return Saldo,Gudang Return Dipesan,Total",
            `${GOR},7,4,3,2,0,3,0,12`,
            `${REJ},0,0,0,4,3,1,0,5`,
        ]));
    });

    test("AC142: the print JSON holds the same labels and numbers", async () => {
        const report = await printed(`${BASE}/fg/report/print`, { query: daftar, columns }, await tokenWith([FG_READ]));

        expect(report.columns.map((column) => column.label)).toEqual([
            "SKU", "Good", "Good Dipesan", "Good Tersedia", "Gudang Reject Saldo", "Gudang Reject Dipesan", "Gudang Return Saldo", "Gudang Return Dipesan", "Total",
        ]);
        expect(report.rows).toEqual([
            { sku: GOR, good_qty: 7, good_reserved_qty: 4, good_available_qty: 3, reject_qty: 2, reject_reserved_qty: 0, return_qty: 3, return_reserved_qty: 0, total_qty: 12 },
            { sku: REJ, good_qty: 0, good_reserved_qty: 0, good_available_qty: 0, reject_qty: 4, reject_reserved_qty: 3, return_qty: 1, return_reserved_qty: 0, total_qty: 5 },
        ]);
    });

    test("BR75: without columns the FG Daftar picks the Gudang Reject and Gudang Return columns after REJECT (AB13)", async () => {
        const text = await csv(`${BASE}/fg/report/csv`, { query: daftar }, await tokenWith([FG_READ]));

        expect(text).toBe(lines([
            "SKU,Nama,RSG Sidoarjo,Good,Good Dipesan,Good Tersedia,Good Kurang,Gudang Reject Saldo,Gudang Reject Dipesan,Gudang Return Saldo,Gudang Return Dipesan,Total",
            `${GOR},${G}Gor 30,12,7,4,3,0,2,0,3,0,12`,
            `${REJ},${G}Rej 40,5,0,0,0,0,4,3,1,0,5`,
        ]));
    });
});

// S7e (BR75): the RM Daftar keeps the label REJECT and its default columns.
describe("RM Daftar: default labels keep REJECT (S7e, BR75)", () => {
    const RL = "rsl-";
    const PRD = `${RL}prd`;
    const FO = `${RL}FO-AAA`;

    beforeAll(async () => {
        await cleanupItemStock(RL);
        const prd = await newWarehouse({ slug: PRD, name: "RSL Produksi", types: ["RAW_MATERIAL"] });
        const fo = await newItem("RM", FO, `${RL}Fo AAA`);
        await postStock(prd, [{ itemId: fo, itemType: "RM", delta: "3" }]);
    });

    afterAll(async () => {
        await cleanupItemStock(RL);
    });

    test("BR75: the RM Daftar print labels the default columns with REJECT and no Gudang column", async () => {
        const report = await printed(`${BASE}/rm/report/print`, { query: { search: RL } }, await tokenWith([RM_READ]));

        expect(report.columns.map((column) => column.label)).toEqual([
            "SKU", "Nama", "RSL Produksi", "Good", "Good Dipesan", "Good Tersedia", "Good Kurang", "REJECT", "Total",
        ]);
    });
});
