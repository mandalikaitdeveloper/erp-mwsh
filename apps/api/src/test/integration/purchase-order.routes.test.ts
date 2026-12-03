import { afterAll, beforeAll, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import { encodeIntegrationCatalogCursor } from "@erp/shared/integration/catalog/catalog.schema";
import {
    ResponseIntegrationPurchaseOrderPageSchema, ResponseIntegrationPurchaseOrderSchema,
} from "@erp/shared/integration/purchase-order/purchase-order.schema";
import { INTEGRATION_SCOPES } from "@erp/shared/integration/scope";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import { encryptAccess } from "../../lib/paseto.js";
import { RECEIPT_PREFIX, cleanupReceiptFixtures, seedOrderedPo, type OrderedPoFixture } from "../purchase/receipt/receipt.fixtures.js";
import { flushRedis, TEST_SUPERADMIN_ID } from "../setup.js";
import { cleanupIntegrationClients, createIntegrationClientWithKey } from "./integration.fixture.js";

const BASE = "/api/integration/v1/purchase-orders";
const PO_PREFIX = RECEIPT_PREFIX.toLowerCase();
type Auth = { Authorization: string };
type Body = { status?: string; success?: boolean; code?: string; message?: string; requestId?: string; data?: unknown };

const auth: Record<"all" | "local" | "none" | "suspended", Auth> = {
    all: { Authorization: "" }, local: { Authorization: "" }, none: { Authorization: "" }, suspended: { Authorization: "" },
};
const pos: Record<"local" | "received" | "cancelled" | "fragrance" | "imported", OrderedPoFixture | null> = {
    local: null, received: null, cancelled: null, fragrance: null, imported: null,
};
const po = (key: keyof typeof pos): OrderedPoFixture => {
    const fixture = pos[key];
    if (!fixture) throw new Error(`fixture ${key} missing`);
    return fixture;
};

const seedPo = async (category: "LOCAL" | "IMPORT" | "FRAGRANCE", status: "ORDERED" | "RECEIVED" | "CANCELLED" = "ORDERED") => {
    const fixture = await seedOrderedPo({ version: 1, ordered_quantities: [10] });
    await prisma.supplier.updateMany({
        where: { purchase_orders: { some: { id: fixture.po_id } } },
        data: { is_fragrance: category === "FRAGRANCE", source: category === "IMPORT" ? "IMPORT" : "LOCAL" },
    });
    if (status !== "ORDERED") await prisma.purchaseOrder.update({ where: { id: fixture.po_id }, data: { status } });
    return fixture;
};

const call = async (path: string, headers: Record<string, string>): Promise<{ status: number; body: Body }> => {
    const res = await app.request(`${BASE}${path}`, { headers });
    return { status: res.status, body: (await res.json()) as Body };
};
const pageOf = (body: Body) => ResponseIntegrationPurchaseOrderPageSchema.parse(body.data);
const walk = async (headers: Auth, take: number): Promise<string[]> => {
    const seen: string[] = [];
    let cursor: string | null = null;
    do {
        const res = await call(`?take=${take}${cursor ? `&cursor=${cursor}` : ""}`, headers);
        expect(res.status).toBe(200);
        const page = pageOf(res.body);
        seen.push(...page.items.map((item) => item.slug));
        cursor = page.next_cursor;
    } while (cursor);
    return seen;
};
const ours = (slugs: string[]) => slugs.filter((slug) => slug.startsWith(PO_PREFIX));
const errorOf = ({ requestId: _requestId, ...rest }: Body) => rest;

const cleanup = async () => {
    await cleanupReceiptFixtures();
    await cleanupIntegrationClients();
};

beforeAll(async () => {
    await cleanup();
    await flushRedis();
    const poScopes = INTEGRATION_SCOPES.filter((scope) => scope.startsWith("integration:purchase-order:"));
    auth.all = (await createIntegrationClientWithKey({ code: "po_all", scopes: [...poScopes] })).authHeader;
    auth.local = (await createIntegrationClientWithKey({ code: "po_local", scopes: ["integration:purchase-order:local:read"] })).authHeader;
    auth.none = (await createIntegrationClientWithKey({ code: "po_none", scopes: ["integration:catalog:read", "integration:stock:write"] })).authHeader;
    auth.suspended = (await createIntegrationClientWithKey({ code: "po_suspended", scopes: [...poScopes], status: "SUSPENDED" })).authHeader;
    pos.local = await seedPo("LOCAL");
    pos.received = await seedPo("LOCAL", "RECEIVED");
    pos.cancelled = await seedPo("LOCAL", "CANCELLED");
    pos.fragrance = await seedPo("FRAGRANCE");
    pos.imported = await seedPo("IMPORT");
});
beforeEach(flushRedis);
afterAll(cleanup);

describe("identity and scope", () => {
    test("both routes answer 401 without a key and to a user access token (AB5)", async () => {
        const user = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: [], is_system: true, email: "x@test.local" });
        for (const path of ["", `/${po("local").po_number}`]) {
            const headerSets: Array<Record<string, string>> = [{}, { Authorization: `Bearer ${user}` }];
            for (const headers of headerSets) {
                const res = await call(path, headers);
                expect(res.status).toBe(401);
                expect(res.body.code).toBe("INTEGRATION_UNAUTHORIZED");
            }
        }
    });

    test("a suspended client gets 403 INTEGRATION_CLIENT_SUSPENDED", async () => {
        const res = await call("", auth.suspended);

        expect(res.status).toBe(403);
        expect(res.body.code).toBe("INTEGRATION_CLIENT_SUSPENDED");
    });

    test("AB1: a client without any PO category scope gets 403 INTEGRATION_FORBIDDEN_SCOPE on both routes", async () => {
        for (const path of ["", `/${po("local").po_number}`, "/PO-209901-9999"]) {
            const res = await call(path, auth.none);
            expect(res.status).toBe(403);
            expect(res.body.code).toBe("INTEGRATION_FORBIDDEN_SCOPE");
        }
    });
});

