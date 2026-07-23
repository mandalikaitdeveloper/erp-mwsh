import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import app from "../../../../app.js";
import prisma from "../../../../config/prisma.js";
import { encryptAccess } from "../../../../lib/paseto.js";
import { TEST_STAFF_ID } from "../../../setup.js";
import {
    RequestFGSchema,
} from "../../../../modules/application/inventory/fg/fg.schema.js";
import {
    FGIssuanceImportRowSchema,
} from "../../../../modules/application/inventory/fg/issuance/issuance.schema.js";
import * as issuanceService from "../../../../modules/application/inventory/fg/issuance/issuance.service.js";
import * as importService from "../../../../modules/application/inventory/fg/issuance/import/import.service.js";

const BASE = "/api/app/inventory/fg/issuance";
const ACTOR = "issuance.export@test.local";
const now = new Date();
const year = now.getFullYear();
const month = now.getMonth() + 1;
let exportToken: string;
let readToken: string;
let fgSlug: string;

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

const parseCsv = (csv: string): string[][] => {
    const rows: string[][] = [];
    let row: string[] = [];
    let field = "";
    let quoted = false;

    for (let index = 0; index < csv.length; index++) {
        const character = csv[index];
        if (character === '"') {
            if (quoted && csv[index + 1] === '"') {
                field += '"';
                index++;
            } else {
                quoted = !quoted;
            }
        } else if (character === "," && !quoted) {
            row.push(field);
            field = "";
        } else if (character === "\r" && csv[index + 1] === "\n" && !quoted) {
            row.push(field);
            rows.push(row);
            row = [];
            field = "";
            index++;
        } else {
            field += character;
        }
    }

    if (field || row.length) {
        row.push(field);
        rows.push(row);
    }
    return rows;
};

async function cleanup() {
    await prisma.fGIssuance.deleteMany({ where: { fg: { slug: { startsWith: "iss-export-" } } } });
    await prisma.finishGood.deleteMany({ where: { slug: { startsWith: "iss-export-" } } });
    await prisma.fGIssuanceChannel.deleteMany({ where: { code: "ISS_EXPORT" } });
}

beforeAll(async () => {
    await cleanup();
    exportToken = await encryptAccess({
        sub: TEST_STAFF_ID, role: "staff", perms: ["inventory:fg-issuance:export"],
        is_system: false, email: ACTOR,
    });
    readToken = await encryptAccess({
        sub: TEST_STAFF_ID, role: "staff", perms: ["inventory:fg-issuance:read"],
        is_system: false, email: ACTOR,
    });
    const channel = await prisma.fGIssuanceChannel.create({
        data: { code: "ISS_EXPORT", name: "Export Channel", created_by: ACTOR, updated_by: ACTOR },
    });
    const fg = await prisma.finishGood.create({
        data: {
            code: 'ISS-EXPORT,"01"',
            slug: "iss-export-01",
            name: "Issuance Export",
            updated_by: ACTOR,
        },
    });
    fgSlug = fg.slug;
    await prisma.fGIssuance.createMany({
        data: [
            { fg_id: fg.id, channel_id: channel.id, year, month, qty: 40, created_by: ACTOR, updated_by: ACTOR },
            { fg_id: fg.id, channel_id: channel.id, year: 2020, month: 1, qty: 99, created_by: ACTOR, updated_by: ACTOR },
        ],
    });
});
afterAll(cleanup);

