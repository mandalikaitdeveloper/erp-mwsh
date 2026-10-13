import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../setup.js";
import { ResponsePurchaseOrderDeletionAuditSchema } from "@erp/shared/purchase/po/po-deletion-audit.schema";

const base = "/api/app/purchase/po/deleted-drafts";
const prefix = `audit-test-${randomUUID()}`;
const ids = { local: randomUUID(), fragrance: randomUUID(), legacy: randomUUID() };
let localToken: string;
let noneToken: string;
let systemToken: string;
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const envelope = z.object({ data: z.object({ items: ResponsePurchaseOrderDeletionAuditSchema.array(), total: z.number() }) });

beforeAll(async () => {
    const claims = { sub: TEST_STAFF_ID, email: "staff@test.local", role: "staff", position_id: 2, is_system: false };
    localToken = await encryptAccess({ ...claims, perms: ["purchase:po:local:read"] });
    noneToken = await encryptAccess({ ...claims, perms: [] });
    systemToken = await encryptAccess({ ...claims, sub: TEST_SUPERADMIN_ID, is_system: true, perms: [] });
    for (const [key, id] of Object.entries(ids)) {
        await prisma.purchaseOrderDeletionAudit.create({ data: {
            id, purchase_order_id: randomUUID(), po_slug: `${prefix}-${key}`, supplier_id: 999999,
            po_version: 1, actor_id: TEST_STAFF_ID, actor_email: "staff@test.local", reason: "Duplikat",
            snapshot: key === "legacy" ? { po: {}, items: [] } : { category: key === "local" ? "LOCAL" : "FRAGRANCE", supplier_name: "Supplier lama", po: { supplier_id: 999999 }, items: [{ id: randomUUID(), rm_id: randomUUID(), rm_name_snapshot: "Material", ordered_qty: "3" }] },
        } });
    }
});
afterAll(async () => { await prisma.purchaseOrderDeletionAudit.deleteMany({ where: { po_slug: { startsWith: prefix } } }); });

describe("deleted PO draft audit routes", () => {
    test("requires authentication and read permission for both endpoints", async () => {
        for (const path of [base, `${base}/${ids.local}`]) {
            expect((await app.request(path)).status).toBe(401);
            expect((await app.request(path, { headers: auth(noneToken) })).status).toBe(403);
        }
    });
    test("scopes list and count by snapshot category even without a supplier", async () => {
        const response = await app.request(`${base}?search=${prefix}`, { headers: auth(localToken) });
        expect(response.status).toBe(200);
        const result = envelope.parse(await response.json()).data;
        expect(result.total).toBe(1);
        expect(result.items.map(row => row.id)).toEqual([ids.local]);
        expect(result.items[0]?.snapshot).toBeUndefined();
    });
    test("blocks cross-category, legacy and unknown detail without revealing existence", async () => {
        for (const id of [ids.fragrance, ids.legacy, randomUUID()]) {
            expect((await app.request(`${base}/${id}`, { headers: auth(localToken) })).status).toBe(404);
        }
        expect((await app.request(`${base}?category=FRAGRANCE`, { headers: auth(localToken) })).status).toBe(403);
    });
    test("returns immutable snapshot detail and allows system to inspect legacy history", async () => {
        const response = await app.request(`${base}/${ids.local}`, { headers: auth(localToken) });
        expect(response.status).toBe(200);
        const result = z.object({ data: ResponsePurchaseOrderDeletionAuditSchema }).parse(await response.json());
        expect(result.data.snapshot).toEqual({ category: "LOCAL", supplier_name: "Supplier lama", po: {}, items: [{ rm_name_snapshot: "Material", ordered_qty: "3" }] });
        const legacy = await app.request(`${base}/${ids.legacy}`, { headers: auth(systemToken) });
        expect(legacy.status).toBe(200);
        expect(z.object({ data: ResponsePurchaseOrderDeletionAuditSchema }).parse(await legacy.json()).data.category).toBeNull();
    });
    test("validates pagination and ids", async () => {
        expect((await app.request(`${base}?take=501`, { headers: auth(localToken) })).status).toBe(400);
        expect((await app.request(`${base}/not-a-uuid`, { headers: auth(localToken) })).status).toBe(400);
    });
});
