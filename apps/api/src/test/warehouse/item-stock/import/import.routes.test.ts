import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import {
    ITEM_STOCK_IMPORT_MAX_BYTES,
    ITEM_STOCK_IMPORT_MAX_ROWS,
    ITEM_STOCK_IMPORT_TEMPLATE_MAX_ROWS,
    ResponseEnqueueItemStockImportSchema,
    ResponseItemStockImportPreviewSchema,
    ResponseItemStockImportStatusSchema,
} from "@erp/shared/warehouse/item-stock/import/import.schema";
import app from "../../../../app.js";
import prisma from "../../../../config/prisma.js";
import { redisClient } from "../../../../config/redis.js";
import { encryptAccess } from "../../../../lib/paseto.js";
import { getItemStockImportQueue } from "../../../../modules/application/warehouse/item-stock/import/queue/item-stock-import.queue.js";
import { ensureSystemWarehouse, IN_TRANSIT_SLUG } from "../../../fixtures/system-warehouse.js";
import { TEST_STAFF_ID } from "../../../setup.js";
import { cleanupItemStock, newItem, newWarehouse } from "../stock.fixture.js";
import {
    clearImportRedis,
    IMPORT_OWNER,
    newImportId,
    OTHER_OWNER,
    seedBulkFgItemsToLiveTotal,
    seedItems,
    seedWarehouse,
} from "./import.fixture.js";

// Item stock import routes (api.md → Import endpoints; AC71, AC72, AC73, AC74, AC87, AB18, AB19; BR45, BR46, BR47).
// Route tests through app.request() with real Postgres and Redis. The rate limiter skips NODE_ENV=test (L190), so
// the 429 cases (AC75) are QA black-box cases, not tests here. The service tests own the row rules.

const P = "irt-";
const OUTSIDE = "outside-irt-";
const BASE = "/api/app/warehouse/item-stock";
const WAREHOUSE = `${P}gfg-sby`;
const LOG_TEXT = "item stock import";
const MIB = 1024 * 1024;

type Type = "FG" | "RM";
const TYPES: Array<{ type: Type; path: "fg" | "rm"; own: string; read: string; other: string }> = [
    { type: "FG", path: "fg", own: "warehouse:item-stock:fg:write", read: "warehouse:item-stock:fg:read", other: "warehouse:item-stock:rm:write" },
    { type: "RM", path: "rm", own: "warehouse:item-stock:rm:write", read: "warehouse:item-stock:rm:read", other: "warehouse:item-stock:fg:write" },
];

// The token carries the owner email: the preview belongs to the account email (S05, S09).
const tokenFor = (perms: string[], email = IMPORT_OWNER): Promise<string> =>
    encryptAccess({ sub: TEST_STAFF_ID, role: "staff", email, perms, is_system: false });
const auth = (token?: string): Record<string, string> => (token ? { Authorization: `Bearer ${token}` } : {});

const url = (path: string, tail: string): string => `${BASE}/${path}/import${tail}`;
const getRoute = (path: string, tail: string, token?: string) => app.request(url(path, tail), { headers: auth(token) });
const upload = (path: string, content: string | Uint8Array<ArrayBuffer>, token?: string, over: { slug?: string | null; name?: string; mime?: string } = {}) => {
    const form = new FormData();
    if (over.slug !== null) form.append("location_slug", over.slug ?? WAREHOUSE);
    form.append("file", new File([content], over.name ?? "saldo.csv", { type: over.mime ?? "text/csv" }));
    return app.request(url(path, "/preview"), { method: "POST", headers: auth(token), body: form });
};
const execute = (path: string, body: unknown, token?: string) =>
    app.request(url(path, "/execute"), {
        method: "POST",
        headers: { "Content-Type": "application/json", ...auth(token) },
        body: JSON.stringify(body),
    });

