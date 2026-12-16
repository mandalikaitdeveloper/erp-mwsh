import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import {
    ITEM_STOCK_SALES_IMPORT_MAX_BYTES,
    ResponseItemStockSalesImportPreviewSchema,
} from "@erp/shared/warehouse/stock/outlet-sales/outlet-sales.schema";
import app from "../../../../app.js";
import prisma from "../../../../config/prisma.js";
import { encryptAccess } from "../../../../lib/paseto.js";
import { TEST_STAFF_ID } from "../../../setup.js";
import { assignIntegrationClient } from "../outlet/outlet.fixture.js";
import {
    cleanupSalesImport,
    clearSalesImportRedis,
    codeOf,
    postGoodAt,
    SALES_OTHER_OWNER,
    SALES_OWNER,
    seedFgItems,
    seedOutlets,
    tomorrowJakarta,
} from "./outlet-sales.fixture.js";

// S7g routes of this task: template, preview, preview reload (api.md → S7g delta; AC165, AC174; BR94). Route tests through app.request()
// with real Postgres and Redis. The rate limiter skips NODE_ENV=test (L190), so the 429 cases (AC175) are QA black-box cases.
// The service tests (outlet-sales.preview.test.ts) own the row rules.

const P = "osr-";
const BASE = "/api/app/warehouse/stock/outlet/sales-import";
const KEY = "outlet:item-stock:sales-import";
const READ_KEY = "outlet:item-stock:read";
const LOG_TEXT = "item stock sales import";
const MIB = 1024 * 1024;
const code = (tag: string): string => codeOf(P, tag);

const tokenFor = (perms: string[], email = SALES_OWNER): Promise<string> =>
    encryptAccess({ sub: TEST_STAFF_ID, role: "staff", email, perms, is_system: false });
const auth = (token?: string): Record<string, string> => (token ? { Authorization: `Bearer ${token}` } : {});

const getRoute = (tail: string, token?: string) => app.request(`${BASE}${tail}`, { headers: auth(token) });
const upload = (
    content: string | Uint8Array<ArrayBuffer>,
    token?: string,
    over: { date?: string | null; name?: string; mime?: string } = {},
) => {
    const form = new FormData();
    if (over.date !== null) form.append("sales_date", over.date ?? "2026-12-05");
    form.append("file", new File([content], over.name ?? "penjualan.csv", { type: over.mime ?? "text/csv" }));
    return app.request(`${BASE}/preview`, { method: "POST", headers: auth(token), body: form });
};
const dataOf = async (res: Response) => ((await res.json()) as { data: Record<string, unknown> }).data;
const errorOf = async (res: Response) => (await res.json()) as { code: string; message: string };
const csv = (lines: string[]): string => lines.join("\n");
const logCount = () => prisma.loggingActivity.count({ where: { description: { contains: LOG_TEXT } } });

let outlets: Awaited<ReturnType<typeof seedOutlets>>;
let items: Record<string, string>;
const validFile = () => csv(["OUTLET,SKU,QTY", `${code("tp")},${P}GOR-30,1`]);

beforeEach(async () => {
    await cleanupSalesImport(P);
    await clearSalesImportRedis();
    await prisma.loggingActivity.deleteMany({ where: { email: { in: [SALES_OWNER, SALES_OTHER_OWNER] } } });
    outlets = await seedOutlets(P, ["tp"]);
    items = await seedFgItems(P, ["GOR-30"]);
    await postGoodAt(outlets.tp!.id, items["GOR-30"]!, 5);
});
afterAll(async () => {
    await cleanupSalesImport(P);
    await clearSalesImportRedis();
    await prisma.loggingActivity.deleteMany({ where: { email: { in: [SALES_OWNER, SALES_OTHER_OWNER] } } });
});

// Every endpoint of this task, so one table proves 401 and 403 on all three (AC174).
const endpoints = (token?: string) => ({
    template: () => getRoute("/template", token),
    preview: () => upload(validFile(), token),
    reload: () => getRoute(`/preview/${crypto.randomUUID()}`, token),
});
const NAMES = ["template", "preview", "reload"] as const;

describe("permission (AC174, BR94)", () => {
    for (const name of NAMES) {
        test(`${name}: 401 without a token`, async () => {
            expect((await endpoints()[name]()).status).toBe(401);
        });

        test(`${name}: 403 with the outlet item stock read key only`, async () => {
            expect((await endpoints(await tokenFor([READ_KEY]))[name]()).status).toBe(403);
        });

        test(`${name}: 403 with the write key of the outlet item stock`, async () => {
            expect((await endpoints(await tokenFor(["outlet:item-stock:write"]))[name]()).status).toBe(403);
        });
    }

    test("a 403 and a 401 write no activity log row and store no preview", async () => {
        await endpoints()["preview"]();
        await endpoints(await tokenFor([READ_KEY]))["preview"]();

        expect(await logCount()).toBe(0);
        expect(await prisma.loggingActivity.count({ where: { email: SALES_OWNER } })).toBe(0);
    });
});

describe("template (A38)", () => {
    test("200 text/csv with a fixed file name and the header only", async () => {
        const res = await getRoute("/template", await tokenFor([KEY]));

        expect(res.status).toBe(200);
        expect(res.headers.get("Content-Type")).toContain("text/csv");
        expect(res.headers.get("Content-Disposition")).toContain('filename="template-impor-penjualan-outlet.csv"');
        expect(res.headers.get("Cache-Control")).toBe("no-store");
        // `res.text()` drops the BOM, so compare the bytes.
        expect(Buffer.from(await res.arrayBuffer()).toString("utf8")).toBe("﻿OUTLET,SKU,QTY\r\n");
        expect(await logCount()).toBe(0);
    });
});

