import { afterAll, afterEach, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import {
    ResponseItemStockConditionDocumentSchema,
    ResponseItemStockConditionListSchema,
    ResponseItemStockConditionSchema,
} from "@erp/shared/warehouse/item-stock/condition/condition.schema";
import prisma from "../../../../config/prisma.js";
import { get, post, tokenWith } from "../stock.fixture.js";
import {
    GFG_SLUG,
    balanceQty,
    cleanupRejects,
    documentsOf,
    newRejectFixture,
    rejectBody,
    reverseBody,
    type RejectFixture,
} from "./condition.fixture.js";

// Route tests of the FG reject routes (api.md → Endpoints, rows for /fg/condition; README AC17, AC56, AC98, AB8, BR23, S7b-11).
// Real Postgres through app.request(). The rate limiter skips NODE_ENV=test (L190), so the 429 cases are QA black box (AC41).
// Each assertion reads the document, movement, and activity log rows back from the tables (T07).

const BASE = "/api/app/warehouse/item-stock/fg/condition";
const READ = "warehouse:item-stock:fg:read";
const REJECT = "warehouse:item-stock:fg:reject";
const REVERSE = "warehouse:item-stock:fg:reverse-reject";
const RM_WRITE = "warehouse:item-stock:rm:write";
const SYSTEM_NOW = new Date("2026-12-02T03:00:00Z");
const SIXTEEN_KB = 17 * 1024;

let fixture: RejectFixture;

beforeEach(async () => {
    setSystemTime(SYSTEM_NOW);
    fixture = await newRejectFixture();
});

afterEach(() => {
    setSystemTime();
});

afterAll(async () => {
    await cleanupRejects();
});

// Creates one reject through the route with the reject key and returns its slug. The caller checks the status.
async function createRejectRoute(over: Record<string, unknown> = {}): Promise<string> {
    const res = await post(BASE, rejectBody(fixture, over), await tokenWith([REJECT]));
    return (await res.json()).data.document.slug as string;
}

// Activity log rows of one action prefix that name one document slug (BR23).
const logRows = (prefix: string, slug: string) =>
    prisma.loggingActivity.count({ where: { description: { startsWith: prefix, contains: slug } } });

describe("POST /fg/condition (AC17, AC98, BR23)", () => {
    test("404 STOCK_LOCATION_NOT_FOUND for an unknown Warehouse", async () => {
        const res = await post(BASE, rejectBody(fixture, { location_slug: "irj-unknown" }), await tokenWith([REJECT]));
        expect(res.status).toBe(404);
        expect((await res.json()).code).toBe("STOCK_LOCATION_NOT_FOUND");
        expect(await documentsOf(fixture.fgId)).toHaveLength(0);
    });
    test("401 without a token and posts nothing", async () => {
        const res = await post(BASE, rejectBody(fixture));

        expect(res.status).toBe(401);
        expect(await documentsOf(fixture.fgId)).toHaveLength(0);
    });

    test("403 with the read key only", async () => {
        const res = await post(BASE, rejectBody(fixture), await tokenWith([READ]));

        expect(res.status).toBe(403);
        expect(await documentsOf(fixture.fgId)).toHaveLength(0);
    });

    test("403 for the write key of the other item type", async () => {
        const res = await post(BASE, rejectBody(fixture), await tokenWith([RM_WRITE]));

        expect(res.status).toBe(403);
    });

    test("201 with the reject key, a body that matches the shared schema, and replayed false", async () => {
        const res = await post(BASE, rejectBody(fixture), await tokenWith([REJECT]));

        expect(res.status).toBe(201);
        const data = (await res.json()).data;
        expect(ResponseItemStockConditionSchema.safeParse(data).success).toBe(true);
        expect(data.replayed).toBe(false);
        expect(await documentsOf(fixture.fgId)).toHaveLength(1);
    });

    test("AC98 and AB8: period_month, an unknown field, and stock_condition HOLD answer 422 and post nothing", async () => {
        const token = await tokenWith([REJECT]);

        for (const extra of [{ period_month: "2026-12" }, { unknown_field: "x" }, { stock_condition: "HOLD" }]) {
            const res = await post(BASE, { ...rejectBody(fixture), ...extra }, token);
            expect(res.status).toBe(422);
        }
        expect(await documentsOf(fixture.fgId)).toHaveLength(0);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "GOOD")).toBe(10);
    });

    test("a body above 16 KB answers 413 and posts nothing", async () => {
        const res = await post(BASE, { ...rejectBody(fixture), notes: "x".repeat(SIXTEEN_KB) }, await tokenWith([REJECT]));

        expect(res.status).toBe(413);
        expect(await documentsOf(fixture.fgId)).toHaveLength(0);
    });

    test("201 first and 200 replay with the same key; the replay writes no second document and no activity row (BR23)", async () => {
        const token = await tokenWith([REJECT]);
        const request = rejectBody(fixture);

        const first = await post(BASE, request, token);
        const again = await post(BASE, request, token);

        expect(first.status).toBe(201);
        expect(again.status).toBe(200);
        const firstData = (await first.json()).data;
        const againData = (await again.json()).data;
        expect(againData.replayed).toBe(true);
        expect(againData.document.slug).toBe(firstData.document.slug);
        expect(await documentsOf(fixture.fgId)).toHaveLength(1);
        expect(await logRows("Reject FG", firstData.document.slug)).toBe(1);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "GOOD")).toBe(6);
    });
});

