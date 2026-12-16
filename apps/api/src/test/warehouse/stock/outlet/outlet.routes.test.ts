import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import {
    ResponseItemStockOutletAdjustSchema,
    ResponseItemStockOutletCardSchema,
    ResponseItemStockOutletListSchema,
    ResponseItemStockOutletOptionSchema,
} from "@erp/shared/warehouse/stock/outlet/outlet.schema";
import prisma from "../../../../config/prisma.js";
import { get, newItem, post, query, tokenWith } from "../stock.fixture.js";
import { cleanupOutletStock, newOutlet, postOutletStock, type OutletFixture } from "./outlet.fixture.js";

// The outlet item stock routes (api.md → S7f delta, Endpoints; README BR85; AC144, AC156, AC157, AC160). Real Postgres and routes
// through app.request(). The rate limiter skips NODE_ENV=test (L190). The condition routes have their own file (outlet.condition.test.ts).

const P = "ior-r-";
const BASE = "/api/app/warehouse/stock/outlet";
const READ = "outlet:item-stock:read";
const WRITE = "outlet:item-stock:write";

let tp: OutletFixture;
let gor30: string;
let rmAlc: string;

const adjustBody = (over: Record<string, unknown> = {}) => ({
    item_id: gor30,
    outlet_slug: tp.slug,
    qty: -1,
    reason: "Penjualan 4 Des",
    idempotency_key: randomUUID(),
    ...over,
});
const logCount = (text: string) => prisma.loggingActivity.count({ where: { activity: "CREATE", description: { contains: text } } });

beforeAll(async () => {
    await cleanupOutletStock(P);
    tp = await newOutlet(P, "tp");
    gor30 = await newItem("FG", `${P}gor-30`, "IORR GOR 30");
    rmAlc = await newItem("RM", `${P}rm-alc`, "IORR RM Alc");
    await postOutletStock(tp.id, [{ itemId: gor30, delta: 50 }]);
});

afterAll(async () => {
    const outlets = await prisma.outlet.findMany({ where: { slug: { startsWith: P } }, select: { id: true } });
    await prisma.fGStock.deleteMany({ where: { location_id: { in: outlets.map((row) => row.id) } } });
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: P } } });
    await cleanupOutletStock(P);
});

describe("the read routes", () => {
    const READS = [
        { name: "GET /outlet", path: () => `${BASE}?${query({ search: P })}` },
        { name: "GET /outlet/options", path: () => `${BASE}/options` },
        { name: "GET /outlet/:itemId/card", path: () => `${BASE}/${gor30}/card?${query({ outlet: tp.slug })}` },
    ];

    for (const route of READS) {
        test(`${route.name}: 401 without a token`, async () => {
            expect((await get(route.path())).status).toBe(401);
        });

        test(`${route.name}: 403 without the outlet item stock read key, also with the write key`, async () => {
            expect((await get(route.path(), await tokenWith(["warehouse:item-stock:fg:read"]))).status).toBe(403);
            expect((await get(route.path(), await tokenWith([WRITE]))).status).toBe(403);
        });
    }

    test("GET /outlet answers 200 with the shared schema and no-store", async () => {
        const res = await get(`${BASE}?${query({ search: P })}`, await tokenWith([READ]));

        expect(res.status).toBe(200);
        expect(res.headers.get("Cache-Control")).toBe("no-store");
        const data = (await res.json()).data;
        expect(ResponseItemStockOutletListSchema.safeParse(data).success).toBe(true);
        expect(data.items[0]).toMatchObject({ outlet: { slug: tp.slug }, good_qty: 50 });
    });

    test("GET /outlet/options is a static path: it is not read as an item id", async () => {
        const res = await get(`${BASE}/options?${query({ search: P })}`, await tokenWith([READ]));

        expect(res.status).toBe(200);
        const data = (await res.json()).data;
        expect(data.map((row: { slug: string }) => row.slug)).toEqual([tp.slug]);
        expect(ResponseItemStockOutletOptionSchema.safeParse(data[0]).success).toBe(true);
    });

    test("GET /outlet/:itemId/card answers 200 with the shared schema, and 422 without the outlet query", async () => {
        const ok = await get(`${BASE}/${gor30}/card?${query({ outlet: tp.slug })}`, await tokenWith([READ]));
        const missing = await get(`${BASE}/${gor30}/card`, await tokenWith([READ]));

        expect(ok.status).toBe(200);
        expect(ResponseItemStockOutletCardSchema.safeParse((await ok.json()).data).success).toBe(true);
        expect(missing.status).toBe(422);
    });

    test("GET /outlet/:itemId/card answers 404 for an RM item", async () => {
        const res = await get(`${BASE}/${rmAlc}/card?${query({ outlet: tp.slug })}`, await tokenWith([READ]));

        expect(res.status).toBe(404);
    });

    test("GET /outlet answers 422 for a take above 500", async () => {
        const res = await get(`${BASE}?${query({ take: "501" })}`, await tokenWith([READ]));

        expect(res.status).toBe(422);
    });
});