const dataOf = async (res: Response) => ((await res.json()) as { data: Record<string, unknown> }).data;
const errorOf = async (res: Response) => (await res.json()) as { code: string; message: string };
const csv = (lines: string[]): string => lines.join("\n");
const logCount = () => prisma.loggingActivity.count({ where: { description: { contains: LOG_TEXT } } });

beforeAll(async () => {
    await ensureSystemWarehouse();
});

beforeEach(async () => {
    await cleanupItemStock(P);
    await cleanupItemStock(OUTSIDE);
    await clearImportRedis();
    await getItemStockImportQueue().obliterate({ force: true });
    await prisma.loggingActivity.deleteMany({ where: { email: { in: [IMPORT_OWNER, OTHER_OWNER] } } });
    await seedWarehouse(P, "gfg-sby");
    await seedItems(P, "FG", ["GOR-30", "KTB-OTB"]);
    await seedItems(P, "RM", ["FO-AAA"]);
});

afterAll(async () => {
    await cleanupItemStock(P);
    await cleanupItemStock(OUTSIDE);
    await clearImportRedis();
    await getItemStockImportQueue().obliterate({ force: true });
    await prisma.loggingActivity.deleteMany({ where: { email: { in: [IMPORT_OWNER, OTHER_OWNER] } } });
});

for (const t of TYPES) {
    // Every endpoint of the type, so one table proves 401 and 403 on all five (AC72, AB19).
    const endpoints = (token?: string) => ({
        template: () => getRoute(t.path, "/template", token),
        preview: () => upload(t.path, csv(["SKU,QTY", `${P}GOR-30,1`]), token),
        reload: () => getRoute(t.path, `/preview/${newImportId()}`, token),
        execute: () => execute(t.path, { import_id: newImportId() }, token),
        status: () => getRoute(t.path, `/status/${newImportId()}`, token),
    });
    const NAMES = ["template", "preview", "reload", "execute", "status"] as const;

    describe(`${t.type} import routes: permission (AC72, AB19)`, () => {
        for (const name of NAMES) {
            test(`${name}: 401 without a token`, async () => {
                expect((await endpoints()[name]()).status).toBe(401);
            });

            test(`${name}: 403 with the read key only`, async () => {
                expect((await endpoints(await tokenFor([t.read]))[name]()).status).toBe(403);
            });

            test(`${name}: 403 with the write key of the other type`, async () => {
                expect((await endpoints(await tokenFor([t.other]))[name]()).status).toBe(403);
            });
        }
    });
}