describe("GET /fg/condition (AC56)", () => {
    test("401 without a token", async () => {
        expect((await get(BASE)).status).toBe(401);
    });

    test("403 with the read key only and 403 with the reject key only", async () => {
        expect((await get(BASE, await tokenWith([READ]))).status).toBe(403);
        expect((await get(BASE, await tokenWith([REJECT]))).status).toBe(403);
    });

    test("200 with the read key and the reject key together, and a body that matches the list schema", async () => {
        await createRejectRoute();

        const res = await get(BASE, await tokenWith([READ, REJECT]));

        expect(res.status).toBe(200);
        expect(ResponseItemStockConditionListSchema.safeParse((await res.json()).data).success).toBe(true);
    });

    test("ADR 0026: take=500 answers 200 with take 500, take=501 answers 422 VALIDATION_ERROR, and no take answers 25", async () => {
        const token = await tokenWith([READ, REJECT]);

        const max = await get(`${BASE}?take=500`, token);
        expect(max.status).toBe(200);
        expect((await max.json()).data.take).toBe(500);

        const over = await get(`${BASE}?take=501`, token);
        expect(over.status).toBe(422);
        expect((await over.json()).code).toBe("VALIDATION_ERROR");

        expect((await (await get(BASE, token)).json()).data.take).toBe(25);
    });
});

describe("GET /fg/condition/:slug", () => {
    test("401 without a token", async () => {
        const slug = await createRejectRoute();

        expect((await get(`${BASE}/${slug}`)).status).toBe(401);
    });

    test("403 with the read key only and 403 with the reject key only", async () => {
        const slug = await createRejectRoute();

        expect((await get(`${BASE}/${slug}`, await tokenWith([READ]))).status).toBe(403);
        expect((await get(`${BASE}/${slug}`, await tokenWith([REJECT]))).status).toBe(403);
    });

    test("404 for an unknown slug with both keys", async () => {
        const res = await get(`${BASE}/icd-unknown`, await tokenWith([READ, REJECT]));

        expect(res.status).toBe(404);
        expect((await res.json()).code).toBe("STOCK_DOCUMENT_NOT_FOUND");
    });

    test("200 with both keys and a { document } body that matches the shared response schema, without replayed", async () => {
        const slug = await createRejectRoute();

        const res = await get(`${BASE}/${slug}`, await tokenWith([READ, REJECT]));

        expect(res.status).toBe(200);
        const data = (await res.json()).data;
        expect(ResponseItemStockConditionSchema.safeParse(data).success).toBe(true);
        expect(ResponseItemStockConditionDocumentSchema.safeParse(data.document).success).toBe(true);
        expect(data.replayed).toBeUndefined();
    });

    test("GET /fg/condition/card with both keys answers 404 STOCK_DOCUMENT_NOT_FOUND, not the Kartu Stok handler", async () => {
        const res = await get(`${BASE}/card`, await tokenWith([READ, REJECT]));

        expect(res.status).toBe(404);
        expect((await res.json()).code).toBe("STOCK_DOCUMENT_NOT_FOUND");
    });
});

describe("POST /fg/condition/:slug/reverse (AC58, S7b-11, SOP 39)", () => {
    test("401 without a token", async () => {
        const slug = await createRejectRoute();

        expect((await post(`${BASE}/${slug}/reverse`, reverseBody())).status).toBe(401);
    });

    test("403 with the reject key only: the reverse key is required and stands alone", async () => {
        const slug = await createRejectRoute();

        const res = await post(`${BASE}/${slug}/reverse`, reverseBody(), await tokenWith([REJECT, READ]));

        expect(res.status).toBe(403);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "GOOD")).toBe(6);
    });

    test("201 with the reverse key alone (no read key and no reject key)", async () => {
        const slug = await createRejectRoute();

        const res = await post(`${BASE}/${slug}/reverse`, reverseBody(), await tokenWith([REVERSE]));

        expect(res.status).toBe(201);
        const data = (await res.json()).data;
        expect(ResponseItemStockConditionSchema.safeParse(data).success).toBe(true);
        expect(data.replayed).toBe(false);
    });

    test("404 for an unknown slug", async () => {
        const res = await post(`${BASE}/icd-unknown/reverse`, reverseBody(), await tokenWith([REVERSE]));

        expect(res.status).toBe(404);
    });

    test("422 for a body without expected_version and for an unknown field", async () => {
        const slug = await createRejectRoute();
        const token = await tokenWith([REVERSE]);
        const withoutVersion = { reason: "Salah input", idempotency_key: reverseBody().idempotency_key };

        expect((await post(`${BASE}/${slug}/reverse`, withoutVersion, token)).status).toBe(422);
        expect((await post(`${BASE}/${slug}/reverse`, { ...reverseBody(), stock_condition: "HOLD" }, token)).status).toBe(422);
    });

    test("201 first and 200 replay with the same key; the replay writes one reversal and one activity row", async () => {
        const slug = await createRejectRoute();
        const token = await tokenWith([REVERSE]);
        const request = reverseBody();

        const first = await post(`${BASE}/${slug}/reverse`, request, token);
        const again = await post(`${BASE}/${slug}/reverse`, request, token);

        expect(first.status).toBe(201);
        expect(again.status).toBe(200);
        expect((await again.json()).data.replayed).toBe(true);
        expect(await logRows("Pembalik reject FG", slug)).toBe(1);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "GOOD")).toBe(10);
    });

    test("a body above 16 KB answers 413 and writes no reversal", async () => {
        const slug = await createRejectRoute();

        const res = await post(`${BASE}/${slug}/reverse`, { ...reverseBody(), padding: "x".repeat(SIXTEEN_KB) }, await tokenWith([REVERSE]));

        expect(res.status).toBe(413);
        expect(await documentsOf(fixture.fgId)).toHaveLength(1);
    });
});
