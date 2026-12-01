import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { ResponseTableReportSchema, type ResponseTableReportDTO } from "@erp/shared/report/report.schema";
import { env } from "../../../config/env.js";
import prisma from "../../../config/prisma.js";
import { redisClient } from "../../../config/redis.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { rateLimitRequestKey } from "../../../middleware/rate.limit.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../setup.js";
import { cleanupItemStock, newItem, newWarehouse, post, postStock, tokenWith } from "./stock.fixture.js";

// POST /api/app/warehouse/item-stock/{fg,rm}/report/{csv,print} and .../summary/report/{csv,print} (BR36).
// Covers AC49, AC50, AC51, AC52, AC53, AC55, AC61, AB10, AB13, AB14 (the limiter), and the 401 and 403 of every
// report route. Each describe owns its prefix; cleanupItemStock removes the rows of that prefix.
// The Daftar report exports the live balance and has no month (item-stock-live BR13, AC16). The Ringkasan report
// describes below are the movement report of T9 (BR7, BR13): T9 rewrites their expected columns and values.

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
            "SKU,Nama,RPT Sidoarjo,GOOD,REJECT,Total",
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

        expect(text).toBe(lines(["SKU,REJECT", `${GOR}-10,2`]));
    });

    test("without columns the server picks the screen columns in table order (AB13)", async () => {
        const text = await csv(DAFTAR_CSV, { query: daftar }, await tokenWith([FG_READ]));

        expect(text).toBe(lines([
            "SKU,Nama,RPT Cibubur,RPT Sidoarjo,GOOD,REJECT,Total",
            `${GOR}-10,${P}Gor 10,2,0,0,2,2`,
            `${GOR}-30,${P}Gor 30,4,10,14,0,14`,
            `${GOR}-5,${P}Gor 5,0,4,4,0,4`,
        ]));
    });

    test("print JSON holds the same 3 rows with the same visible columns (AC50)", async () => {
        const report = await printed(DAFTAR_PRINT, { query: daftar, columns }, await tokenWith([FG_READ]));

        expect(report.columns.map((column) => column.label)).toEqual(["SKU", "Nama", "RPT Sidoarjo", "GOOD", "REJECT", "Total"]);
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

describe("Ringkasan report: CSV and print (BR36, AC55, AC61)", () => {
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
        await postStock(sby, [{ itemId: gor5, itemType: "FG", delta: 1 }]);
    });

    afterAll(async () => {
        await cleanupItemStock(P);
    });

    const range = { search: GOR, period_month: "2026-10", period_month_to: "2026-11" };

    test("CSV holds the 3 matching rows with SKU, Nama, and the shown month columns in table order (AC55)", async () => {
        const text = await csv(RINGKASAN_CSV, {
            query: range,
            columns: ["sku", "name", "period_2026-10_total", "period_2026-11_total"],
        }, await tokenWith([FG_READ]));

        expect(text).toBe(lines([
            "SKU,Nama,Okt 2026 Fisik,Nov 2026 Fisik",
            `${GOR}-10,${P}Gor 10,0,2`,
            `${GOR}-30,${P}Gor 30,0,14`,
            `${GOR}-5,${P}Gor 5,1,4`,
        ]));
    });

    test("print rows and month columns match the screen with the default columns (AC61)", async () => {
        const report = await printed(RINGKASAN_PRINT, { query: range }, await tokenWith([FG_READ]));

        expect(report.columns.map((column) => column.key)).toEqual([
            "sku", "name",
            "period_2026-10_total", "period_2026-10_available", "period_2026-10_good", "period_2026-10_reject",
            "period_2026-11_total", "period_2026-11_available", "period_2026-11_good", "period_2026-11_reject",
        ]);
        expect(report.total).toBe(3);
        expect(report.rows.map((row) => row.sku)).toEqual([`${GOR}-10`, `${GOR}-30`, `${GOR}-5`]);
        expect(report.rows[1]).toMatchObject({ "period_2026-11_total": 14, "period_2026-11_good": 14, "period_2026-10_total": 0 });
    });

    test("a body with scope, selected_ids, a page, an unknown column, or a month outside the range answers 422 (AB13)", async () => {
        const token = await tokenWith([FG_READ]);
        const bodies = [
            { query: range, scope: "ALL" },
            { query: range, selected_ids: ["00000000-0000-4000-8000-000000000001"] },
            { query: { ...range, page: 2 } },
            { query: range, columns: ["password"] },
            { query: range, columns: ["period_2026-12_total"] },
        ];
        for (const body of bodies) {
            expect((await post(RINGKASAN_CSV, body, token)).status).toBe(422);
            expect((await post(RINGKASAN_PRINT, body, token)).status).toBe(422);
        }
    });
});

