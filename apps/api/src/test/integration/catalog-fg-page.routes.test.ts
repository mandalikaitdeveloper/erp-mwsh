import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import {
    ResponseIntegrationFGFilterOptionsSchema,
    ResponseIntegrationFGPageSchema,
} from "@erp/shared/integration/catalog/fg/fg.schema";
import * as fgService from "../../modules/integration/catalog/fg/fg.service.js";
import { flushRedis } from "../setup.js";
import { cleanupIntegrationClients, createIntegrationClientWithKey } from "./integration.fixture.js";

const PREFIX = "itpg-";
const CAT_A = `${PREFIX}cat-a`;
const CAT_B = `${PREFIX}cat-b`;
const CAT_UNUSED = `${PREFIX}cat-unused`;
const UNIT_SLUG = `${PREFIX}unit`;
const SIZE_1 = 7001;
const SIZE_2 = 7002;
const SIZE_UNUSED = 7003;
const BASE = "/api/integration/v1/catalog/finished-goods";
const at = (seconds: number) => new Date(Date.UTC(2097, 0, 1, 0, 0, seconds));
const MIB = 1024 * 1024;

let auth: { Authorization: string } = { Authorization: "" };
let wrongScope: { Authorization: string } = { Authorization: "" };

type Row = Record<string, unknown> & { slug: string };
type PageBody = { status: string; data: { items: Row[]; total: number; page: number; take: number } };
type OptionsBody = { status: string; data: { categories: Array<{ slug: string; name: string }>; sizes: number[] } };

const request = (path: string, headers: Record<string, string> = auth) => app.request(`${BASE}/${path}`, { headers });
const page = async (query: string) => {
    const res = await request(`page?${query}`);
    return { status: res.status, body: (await res.json()) as PageBody };
};
const slugs = (rows: Row[]) => rows.map((row) => row.slug);
const bytes = (text: string) => new TextEncoder().encode(text).length;

const cleanup = async () => {
    await prisma.finishGood.deleteMany({ where: { slug: { startsWith: PREFIX } } });
    await prisma.finishGoodCategory.deleteMany({ where: { slug: { startsWith: PREFIX } } });
    await prisma.finishGoodSize.deleteMany({ where: { size: { gte: 7000, lt: 8000 } } });
    await prisma.finishGoodSize.deleteMany({ where: { size: { gte: 7_000_000, lt: 7_001_000 } } });
    await prisma.unit.deleteMany({ where: { slug: UNIT_SLUG } });
    await cleanupIntegrationClients();
};

beforeAll(async () => {
    await cleanup();
    await flushRedis();
    auth = (await createIntegrationClientWithKey({ code: "fgpage" })).authHeader;
    wrongScope = (await createIntegrationClientWithKey({ code: "fgpage-wrong", scopes: ["integration:purchase-order:local:read"] })).authHeader;

    const [catA, catB, size1, size2, unit] = await Promise.all([
        prisma.finishGoodCategory.create({ data: { slug: CAT_A, name: "ITPG Cat A" } }),
        prisma.finishGoodCategory.create({ data: { slug: CAT_B, name: "ITPG Cat B" } }),
        prisma.finishGoodSize.create({ data: { size: SIZE_1 } }),
        prisma.finishGoodSize.create({ data: { size: SIZE_2 } }),
        prisma.unit.create({ data: { slug: UNIT_SLUG, name: "ITPG PCS" } }),
    ]);
    await prisma.finishGoodCategory.create({ data: { slug: CAT_UNUSED, name: "ITPG Cat Unused" } });
    await prisma.finishGoodSize.create({ data: { size: SIZE_UNUSED } });

    const row = (suffix: string, name: string, extra: Record<string, unknown>) => ({
        code: `ITPG-${suffix.toUpperCase()}`, slug: `${PREFIX}${suffix}`, name, unit_id: unit.id,
        category_id: catA.id, size_id: size1.id, ...extra,
    });
    await prisma.finishGood.createMany({
        data: [
            row("a1", "Rose Mist", { gender: "WOMEN", status: "ACTIVE", updated_at: at(3), description: "secret description" }),
            row("a2", "Rose Dew", { gender: "WOMEN", status: "ACTIVE", updated_at: at(3) }),
            row("a3", "Oud Night", { gender: "MEN", status: "DISCONTINUE", size_id: size2.id, updated_at: at(2) }),
            row("b1", "Rose Garden", { gender: "WOMEN", status: "ACTIVE", category_id: catB.id, updated_at: at(1) }),
            row("del", "Rose Deleted", { gender: "WOMEN", status: "ACTIVE", updated_at: at(5), deleted_at: at(5) }),
        ],
    });
});
beforeEach(flushRedis);
afterAll(cleanup);

