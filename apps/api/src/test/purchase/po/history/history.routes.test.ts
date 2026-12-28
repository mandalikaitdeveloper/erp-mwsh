import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { z } from "zod";
import app from "../../../../app.js";
import prisma from "../../../../config/prisma.js";
import { encryptAccess } from "../../../../lib/paseto.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../../setup.js";
import { ResponsePurchaseOrderHistorySchema } from "@erp/shared/purchase/po/po-draft.schema";
import { PO_ITEM_ACTOR as ACTOR } from "../po-item.fixture.js";

// bun test --serial src/test/purchase/po/history/history.routes.test.ts
// draft-po-management T25 (BR13, AB4): GET /purchase/po/:slug/history.
const PREFIX = "phrt";
const localSlug = `${PREFIX}-po-local`;
const importSlug = `${PREFIX}-po-import`;
const base = "/api/app/purchase/po";
const envelope = z.object({ status: z.literal("success"), data: ResponsePurchaseOrderHistorySchema });
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
let localToken = "";
let importToken = "";
let noneToken = "";
let systemToken = "";

const cleanup = async (): Promise<void> => {
    await prisma.purchaseOrderChange.deleteMany({ where: { po: { slug: { startsWith: `${PREFIX}-` } } } });
    await prisma.purchaseOrder.deleteMany({ where: { slug: { startsWith: `${PREFIX}-` } } });
    await prisma.supplier.deleteMany({ where: { slug: { startsWith: `${PREFIX}-` } } });
};

beforeAll(async () => {
    await cleanup();
    const claims = { sub: TEST_STAFF_ID, email: "staff@test.local", role: "staff", position_id: 2, is_system: false };
    localToken = await encryptAccess({ ...claims, perms: ["purchase:po:local:read"] });
    importToken = await encryptAccess({ ...claims, perms: ["purchase:po:import:read"] });
    noneToken = await encryptAccess({ ...claims, perms: [] });
    systemToken = await encryptAccess({ ...claims, sub: TEST_SUPERADMIN_ID, email: "superadmin@test.local", is_system: true, perms: [] });
    for (const [slug, source] of [[localSlug, "LOCAL"], [importSlug, "IMPORT"]] as const) {
        const supplier = await prisma.supplier.create({ data: { code: `${PREFIX.toUpperCase()}-${source}`, slug: `${PREFIX}-supplier-${source.toLowerCase()}`, name: `${PREFIX} ${source}`, source, currency: "IDR", updated_by: ACTOR } });
        const po = await prisma.purchaseOrder.create({ data: {
            slug, supplier_id: supplier.id, source: "MANUAL", status: "DRAFT", currency: "IDR", exchange_rate: 1, po_date: new Date("2027-01-05T00:00:00.000Z"),
            total_amount: 1, total_amount_idr: 1, supplier_payable_amount: 1, supplier_payable_amount_idr: 1, created_by: ACTOR, updated_by: ACTOR,
        } });
        await prisma.purchaseOrderChange.create({ data: {
            po_id: po.id, type: "DRAFT_UPDATED", before: { version: 1, lines: { "line-a": { unit_price: "1500.0000" } } }, after: { version: 2, lines: { "line-a": { unit_price: "1450.0000" } } }, created_by: ACTOR,
        } });
    }
});
afterAll(cleanup);

describe("GET /purchase/po/:slug/history", () => {
    test("401 without a token", async () => {
        expect((await app.request(`${base}/${localSlug}/history`)).status).toBe(401);
    });

    test("403 for a token without any PO read key", async () => {
        expect((await app.request(`${base}/${localSlug}/history`, { headers: auth(noneToken) })).status).toBe(403);
    });

    test("200 for a token with only the local read key; the body parses with the shared schema and holds the change", async () => {
        const res = await app.request(`${base}/${localSlug}/history`, { headers: auth(localToken) });
        expect(res.status).toBe(200);
        const body = envelope.parse(await res.json());
        expect(body.data.total).toBe(1);
        expect(body.data.take).toBe(20);
        expect(body.data.items[0]?.changes).toEqual([{ field: "unit_price", line_slug: "line-a", before: "1500.0000", after: "1450.0000" }]);
    });

    test("AB4: a token with only purchase:po:local:read gets 403 on an IMPORT PO; an import reader gets 200", async () => {
        expect((await app.request(`${base}/${importSlug}/history`, { headers: auth(localToken) })).status).toBe(403);
        expect((await app.request(`${base}/${importSlug}/history`, { headers: auth(importToken) })).status).toBe(200);
    });

    test("404 for an unknown slug", async () => {
        expect((await app.request(`${base}/${PREFIX}-missing/history`, { headers: auth(systemToken) })).status).toBe(404);
    });

    test("400 for take above 100, take 0, page 0, and an unknown key; take 100 passes", async () => {
        for (const query of ["take=101", "take=0", "page=0", "foo=1"]) {
            expect((await app.request(`${base}/${localSlug}/history?${query}`, { headers: auth(systemToken) })).status).toBe(400);
        }
        expect((await app.request(`${base}/${localSlug}/history?take=100`, { headers: auth(systemToken) })).status).toBe(200);
    });

    test("the literal path wins over the detail handler: it never answers a PO detail", async () => {
        const res = await app.request(`${base}/${localSlug}/history`, { headers: auth(systemToken) });
        expect(((await res.json()) as { data: Record<string, unknown> }).data).not.toHaveProperty("slug");
    });
});