describe("GET /purchase-orders", () => {
    test("AC1: a client with every PO scope walks every open numbered PO with no duplicate or gap", async () => {
        const seen = await walk(auth.all, 2);

        expect(new Set(seen).size).toBe(seen.length);
        expect(ours(seen).sort()).toEqual([po("local"), po("fragrance"), po("imported")].map((fixture) => fixture.po_slug).sort());
    });

    test("AC2: a local-only client lists only LOCAL POs", async () => {
        const res = await call("?take=100", auth.local);

        expect(res.status).toBe(200);
        const page = pageOf(res.body);
        expect(ours(page.items.map((item) => item.slug))).toEqual([po("local").po_slug]);
        expect(page.items.every((item) => item.category === "LOCAL")).toBe(true);
    });

    test("AB4: the real page parses with the strict shared schema, so it holds no money or actor field", async () => {
        const res = await call("?take=100", auth.all);

        expect(res.body.status).toBe("success");
        expect(ResponseIntegrationPurchaseOrderPageSchema.safeParse(res.body.data).success).toBe(true);
        expect(JSON.stringify(res.body.data)).not.toMatch(/"(total_amount|unit_price|currency|exchange_rate|created_by|ordered_by)"/);
    });

    test("AB6: a bad take, a bad or incremental cursor, and an unknown param get 422 VALIDATION_ERROR", async () => {
        const incremental = encodeIntegrationCatalogCursor({ mode: "incremental", updated_at: new Date("2026-11-01T00:00:00Z"), slug: "po-1" });
        for (const query of ["?take=0", "?take=101", "?take=abc", "?cursor=nope", `?cursor=${incremental}`, "?category=LOCAL", "?updated_since=2026-11-01T00:00:00Z"]) {
            const res = await call(query, auth.all);
            expect(res.status, query).toBe(422);
            expect(res.body.code, query).toBe("VALIDATION_ERROR");
        }
    });
});

describe("GET /purchase-orders/{po_number}", () => {
    test("returns RECEIVED and CANCELLED POs with the strict shared schema", async () => {
        for (const [key, status] of [["received", "RECEIVED"], ["cancelled", "CANCELLED"]] as const) {
            const res = await call(`/${encodeURIComponent(po(key).po_number)}`, auth.all);
            expect(res.status).toBe(200);
            const detail = ResponseIntegrationPurchaseOrderSchema.parse(res.body.data);
            expect(detail).toMatchObject({ slug: po(key).po_slug, po_number: po(key).po_number, status });
        }
    });

    test("AB2, AB3: a PO outside the client's categories gets the same 404 body as an unknown number", async () => {
        const unknown = await call("/PO-209901-9999", auth.local);
        const fragrance = await call(`/${po("fragrance").po_number}`, auth.local);
        const imported = await call(`/${po("imported").po_number}`, auth.local);

        expect(unknown.status).toBe(404);
        expect(unknown.body.code).toBe("NOT_FOUND");
        expect(fragrance.status).toBe(404);
        expect(imported.status).toBe(404);
        expect(errorOf(fragrance.body)).toEqual(errorOf(unknown.body));
        expect(errorOf(imported.body)).toEqual(errorOf(unknown.body));
        expect((await call(`/${po("local").po_number}`, auth.local)).status).toBe(200);
    });

    test("an empty or over-long PO number gets 422 VALIDATION_ERROR", async () => {
        for (const path of [`/${"P".repeat(21)}`, `/${encodeURIComponent(" ")}`]) {
            const res = await call(path, auth.all);
            expect(res.status, path).toBe(422);
            expect(res.body.code, path).toBe("VALIDATION_ERROR");
        }
    });
});