describe("template (AC64, AC87)", () => {
    test("200 text/csv with a fixed file name, the header, and one line per live item", async () => {
        const res = await getRoute("fg", "/template", await tokenFor(["warehouse:item-stock:fg:write"]));

        expect(res.status).toBe(200);
        expect(res.headers.get("Content-Type")).toContain("text/csv");
        expect(res.headers.get("Content-Disposition")).toContain('filename="template-saldo-awal-fg.csv"');
        const lines = (await res.text()).replace("﻿", "").split("\r\n");
        expect(lines[0]).toBe("SKU,QTY");
        expect(lines).toContain(`${P}GOR-30,`);
        expect(lines).not.toContain(`${P}FO-AAA,`);
    });

    test("the RM template has its own file name", async () => {
        const res = await getRoute("rm", "/template", await tokenFor(["warehouse:item-stock:rm:write"]));

        expect(res.status).toBe(200);
        expect(res.headers.get("Content-Disposition")).toContain('filename="template-saldo-awal-rm.csv"');
    });

    test("AC87: 10,001 live items answer 400 IMPORT_TEMPLATE_TOO_LARGE and send no file", async () => {
        await newItem("FG", `${OUTSIDE}existing-big`, "Existing live FG outside import fixture");
        await seedBulkFgItemsToLiveTotal(P, "big", ITEM_STOCK_IMPORT_TEMPLATE_MAX_ROWS + 1);
        const liveFgCount = await prisma.item.count({ where: { type: "FG", deleted_at: null } });

        const res = await getRoute("fg", "/template", await tokenFor(["warehouse:item-stock:fg:write"]));

        expect(liveFgCount).toBe(ITEM_STOCK_IMPORT_TEMPLATE_MAX_ROWS + 1);
        expect(res.status).toBe(400);
        expect(res.headers.get("Content-Type")).not.toContain("text/csv");
        expect((await errorOf(res)).code).toBe("IMPORT_TEMPLATE_TOO_LARGE");
    }, 60_000);

    test("AC87: 10,000 live items give a file of 10,000 rows", async () => {
        await cleanupItemStock(P);
        await cleanupItemStock(OUTSIDE);
        await newItem("FG", `${OUTSIDE}existing-ok`, "Existing live FG outside import fixture");
        await seedBulkFgItemsToLiveTotal(P, "ok", ITEM_STOCK_IMPORT_TEMPLATE_MAX_ROWS);
        const liveFgCount = await prisma.item.count({ where: { type: "FG", deleted_at: null } });

        const res = await getRoute("fg", "/template", await tokenFor(["warehouse:item-stock:fg:write"]));

        expect(liveFgCount).toBe(ITEM_STOCK_IMPORT_TEMPLATE_MAX_ROWS);
        expect(res.status).toBe(200);
        const lines = (await res.text()).replace("﻿", "").split("\r\n").filter((line) => line !== "" && line !== "SKU,QTY");
        expect(lines).toHaveLength(ITEM_STOCK_IMPORT_TEMPLATE_MAX_ROWS);
    }, 60_000);
});

