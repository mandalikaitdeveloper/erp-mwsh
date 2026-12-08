import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { REPORT_MAX_ROWS } from "@erp/shared/report/report.schema";
import app from "../../../../app.js";
import prisma from "../../../../config/prisma.js";
import { encryptAccess } from "../../../../lib/paseto.js";
import { buildImportTemplate } from "../../../../modules/application/item/issuance/import/import.service.js";
import { createItem } from "../../../../modules/application/item/shared/item.shared.js";
import { TEST_STAFF_ID } from "../../../setup.js";

// T9: the issuance import template download (BR13; AC34-AC37; AB1-AB4; S15, S18).

const PREFIX = "ITPL-";
const BASE = "/api/app/item/issuance";
const UNIT = `${PREFIX}PCS`;
const CATEGORY = `${PREFIX}Cat`;
const SIZE = 9972;
const ACTOR = "item-iss-template@test.local";
const BOM = "﻿";

type Type = "FG" | "RM";
const LOWER = { FG: "fg", RM: "rm" } as const;

const tokens: Record<string, string> = {};
const mint = (perms: string[]) => encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email: ACTOR });
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const download = (type: Type, query: string, token: string | null) =>
    app.request(`${BASE}/${LOWER[type]}/import/template${query}`, { headers: token ? auth(token) : {} });

const seedFg = (sku: string) =>
    createItem({ type: "FG", data: { sku, name: `${PREFIX}Parfum`, category: CATEGORY, unit: UNIT, size: SIZE, gender: "UNISEX" } }, "seed@test.local");
const seedRm = (sku: string, isOthers: boolean) =>
    createItem({ type: "RM", data: { sku, name: `${PREFIX}Botol`, category: CATEGORY, unit: UNIT, is_others: isOthers } }, "seed@test.local");

const linesOf = (text: string): string[] => text.replace(BOM, "").split("\r\n").filter((line) => line !== "");
const ownLines = (lines: string[]) => lines.filter((line) => line.startsWith(PREFIX));

async function cleanup(): Promise<void> {
    // S8 BR6: the forecast parameter row of an FG item holds a Restrict key, so it goes before its item.
    await prisma.finishGoodForecastParam.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
    await prisma.item.deleteMany({ where: { sku: { startsWith: PREFIX } } });
    await prisma.itemCategory.deleteMany({ where: { name: { startsWith: PREFIX } } });
    await prisma.unit.deleteMany({ where: { name: UNIT } });
    await prisma.finishGoodSize.deleteMany({ where: { size: SIZE } });
    await prisma.issuanceChannel.deleteMany({ where: { code: { startsWith: PREFIX } } });
}

beforeAll(async () => {
    for (const type of ["FG", "RM"] as const) {
        const key = LOWER[type];
        tokens[`${key}Import`] = await mint([`item:${key}-issuance:import`]);
        tokens[`${key}ReadOnly`] = await mint([`item:${key}-issuance:read`, `item:${key}-issuance:write`, `item:${key}-issuance:export`]);
    }
});
beforeEach(cleanup);
afterAll(cleanup);