describe("FG Issuance CSV exports", () => {
    test("GET /export requires authentication and export permission", async () => {
        expect((await app.request(`${BASE}/export`)).status).toBe(401);
        expect((await app.request(`${BASE}/export`, { headers: auth(readToken) })).status).toBe(403);
    });

    test("GET /rekap/export requires authentication and export permission", async () => {
        const url = `${BASE}/rekap/export?year=${year}&month=${month}`;
        expect((await app.request(url)).status).toBe(401);
        expect((await app.request(url, { headers: auth(readToken) })).status).toBe(403);
    });

    test("GET /export returns bounded RFC 4180 CSV matching import headers", async () => {
        const response = await app.request(
            `${BASE}/export?fg_slug=${fgSlug}&start_year=${year}&start_month=${month}&end_year=${year}&end_month=${month}`,
            { headers: auth(exportToken) },
        );
        expect(response.status).toBe(200);
        expect(response.headers.get("content-type")).toBe("text/csv; charset=utf-8");
        expect(response.headers.get("content-disposition")).toMatch(/^attachment; filename="fg-issuance-/);

        const bytes = Buffer.from(await response.arrayBuffer());
        expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
        const csv = bytes.toString("utf8");
        expect(csv.startsWith("\uFEFF")).toBe(true);
        expect(csv.replace(/\r\n/g, "")).not.toContain("\n");
        expect(csv).toContain('"ISS-EXPORT,""01""",40');
        const rows = parseCsv(csv.slice(1));
        expect(rows).toEqual([
            ["CODE", "QTY"],
            ['ISS-EXPORT,"01"', "40"],
        ]);
        for (const row of rows.slice(1)) {
            expect(FGIssuanceImportRowSchema.safeParse({ CODE: row[0], QTY: row[1] }).success).toBe(true);
        }
    });

    test("GET /rekap/export round-trips selected period as CODE,QTY", async () => {
        const response = await app.request(
            `${BASE}/rekap/export?year=${year}&month=${month}&fg_slug=${fgSlug}`,
            { headers: auth(exportToken) },
        );
        expect(response.status).toBe(200);
        const csv = Buffer.from(await response.arrayBuffer()).toString("utf8");
        const rows = parseCsv(csv.slice(1));
        expect(rows[0]).toEqual(["CODE", "QTY"]);
        expect(rows[1]).toEqual(['ISS-EXPORT,"01"', "40"]);
        for (const row of rows.slice(1)) {
            expect(FGIssuanceImportRowSchema.safeParse({ CODE: row[0], QTY: row[1] }).success).toBe(true);
        }
    });

    test("list export rejects more than the row limit before loading detail rows", () => {
        expect(() => issuanceService.assertRowLimit(issuanceService.EXPORT_MAX_ROWS + 1, "Finish Good"))
            .toThrow(expect.objectContaining({ statusCode: 400 }));
    });

    test("export keeps formula protection for legacy data", async () => {
        const channel = await prisma.fGIssuanceChannel.findUniqueOrThrow({ where: { code: "ISS_EXPORT" } });
        const formulaFg = await prisma.finishGood.create({
            data: { code: "=1+1", slug: "iss-export-formula", name: "Formula FG", updated_by: ACTOR },
        });
        await prisma.fGIssuance.create({
            data: { fg_id: formulaFg.id, channel_id: channel.id, year, month, qty: 1, created_by: ACTOR },
        });

        const response = await app.request(
            `${BASE}/export?fg_slug=${formulaFg.slug}&start_year=${year}&start_month=${month}&end_year=${year}&end_month=${month}`,
            { headers: auth(exportToken) },
        );
        const csv = Buffer.from(await response.arrayBuffer()).toString("utf8");

        expect(response.status).toBe(200);
        expect(parseCsv(csv.slice(1))[1]).toEqual(["'=1+1", "1"]);
    });

    const validFG = { name: "Test FG", size: 1, gender: "UNISEX" as const };
    test.each(["=1+1", "+SUM(A1:A2)", "-1+1", "@cmd"])(
        "rejects formula-prefixed FG code %s",
        (code) => {
            expect(RequestFGSchema.safeParse({ ...validFG, code }).success).toBe(false);
        },
    );

    test("export round-trips as valid import rows", async () => {
        const response = await app.request(
            `${BASE}/export?fg_slug=${fgSlug}&start_year=${year}&start_month=${month}&end_year=${year}&end_month=${month}`,
            { headers: auth(exportToken) },
        );
        const buffer = Buffer.from(await response.arrayBuffer());
        const result = await importService.preview(buffer, ACTOR);

        expect(result.total).toBe(result.valid);
        expect(result.invalid).toBe(0);
        expect(result.rows[0]?.code).toBe('ISS-EXPORT,"01"');
    });
});