describe("auth and scope on the new reads", () => {
    for (const path of ["page", "filter-options"]) {
        test(`${path}: no key is 401`, async () => {
            const res = await request(path, {});
            expect(res.status).toBe(401);
            expect(await res.json()).toMatchObject({ success: false, code: "INTEGRATION_UNAUTHORIZED" });
        });

        test(`${path}: a key without integration:catalog:read is 403 INTEGRATION_FORBIDDEN_SCOPE`, async () => {
            const res = await request(path, wrongScope);
            expect(res.status).toBe(403);
            expect(await res.json()).toMatchObject({ success: false, code: "INTEGRATION_FORBIDDEN_SCOPE" });
        });
    }

    test("page: scope is checked before the query, so a wrong scope with a bad query is 403", async () => {
        const res = await request("page?take=9999", wrongScope);
        expect(res.status).toBe(403);
    });
});

describe("GET /catalog/finished-goods/page validation", () => {
    const invalid = [
        "page=0", "page=-1", "page=1.5", "page=abc", "take=0", "take=501", "take=1.5", "take=abc",
        "size=0", "size=-3", "size=1.5", "size=abc", "size=2147483648",
        "status=BOGUS", "gender=BOGUS", "status=active",
        "category_slug=", `search=${"x".repeat(101)}`, `category_slug=${"x".repeat(101)}`,
        "cursor=abc", "trash=true", `updated_since=${at(0).toISOString()}`, "codes=A", "unknown=1",
        "page=2147483647&take=500", "page=4294967297&take=1", "page=21&take=500", "page=10001&take=1",
    ];
    for (const query of invalid) {
        test(`${query.slice(0, 60)} is 422 VALIDATION_ERROR`, async () => {
            const res = await request(`page?${query}`);
            expect(res.status).toBe(422);
            expect(await res.json()).toMatchObject({ success: false, code: "VALIDATION_ERROR" });
        });
    }

    test("a null byte in the query is rejected by the global sanitizer with 400 INVALID_INPUT", async () => {
        const res = await request("page?search=a%00b");
        expect(res.status).toBe(400);
        expect(await res.json()).toMatchObject({ code: "INVALID_INPUT" });
    });

    test("SQL-looking search text is data, not syntax", async () => {
        for (const search of ["'; DROP TABLE finish_goods; --", "\\", "a\\"]) {
            const res = await page(`search=${encodeURIComponent(search)}&category_slug=${CAT_A}`);
            expect(res.status).toBe(200);
            expect(res.body.data.items).toEqual([]);
            expect(res.body.data.total).toBe(0);
        }
        expect(await prisma.finishGood.count({ where: { slug: { startsWith: PREFIX } } })).toBe(5);
    });

    test("% and _ act as LIKE wildcards, the same as the ERP application list search", async () => {
        expect((await page(`search=${encodeURIComponent("%")}&category_slug=${CAT_A}`)).body.data.total).toBe(3);
        expect((await page(`search=${encodeURIComponent("Rose_Mist")}&category_slug=${CAT_A}`)).body.data.total).toBe(1);
    });

    test("the maximum valid window is accepted: page 10000 with take 1 (BR1)", async () => {
        const res = await page("page=10000&take=1");
        expect(res.status).toBe(200);
        expect(res.body.data.items).toEqual([]);
        expect(res.body.data.page).toBe(10000);
    });

    test("page 10001 with take 1 is 422 on page with the window message (Q4, AB3)", async () => {
        const res = await request("page?page=10001&take=1");
        const body = (await res.json()) as { code: string; details: Array<{ path: Array<string | number>; message: string }> };
        expect(res.status).toBe(422);
        expect(body.code).toBe("VALIDATION_ERROR");
        expect(body.details[0]?.path).toEqual(["page"]);
        expect(body.details[0]?.message).toBe("Halaman melebihi batas data");
    });
});