describe("GET /purchase-orders/{po_number} — retired numbers (AC23)", () => {
    // Separate fixtures: a renumber is irreversible (the registry keeps a number forever), so these
    // POs are never restored, and they are created after the exact-set tests above have run.
    const retired = { local: "", fragrance: "" };
    const current = { local: "", fragrance: "" };
    let localFixture: OrderedPoFixture;
    let fragranceFixture: OrderedPoFixture;
    // The route takes any PO number shape up to 20 characters; the registry key must stay unique.
    const renumbered = (): string => `PO-202611-${crypto.randomUUID().slice(0, 4).toUpperCase()}`;

    beforeAll(async () => {
        localFixture = await seedPo("LOCAL");
        fragranceFixture = await seedPo("FRAGRANCE");
        retired.local = localFixture.po_number;
        retired.fragrance = fragranceFixture.po_number;
        current.local = renumbered();
        current.fragrance = renumbered();
        await prisma.purchaseOrder.update({ where: { id: localFixture.po_id }, data: { po_number: current.local } });
        await prisma.purchaseOrder.update({ where: { id: fragranceFixture.po_id }, data: { po_number: current.fragrance } });
    });

    test("AC23: an old number of the client's category answers 200 with the current number", async () => {
        const res = await call(`/${encodeURIComponent(retired.local)}`, auth.all);

        expect(res.status).toBe(200);
        const detail = ResponseIntegrationPurchaseOrderSchema.parse(res.body.data);
        expect(detail).toMatchObject({ slug: localFixture.po_slug, po_number: current.local, category: "LOCAL" });
        expect(JSON.stringify(res.body.data)).not.toContain(retired.local);
    });

    test("AC23, S05: an old number of another category gets the same 404 as an unknown number", async () => {
        const unknown = await call("/PO-209901-9999", auth.local);
        const otherCategory = await call(`/${encodeURIComponent(retired.fragrance)}`, auth.local);

        expect(otherCategory.status).toBe(404);
        expect(otherCategory.body.code).toBe("NOT_FOUND");
        expect(errorOf(otherCategory.body)).toEqual(errorOf(unknown.body));
    });
});

// po-number-format BR9, BR16: the change action retires the old number, and every stored form stays
// readable through the detail and the integration lookup.
describe("GET /purchase-orders/{po_number} — po-number-format (AC18, AC37)", () => {
    const superToken = () => encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: [], is_system: true, email: "pnf-integration@test.local" });

    test("AC18: after AC17 the old number POL20261203001 returns the PO with POL20261201001", async () => {
        setSystemTime(new Date("2026-12-10T03:00:00Z"));
        try {
            await prisma.purchaseOrderNumberSequence.deleteMany({ where: { prefix: "POL", period_key: "20261201" } });
            const fixture = await seedPo("LOCAL");
            await prisma.purchaseOrder.update({ where: { id: fixture.po_id }, data: { po_number: "POL20261203001", po_date: new Date("2026-12-03T00:00:00.000Z") } });

            const amend = await app.request(`/api/app/purchase/po/${fixture.po_slug}/amend`, {
                method: "PATCH",
                headers: { "content-type": "application/json", Authorization: `Bearer ${await superToken()}` },
                body: JSON.stringify({ expected_version: fixture.version, reason: "Salah tanggal", po_date: "2026-12-01", idempotency_key: crypto.randomUUID() }),
            });

            expect(amend.status).toBe(200);
            expect(((await amend.json()) as { data: { po_number: string } }).data.po_number).toBe("POL20261201001");
            const res = await call(`/${encodeURIComponent("POL20261203001")}`, auth.all);
            expect(res.status).toBe(200);
            expect(ResponseIntegrationPurchaseOrderSchema.parse(res.body.data)).toMatchObject({
                slug: fixture.po_slug, po_number: "POL20261201001", category: "LOCAL",
            });
        } finally {
            setSystemTime();
        }
    });

    test("AC37: an old, a legacy, and a fragrance number each answer 200 in the detail and the integration lookup", async () => {
        const received = await seedPo("LOCAL", "RECEIVED");
        const legacy = await seedPo("LOCAL");
        const fragrance = await seedPo("FRAGRANCE");
        const cases = [
            { fixture: received, number: "PO-202610-000050", series: { prefix: "POL", format: "GENERAL" } },
            { fixture: legacy, number: "PRO20260827001", series: { prefix: "POL", format: "GENERAL" } },
            { fixture: fragrance, number: "FOM22092026-026", series: null },
        ];
        for (const row of cases) await prisma.purchaseOrder.update({ where: { id: row.fixture.po_id }, data: { po_number: row.number } });
        const token = await superToken();

        for (const row of cases) {
            const detail = await app.request(`/api/app/purchase/po/${row.fixture.po_slug}`, { headers: { Authorization: `Bearer ${token}` } });
            const lookup = await call(`/${encodeURIComponent(row.number)}`, auth.all);

            expect(detail.status).toBe(200);
            // The test deployment has no fragrance prefix (BR8), so a fragrance PO has no series.
            expect(((await detail.json()) as { data: unknown }).data).toMatchObject({ po_number: row.number, number_series: row.series });
            expect(lookup.status).toBe(200);
            expect(ResponseIntegrationPurchaseOrderSchema.parse(lookup.body.data)).toMatchObject({ slug: row.fixture.po_slug, po_number: row.number });
        }
    });
});