describe("FG template, single channel (AC34)", () => {
    test("lists live FG items in any status, sorted by SKU, with an empty QTY", async () => {
        await seedFg(`${PREFIX}B-2`);
        await seedFg(`${PREFIX}A-1`);
        await seedFg(`${PREFIX}C-3`);
        await prisma.item.update({ where: { sku: `${PREFIX}B-2` }, data: { status: "DISCONTINUE" } });
        await prisma.item.update({ where: { sku: `${PREFIX}C-3` }, data: { deleted_at: new Date() } });

        const response = await download("FG", "?mode=single", tokens.fgImport!);
        const lines = linesOf(await response.text());

        expect(response.status).toBe(200);
        expect(lines[0]).toBe("SKU,QTY");
        expect(ownLines(lines)).toEqual([`${PREFIX}A-1,`, `${PREFIX}B-2,`]);
    });

    test("sends the CSV content type and the file name of the type and mode", async () => {
        const single = await download("FG", "?mode=single", tokens.fgImport!);
        const multi = await download("FG", "?mode=multi", tokens.fgImport!);

        expect(single.headers.get("Content-Type")).toBe("text/csv; charset=utf-8");
        expect(single.headers.get("Content-Disposition")).toBe('attachment; filename="template-import-issuance-fg-satu-channel.csv"');
        expect(multi.headers.get("Content-Disposition")).toBe('attachment; filename="template-import-issuance-fg-semua-channel.csv"');
        // Response.text() drops the BOM, so read the raw bytes.
        expect([...new Uint8Array(await single.arrayBuffer()).slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    });
});

describe("RM template (AC35)", () => {
    test("lists every live RM item whatever its Others flag, with the RM file name", async () => {
        await seedRm(`${PREFIX}R-1`, true);
        await seedRm(`${PREFIX}R-2`, false);
        const trashed = await seedRm(`${PREFIX}R-3`, false);
        await prisma.item.update({ where: { id: trashed.id }, data: { deleted_at: new Date() } });

        const response = await download("RM", "?mode=single", tokens.rmImport!);
        const lines = linesOf(await response.text());

        expect(response.status).toBe(200);
        expect(response.headers.get("Content-Disposition")).toBe('attachment; filename="template-import-issuance-rm-satu-channel.csv"');
        expect(ownLines(lines)).toEqual([`${PREFIX}R-1,`, `${PREFIX}R-2,`]);
    });
});

describe("multi template (AC36)", () => {
    test("header is SKU and the active channel codes in code order; inactive channels are left out", async () => {
        const before = await prisma.issuanceChannel.findMany({ where: { is_active: true }, orderBy: [{ code: "asc" }, { id: "asc" }], select: { code: true } });
        await prisma.issuanceChannel.createMany({
            data: [
                { code: `${PREFIX}ONLINE`, name: "Online", created_by: "seed@test.local" },
                { code: `${PREFIX}OFFLINE`, name: "Offline", created_by: "seed@test.local" },
                { code: `${PREFIX}LAMA`, name: "Lama", is_active: false, created_by: "seed@test.local" },
            ],
        });
        await seedFg(`${PREFIX}A-1`);
        const expected = [...before.map((channel) => channel.code), `${PREFIX}OFFLINE`, `${PREFIX}ONLINE`].sort();

        const response = await download("FG", "?mode=multi", tokens.fgImport!);
        const lines = linesOf(await response.text());
        const header = lines[0]!.split(",");

        expect(header[0]).toBe("SKU");
        expect(header.slice(1)).toEqual(expected);
        const row = lines.find((line) => line.startsWith(`${PREFIX}A-1`))!;
        expect(row).toBe(`${PREFIX}A-1${",".repeat(expected.length)}`);
    });
});

describe.each(["FG", "RM"] as const)("%s template: access and input (AC37, AB1, AB2)", (type) => {
    const key = LOWER[type];

    test("401 without a token", async () => {
        expect((await download(type, "?mode=single", null)).status).toBe(401);
    });

    test("403 without the import key of the type; no SKU list", async () => {
        const response = await download(type, "?mode=single", tokens[`${key}ReadOnly`]!);

        expect(response.status).toBe(403);
        expect(response.headers.get("Content-Type")).not.toContain("text/csv");
    });

    test("403 with the import key of the other type", async () => {
        const other = type === "FG" ? tokens.rmImport! : tokens.fgImport!;

        expect((await download(type, "?mode=single", other)).status).toBe(403);
    });

    test("400 for a bad or missing mode, and for an extra query field", async () => {
        const statuses = [
            (await download(type, "?mode=all", tokens[`${key}Import`]!)).status,
            (await download(type, "", tokens[`${key}Import`]!)).status,
            (await download(type, "?mode=single&x=1", tokens[`${key}Import`]!)).status,
        ];

        expect(statuses).toEqual([400, 400, 400]);
    });
});

describe("row cap (AB3, S18)", () => {
    // The Prisma client proxy ignores spyOn on a delegate; replace the property in this test only (L204).
    type Calls = string[];
    const stubItemReads = (count: number, calls: Calls, takes: Array<number | undefined>) => {
        const item = prisma.item as unknown as { count: unknown; findMany: unknown };
        const originalCount = item.count;
        const originalFindMany = item.findMany;
        item.count = async () => {
            calls.push("count");
            return count;
        };
        item.findMany = (args: { take?: number }) => {
            calls.push("findMany");
            takes.push(args.take);
            return (originalFindMany as (a: unknown) => unknown)(args);
        };
        return () => {
            item.count = originalCount;
            item.findMany = originalFindMany;
        };
    };

    test("50,001 eligible items answer 400 with a filter hint, read no row, and build no file", async () => {
        const calls: Calls = [];
        const restore = stubItemReads(REPORT_MAX_ROWS + 1, calls, []);
        try {
            const error = await buildImportTemplate("FG", "single").then(
                () => null,
                (thrown: unknown) => thrown as { statusCode: number; message: string },
            );

            expect(error?.statusCode).toBe(400);
            expect(error?.message).toBe("Data terlalu besar. Persempit filter; maksimal 50.000 baris.");
            expect(calls).toEqual(["count"]);
        } finally {
            restore();
        }
    });

    test("the route answers 400 and sends no file for 50,001 eligible items", async () => {
        const restore = stubItemReads(REPORT_MAX_ROWS + 1, [], []);
        try {
            const res = await download("FG", "?mode=single", tokens.fgImport!);

            expect(res.status).toBe(400);
            expect(res.headers.get("content-type") ?? "").not.toContain("text/csv");
        } finally {
            restore();
        }
    });

    test("exactly 50,000 eligible items pass the cap; the count runs before the row read, which takes the cap", async () => {
        await seedFg(`${PREFIX}A-1`);
        const calls: Calls = [];
        const takes: Array<number | undefined> = [];
        const restore = stubItemReads(REPORT_MAX_ROWS, calls, takes);
        try {
            const res = await download("FG", "?mode=single", tokens.fgImport!);

            expect(res.status).toBe(200);
            expect(calls).toEqual(["count", "findMany"]);
            expect(takes).toEqual([REPORT_MAX_ROWS]);
        } finally {
            restore();
        }
    });

    test("the count uses the same where as the row read", async () => {
        const wheres: unknown[] = [];
        const item = prisma.item as unknown as { count: unknown; findMany: unknown };
        const originalCount = item.count;
        const originalFindMany = item.findMany;
        item.count = async (args: { where: unknown }) => {
            wheres.push(args.where);
            return 0;
        };
        item.findMany = (args: { where: unknown }) => {
            wheres.push(args.where);
            return (originalFindMany as (a: unknown) => unknown)(args);
        };
        try {
            await buildImportTemplate("RM", "single");
        } finally {
            item.count = originalCount;
            item.findMany = originalFindMany;
        }

        expect(wheres).toHaveLength(2);
        expect(wheres[0]).toEqual(wheres[1]);
        expect(wheres[0]).toEqual({ type: "RM", deleted_at: null });
    });
});

describe("cells (AB4)", () => {
    test("pass through the issuance CSV escape", async () => {
        await seedFg(`${PREFIX}A,1`);

        const lines = linesOf((await buildImportTemplate("FG", "single")).toString("utf8"));

        expect(lines).toContain(`"${PREFIX}A,1",`);
    });
});

describe("rate limit wiring (S15)", () => {
    test("the template route runs both report limiters with their namespaces", async () => {
        const route = await Bun.file(new URL("../../../../modules/application/item/issuance/import/import.route.ts", import.meta.url)).text();
        const shared = await Bun.file(new URL("../../../../modules/application/item/issuance/issuance-report.shared.ts", import.meta.url)).text();
        const lines = route.split("\n").filter((line) => line.includes("/import/template"));

        expect(lines).toHaveLength(2);
        for (const line of lines) expect(line).toContain("limitReports");
        // The budgets live in the shared factory (lib/table-report.ts): the namespace and its `-ip` bucket come from there.
        const factory = await Bun.file(new URL("../../../../middleware/report-rate-limit.ts", import.meta.url)).text();
        expect(shared).toMatch(/limitReports\s*=\s*limitTableReports\("item-issuance-report"\)/);
        expect(factory).toContain("namespace: `${namespace}-ip`");
        expect(factory).toMatch(/limitPerIp\s*=\s*rateLimiter\(\{[\s\S]*?identify:\s*clientIpIdentity/);
        expect(factory).toMatch(/limitPerAccount\(c,\s*async \(\) => \{\s*await limitPerIp\(c, next\)/);
    });
});