describe("GET /catalog/finished-goods/page results", () => {
    test("defaults are page 1 and take 25, and the body matches the strict contract", async () => {
        const res = await page(`category_slug=${CAT_A}`);
        expect(res.status).toBe(200);
        expect(res.body.status).toBe("success");
        expect(ResponseIntegrationFGPageSchema.safeParse(res.body.data).success).toBe(true);
        expect(res.body.data).toMatchObject({ page: 1, take: 25, total: 3 });
    });

    test("a row exposes only the projected fields: no description, id, or timestamps", async () => {
        const { body } = await page(`category_slug=${CAT_A}&search=ITPG-A1`);
        expect(body.data.items).toEqual([{
            slug: `${PREFIX}a1`, code: "ITPG-A1", name: "Rose Mist", size: SIZE_1, unit: "ITPG PCS",
            gender: "WOMEN", is_others: false, status: "ACTIVE", category: "ITPG Cat A", deleted_at: null,
        }]);
    });

    test("category, size, status, gender, and search combine with AND", async () => {
        const all = await page(`category_slug=${CAT_A}&size=${SIZE_1}&status=ACTIVE&gender=WOMEN&search=rose`);
        expect(slugs(all.body.data.items)).toEqual([`${PREFIX}a1`, `${PREFIX}a2`]);
        expect(all.body.data.total).toBe(2);

        expect((await page(`category_slug=${CAT_A}&size=${SIZE_2}&status=ACTIVE`)).body.data.total).toBe(0);
        expect((await page(`category_slug=${CAT_A}&gender=MEN&search=rose`)).body.data.total).toBe(0);
        expect(slugs((await page(`category_slug=${CAT_B}&size=${SIZE_1}`)).body.data.items)).toEqual([`${PREFIX}b1`]);
        expect(slugs((await page(`category_slug=${CAT_A}&search=ITPG-a2`)).body.data.items)).toEqual([`${PREFIX}a2`]);
        expect(slugs((await page(`category_slug=${CAT_A}&search=ROSE%20DEW`)).body.data.items)).toEqual([`${PREFIX}a2`]);
    });

    test("DISCONTINUE rows are returned when selected", async () => {
        const res = await page(`category_slug=${CAT_A}&status=DISCONTINUE`);
        expect(slugs(res.body.data.items)).toEqual([`${PREFIX}a3`]);
        expect(res.body.data.items[0]).toMatchObject({ status: "DISCONTINUE", gender: "MEN", size: SIZE_2 });
    });

    test("the default list keeps every live status", async () => {
        const res = await page(`category_slug=${CAT_A}`);
        expect(res.body.data.items.map((item) => item.status).sort()).toEqual(["ACTIVE", "ACTIVE", "DISCONTINUE"]);
    });

    test("a soft-deleted match is excluded from both items and total", async () => {
        const res = await page(`category_slug=${CAT_A}&search=deleted`);
        expect(res.body.data).toMatchObject({ items: [], total: 0 });
        const all = await page(`category_slug=${CAT_A}&take=500`);
        expect(slugs(all.body.data.items)).not.toContain(`${PREFIX}del`);
        expect(all.body.data.total).toBe(3);
    });

    test("order is updated_at DESC then slug ASC, and it follows a change of updated_at", async () => {
        expect(slugs((await page(`category_slug=${CAT_A}`)).body.data.items)).toEqual([`${PREFIX}a1`, `${PREFIX}a2`, `${PREFIX}a3`]);
        await prisma.finishGood.update({ where: { slug: `${PREFIX}a3` }, data: { updated_at: at(9) } });
        try {
            expect(slugs((await page(`category_slug=${CAT_A}`)).body.data.items)).toEqual([`${PREFIX}a3`, `${PREFIX}a1`, `${PREFIX}a2`]);
        } finally {
            await prisma.finishGood.update({ where: { slug: `${PREFIX}a3` }, data: { updated_at: at(2) } });
        }
    });

    test("pages walk the list without a gap or a duplicate, and the last page is short", async () => {
        const first = await page(`category_slug=${CAT_A}&take=2&page=1`);
        const second = await page(`category_slug=${CAT_A}&take=2&page=2`);
        expect(slugs(first.body.data.items)).toEqual([`${PREFIX}a1`, `${PREFIX}a2`]);
        expect(slugs(second.body.data.items)).toEqual([`${PREFIX}a3`]);
        expect(first.body.data).toMatchObject({ total: 3, page: 1, take: 2 });
        expect(second.body.data).toMatchObject({ total: 3, page: 2, take: 2 });
    });

    test("an empty result has total 0, and an exact last page is full", async () => {
        const none = await page(`category_slug=${CAT_A}&size=999999`);
        expect(none.body.data).toMatchObject({ items: [], total: 0, page: 1, take: 25 });
        const exact = await page(`category_slug=${CAT_A}&take=3`);
        expect(exact.body.data.items).toHaveLength(3);
        expect(exact.body.data.total).toBe(3);
    });

    test("an out-of-range page returns no items and the matching total", async () => {
        const res = await page(`category_slug=${CAT_A}&take=2&page=50`);
        expect(res.status).toBe(200);
        expect(res.body.data).toMatchObject({ items: [], total: 3, page: 50, take: 2 });
    });

    test("count and rows run in one RepeatableRead transaction", async () => {
        // spyOn(prisma, "$transaction") does not intercept the PrismaClient 7 proxy; replace the property in this test only.
        const original = prisma.$transaction.bind(prisma);
        const seen: unknown[] = [];
        prisma.$transaction = ((...args: unknown[]) => {
            seen.push(args[1]);
            return (original as (...a: unknown[]) => unknown)(...args);
        }) as typeof prisma.$transaction;
        try {
            const result = await fgService.page({ page: 1, take: 25, category_slug: CAT_A });
            expect(result.total).toBe(3);
            expect(seen).toHaveLength(1);
            expect(seen[0]).toMatchObject({ isolationLevel: "RepeatableRead" });
        } finally {
            prisma.$transaction = original as typeof prisma.$transaction;
        }
    });
});

