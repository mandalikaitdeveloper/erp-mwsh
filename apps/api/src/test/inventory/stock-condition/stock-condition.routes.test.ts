import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { ResponseStockConditionSchema } from "@erp/shared/inventory/stock-condition/stock-condition.schema";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { getAllPermissions } from "../../../lib/permissions.js";
import * as rejectService from "../../../modules/application/inventory/fg/stock/reject/reject.service.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../setup.js";
import { deleteItems, seedItem } from "../fg/fg-item.fixture.js";

// S06: read-only condition documents (inventory-only projection) behind inventory:stock-condition:read.
const BASE = "/api/app/inventory/stock-condition";
const P = "SCR-";
const ACTOR = { id: "scr-actor", email: "stock-condition.routes@test.local" };
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const period = new Date(`${today.slice(0, 7)}-01T00:00:00.000Z`);
const tokens = { super: "", none: "", reader: "", rejectWithoutRead: "" };
const ids = { fg: "", rm: "", wh: "", rmWh: "" };

async function cleanup() {
    const docs = await prisma.stockConditionDocument.findMany({ where: { created_by: ACTOR.email }, select: { id: true } });
    const docIds = docs.map((doc) => doc.id);
    await prisma.stockMovement.deleteMany({ where: { condition_document_id: { in: docIds } } });
    // Reversal documents reference their original (FK RESTRICT): delete them first.
    await prisma.stockConditionDocument.deleteMany({ where: { id: { in: docIds }, reversal_of_id: { not: null } } });
    await prisma.stockConditionDocument.deleteMany({ where: { id: { in: docIds } } });
    const items = await prisma.item.findMany({ where: { sku: { startsWith: P } }, select: { id: true } });
    const itemIds = items.map((item) => item.id);
    await prisma.stockMovement.deleteMany({ where: { OR: [{ item_id: { in: itemIds } }, { entity_id: { in: itemIds } }] } });
    const itemDocs = await prisma.stockConditionDocument.findMany({ where: { OR: [{ item_id: { in: itemIds } }, { entity_id: { in: itemIds } }] }, select: { id: true } });
    const itemDocIds = itemDocs.map((doc) => doc.id);
    await prisma.stockDocumentAttachment.deleteMany({ where: { document_id: { in: itemDocIds } } });
    await prisma.stockConditionDocument.deleteMany({ where: { id: { in: itemDocIds }, reversal_of_id: { not: null } } });
    await prisma.stockConditionDocument.deleteMany({ where: { id: { in: itemDocIds } } });
    await deleteItems({ sku: { startsWith: P } });
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: "scr-" } } });
}

beforeAll(async () => {
    const all = getAllPermissions().map((p) => p.key);
    tokens.super = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: all, is_system: true, email: "superadmin@test.local" });
    tokens.none = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: [], is_system: false, email: "staff@test.local" });
    tokens.reader = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: [PERMISSIONS.inventory.stockConditionRead], is_system: false, email: "staff@test.local" });
    tokens.rejectWithoutRead = await encryptAccess({
        sub: TEST_STAFF_ID, role: "staff", is_system: false, email: "staff@test.local",
        perms: [PERMISSIONS.inventory.fgStockRead, PERMISSIONS.inventory.fgStockReject, PERMISSIONS.inventory.fgStockReverseReject],
    });
});

beforeEach(async () => {
    await cleanup();
    ids.fg = (await seedItem({ sku: `${P}FG`, slug: "scr-fg", name: "Condition FG", roles: ["FG"] })).id;
    ids.rm = (await seedItem({ sku: `${P}RM`, slug: "scr-rm", name: "Condition RM", roles: ["RM"] })).id;
    ids.wh = (await prisma.warehouse.create({ data: { slug: "scr-wh", name: "Condition WH", type: ["FINISH_GOODS"] } })).id;
    await prisma.itemStock.create({ data: { item_id: ids.fg, location_id: ids.wh, stock_condition: "GOOD", period_month: period, qty: 10 } });
});
afterEach(cleanup);

const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
type ListBody = { data: { items: Array<{ slug: string; entity_type: string }>; total: number; page: number; take: number } };

