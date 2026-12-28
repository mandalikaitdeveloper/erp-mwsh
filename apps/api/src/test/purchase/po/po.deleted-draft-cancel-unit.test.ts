import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { getAllPermissions } from "../../../lib/permissions.js";
import { deleteDraft } from "../../../modules/application/purchase/po/deleted-draft/deleted-draft.service.js";
import { TEST_SUPERADMIN_ID } from "../../setup.js";
import { cleanupUnitFixtures } from "../../forecast/sign-off/sign-off.fixtures.js";
import { poItemFixture } from "./po-item.fixture.js";
import type { RequestUser } from "../../../types/index.js";

// D9 T12 (BR1, H06, D12): the audit of a deleted draft copies the whole allocation row, so the stored snapshot holds the new
// column `cancelled_line_qty`. The public read `GET /deleted-drafts/:id` never sends it, at any depth; an audit row stored
// before the migration (no such key) reads the same.
// bun test --serial src/test/purchase/po/po.deleted-draft-cancel-unit.test.ts

const PREFIX = "PDCU-";
const ACTOR = "po-deleted-draft-cancel-unit@test.local";
const BASE = "/api/app/purchase/po/deleted-drafts";
const fixture = poItemFixture(PREFIX);
const system: RequestUser = { id: "system", role: "staff", perms: [], email: ACTOR, is_system: true };
const auditSlugPrefix = `${PREFIX}audit-${randomUUID().slice(0, 8)}`.toLowerCase();
let superToken = "";

/** Every key name of a JSON value, at any depth (objects and arrays). */
function keysOf(value: unknown): string[] {
    if (Array.isArray(value)) return value.flatMap(keysOf);
    if (value === null || typeof value !== "object") return [];
    return Object.entries(value).flatMap(([key, entry]) => [key, ...keysOf(entry)]);
}

/** A DRAFT item PO with one line and one allocation whose `cancelled_line_qty` is not 0, so the snapshot carries a value to hide. */
async function seedDraft(): Promise<{ id: string; slug: string }> {
    const tag = randomUUID().slice(0, 8);
    const supplier = await fixture.createSupplier(tag);
    const item = await fixture.createItem(`${PREFIX}${tag}`);
    await fixture.linkSupplier(item.id, supplier.id, 1000);
    const wo = await fixture.createWorkOrder(item.id, 1, 2026, 1000);
    const po = await prisma.purchaseOrder.create({
        data: {
            slug: `${PREFIX}po-${tag}`.toLowerCase(), supplier_id: supplier.id, source: "MANUAL", status: "DRAFT", currency: "IDR", exchange_rate: 1, version: 1,
            po_date: new Date(), total_amount: 0, total_amount_idr: 0, supplier_payable_amount: 0, supplier_payable_amount_idr: 0, created_by: ACTOR, updated_by: ACTOR,
        },
    });
    const line = await prisma.purchaseOrderItem.create({
        data: {
            slug: `${PREFIX}item-${tag}`.toLowerCase(), po_id: po.id, item_id: item.id, item_type: "RM", unit_id: item.unitId, item_unit_ratio_n: 100, item_unit_ratio_d: 1,
            rm_code_snapshot: item.sku, rm_name_snapshot: item.sku, ordered_qty: 3, manual_qty: 1, unit_price: 1000,
        },
    });
    await prisma.pOWorkOrderAllocation.create({
        data: { work_order_id: wo.id, po_item_id: line.id, allocated_qty: 200, cancelled_qty: 100, cancelled_line_qty: 1, created_by: ACTOR },
    });
    return { id: po.id, slug: po.slug };
}

async function cleanup(): Promise<void> {
    await prisma.purchaseOrderDeletionAudit.deleteMany({ where: { OR: [{ po_slug: { startsWith: PREFIX.toLowerCase() } }, { po_slug: { startsWith: auditSlugPrefix } }] } });
    await fixture.cleanup();
    await cleanupUnitFixtures();
    await prisma.loggingActivity.deleteMany({ where: { email: ACTOR } });
}

const getAudit = async (id: string): Promise<{ status: number; body: { data: { snapshot: unknown } } }> => {
    const response = await app.request(`${BASE}/${id}`, { headers: { Authorization: `Bearer ${superToken}` } });
    return { status: response.status, body: (await response.json()) as { data: { snapshot: unknown } } };
};

beforeAll(async () => {
    superToken = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: getAllPermissions().map((p) => p.key), is_system: true, email: ACTOR });
});
beforeEach(cleanup);
afterEach(cleanup);
afterAll(cleanup);

describe("H06: the public snapshot of a deleted draft never holds cancelled_line_qty", () => {
    test("the stored snapshot of a draft delete holds cancelled_line_qty, the raw GET of the audit holds it at no depth", async () => {
        const draft = await seedDraft();

        await deleteDraft(draft.slug, { expected_version: 1, reason: "Duplikat" }, system, ACTOR);

        const audit = await prisma.purchaseOrderDeletionAudit.findFirstOrThrow({ where: { po_slug: draft.slug } });
        // The stored copy keeps the value on the allocation itself: the audit is immutable history of the whole row (B2-R1-F2).
        const stored = audit.snapshot as unknown as { items: Array<{ allocations: Array<Record<string, unknown>> }> };
        expect(stored.items[0]!.allocations[0]).toMatchObject({ cancelled_line_qty: "1", cancelled_qty: "100" });
        const response = await getAudit(audit.id);
        expect(response.status).toBe(200);
        expect(keysOf(response.body.data.snapshot)).not.toContain("cancelled_line_qty");
        // The filter removes only that key of the allocation: the public allocation is still there, with the item-unit value of the same row.
        const sent = response.body.data.snapshot as { items: Array<{ allocations: Array<Record<string, unknown>> }> };
        expect(sent.items[0]!.allocations).toHaveLength(1);
        expect(sent.items[0]!.allocations[0]).toMatchObject({ cancelled_qty: "100" });
        expect(sent.items[0]!.allocations[0]).not.toHaveProperty("cancelled_line_qty");
    });

    test("an audit row stored without the key (before the migration) reads the same as one with it, minus the key", async () => {
        const allocation = (extra: Record<string, unknown>) => ({
            category: "LOCAL", supplier_name: "Supplier lama", po: { supplier_id: 1 },
            items: [{ id: randomUUID(), ordered_qty: "3", allocations: [{ id: randomUUID(), work_order_id: 7, allocated_qty: "200", cancelled_qty: "100", ...extra }] }],
        });
        const make = async (key: string, extra: Record<string, unknown>) => prisma.purchaseOrderDeletionAudit.create({
            data: {
                purchase_order_id: randomUUID(), po_slug: `${auditSlugPrefix}-${key}`, supplier_id: 999999, po_version: 1, actor_id: TEST_SUPERADMIN_ID, actor_email: ACTOR,
                reason: "Duplikat", snapshot: allocation(extra) as never,
            },
        });
        const withKey = await make("with", { cancelled_line_qty: "1" });
        const withoutKey = await make("without", {});

        const [read, readOld] = await Promise.all([getAudit(withKey.id), getAudit(withoutKey.id)]);

        expect(read.status).toBe(200);
        expect(readOld.status).toBe(200);
        expect(keysOf(read.body.data.snapshot)).not.toContain("cancelled_line_qty");
        expect(read.body.data.snapshot).toEqual(readOld.body.data.snapshot);
    });
});