describe("preview: file checks (AC71, AB18)", () => {
    const writeToken = () => tokenFor(["warehouse:item-stock:fg:write"]);

    test("200 for a valid file, with a body that matches the shared schema and no month", async () => {
        const res = await upload("fg", csv(["SKU,QTY", `${P}GOR-30,12`, `${P}KTB-OTB,`]), await writeToken());

        expect(res.status).toBe(200);
        const data = await dataOf(res);
        expect(ResponseItemStockImportPreviewSchema.safeParse(data).success).toBe(true);
        expect(data.counts).toEqual({ valid: 1, skipped: 1, error: 0 });
        expect(data).not.toHaveProperty("period_month");
    });

    test("413 for a file of 5 MiB plus 1 byte, before it is parsed", async () => {
        const file = new Uint8Array(ITEM_STOCK_IMPORT_MAX_BYTES + 1).fill(0x61);

        const res = await upload("fg", file, await writeToken());

        expect(res.status).toBe(413);
    });

    test("413 for a body over the limit of the route, before it is read", async () => {
        const file = new Uint8Array(ITEM_STOCK_IMPORT_MAX_BYTES + MIB).fill(0x61);

        const res = await upload("fg", file, await writeToken());

        expect(res.status).toBe(413);
    });

    test("S06: a declared body over the route limit answers 413 before the file check runs", async () => {
        // The body is not a real multipart body. Without the body limit the form parser would refuse it, not answer 413.
        const res = await app.request(url("fg", "/preview"), {
            method: "POST",
            headers: {
                ...auth(await writeToken()),
                "Content-Type": "multipart/form-data; boundary=x",
                "Content-Length": String(ITEM_STOCK_IMPORT_MAX_BYTES + MIB),
            },
            body: "x",
        });

        expect(res.status).toBe(413);
    });

    test("413 for 10,001 data rows, and 200 for 10,000", async () => {
        const rows = (count: number) => csv(["SKU,QTY", ...Array.from({ length: count }, (_, index) => `${P}x-${index},1`)]);
        const token = await writeToken();

        const over = await upload("fg", rows(ITEM_STOCK_IMPORT_MAX_ROWS + 1), token);
        const edge = await upload("fg", rows(ITEM_STOCK_IMPORT_MAX_ROWS), token);

        expect(over.status).toBe(413);
        expect(edge.status).toBe(200);
    }, 60_000);

    test("400 for an .xlsx file", async () => {
        const res = await upload("fg", "PK", await writeToken(), {
            name: "saldo.xlsx",
            mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        });

        expect(res.status).toBe(400);
    });

    // ADR 0024 §5 (S7d opt-in; AC91, AC92). The ZIP signature is 50 4B 03 04.
    // Bun reads the type of a multipart file part from the extension of the file name, not from the part header, so the
    // name below carries the type (xls, csv, bin) that the case names. The gate sees the same type in a real request.
    test.each([
        ["application/vnd.ms-excel", "stock.xls"],
        ["text/csv", "stock.csv"],
        ["application/octet-stream", "stock.bin"],
    ])(
        "AC91: an .xlsx renamed to a CSV name and sent as %s answers 400 XLSX_NOT_SUPPORTED and stores no preview",
        async (mime, name) => {
            const zip = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x06, 0x00]);

            const res = await upload("fg", zip, await writeToken(), { name, mime });

            expect(res.status).toBe(400);
            expect(await errorOf(res)).toMatchObject({ code: "XLSX_NOT_SUPPORTED", message: "File Excel (.xlsx) tidak didukung. Simpan sebagai CSV." });
            expect(await redisClient.keys("item-stock-import:preview:*")).toEqual([]);
            expect(await logCount()).toBe(0);
        },
    );

    // The OLE2 signature is D0 CF 11 E0 A1 B1 1A E1: every legacy .xls file starts with it.
    test.each([
        ["application/vnd.ms-excel", "stock.xls"],
        ["text/csv", "stock.csv"],
        ["application/octet-stream", "stock.bin"],
    ])(
        "AC91: a legacy .xls (OLE2) renamed to a CSV name and sent as %s answers 400 XLSX_NOT_SUPPORTED and stores no preview",
        async (mime, name) => {
            const ole2 = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0x00, 0x00, 0x00, 0x00]);

            const res = await upload("fg", ole2, await writeToken(), { name, mime });

            expect(res.status).toBe(400);
            expect(await errorOf(res)).toMatchObject({ code: "XLSX_NOT_SUPPORTED", message: "File Excel (.xlsx) tidak didukung. Simpan sebagai CSV." });
            expect(await redisClient.keys("item-stock-import:preview:*")).toEqual([]);
            expect(await logCount()).toBe(0);
        },
    );

    test("AC91: a .pdf sent as application/pdf answers the old 400 'Format file tidak valid. Hanya .csv yang diterima'", async () => {
        const res = await upload("fg", "%PDF-1.4", await writeToken(), { name: "stock.pdf", mime: "application/pdf" });

        expect(res.status).toBe(400);
        expect(await errorOf(res)).toMatchObject({ message: "Format file tidak valid. Hanya .csv yang diterima" });
    });

    test("AC92: a valid .csv that Chrome on Windows sends as application/vnd.ms-excel answers 200 with the preview", async () => {
        const res = await upload("fg", csv(["SKU,QTY", `${P}GOR-30,12`]), await writeToken(), { name: "saldo.xls", mime: "application/vnd.ms-excel" });

        expect(res.status).toBe(200);
        expect((await dataOf(res)).counts).toEqual({ valid: 1, skipped: 0, error: 0 });
    });

    test("AC90: an RM file saved by Excel in Windows-1252 gives the preview of the UTF-8 file", async () => {
        const token = await tokenFor(["warehouse:item-stock:rm:write"]);
        const body = `SKU;QTY\r\n${P}FO-AAA;2,5\r\nÑ-9;1\r\n`;

        const res = await upload("rm", new Uint8Array(Buffer.from(body, "latin1")), token, { name: "saldo.xls", mime: "application/vnd.ms-excel" });

        expect(res.status).toBe(200);
        expect((await dataOf(res)).rows).toEqual([
            { row_number: 2, sku: `${P}FO-AAA`, qty: 2.5, result: "VALID", message: null },
            { row_number: 3, sku: "Ñ-9", qty: 1, result: "ERROR", message: "SKU tidak dikenal." },
        ]);
    });

    test("400 for a request with no file", async () => {
        const form = new FormData();
        form.append("location_slug", WAREHOUSE);

        const res = await app.request(url("fg", "/preview"), { method: "POST", headers: auth(await writeToken()), body: form });

        expect(res.status).toBe(400);
    });

    test("422 for a request with no Warehouse", async () => {
        const res = await upload("fg", csv(["SKU,QTY", `${P}GOR-30,1`]), await writeToken(), { slug: null });

        expect(res.status).toBe(422);
    });

    test("the header SKU,QTY,NOTE answers 400 IMPORT_HEADER_INVALID and names NOTE", async () => {
        const res = await upload("fg", csv(["SKU,QTY,NOTE", `${P}GOR-30,1,x`]), await writeToken());

        expect(res.status).toBe(400);
        const error = await errorOf(res);
        expect(error.code).toBe("IMPORT_HEADER_INVALID");
        expect(error.message).toContain("NOTE");
    });

    test("a header without QTY answers 400", async () => {
        const res = await upload("fg", csv(["SKU,NOTE", `${P}GOR-30,x`]), await writeToken());

        expect(res.status).toBe(400);
        expect((await errorOf(res)).code).toBe("IMPORT_HEADER_INVALID");
    });

    test("the header ' sku , qty ' is accepted (trim, upper case)", async () => {
        const res = await upload("fg", csv([" sku , qty ", `${P}GOR-30,12`]), await writeToken());

        expect(res.status).toBe(200);
        expect((await dataOf(res)).counts).toEqual({ valid: 1, skipped: 0, error: 0 });
    });

    test("the header SKU;QTY is accepted as a semicolon file", async () => {
        const res = await upload("fg", csv(["SKU;QTY", `${P}GOR-30;12`]), await writeToken());

        expect(res.status).toBe(200);
        expect((await dataOf(res)).counts).toEqual({ valid: 1, skipped: 0, error: 0 });
    });

    test("a header split by a vertical bar and the header SKU,QTY;NOTE answer 400 IMPORT_HEADER_INVALID", async () => {
        // ADR 0024 §2: `SKU|QTY` has no delimiter (one cell); `SKU,QTY;NOTE` is a tie that reads as a comma file, so the
        // second cell is `QTY;NOTE` and the answer names it.
        // The data row has the same cell count as the header, or the parser answers IMPORT_FILE_INVALID first.
        for (const [header, row, named] of [["SKU|QTY", `${P}GOR-30|1`, "SKU|QTY"], ["SKU,QTY;NOTE", `${P}GOR-30,1`, "QTY;NOTE"]] as const) {
            const res = await upload("fg", csv([header, row]), await writeToken());

            expect(res.status).toBe(400);
            const error = await errorOf(res);
            expect(error.code).toBe("IMPORT_HEADER_INVALID");
            expect(error.message).toContain(named);
        }
    });

    test("a comma row in a semicolon file answers 400 IMPORT_FILE_INVALID 'Format CSV tidak valid'", async () => {
        const res = await upload("fg", csv(["SKU;QTY", `${P}GOR-30,12`]), await writeToken());

        expect(res.status).toBe(400);
        expect(await errorOf(res)).toMatchObject({ code: "IMPORT_FILE_INVALID", message: "Format CSV tidak valid" });
    });

    test("a file with a header and no data row answers 400 IMPORT_FILE_EMPTY", async () => {
        const res = await upload("fg", "SKU,QTY\n", await writeToken());

        expect(res.status).toBe(400);
        expect((await errorOf(res)).code).toBe("IMPORT_FILE_EMPTY");
    });
});