describe("GET /inventory/stock-condition", () => {
    test("401 without a token; 403 without inventory:stock-condition:read even with reject keys", async () => {
        expect((await app.request(BASE)).status).toBe(401);
        expect((await app.request(BASE, { headers: auth(tokens.none) })).status).toBe(403);
        expect((await app.request(BASE, { headers: auth(tokens.rejectWithoutRead) })).status).toBe(403);
    });

    test("200 lists documents with filters and the inventory-only projection", async () => {
        const { document } = await rejectService.create({
            fg_slug: "scr-fg", location_type: "WAREHOUSE", location_slug: "scr-wh", occurred_on: today, qty: 2,
            reason: "Retak", idempotency_key: crypto.randomUUID(),
        }, ACTOR);
        const res = await app.request(`${BASE}?entity_type=FG&location_type=WAREHOUSE&location_slug=scr-wh&item_slug=scr-fg`, { headers: auth(tokens.reader) });
        expect(res.status).toBe(200);
        const body = await res.json() as ListBody;
        expect(body.data.items.map((d) => d.slug)).toEqual([document.slug]);
        expect(body.data.total).toBe(1);
        expect(body.data.page).toBe(1);
        expect(ResponseStockConditionSchema.safeParse(body.data.items[0]).success).toBe(true);
        expect(JSON.stringify(body.data.items[0])).not.toContain("price");

        const rmOnly = await app.request(`${BASE}?entity_type=RM&item_slug=scr-fg`, { headers: auth(tokens.reader) });
        expect(((await rmOnly.json()) as ListBody).data.items).toEqual([]);
        expect((await app.request(`${BASE}?take=500`, { headers: auth(tokens.reader) })).status).toBe(422);
    });

    test("detail returns the document with movements and balances; unknown slug is 404", async () => {
        const { document } = await rejectService.create({
            fg_slug: "scr-fg", location_type: "WAREHOUSE", location_slug: "scr-wh", occurred_on: today, qty: 2,
            reason: "Retak", idempotency_key: crypto.randomUUID(),
        }, ACTOR);
        const res = await app.request(`${BASE}/${document.slug}`, { headers: auth(tokens.reader) });
        expect(res.status).toBe(200);
        const detail = ResponseStockConditionSchema.parse(((await res.json()) as { data: unknown }).data);
        expect(detail).toMatchObject({
            entity_type: "FG", from_condition: "GOOD", to_condition: "REJECT", qty: 2,
            item: { slug: "scr-fg", sku: `${P}FG`, name: "Condition FG" },
            location: { type: "WAREHOUSE", slug: "scr-wh", name: "Condition WH" },
            balances: { from: { before: 10, after: 8 }, to: { before: 0, after: 2 } },
        });
        expect(detail.movements.map((m) => [m.stock_condition, m.type, m.qty])).toEqual([["GOOD", "OUT", 2], ["REJECT", "IN", 2]]);
        const missing = await app.request(`${BASE}/scd-unknown`, { headers: auth(tokens.reader) });
        expect(missing.status).toBe(404);
        expect(await missing.json()).toMatchObject({ code: "STOCK_DOCUMENT_NOT_FOUND" });
    });
});

describe("GET /inventory/stock-condition — RM projection", () => {
    test("an RM document projects HOLD to GOOD with the sku as item sku", async () => {
        const wh = await prisma.warehouse.create({ data: { slug: "scr-rm-wh", name: "Condition RM WH", type: ["RAW_MATERIAL"] } });
        const postingGroupId = crypto.randomUUID();
        const doc = await prisma.stockConditionDocument.create({ data: {
            slug: `scd-${crypto.randomUUID()}`, document_number: `SCR-${Date.now()}`, operation: "RECLASSIFY",
            entity_type: "RM", entity_id: ids.rm, item_id: ids.rm, location_type: "WAREHOUSE", location_id: wh.id,
            from_condition: "HOLD", to_condition: "GOOD", qty: 2.5, occurred_on: new Date(`${today}T00:00:00.000Z`),
            reason: "Lulus QC", posting_group_id: postingGroupId, idempotency_scope: "TEST", idempotency_key: crypto.randomUUID(),
            request_hash: "a".repeat(64), created_by: ACTOR.email,
        } });
        await prisma.stockMovement.createMany({ data: [
            { entity_type: "RM", entity_id: ids.rm, item_id: ids.rm, location_id: wh.id, period_month: period, type: "OUT", stock_condition: "HOLD", qty: 2.5, qty_before: 4, qty_after: 1.5, reason: "QC", posting_group_id: postingGroupId, condition_document_id: doc.id, created_by: ACTOR.email },
            { entity_type: "RM", entity_id: ids.rm, item_id: ids.rm, location_id: wh.id, period_month: period, type: "IN", stock_condition: "GOOD", qty: 2.5, qty_before: 0, qty_after: 2.5, reason: "QC", posting_group_id: postingGroupId, condition_document_id: doc.id, created_by: ACTOR.email },
        ] });

        const res = await app.request(`${BASE}/${doc.slug}`, { headers: auth(tokens.reader) });
        expect(res.status).toBe(200);
        const detail = ResponseStockConditionSchema.parse(((await res.json()) as { data: unknown }).data);
        expect(detail).toMatchObject({
            entity_type: "RM", from_condition: "HOLD", to_condition: "GOOD", qty: 2.5,
            item: { slug: "scr-rm", sku: `${P}RM`, name: "Condition RM" },
            location: { type: "WAREHOUSE", slug: "scr-rm-wh", name: "Condition RM WH" },
            balances: { from: { before: 4, after: 1.5 }, to: { before: 0, after: 2.5 } },
        });
        const list = await app.request(`${BASE}?entity_type=RM&item_slug=scr-rm`, { headers: auth(tokens.reader) });
        expect(((await list.json()) as ListBody).data.items.map((d) => d.slug)).toEqual([doc.slug]);
    });
});