describe("GET /catalog/finished-goods/filter-options", () => {
    test("returns master categories and sizes with their identity, used or not", async () => {
        const res = await request("filter-options");
        expect(res.status).toBe(200);
        const body = (await res.json()) as OptionsBody;
        expect(body.status).toBe("success");
        expect(ResponseIntegrationFGFilterOptionsSchema.safeParse(body.data).success).toBe(true);
        expect(body.data.categories).toEqual(expect.arrayContaining([
            { slug: CAT_A, name: "ITPG Cat A" }, { slug: CAT_B, name: "ITPG Cat B" }, { slug: CAT_UNUSED, name: "ITPG Cat Unused" },
        ]));
        expect(body.data.sizes).toEqual(expect.arrayContaining([SIZE_1, SIZE_2, SIZE_UNUSED]));
        expect(Object.keys(body.data).sort()).toEqual(["categories", "sizes"]);
    });

    test("categories sort by name then slug, and sizes sort numerically", async () => {
        await prisma.finishGoodCategory.createMany({ data: [
            { slug: `${PREFIX}tie-b`, name: "ITPG Tie" }, { slug: `${PREFIX}tie-a`, name: "ITPG Tie" },
        ] });
        await prisma.finishGoodSize.createMany({ data: [{ size: 7_000_100 }, { size: 7_000_009 }] });
        try {
            const body = (await (await request("filter-options")).json()) as OptionsBody;
            // Relative order of our own rows only: the database collation decides the order against other rows.
            const order = body.data.categories.map((c) => c.slug).filter((slug) => slug.startsWith(PREFIX) && !slug.includes("-max-"));
            expect(order).toEqual([CAT_A, CAT_B, CAT_UNUSED, `${PREFIX}tie-a`, `${PREFIX}tie-b`]);
            const tie = body.data.categories.filter((c) => c.name === "ITPG Tie").map((c) => c.slug);
            expect(tie).toEqual([`${PREFIX}tie-a`, `${PREFIX}tie-b`]);
            expect(body.data.sizes).toEqual([...body.data.sizes].sort((l, r) => l - r));
            expect(body.data.sizes.indexOf(7_000_009)).toBeLessThan(body.data.sizes.indexOf(7_000_100));
        } finally {
            await prisma.finishGoodCategory.deleteMany({ where: { slug: { startsWith: `${PREFIX}tie-` } } });
            await prisma.finishGoodSize.deleteMany({ where: { size: { in: [7_000_100, 7_000_009] } } });
        }
    });
});