describe("preview: Warehouse (AC73, AB19)", () => {
    test("404 STOCK_LOCATION_NOT_FOUND for an unknown Warehouse", async () => {
        const res = await upload("fg", csv(["SKU,QTY", `${P}GOR-30,1`]), await tokenFor(["warehouse:item-stock:fg:write"]), { slug: `${P}nope` });

        expect(res.status).toBe(404);
        expect((await errorOf(res)).code).toBe("STOCK_LOCATION_NOT_FOUND");
    });

    test("400 STOCK_LOCATION_INVALID for a QC, an in-transit, and a trashed Warehouse", async () => {
        const trashed = await newWarehouse({ slug: `${P}trash`, name: "trash", types: ["FINISH_GOODS"] });
        await prisma.warehouse.update({ where: { id: trashed }, data: { deleted_at: new Date() } });
        await newWarehouse({ slug: `${P}qc`, name: "qc", types: ["RAW_MATERIAL"], stockRole: "QC_INCOMING" });
        const token = await tokenFor(["warehouse:item-stock:fg:write"]);

        for (const slug of [`${P}qc`, IN_TRANSIT_SLUG, `${P}trash`]) {
            const res = await upload("fg", csv(["SKU,QTY", `${P}GOR-30,1`]), token, { slug });

            expect(res.status).toBe(400);
            expect((await errorOf(res)).code).toBe("STOCK_LOCATION_INVALID");
        }
    });
});