describe("POST /outlet/adjust", () => {
    test("AC160: 401 without a token", async () => {
        expect((await post(`${BASE}/adjust`, adjustBody())).status).toBe(401);
    });

    test("AC160: 403 with the read key only, and with the keys of the other S7f writes", async () => {
        expect((await post(`${BASE}/adjust`, adjustBody(), await tokenWith([READ]))).status).toBe(403);
        expect((await post(`${BASE}/adjust`, adjustBody(), await tokenWith([READ, "outlet:item-stock:return", "outlet:item-stock:transfer"]))).status).toBe(403);
        expect((await post(`${BASE}/adjust`, adjustBody(), await tokenWith(["warehouse:item-stock:fg:write"]))).status).toBe(403);
    });

    test("AC156, AC160: 201 with the write key adds one activity row; the replay answers 200 and adds none", async () => {
        const request = adjustBody({ qty: -4, reason: "Penjualan unik 4 Des" });
        const before = await logCount("Penjualan unik 4 Des");

        const first = await post(`${BASE}/adjust`, request, await tokenWith([WRITE]));
        const second = await post(`${BASE}/adjust`, request, await tokenWith([WRITE]));

        expect(first.status).toBe(201);
        expect(second.status).toBe(200);
        const data = (await first.json()).data;
        expect(ResponseItemStockOutletAdjustSchema.safeParse(data).success).toBe(true);
        expect(data).toMatchObject({ replayed: false, movement: { outlet_slug: tp.slug, movement_type: "OUT", qty: 4 } });
        expect((await second.json()).data.replayed).toBe(true);
        expect((await logCount("Penjualan unik 4 Des")) - before).toBe(1);
        const log = await prisma.loggingActivity.findFirstOrThrow({ where: { activity: "CREATE", description: { contains: "Penjualan unik 4 Des" } } });
        expect(log.description).toContain(`${P}gor-30`);
        expect(log.description).toContain(tp.slug);
    });

    test("AC157: an OUT above GOOD answers 400 STOCK_INSUFFICIENT, posts nothing, and logs nothing", async () => {
        const before = await logCount("Penjualan berlebih");

        const res = await post(`${BASE}/adjust`, adjustBody({ qty: -9999, reason: "Penjualan berlebih" }), await tokenWith([WRITE]));

        expect(res.status).toBe(400);
        expect((await res.json()).code).toBe("STOCK_INSUFFICIENT");
        expect(await logCount("Penjualan berlebih")).toBe(before);
    });

    test("AC145: an RM item answers 400 STOCK_CONDITION_INVALID", async () => {
        const res = await post(`${BASE}/adjust`, adjustBody({ item_id: rmAlc }), await tokenWith([WRITE]));

        expect(res.status).toBe(400);
        expect((await res.json()).code).toBe("STOCK_CONDITION_INVALID");
    });

    test("422 for qty 0, a fraction, a missing reason, a bad key, and a field the contract does not hold", async () => {
        const token = await tokenWith([WRITE]);
        const bad: Array<Record<string, unknown>> = [
            { qty: 0 },
            { qty: 1.5 },
            { reason: "  " },
            { idempotency_key: "not-a-uuid" },
            { stock_condition: "REJECT" },
            { period_month: "2026-12" },
            { location_slug: "iorr-gudang" },
        ];

        for (const over of bad) {
            const res = await post(`${BASE}/adjust`, adjustBody(over), token);
            expect(res.status).toBe(422);
        }
    });

    test("S06: a body above 16 KB answers 413 before it is parsed", async () => {
        const res = await post(`${BASE}/adjust`, adjustBody({ reason: "x".repeat(20 * 1024) }), await tokenWith([WRITE]));

        expect(res.status).toBe(413);
    });
});

describe("AC144: the old fg_stocks rows stay unchanged (the old screen is removed in S10, BR9)", () => {
    test("an outlet with old stock rows shows no item stock row, and the old rows stay after an adjust at the outlet", async () => {
        const outlet = await newOutlet(P, "old");
        const fg = await prisma.finishGood.create({ data: { code: `${P}OLD`, slug: `${P}old-fg`, name: "IORR OLD FG" } });
        await prisma.fGStock.create({
            data: { fg_id: fg.id, location_id: outlet.id, stock_condition: "GOOD", period_month: new Date("2026-10-01T00:00:00.000Z"), qty: 12 },
        });
        const oldRows = () => prisma.fGStock.findMany({ where: { location_id: outlet.id }, select: { fg_id: true, stock_condition: true, qty: true } });
        const before = await oldRows();

        const listed = await get(`${BASE}?${query({ outlet: outlet.slug })}`, await tokenWith([READ]));
        const adjusted = await post(`${BASE}/adjust`, adjustBody({ outlet_slug: outlet.slug, qty: 3, reason: "Koreksi AC144" }), await tokenWith([WRITE]));
        const after = await oldRows();

        expect((await listed.json()).data.items).toEqual([]);
        expect(adjusted.status).toBe(201);
        expect(after).toEqual(before);
        expect(await prisma.fGStock.count({ where: { location_id: outlet.id } })).toBe(1);
    });
});