describe("preview: file checks and the form (AC165)", () => {
    const writeToken = () => tokenFor([KEY]);

    test("200 for a valid file, with a body that matches the shared schema and one activity log row", async () => {
        const res = await upload(validFile(), await writeToken());

        expect(res.status).toBe(200);
        expect(res.headers.get("Cache-Control")).toBe("no-store");
        const data = await dataOf(res);
        expect(ResponseItemStockSalesImportPreviewSchema.safeParse(data).success).toBe(true);
        expect(data.counts).toEqual({ valid: 1, skipped: 0, error: 0 });
        expect(data.sales_date).toBe("2026-12-05");
        expect(await logCount()).toBe(1);
    });

    test("a sales date after today answers 400 STOCK_DATE_INVALID, with no activity log row", async () => {
        const res = await upload(validFile(), await writeToken(), { date: tomorrowJakarta() });

        expect(res.status).toBe(400);
        expect((await errorOf(res)).code).toBe("STOCK_DATE_INVALID");
        expect(await logCount()).toBe(0);
    });

    test("a missing, empty, or malformed sales_date answers 422", async () => {
        const token = await writeToken();

        expect((await upload(validFile(), token, { date: null })).status).toBe(422);
        expect((await upload(validFile(), token, { date: "" })).status).toBe(422);
        expect((await upload(validFile(), token, { date: "05-12-2026" })).status).toBe(422);
        expect((await upload(validFile(), token, { date: "2026-02-30" })).status).toBe(422);
    });

    test("a header without QTY answers 400 IMPORT_HEADER_INVALID and names QTY", async () => {
        const res = await upload(csv(["OUTLET,SKU", `${code("tp")},${P}GOR-30`]), await writeToken());

        expect(res.status).toBe(400);
        const error = await errorOf(res);
        expect(error.code).toBe("IMPORT_HEADER_INVALID");
        expect(error.message).toContain("QTY");
    });

    test("AB43: 413 for a file of 5 MiB plus 1 byte, and for a body over the limit of the route, before it is parsed", async () => {
        const token = await writeToken();

        expect((await upload(new Uint8Array(ITEM_STOCK_SALES_IMPORT_MAX_BYTES + 1).fill(0x61), token)).status).toBe(413);
        expect((await upload(new Uint8Array(ITEM_STOCK_SALES_IMPORT_MAX_BYTES + MIB).fill(0x61), token)).status).toBe(413);
    });

    test("a renamed .xlsx answers 400 XLSX_NOT_SUPPORTED; a request that is not multipart, or has no file, answers 400", async () => {
        const token = await writeToken();
        const zip = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0, 0, 0, 0]);

        const xlsx = await upload(zip, token, { name: "penjualan.csv" });
        const json = await app.request(`${BASE}/preview`, { method: "POST", headers: { ...auth(token), "Content-Type": "application/json" }, body: "{}" });
        const noFile = await app.request(`${BASE}/preview`, { method: "POST", headers: auth(token), body: (() => { const form = new FormData(); form.append("sales_date", "2026-12-05"); return form; })() });

        expect(xlsx.status).toBe(400);
        expect((await errorOf(xlsx)).code).toBe("XLSX_NOT_SUPPORTED");
        expect(json.status).toBe(400);
        expect(noFile.status).toBe(400);
    });

    // S11 (BR16, AC25) replaces BR84 here: the preview answers 200 and marks the row of a managed outlet as an error row.
    test("an outlet that an integration client manages answers 200 with an error row (BR16)", async () => {
        await assignIntegrationClient(P, outlets.tp!.id);

        const res = await upload(validFile(), await tokenFor([KEY]));

        expect(res.status).toBe(200);
        const data = await dataOf(res);
        expect(data.counts).toEqual({ valid: 0, skipped: 0, error: 1 });
        expect((data.rows as Array<{ message: string }>)[0]!.message).toBe("Outlet dikelola client integrasi");
    });

    test("AB42: a cell that starts like a formula is shown as text in the row and never executed by the server", async () => {
        const res = await upload(csv(["OUTLET,SKU,QTY", `=1+1,${P}GOR-30,1`]), await writeToken());

        expect(res.status).toBe(200);
        const rows = (await dataOf(res)).rows as Array<{ outlet_code: string; message: string }>;
        expect(rows[0]!.outlet_code).toBe("=1+1");
        expect(rows[0]!.message).toContain("tidak ditemukan");
    });
});

describe("preview reload (AC174)", () => {
    test("the owner reads the same preview; another user answers 404; a preview that does not exist answers 404", async () => {
        const owner = await tokenFor([KEY]);
        const created = await dataOf(await upload(validFile(), owner));

        const same = await getRoute(`/preview/${created.import_id as string}`, owner);
        const foreign = await getRoute(`/preview/${created.import_id as string}`, await tokenFor([KEY], SALES_OTHER_OWNER));
        const missing = await getRoute(`/preview/${crypto.randomUUID()}`, owner);

        expect(same.status).toBe(200);
        expect(await dataOf(same)).toEqual(created);
        expect(foreign.status).toBe(404);
        expect((await errorOf(foreign)).code).toBe("IMPORT_NOT_FOUND");
        expect(missing.status).toBe(404);
    });

    test("a malformed import_id answers 422, and a reload writes no activity log row", async () => {
        const owner = await tokenFor([KEY]);
        const created = await dataOf(await upload(validFile(), owner));
        const before = await logCount();

        const bad = await getRoute("/preview/not-a-uuid", owner);
        await getRoute(`/preview/${created.import_id as string}`, owner);

        expect(bad.status).toBe(422);
        expect(await logCount()).toBe(before);
    });
});