describe("owner scope (AC72, AB19, S05, S09)", () => {
    test("a second user gets 404 for the preview, the status, and the execute of the first user's import_id", async () => {
        const first = await tokenFor(["warehouse:item-stock:fg:write"], IMPORT_OWNER);
        const second = await tokenFor(["warehouse:item-stock:fg:write"], OTHER_OWNER);
        const { import_id } = (await dataOf(await upload("fg", csv(["SKU,QTY", `${P}GOR-30,1`]), first))) as { import_id: string };
        expect((await execute("fg", { import_id }, first)).status).toBe(202);

        const reload = await getRoute("fg", `/preview/${import_id}`, second);
        const status = await getRoute("fg", `/status/${import_id}`, second);
        const run = await execute("fg", { import_id }, second);

        for (const res of [reload, status, run]) {
            expect(res.status).toBe(404);
            expect((await errorOf(res)).code).toBe("IMPORT_NOT_FOUND");
        }
        expect((await getRoute("fg", `/preview/${import_id}`, first)).status).toBe(200);
    });

    test("an import_id of one type answers 404 on the routes of the other type", async () => {
        const fgToken = await tokenFor(["warehouse:item-stock:fg:write"]);
        const both = await tokenFor(["warehouse:item-stock:fg:write", "warehouse:item-stock:rm:write"]);
        const { import_id } = (await dataOf(await upload("fg", csv(["SKU,QTY", `${P}GOR-30,1`]), fgToken))) as { import_id: string };

        expect((await getRoute("rm", `/preview/${import_id}`, both)).status).toBe(404);
        expect((await getRoute("rm", `/status/${import_id}`, both)).status).toBe(404);
        expect((await execute("rm", { import_id }, both)).status).toBe(404);
    });

    test("422 for an import_id that is not a UUID", async () => {
        const token = await tokenFor(["warehouse:item-stock:fg:write"]);

        expect((await getRoute("fg", "/preview/not-a-uuid", token)).status).toBe(422);
        expect((await getRoute("fg", "/status/not-a-uuid", token)).status).toBe(422);
        expect((await execute("fg", { import_id: "not-a-uuid" }, token)).status).toBe(422);
    });
});