describe("maximum response sizes", () => {
    const COUNT = 505;
    const ctl = "\u0001"; // 1 char, 6 bytes after JSON escaping
    test("filter options cap each selector at 500 and stay under 1 MiB with escaped text", async () => {
        const cat = (i: number) => ({ slug: `${PREFIX}max-${String(i).padStart(3, "0")}`, name: `${PREFIX}${String(i).padStart(3, "0")}${'"'.repeat(80)}` });
        await prisma.finishGoodCategory.createMany({ data: Array.from({ length: COUNT }, (_, i) => cat(i)) });
        await prisma.finishGoodSize.createMany({ data: Array.from({ length: COUNT }, (_, i) => ({ size: 7_000_000 + i })) });
        try {
            const res = await request("filter-options");
            const text = await res.text();
            expect(res.status).toBe(200);
            const data = (JSON.parse(text) as OptionsBody).data;
            expect(data.categories).toHaveLength(500);
            expect(data.sizes).toHaveLength(500);
            expect(ResponseIntegrationFGFilterOptionsSchema.safeParse(data).success).toBe(true);
            expect(bytes(text)).toBeLessThan(MIB);
        } finally {
            await prisma.finishGoodCategory.deleteMany({ where: { slug: { startsWith: `${PREFIX}max-` } } });
            await prisma.finishGoodSize.deleteMany({ where: { size: { gte: 7_000_000, lt: 7_001_000 } } });
        }
    });

    test("a page of 500 worst-case rows stays under 2 MiB", async () => {
        const category = await prisma.finishGoodCategory.create({ data: { slug: `${PREFIX}big`, name: '"'.repeat(100) } });
        const unit = await prisma.unit.findUniqueOrThrow({ where: { slug: UNIT_SLUG } });
        const pad = (i: number) => String(i).padStart(3, "0");
        await prisma.finishGood.createMany({
            data: Array.from({ length: 500 }, (_, i) => ({
                code: `${pad(i)}${ctl.repeat(97)}`, slug: `${PREFIX}big-${pad(i)}${ctl.repeat(138)}`, // exactly 150 chars
                name: `${pad(i)}${ctl.repeat(97)}`, category_id: category.id, unit_id: unit.id,
            })),
        });
        try {
            const res = await request(`page?category_slug=${PREFIX}big&take=500`);
            const text = await res.text();
            expect(res.status).toBe(200);
            const data = (JSON.parse(text) as PageBody).data;
            expect(data.items).toHaveLength(500);
            expect(data.total).toBe(500);
            expect(ResponseIntegrationFGPageSchema.safeParse(data).success).toBe(true);
            expect(bytes(text)).toBeLessThan(2 * MIB);
        } finally {
            await prisma.finishGood.deleteMany({ where: { category_id: category.id } });
        }
    });
});

describe("the cursor feed stays unchanged", () => {
    test("GET /catalog/finished-goods keeps the cursor envelope, the description, and the page-style rejection", async () => {
        const res = await app.request(`${BASE}?take=500&codes=ITPG-A1`, { headers: auth });
        const body = (await res.json()) as { data: { items: Row[]; next_cursor: string | null; server_time: string; total?: number } };
        expect(res.status).toBe(200);
        expect(Object.keys(body.data).sort()).toEqual(["items", "next_cursor", "server_time"]);
        expect(body.data.items[0]).toMatchObject({ slug: `${PREFIX}a1`, description: "secret description", deleted_at: null });
        expect(Object.keys(body.data.items[0]!)).toEqual(expect.arrayContaining(["created_at", "updated_at"]));
        expect((await app.request(`${BASE}?page=2`, { headers: auth })).status).toBe(422);
        expect((await app.request(`${BASE}?size=1`, { headers: auth })).status).toBe(422);
    });

    test("incremental sync still returns the tombstone and orders by updated_at ASC then slug", async () => {
        const since = new Date(at(0).getTime() - 1000).toISOString();
        const res = await app.request(`${BASE}?updated_since=${since}&take=500&search=itpg`, { headers: auth });
        const body = (await res.json()) as { data: { items: Row[] } };
        expect(slugs(body.data.items)).toEqual([`${PREFIX}b1`, `${PREFIX}a3`, `${PREFIX}a1`, `${PREFIX}a2`, `${PREFIX}del`]);
        expect(body.data.items.at(-1)?.deleted_at).not.toBeNull();
    });
});