describe("RM report: CSV and print with 2-decimal quantities (BR36, AC49, AC50, AC55)", () => {
    const R = "rmr-";
    const PRD = `${R}grm-prd`;
    const FO = `${R}FO-AAA`;
    const RM_READ_TOKEN = () => tokenWith([RM_READ]);
    const daftar = { search: R };
    const range = { search: R, period_month: "2026-11", period_month_to: "2026-11" };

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
            "SKU,Nama,RMR Produksi,GOOD,REJECT,Total",
            `${FO},${R}Fo AAA,4.25,3.75,0.5,4.25`,
        ]));
    });

    test("the RM Daftar print holds the same two-decimal values in the table schema (AC50)", async () => {
        const report = await printed(`${BASE}/rm/report/print`, { query: daftar, columns: ["sku", "good_qty", "reject_qty", "total_qty"] }, await RM_READ_TOKEN());

        expect(report.columns.map((column) => column.label)).toEqual(["SKU", "GOOD", "REJECT", "Total"]);
        expect(report.rows).toEqual([{ sku: FO, good_qty: 3.75, reject_qty: 0.5, total_qty: 4.25 }]);
    });

    test("the RM Ringkasan CSV keeps two decimals in the month columns (AC55)", async () => {
        const text = await csv(`${BASE}/rm/summary/report/csv`, {
            query: range,
            columns: ["sku", "name", "period_2026-11_total", "period_2026-11_good"],
        }, await RM_READ_TOKEN());

        expect(text).toBe(lines([
            "SKU,Nama,Nov 2026 Fisik,Nov 2026 Good",
            `${FO},${R}Fo AAA,4.25,3.75`,
        ]));
    });

    test("the RM Ringkasan print holds the month cells with two decimals (AC61)", async () => {
        const report = await printed(`${BASE}/rm/summary/report/print`, { query: range }, await RM_READ_TOKEN());

        expect(report.rows).toEqual([{
            sku: FO,
            name: `${R}Fo AAA`,
            "period_2026-11_total": 4.25,
            "period_2026-11_available": 3.75,
            "period_2026-11_good": 3.75,
            "period_2026-11_reject": 0.5,
        }]);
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

    // T9 owns the Ringkasan report: until it lands, the route answers 501 STOCK_SUMMARY_PENDING and this case fails.
    test("the Ringkasan report refuses 50,001 rows with the same 400 (AC51)", async () => {
        await newItem("FG", `${BULK}-extra-2`, "Bulk extra 2");

        const summary = await post(RINGKASAN_CSV, { query: { search: BULK } }, await tokenWith([FG_READ]));

        expect(summary.status).toBe(400);
    });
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
        const text = await csv(DAFTAR_CSV, { query: { search: ESC }, columns: ["sku", "name"] }, await tokenWith([FG_READ]));

        expect(text).toBe(lines(expected));
    });

    test("the Ringkasan CSV escapes a name that starts with a formula character (AC52, AB10)", async () => {
        const text = await csv(RINGKASAN_CSV, { query: { search: ESC }, columns: ["sku", "name"] }, await tokenWith([FG_READ]));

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