describe("execute and status (AC65, AC70, AC74)", () => {
    const token = () => tokenFor(["warehouse:item-stock:fg:write"]);

    test("202 with { import_id, state } on the execute, the same answer on a repeat, and the status reads QUEUED", async () => {
        const { import_id } = (await dataOf(await upload("fg", csv(["SKU,QTY", `${P}GOR-30,12`]), await token()))) as { import_id: string };

        const first = await execute("fg", { import_id }, await token());
        const again = await execute("fg", { import_id }, await token());

        expect(first.status).toBe(202);
        const data = await dataOf(first);
        expect(ResponseEnqueueItemStockImportSchema.safeParse(data).success).toBe(true);
        expect(data).toEqual({ import_id, state: "QUEUED" });
        expect(again.status).toBe(202);
        expect(await dataOf(again)).toEqual({ import_id, state: "QUEUED" });
        const status = await getRoute("fg", `/status/${import_id}`, await token());
        expect(status.status).toBe(200);
        const body = await dataOf(status);
        expect(ResponseItemStockImportStatusSchema.safeParse(body).success).toBe(true);
        expect(body).toMatchObject({ import_id, state: "QUEUED", total: 1, processed: 0 });
    });

    test("400 IMPORT_NO_VALID_ROWS for a preview with no valid row", async () => {
        const { import_id } = (await dataOf(await upload("fg", csv(["SKU,QTY", `${P}GOR-30,`]), await token()))) as { import_id: string };

        const res = await execute("fg", { import_id }, await token());

        expect(res.status).toBe(400);
        expect((await errorOf(res)).code).toBe("IMPORT_NO_VALID_ROWS");
    });

    test("422 for an execute body with another field", async () => {
        const { import_id } = (await dataOf(await upload("fg", csv(["SKU,QTY", `${P}GOR-30,12`]), await token()))) as { import_id: string };

        const res = await execute("fg", { import_id, period_month: "2026-12" }, await token());

        expect(res.status).toBe(422);
    });

    test("409 IMPORT_IN_PROGRESS when another import of the Warehouse and type holds the lock", async () => {
        const first = (await dataOf(await upload("fg", csv(["SKU,QTY", `${P}GOR-30,12`]), await token()))) as { import_id: string };
        // One account keeps one live preview per item type (T14 F2), so the second import belongs to another account.
        const otherToken = await tokenFor(["warehouse:item-stock:fg:write"], OTHER_OWNER);
        const second = (await dataOf(await upload("fg", csv(["SKU,QTY", `${P}KTB-OTB,8`]), otherToken))) as { import_id: string };
        expect((await execute("fg", { import_id: first.import_id }, await token())).status).toBe(202);

        const res = await execute("fg", { import_id: second.import_id }, otherToken);

        expect(res.status).toBe(409);
        expect((await errorOf(res)).code).toBe("IMPORT_IN_PROGRESS");
    });

    test("AC74: the preview and the execute write one activity log row each; the template, the reload, and the status write none", async () => {
        const write = await token();
        const before = await logCount();

        const previewRes = await upload("fg", csv(["SKU,QTY", `${P}GOR-30,12`]), write);
        const { import_id } = (await dataOf(previewRes)) as { import_id: string };
        const afterPreview = await logCount();
        const executeRes = await execute("fg", { import_id }, write);
        const afterExecute = await logCount();
        await getRoute("fg", "/template", write);
        await getRoute("fg", `/preview/${import_id}`, write);
        await getRoute("fg", `/status/${import_id}`, write);
        const afterReads = await logCount();

        expect(previewRes.status).toBe(200);
        expect(executeRes.status).toBe(202);
        expect(afterPreview - before).toBe(1);
        expect(afterExecute - afterPreview).toBe(1);
        expect(afterReads).toBe(afterExecute);
    });

    test("a failed request (400 file, 404 Warehouse) writes no activity log row", async () => {
        const write = await token();
        const before = await logCount();

        await upload("fg", csv(["SKU,QTY,NOTE", `${P}GOR-30,1,x`]), write);
        await upload("fg", csv(["SKU,QTY", `${P}GOR-30,1`]), write, { slug: `${P}nope` });

        expect(await logCount()).toBe(before);
    });
});
