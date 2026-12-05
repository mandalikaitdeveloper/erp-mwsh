import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { ResponseTableReportSchema } from "@erp/shared/report/report.schema";
import prisma from "../../../../config/prisma.js";
import { reportList } from "../../../../modules/application/warehouse/item-stock/outlet/outlet.service.js";
import { get, newItem, query, tokenWith } from "../stock.fixture.js";
import { assignIntegrationClient, cleanupOutletStock, newOutlet, postOutletStock, setOutletReserved, type OutletFixture } from "./outlet.fixture.js";

// The outlet item stock report: CSV and print of the list view (api.md → S7f delta: GET /outlet/report; README BR36, BR84; AC159).
// It covers every row of the view up to the cap, with the numbers of the list.

const P = "ior-";
const BASE = "/api/app/warehouse/item-stock/outlet";
const READ = "outlet:item-stock:read";

let tp: OutletFixture;
let managed: OutletFixture;
let gor30: string;
let gor50: string;

beforeAll(async () => {
    await cleanupOutletStock(P);
    tp = await newOutlet(P, "tp");
    managed = await newOutlet(P, "managed");
    gor30 = await newItem("FG", `${P}gor-30`, "IOR GOR 30");
    gor50 = await newItem("FG", `${P}gor-50`, "IOR GOR 50");
    await postOutletStock(tp.id, [
        { itemId: gor30, delta: 3 },
        { itemId: gor30, condition: "RETURN", delta: 2 },
        { itemId: gor50, delta: 7 },
    ]);
    await setOutletReserved(gor30, tp.id, 1);
    await postOutletStock(managed.id, [{ itemId: gor30, delta: 6 }]);
    await assignIntegrationClient(P, managed.id);
});

afterAll(async () => {
    await cleanupOutletStock(P);
});

describe("reportList", () => {
    test("AC159: the table has one row per outlet and item with the numbers of the list", async () => {
        const table = await reportList({ outlet: tp.slug, format: "print" });

        expect(ResponseTableReportSchema.safeParse(table).success).toBe(true);
        expect(table.columns.map((column) => column.label)).toEqual([
            "Outlet", "SKU", "Nama", "Good", "Return", "Return Dipesan", "Return Tersedia", "Total",
        ]);
        expect(table.total).toBe(2);
        const row = table.rows.find((candidate) => candidate["sku"] === `${P}gor-30`)!;
        expect(row).toMatchObject({ outlet: tp.name, good_qty: 3, return_qty: 2, return_reserved_qty: 1, return_available_qty: 1, total_qty: 5 });
    });

    test("the filters narrow the table, and an outlet that an integration client manages is included", async () => {
        const all = await reportList({ search: P, format: "csv" });
        const bySearch = await reportList({ search: "gor-50", format: "csv" });

        expect(all.total).toBe(3);
        expect(all.rows.some((row) => row["outlet"] === managed.name)).toBe(true);
        expect(bySearch.rows.map((row) => row["sku"])).toEqual([`${P}gor-50`]);
    });

    test("the report reads the same snapshot as the list: a view with no row gives an empty table", async () => {
        const table = await reportList({ outlet: "iok-unknown", format: "csv" });

        expect(table.total).toBe(0);
        expect(table.rows).toEqual([]);
    });
});

describe("GET /outlet/report", () => {
    test("AC159: csv answers a text/csv body with the BOM, CRLF, and the same numbers", async () => {
        const res = await get(`${BASE}/report?${query({ outlet: tp.slug, format: "csv" })}`, await tokenWith([READ]));

        expect(res.status).toBe(200);
        expect(res.headers.get("Content-Type")).toContain("text/csv");
        // `Response.text()` drops the BOM while it decodes, so the test reads the first bytes: EF BB BF (L187).
        const bytes = new Uint8Array(await res.clone().arrayBuffer());
        expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
        const text = await res.text();
        expect(text).toContain("\r\n");
        expect(text).toContain(`${P}gor-30`);
        expect(text.split("\r\n")[0]).toContain("Return Dipesan");
        expect(text).toContain(`${tp.name},${P}gor-30,IOR GOR 30,3,2,1,1,5`);
    });

    test("print answers the table as JSON", async () => {
        const res = await get(`${BASE}/report?${query({ outlet: tp.slug, format: "print" })}`, await tokenWith([READ]));

        expect(res.status).toBe(200);
        const body = await res.json();
        expect(ResponseTableReportSchema.safeParse(body.data).success).toBe(true);
        expect(body.data.total).toBe(2);
    });

    test("one activity row names the format and no SKU", async () => {
        const before = await prisma.loggingActivity.count({ where: { description: { startsWith: "Laporan stok item FG outlet" } } });

        await get(`${BASE}/report?${query({ outlet: tp.slug, format: "csv" })}`, await tokenWith([READ]));

        const rows = await prisma.loggingActivity.findMany({ where: { description: { startsWith: "Laporan stok item FG outlet" } } });
        expect(rows.length - before).toBe(1);
        expect(rows.every((row) => !row.description.includes(P))).toBe(true);
    });

    test("a page or take in the query answers 422", async () => {
        const res = await get(`${BASE}/report?${query({ format: "csv", page: "2" })}`, await tokenWith([READ]));

        expect(res.status).toBe(422);
    });

    test("401 without a token and 403 without the read key", async () => {
        expect((await get(`${BASE}/report?format=csv`)).status).toBe(401);
        expect((await get(`${BASE}/report?format=csv`, await tokenWith(["warehouse:read"]))).status).toBe(403);
    });
});
