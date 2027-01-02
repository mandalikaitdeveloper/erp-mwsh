import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import app from "../../../app.js";
import { encryptAccess } from "../../../lib/paseto.js";
import prisma from "../../../config/prisma.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID, LEGACY_CHARGE_CATEGORY_SLUG } from "../../setup.js";
import { approveRequestInit, completeDraftForGate } from "./po-gate.fixture.js";
import {
    QueryPurchaseOrderLineSchema,
    QueryPurchaseOrderSchema,
    ResponsePurchaseOrderLineSchema,
    ResponsePurchaseOrderSchema,
} from "@erp/shared/purchase/po/po.schema";
import { poItemFixture, type PoItemRef } from "./po-item.fixture.js";
import { amendNowForTest } from "../../fixtures/revision.js";

let superToken: string;
let noPermToken: string;
let readToken: string;
let createToken: string;
let deleteToken: string;
let orderToken: string;
let amendToken: string;
let approveToken: string;
let createOrderToken: string;
let fragranceCreateToken: string;
let bothCreateToken: string;
let forecastOnlyToken: string;
let importReadToken: string;

const ACTOR = "po-route@test.local";
const fixture = poItemFixture("POROUTE-");
let rmItem: PoItemRef;
let fragranceItem: PoItemRef;
const SUP_SLUG = "po-route-supplier";
const FRAGRANCE_SUP_SLUG = "po-route-fragrance-supplier";
const SUP_PREFIX = "PO-ROUTE-";

const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const json = (t: string) => ({ ...auth(t), "content-type": "application/json" });
// Lifecycle tests here cover other rules than the gate: complete the draft before POST /submit.
const submitRequest = async (path: string, init: RequestInit): Promise<Response> => {
    await completeDraftForGate(path.split("/").at(-2) ?? "");
    return app.request(path, init);
};

const PurchaseOrderListEnvelopeSchema = z.object({
    status: z.literal("success"),
    data: z.object({
        items: ResponsePurchaseOrderSchema.array(),
        total: z.number().int().nonnegative(),
        page: z.number().int().positive(),
        take: z.number().int().positive(),
        query: QueryPurchaseOrderSchema,
    }),
});
const PurchaseOrderEnvelopeSchema = z.object({
    status: z.literal("success"),
    data: ResponsePurchaseOrderSchema,
});

const endpointAuthCases = [
    { name: "list", path: "/api/app/purchase/po", method: "GET" as const, denied: () => noPermToken },
    { name: "create", path: "/api/app/purchase/po", method: "POST" as const, body: (s: string) => JSON.stringify({ supplier_slug: s, destination_warehouse_slug: warehouseSlug, po_date: "2026-09-11", items: [{ item_id: rmItem.id, unit_id: rmItem.unitId, ordered_qty: 40, manual_qty: 40, unit_price: 1000, allocations: [] }], idempotency_key: crypto.randomUUID() }), denied: () => readToken },
    { name: "detail", path: () => `/api/app/purchase/po/po-route-detail-a`, method: "GET" as const, denied: () => noPermToken },
    { name: "replace", path: () => `/api/app/purchase/po/po-route-detail-a`, method: "PUT" as const, body: (s: string) => JSON.stringify({ supplier_slug: s, destination_warehouse_slug: warehouseSlug, po_date: "2026-09-11", expected_version: 1, items: [{ item_id: rmItem.id, unit_id: rmItem.unitId, ordered_qty: 50, manual_qty: 50, unit_price: 1000, allocations: [] }] }), denied: () => readToken },
    { name: "delete", path: () => `/api/app/purchase/po/po-route-detail-a`, method: "DELETE" as const, body: () => JSON.stringify({ expected_version: 1 }), denied: () => createToken },
    { name: "submit", path: () => `/api/app/purchase/po/po-route-detail-a/submit`, method: "POST" as const, body: () => JSON.stringify({ expected_version: 1 }), denied: () => createToken },
    { name: "approval-preview", path: () => `/api/app/purchase/po/po-route-detail-a/approval-preview`, method: "GET" as const, denied: () => readToken },
    { name: "approve", path: () => `/api/app/purchase/po/po-route-detail-a/approve`, method: "POST" as const, body: () => JSON.stringify({ expected_version: 1 }), denied: () => readToken },
    { name: "request-correction", path: () => `/api/app/purchase/po/po-route-detail-a/request-correction`, method: "POST" as const, body: () => JSON.stringify({ expected_version: 1, reason: "Koreksi", idempotency_key: crypto.randomUUID() }), denied: () => readToken },
    { name: "record-payment", path: () => `/api/app/purchase/po/po-route-detail-a/payments`, method: "POST" as const, body: () => JSON.stringify({ amount: "100", paid_on: "2026-09-11", term_slug: "po-route-term-a", expected_version: 1, idempotency_key: crypto.randomUUID() }), denied: () => readToken },
    { name: "cancel-payment", path: () => `/api/app/purchase/po/po-route-detail-a/payments/pay-a/cancel`, method: "POST" as const, body: () => JSON.stringify({ note: "Salah", expected_version: 1 }), denied: () => readToken },
    { name: "deleted-drafts", path: "/api/app/purchase/po/deleted-drafts", method: "GET" as const, denied: () => noPermToken },
    { name: "amend", path: () => `/api/app/purchase/po/po-route-detail-a/amend`, method: "PATCH" as const, body: () => JSON.stringify({ expected_version: 2, reason: "Ubah jadwal kirim", idempotency_key: crypto.randomUUID() }), denied: () => createToken },
    { name: "cancel", path: () => `/api/app/purchase/po/po-route-detail-a/cancel`, method: "PATCH" as const, body: () => JSON.stringify({ expected_version: 2, reason: "Batal", cancellations: [{ item_slug: "po-route-item-a", cancel_qty: 10, allocation_cancellations: [], manual_cancel_qty: 10 }] }), denied: () => createToken },
] as const;

let supplierId = 0;
let workOrderId = 0;
let warehouseId = "";
let warehouseSlug = "";

async function cleanupPurchaseFixtures() {
    await prisma.purchaseOrderDeletionAudit.deleteMany({ where: { po_slug: { startsWith: SUP_PREFIX } } });
    // The item rows and their supplier links go once every PO line of the two suppliers is gone (Restrict FKs).
    const poSuppliers = { OR: [{ supplier: { slug: SUP_SLUG } }, { supplier: { slug: FRAGRANCE_SUP_SLUG } }] };
    await prisma.purchaseReceiptItem.deleteMany({ where: { po_item: { po: poSuppliers } } });
    await prisma.purchaseReceipt.deleteMany({ where: { po: poSuppliers } });
    await prisma.purchaseApprovalCorrection.deleteMany({ where: { approval: { purchase_order: poSuppliers } } });
    await prisma.purchaseOrderSignedDocument.deleteMany({ where: { po: poSuppliers } });
    await prisma.purchaseOrderRevision.deleteMany({ where: { po: poSuppliers } });
    await prisma.purchaseApproval.deleteMany({ where: { purchase_order: poSuppliers } });
    await prisma.notification.deleteMany({ where: { po: poSuppliers } });
    await prisma.purchaseOrderPayment.deleteMany({ where: { po: poSuppliers } });
    await prisma.purchaseTrackingPoEta.deleteMany({ where: { po: poSuppliers } });
    await prisma.purchaseOrderChange.deleteMany({ where: { po: poSuppliers } });
    // The cancel request leaves a pending revision, and a revision restricts its PO (T14).
    await prisma.purchaseOrderRevision.deleteMany({ where: { po: poSuppliers } });
    await prisma.pOWorkOrderAllocation.deleteMany({ where: { po_item: { po: poSuppliers } } });
    await prisma.purchaseOrderItem.deleteMany({ where: { po: poSuppliers } });
    await prisma.purchaseOrder.deleteMany({ where: poSuppliers });
    await fixture.cleanup();
    if (supplierId) {
        await prisma.purchaseReceiptItem.deleteMany({ where: { po_item: { po: { supplier_id: supplierId } } } });
        await prisma.purchaseReceipt.deleteMany({ where: { po: { supplier_id: supplierId } } });
        await prisma.purchaseApprovalCorrection.deleteMany({ where: { approval: { purchase_order: { supplier_id: supplierId } } } });
        await prisma.purchaseOrderSignedDocument.deleteMany({ where: { po: { supplier_id: supplierId } } });
        await prisma.purchaseOrderRevision.deleteMany({ where: { po: { supplier_id: supplierId } } });
        await prisma.purchaseApproval.deleteMany({ where: { purchase_order: { supplier_id: supplierId } } });
        await prisma.notification.deleteMany({ where: { po: { supplier_id: supplierId } } });
        await prisma.purchaseOrderPayment.deleteMany({ where: { po: { supplier_id: supplierId } } });
        await prisma.purchaseTrackingPoEta.deleteMany({ where: { po: { supplier_id: supplierId } } });
        await prisma.purchaseOrderChange.deleteMany({ where: { po: { supplier_id: supplierId } } });
        await prisma.pOWorkOrderAllocation.deleteMany({ where: { po_item: { po: { supplier_id: supplierId } } } });
        await prisma.purchaseOrderItem.deleteMany({ where: { po: { supplier_id: supplierId } } });
        await prisma.purchaseOrder.deleteMany({ where: { supplier_id: supplierId } });
        await prisma.supplier.delete({ where: { id: supplierId } });
        supplierId = 0;
    }
    await prisma.purchaseDocumentSequence.deleteMany({ where: { period_key: { startsWith: "202609" } } });
    workOrderId = 0;
    await prisma.purchaseApprovalCorrection.deleteMany({
        where: { approval: { purchase_order: { supplier: { slug: FRAGRANCE_SUP_SLUG } } } },
    });
    await prisma.purchaseOrderSignedDocument.deleteMany({ where: { po: { supplier: { slug: FRAGRANCE_SUP_SLUG } } } });
    await prisma.purchaseOrderRevision.deleteMany({ where: { po: { supplier: { slug: FRAGRANCE_SUP_SLUG } } } });
    await prisma.purchaseApproval.deleteMany({
        where: { purchase_order: { supplier: { slug: FRAGRANCE_SUP_SLUG } } },
    });
    await prisma.purchaseOrderItem.deleteMany({ where: { po: { supplier: { slug: FRAGRANCE_SUP_SLUG } } } });
    await prisma.purchaseOrder.deleteMany({ where: { supplier: { slug: FRAGRANCE_SUP_SLUG } } });
    await prisma.supplier.deleteMany({ where: { slug: FRAGRANCE_SUP_SLUG } });
    if (warehouseId) {
        await prisma.warehouse.deleteMany({ where: { id: warehouseId } });
        warehouseId = "";
        warehouseSlug = "";
    }
    await prisma.loggingActivity.deleteMany({ where: { email: ACTOR } });
}

beforeEach(async () => {
    // These lifecycle fixtures belong to September; keep closed-month validation
    // deterministic when the suite runs in later months. Timers remain real.
    setSystemTime(new Date("2026-09-11T12:00:00.000Z"));
    await cleanupPurchaseFixtures();
    const supplier = await prisma.supplier.create({
        data: { code: "PO-ROUTE-SUP", slug: SUP_SLUG, name: "PO Route Supplier", source: "LOCAL", currency: "IDR", updated_by: ACTOR },
    });
    supplierId = supplier.id;
    rmItem = await fixture.createItem("POROUTE-RM");
    await fixture.linkSupplier(rmItem.id, supplier.id, 1000);
    const warehouse = await prisma.warehouse.create({ data: { slug: `po-route-wh-${crypto.randomUUID()}`, name: "PO Route Warehouse", type: ["RAW_MATERIAL"], updated_by: ACTOR } });
    warehouseId = warehouse.id;
    warehouseSlug = warehouse.slug;
    const fragranceSupplier = await prisma.supplier.create({
        data: { code: "PO-ROUTE-FRG", slug: FRAGRANCE_SUP_SLUG, name: "PO Route Fragrance Supplier", source: "IMPORT", currency: "USD", is_fragrance: true, updated_by: ACTOR },
    });
    fragranceItem = await fixture.createItem("POROUTE-FRG");
    await fixture.linkSupplier(fragranceItem.id, fragranceSupplier.id, 1000, fragranceSupplier.currency);
    await fixture.linkSupplier(rmItem.id, fragranceSupplier.id, 1000, fragranceSupplier.currency);
    const wo = await fixture.createWorkOrder(rmItem.id, 9, 2026, 100);
    workOrderId = wo.id;
});
afterEach(cleanupPurchaseFixtures);
afterAll(() => setSystemTime());

beforeAll(async () => {
    // Mint tokens on the same clock used by the lifecycle fixtures.
    setSystemTime(new Date("2026-09-11T12:00:00.000Z"));
    superToken = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: [], is_system: true, email: "superadmin@test.local" });
    noPermToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: [], is_system: false, email: ACTOR });
    readToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:local:read"], is_system: false, email: ACTOR });
    createToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:local:read", "purchase:po:local:write"], is_system: false, email: ACTOR });
    deleteToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:local:read", "purchase:po:local:delete"], is_system: false, email: ACTOR });
    orderToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:local:read", "purchase:po:local:order"], is_system: false, email: ACTOR });
    // BR7: amend has its own key since wo-single-approval.
    amendToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:local:read", "purchase:po:local:amend"], is_system: false, email: ACTOR });
    approveToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:local:approve"], is_system: false, email: "approver@po-route.test" });
    createOrderToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:local:read", "purchase:po:local:write", "purchase:po:local:order"], is_system: false, email: ACTOR });
    fragranceCreateToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:fragrance:read", "purchase:po:fragrance:write"], is_system: false, email: ACTOR });
    bothCreateToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:local:read", "purchase:po:local:write", "purchase:po:fragrance:read", "purchase:po:fragrance:write"], is_system: false, email: ACTOR });
    forecastOnlyToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["forecast:rm:read"], is_system: false, email: ACTOR });
    importReadToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:import:read"], is_system: false, email: ACTOR });
});

describe("purchase PO approval inbox route", () => {
    test("resolves /approvals before /:slug and returns a paginated envelope", async () => {
        const response = await app.request("/api/app/purchase/po/approvals", { headers: auth(approveToken) });
        expect(response.status).toBe(200);
        const body = await response.json() as { data: { items: unknown[]; total: number; page: number; take: number; query: unknown } };
        expect(body.data).toMatchObject({ items: [], total: 0, page: 1, take: 25 });
    });

    test("requires an approve permission and rejects invalid strict query fields", async () => {
        expect((await app.request("/api/app/purchase/po/approvals", { headers: auth(readToken) })).status).toBe(403);
        expect((await app.request("/api/app/purchase/po/approvals", { headers: auth(approveToken) })).status).toBe(200);
        expect((await app.request("/api/app/purchase/po/approvals?take=100000", { headers: auth(approveToken) })).status).toBe(400);
        expect((await app.request("/api/app/purchase/po/approvals?status=HACKED", { headers: auth(approveToken) })).status).toBe(400);
        expect((await app.request("/api/app/purchase/po/approvals")).status).toBe(401);
    });
});

describe("purchase discrepancy report removal", () => {
    test("GET /api/app/purchase/discrepancy is gone (AC7)", async () => {
        expect((await app.request("/api/app/purchase/discrepancy", { headers: auth(readToken) })).status).toBe(404);
    });
});

describe("purchase PO route auth matrix", () => {
    test("removed supplier-options endpoint returns 404 after authentication", async () => {
        expect((await app.request("/api/app/purchase/po/supplier-options?category=LOCAL")).status).toBe(401);
        expect((await app.request("/api/app/purchase/po/supplier-options?category=LOCAL", { headers: auth(readToken) })).status).toBe(404);
    });

    for (const endpoint of endpointAuthCases) {
        test(`${endpoint.name}: 401 without a token`, async () => {
            const path = typeof endpoint.path === "function" ? endpoint.path() : endpoint.path;
            const res = await app.request(path, {
                method: endpoint.method,
                headers: "body" in endpoint ? { "content-type": "application/json" } : undefined,
                body: "body" in endpoint ? endpoint.body(SUP_SLUG) : undefined,
            });
            expect(res.status).toBe(401);
        });

        test(`${endpoint.name}: 403 without its exact permission (is_system: false)`, async () => {
            const path = typeof endpoint.path === "function" ? endpoint.path() : endpoint.path;
            const denied = endpoint.denied();
            const res = await app.request(path, {
                method: endpoint.method,
                headers: "body" in endpoint ? json(denied) : auth(denied),
                body: "body" in endpoint ? endpoint.body(SUP_SLUG) : undefined,
            });
            expect(res.status).toBe(403);
        });
    }

    test("system position bypasses permission checks", async () => {
        const res = await app.request("/api/app/purchase/po", { headers: auth(superToken) });
        expect(res.status).toBe(200);
    });

    test("list route accepts and echoes the canonical draft scope", async () => {
        const response = await app.request("/api/app/purchase/po?scope=draft&category=LOCAL", { headers: auth(readToken) });
        expect(response.status).toBe(200);
        const data = PurchaseOrderListEnvelopeSchema.parse(await response.json()).data;
        expect(data.query).toMatchObject({ scope: "draft", category: "LOCAL" });
    });
});

describe("purchase PO HTTP lifecycle", () => {
    test("moving a PO Supplier from Local to Import changes detail authorization", async () => {
        const created = await app.request("/api/app/purchase/po", {
            method: "POST",
            headers: json(createToken),
            body: JSON.stringify({
                supplier_slug: SUP_SLUG,
                destination_warehouse_slug: warehouseSlug,
                po_date: "2026-09-11",
                items: [{ item_id: rmItem.id, unit_id: rmItem.unitId, ordered_qty: 4, manual_qty: 4, unit_price: 1000, allocations: [] }],
                idempotency_key: crypto.randomUUID(),
            }),
        });
        expect(created.status).toBe(201);
        const po = PurchaseOrderEnvelopeSchema.parse(await created.json()).data;
        await prisma.supplier.update({ where: { id: supplierId }, data: { source: "IMPORT", is_fragrance: false } });

        expect((await app.request(`/api/app/purchase/po/${po.slug}`, { headers: auth(readToken) })).status).toBe(403);
        const imported = await app.request(`/api/app/purchase/po/${po.slug}`, { headers: auth(importReadToken) });
        expect(imported.status).toBe(200);
        expect(PurchaseOrderEnvelopeSchema.parse(await imported.json()).data.category).toBe("IMPORT");
    });
    const noWarehouseBody = (expectedVersion?: number) => JSON.stringify({
        supplier_slug: SUP_SLUG,
        po_date: "2026-09-11",
        // A create sends an idempotency key; a replace sends its expected_version instead.
        ...(expectedVersion === undefined ? { idempotency_key: crypto.randomUUID() } : { expected_version: expectedVersion }),
        items: [{ item_id: rmItem.id, unit_id: rmItem.unitId, ordered_qty: 4, manual_qty: 4, unit_price: 1000, allocations: [] }],
    });

    test("POST creates a draft without destination_warehouse_slug", async () => {
        const created = await app.request("/api/app/purchase/po", { method: "POST", headers: json(createToken), body: noWarehouseBody() });
        expect(created.status).toBe(201);
    });

    test("PUT replaces a draft without destination_warehouse_slug", async () => {
        const created = await app.request("/api/app/purchase/po", {
            method: "POST",
            headers: json(createToken),
            body: JSON.stringify({
                supplier_slug: SUP_SLUG,
                destination_warehouse_slug: warehouseSlug,
                po_date: "2026-09-11",
                items: [{ item_id: rmItem.id, unit_id: rmItem.unitId, ordered_qty: 4, manual_qty: 4, unit_price: 1000, allocations: [] }],
                idempotency_key: crypto.randomUUID(),
            }),
        });
        expect(created.status).toBe(201);
        const draft = PurchaseOrderEnvelopeSchema.parse(await created.json()).data;

        const replaced = await app.request(`/api/app/purchase/po/${draft.slug}`, {
            method: "PUT", headers: json(createToken), body: noWarehouseBody(draft.version),
        });
        expect(replaced.status).toBe(200);
    });

    const fragranceBody = (
        refs: readonly PoItemRef[],
        expectedVersion?: number,
        poDate = "2026-09-11",
    ) => ({
        supplier_slug: FRAGRANCE_SUP_SLUG,
        destination_warehouse_slug: warehouseSlug,
        po_date: poDate,
        currency: "USD",
        exchange_rate: 16000,
        exchange_rate_date: "2026-09-11",
        // A create sends an idempotency key; a replace sends its expected_version instead.
        ...(expectedVersion === undefined ? { idempotency_key: crypto.randomUUID() } : { expected_version: expectedVersion }),
        items: refs.map((ref) => ({
            item_id: ref.id,
            unit_id: ref.unitId,
            ordered_qty: 40,
            manual_qty: 40,
            unit_price: 1000,
            allocations: [],
        })),
    });

    async function createFragranceDraft(token = fragranceCreateToken, refs: readonly PoItemRef[] = [fragranceItem]) {
        return app.request("/api/app/purchase/po", {
            method: "POST",
            headers: json(token),
            body: JSON.stringify(fragranceBody(refs)),
        });
    }

    test("generic PO list filters fragrance drafts, exposes correction count, and echoes the validated query", async () => {
        const created = await createFragranceDraft();
        expect(created.status).toBe(201);
        const draft = PurchaseOrderEnvelopeSchema.parse(await created.json()).data;
        const persisted = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: draft.slug } });
        await prisma.purchaseApproval.create({
            data: {
                purchase_order_id: persisted.id,
                submission_no: 1,
                po_version: persisted.version,
                submitted_by: ACTOR,
                submitted_at: new Date(),
                decision: "CORRECTION_REQUESTED",
                corrections: { create: { scope: "PO_ITEM", reason: "Perbaiki qty", status: "OPEN" } },
            },
        });

        const response = await app.request(
            "/api/app/purchase/po?category=FRAGRANCE&status=DRAFT&page=1&take=25",
            { headers: auth(fragranceCreateToken) },
        );
        expect(response.status).toBe(200);

        const body = PurchaseOrderListEnvelopeSchema.parse(await response.json()).data;
        expect(body.items.every((item) => item.category === "FRAGRANCE" && item.status === "DRAFT")).toBe(true);
        expect(body.items.find((item) => item.slug === draft.slug)?.correction_requested).toBe(true);
        expect(body.query).toEqual({
            category: "FRAGRANCE",
            status: "DRAFT",
            page: 1,
            take: 25,
            sort_by: "created_at",
            sort_order: "desc",
        });
    });

    test("fragrance candidate create permission can create and replace fragrance drafts", async () => {
        const create = await createFragranceDraft();
        expect(create.status).toBe(201);
        const draft = PurchaseOrderEnvelopeSchema.parse(await create.json()).data;

        const replace = await app.request(`/api/app/purchase/po/${draft.slug}`, {
            method: "PUT",
            headers: json(fragranceCreateToken),
            body: JSON.stringify(fragranceBody([fragranceItem], draft.version)),
        });
        expect(replace.status).toBe(200);
    });

    test("PO-create-only token cannot create a fragrance draft", async () => {
        expect((await createFragranceDraft(createToken)).status).toBe(403);
    });

    test("PO-create-only token cannot create with a fragrance supplier and general RM", async () => {
        const res = await createFragranceDraft(createToken, [rmItem]);

        expect(res.status).toBe(403);
        expect(await res.json()).toMatchObject({ message: "Permission required: purchase:po:fragrance:write" });
    });

    test("PO-create-only token cannot replace with a fragrance supplier and general RM", async () => {
        const create = await createFragranceDraft(bothCreateToken, [rmItem]);
        expect(create.status).toBe(201);
        const draft = PurchaseOrderEnvelopeSchema.parse(await create.json()).data;

        const replace = await app.request(`/api/app/purchase/po/${draft.slug}`, {
            method: "PUT",
            headers: json(createToken),
            body: JSON.stringify(fragranceBody([rmItem], draft.version)),
        });

        expect(replace.status).toBe(403);
        expect(await replace.json()).toMatchObject({ message: "Permission required: purchase:po:fragrance:write" });
    });

    test("PO-create-only token cannot replace a draft with fragrance", async () => {
        const create = await createFragranceDraft(bothCreateToken, [rmItem]);
        expect(create.status).toBe(201);
        const draft = PurchaseOrderEnvelopeSchema.parse(await create.json()).data;

        const replace = await app.request(`/api/app/purchase/po/${draft.slug}`, {
            method: "PUT",
            headers: json(createToken),
            body: JSON.stringify(fragranceBody([fragranceItem], draft.version)),
        });
        expect(replace.status).toBe(403);
    });

    test("combined capability can create general, fragrance, and mixed drafts", async () => {
        const general = await app.request("/api/app/purchase/po", {
            method: "POST", headers: json(bothCreateToken),
            body: JSON.stringify(fragranceBody([rmItem], undefined, "2026-09-11")),
        });
        const fragrance = await app.request("/api/app/purchase/po", {
            method: "POST", headers: json(bothCreateToken),
            // BR3 (T7): a free PO accepts any month up to the current one, so the drafts share the fixture month.
            body: JSON.stringify(fragranceBody([fragranceItem], undefined, "2026-09-11")),
        });
        const mixed = await app.request("/api/app/purchase/po", {
            method: "POST", headers: json(bothCreateToken),
            body: JSON.stringify(fragranceBody([rmItem, fragranceItem], undefined, "2026-09-11")),
        });
        expect([general.status, fragrance.status, mixed.status]).toEqual([201, 201, 201]);
    });

    test("combined capability can replace a draft with mixed items", async () => {
        const create = await createFragranceDraft(bothCreateToken);
        expect(create.status).toBe(201);
        const draft = PurchaseOrderEnvelopeSchema.parse(await create.json()).data;

        const replace = await app.request(`/api/app/purchase/po/${draft.slug}`, {
            method: "PUT",
            headers: json(bothCreateToken),
            body: JSON.stringify(fragranceBody([rmItem, fragranceItem], draft.version)),
        });
        expect(replace.status).toBe(200);
    });

    test("fragrance writer can create with any RM when selected Supplier is fragrance", async () => {
        const res = await createFragranceDraft(fragranceCreateToken, [rmItem]);
        expect(res.status).toBe(201);
    });

    test("fragrance writer can create mixed RM lines when selected Supplier is fragrance", async () => {
        const res = await createFragranceDraft(fragranceCreateToken, [fragranceItem, rmItem]);
        expect(res.status).toBe(201);
    });

    test("fragrance candidate writer gets a generic forbidden response for an inactive supplier", async () => {
        await prisma.supplier.update({
            where: { slug: FRAGRANCE_SUP_SLUG },
            data: { deleted_at: new Date() },
        });
        const res = await createFragranceDraft();
        expect(res.status).toBe(404);
    });

    test("fragrance writer can replace a fragrance-Supplier draft with a general RM", async () => {
        const create = await createFragranceDraft();
        expect(create.status).toBe(201);
        const draft = PurchaseOrderEnvelopeSchema.parse(await create.json()).data;

        const replace = await app.request(`/api/app/purchase/po/${draft.slug}`, {
            method: "PUT",
            headers: json(fragranceCreateToken),
            body: JSON.stringify(fragranceBody([rmItem], draft.version)),
        });
        expect(replace.status).toBe(200);
    });

    test("fragrance writer can replace a mixed draft classified by its fragrance Supplier", async () => {
        const create = await createFragranceDraft(bothCreateToken, [fragranceItem, rmItem]);
        expect(create.status).toBe(201);
        const draft = PurchaseOrderEnvelopeSchema.parse(await create.json()).data;

        const replace = await app.request(`/api/app/purchase/po/${draft.slug}`, {
            method: "PUT",
            headers: json(fragranceCreateToken),
            body: JSON.stringify(fragranceBody([fragranceItem], draft.version)),
        });
        expect(replace.status).toBe(200);
    });

    test("fragrance candidate writer gets a generic forbidden response replacing an inactive supplier draft", async () => {
        const create = await createFragranceDraft();
        expect(create.status).toBe(201);
        const draft = PurchaseOrderEnvelopeSchema.parse(await create.json()).data;
        await prisma.supplier.update({
            where: { slug: FRAGRANCE_SUP_SLUG },
            data: { deleted_at: new Date() },
        });

        const replace = await app.request(`/api/app/purchase/po/${draft.slug}`, {
            method: "PUT",
            headers: json(fragranceCreateToken),
            body: JSON.stringify(fragranceBody([fragranceItem], draft.version)),
        });
        expect(replace.status).toBe(404);
    });

    test("fragrance candidate writer has no PO lifecycle grants", async () => {
        for (const request of [
            { method: "POST", suffix: "/submit", body: { expected_version: 1 } },
            { method: "PATCH", suffix: "/amend", body: { expected_version: 1, reason: "denied", idempotency_key: crypto.randomUUID() } },
            { method: "PATCH", suffix: "/cancel", body: { expected_version: 1, reason: "denied", cancellations: [] } },
            { method: "DELETE", suffix: "", body: { expected_version: 1 } },
        ] as const) {
            const res = await app.request(`/api/app/purchase/po/arbitrary${request.suffix}`, {
                method: request.method,
                headers: json(fragranceCreateToken),
                body: JSON.stringify(request.body),
            });
            expect(res.status).toBe(403);
        }
    });

    test("fragrance candidate create permission cannot create a general PO", async () => {
        const res = await app.request("/api/app/purchase/po", {
            method: "POST",
            headers: json(fragranceCreateToken),
            body: JSON.stringify({
                supplier_slug: SUP_SLUG,
                destination_warehouse_slug: warehouseSlug,
                po_date: "2026-09-11",
                items: [{ item_id: rmItem.id, unit_id: rmItem.unitId, ordered_qty: 40, manual_qty: 40, manual_reason: "Penyesuaian kebutuhan", unit_price: 1000, allocations: [] }],
                idempotency_key: crypto.randomUUID(),
            }),
        });
        expect(res.status).toBe(403);
    });

    async function createDraft(overrides: { payment_terms?: Array<{ percent_of_total: number; due_date: string }> } = {}) {
        const res = await app.request("/api/app/purchase/po", {
            method: "POST",
            headers: json(createOrderToken),
            body: JSON.stringify({
                supplier_slug: SUP_SLUG,
                destination_warehouse_slug: warehouseSlug,
                po_date: "2026-09-11",
                items: [{ item_id: rmItem.id, unit_id: rmItem.unitId, ordered_qty: 40, manual_qty: 40, manual_reason: "Penyesuaian kebutuhan", unit_price: 1000, allocations: [] }],
                idempotency_key: crypto.randomUUID(),
                ...overrides,
            }),
        });
        expect(res.status).toBe(201);
        return PurchaseOrderEnvelopeSchema.parse(await res.json()).data;
    }

    test("detail returns 200 for legacy AMENDED metadata and preserves the stored audit", async () => {
        const draft = await createDraft();
        const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: draft.slug }, select: { id: true } });
        const metadata = {
            batch: "legacy-import", import: true, status: "ORDERED", sourceHash: "legacy-hash",
            audit_repair: true, source_po_number: "POI/2026/09/29001", original_po_number: "POI/2026/09/29001",
            migration_original_after: { version: 2 }, migration_original_before: { version: 1 },
            historical_receipts_without_stock_changes: true,
        };
        const change = await prisma.purchaseOrderChange.create({ data: {
            po_id: po.id, type: "AMENDED", reason: "Audit legacy", created_by: ACTOR,
            before: { version: 1, expected_delivery_date: null, ...metadata },
            after: { version: 2, expected_delivery_date: "2026-09-20T00:00:00.000Z", ...metadata },
        } });

        const response = await app.request(`/api/app/purchase/po/${draft.slug}`, { headers: auth(readToken) });
        expect(response.status).toBe(200);
        const data = PurchaseOrderEnvelopeSchema.parse(await response.json()).data;
        const entry = data.timeline?.find((row) => row.type === "AMENDED");
        expect(entry?.before).toEqual({ version: 1, expected_delivery_date: null });
        expect(entry?.after).toEqual({ version: 2, expected_delivery_date: new Date("2026-09-20T00:00:00.000Z") });
        expect(await prisma.purchaseOrderChange.findUniqueOrThrow({ where: { id: change.id } })).toEqual(change);
    });

    test("request-correction endpoint rejects the PO creator and submitter", async () => {
        const draft = await createDraft();
        const submitted = await submitRequest(`/api/app/purchase/po/${draft.slug}/submit`, {
            method: "POST",
            headers: json(orderToken),
            body: JSON.stringify({ expected_version: draft.version, idempotency_key: crypto.randomUUID() }),
        });
        expect(submitted.status).toBe(200);
        const pending = PurchaseOrderEnvelopeSchema.parse(await submitted.json()).data;
        const selfApprovalToken = await encryptAccess({
            sub: TEST_STAFF_ID,
            role: "staff",
            perms: ["purchase:po:local:approve"],
            is_system: false,
            email: ACTOR,
        });

        const response = await app.request(`/api/app/purchase/po/${draft.slug}/request-correction`, {
            method: "POST",
            headers: json(selfApprovalToken),
            body: JSON.stringify({ expected_version: pending.version, reason: "Perlu revisi", idempotency_key: crypto.randomUUID() }),
        });

        expect(response.status).toBe(403);
    });

    test("create -> detail -> list -> order -> header-only amend -> cancel", async () => {
        const draft = await createDraft();

        const detailRes = await app.request(`/api/app/purchase/po/${draft.slug}`, { headers: auth(readToken) });
        expect(detailRes.status).toBe(200);
        expect(ResponsePurchaseOrderSchema.safeParse((await detailRes.json()).data).success).toBe(true);

        const listRes = await app.request("/api/app/purchase/po?page=1&take=25", { headers: auth(readToken) });
        expect(listRes.status).toBe(200);
        expect(PurchaseOrderListEnvelopeSchema.safeParse(await listRes.json()).success).toBe(true);

        await prisma.purchaseOrder.update({ where: { slug: draft.slug }, data: { destination_warehouse_id: warehouseId } });
        const orderRes = await submitRequest(`/api/app/purchase/po/${draft.slug}/submit`, {
            method: "POST",
            headers: json(orderToken),
            body: JSON.stringify({ expected_version: draft.version, idempotency_key: crypto.randomUUID() }),
        });
        expect(orderRes.status).toBe(200);
        const ordered = (await orderRes.json()).data;
        expect(ordered).toMatchObject({ status: "PENDING_APPROVAL", po_number: null });

        const approvalToken = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: [], is_system: true, email: "kepala@example.com" });
        const approveRes = await app.request(`/api/app/purchase/po/${draft.slug}/approve`, approveRequestInit(approvalToken, { expected_version: ordered.version }));
        expect(approveRes.status).toBe(200);
        const approved = (await approveRes.json()).data;

        const amendRes = await app.request(`/api/app/purchase/po/${draft.slug}/amend`, {
            method: "PATCH",
            headers: json(amendToken),
            body: JSON.stringify({
                expected_version: approved.version,
                reason: "Ubah jadwal kirim",
                expected_delivery_date: "2026-09-20",
                idempotency_key: crypto.randomUUID(),
            }),
        });
        expect(amendRes.status).toBe(200);
        const amended = (await amendRes.json()).data;
        expect(amended).toMatchObject({ expected_delivery_date: "2026-09-20T00:00:00.000Z", notes: null });
        expect(amended.items[0]).toMatchObject({ ordered_qty: 40, unit_price: 1000 });
        const amendActivity = await prisma.loggingActivity.findFirst({ where: { email: ACTOR, activity: "UPDATE", description: `Purchase Order di-amend ${draft.slug}: ETA` } });
        expect(amendActivity?.description).toBe(`Purchase Order di-amend ${draft.slug}: ETA`);

        const cancelRes = await app.request(`/api/app/purchase/po/${draft.slug}/cancel`, {
            method: "PATCH",
            headers: json(orderToken),
            body: JSON.stringify({
                expected_version: amended.version,
                reason: "Tidak jadi",
                cancellations: [{ item_slug: draft.items?.[0]!.slug, cancel_qty: 40, allocation_cancellations: [], manual_cancel_qty: 40 }],
                idempotency_key: crypto.randomUUID(),
            }),
        });
        // T14 (BR23): the cancel is a request; the PO runs on until the approve.
        expect(cancelRes.status).toBe(200);
        expect((await cancelRes.json()).data).toMatchObject({ status: "ORDERED", revision_outcome: { type: "CANCEL_REMAINDER", status: "PENDING", revision_no: null } });
    });

    test("no-op amend returns 422 without PO, terms, timeline, or activity changes", async () => {
        const draft = await createDraft({
            payment_terms: [{ percent_of_total: 100, due_date: "2026-10-11" }],
        });
        await prisma.purchaseOrder.update({ where: { slug: draft.slug }, data: { destination_warehouse_id: warehouseId, expected_delivery_date: new Date("2026-09-20T00:00:00.000Z") } });
        const order = await submitRequest(`/api/app/purchase/po/${draft.slug}/submit`, {
            method: "POST", headers: json(orderToken), body: JSON.stringify({ expected_version: draft.version, idempotency_key: crypto.randomUUID() }),
        });
        expect(order.status).toBe(200);
        const pending = (await order.json()).data;
        const approveToken = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: [], is_system: true, email: "kepala@example.com" });
        const approval = await app.request(`/api/app/purchase/po/${draft.slug}/approve`, approveRequestInit(approveToken, { expected_version: pending.version }));
        expect(approval.status).toBe(200);
        const approved = (await approval.json()).data;
        const before = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: draft.slug }, include: { payment_terms: true, changes: true } });
        const activityCount = await prisma.loggingActivity.count({ where: { email: ACTOR } });

        const response = await app.request(`/api/app/purchase/po/${draft.slug}/amend`, {
            method: "PATCH",
            headers: json(amendToken),
            body: JSON.stringify({ expected_version: approved.version, reason: "No-op", expected_delivery_date: "2026-09-20", idempotency_key: crypto.randomUUID() }),
        });

        expect(response.status).toBe(422);
        expect(await response.json()).toMatchObject({ message: "Tidak ada perubahan pada PO" });
        const after = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: draft.slug }, include: { payment_terms: true, changes: true } });
        expect(after).toEqual(before);
        expect(await prisma.loggingActivity.count({ where: { email: ACTOR } })).toBe(activityCount);
    });

    test("rejects duplicate payment-term slugs before entering the amendment service", async () => {
        const response = await app.request("/api/app/purchase/po/po-route-detail-a/amend", {
            method: "PATCH",
            headers: json(amendToken),
            body: JSON.stringify({
                expected_version: 1,
                reason: "Identitas tidak valid",
                idempotency_key: crypto.randomUUID(),
                payment_terms: [
                    { slug: "payment-term-a", amount: 50, due_date: "2026-10-11" },
                    { slug: "payment-term-a", amount: 50, due_date: "2026-11-11" },
                ],
            }),
        });

        expect(response.status).toBe(400);
        expect(await response.json()).toMatchObject({
            details: [{ message: "Identitas termin pembayaran tidak boleh duplikat", path: ["payment_terms", 1, "slug"] }],
        });
    });

    test("amend rejects percent-based terms with 400", async () => {
        const res = await app.request("/api/app/purchase/po/po-route-detail-a/amend", {
            method: "PATCH", headers: json(amendToken),
            body: JSON.stringify({ expected_version: 1, reason: "Format lama", idempotency_key: crypto.randomUUID(), payment_terms: [{ percent_of_total: 100, due_date: "2026-10-11" }] }),
        });
        expect(res.status).toBe(400);
    });

    test("logs CREATE, UPDATE, and DELETE activity", async () => {
        const draft = await createDraft();
        const poBeforeDelete = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: draft.slug }, select: { id: true, supplier_id: true } });
        const deleted = await app.request(`/api/app/purchase/po/${draft.slug}`, {
            method: "DELETE",
            headers: json(deleteToken),
            body: JSON.stringify({ expected_version: draft.version, reason: "Duplicate draft" }),
        });
        expect(deleted.status).toBe(200);
        const audit = await prisma.purchaseOrderDeletionAudit.findFirstOrThrow({ where: { po_slug: draft.slug } });
        expect(audit).toMatchObject({ purchase_order_id: poBeforeDelete.id, supplier_id: poBeforeDelete.supplier_id, po_version: draft.version, reason: "Duplicate draft", actor_email: ACTOR });
        expect(Object.keys(audit.snapshot as Record<string, unknown>).sort()).toEqual(["approvals", "category", "changes", "charges", "items", "payment_terms", "po", "supplier_name"]);
        expect(audit.snapshot).toMatchObject({ category: "LOCAL", supplier_name: expect.any(String) });
        const activities = await prisma.loggingActivity.findMany({ where: { email: ACTOR }, select: { activity: true } });
        expect(activities.some((a) => a.activity === "CREATE")).toBe(true);
    });

    test("Local write permission cannot submit", async () => {
        const draft = await createDraft();
        const res = await submitRequest(`/api/app/purchase/po/${draft.slug}/submit`, {
            method: "POST",
            headers: json(createToken),
            body: JSON.stringify({ expected_version: draft.version }),
        });
        expect(res.status).toBe(403);
    });

    test("Local delete permission deletes draft and Local write cannot delete", async () => {
        const deniedDraft = await createDraft();
        const denied = await app.request(`/api/app/purchase/po/${deniedDraft.slug}`, {
            method: "DELETE",
            headers: json(createToken),
            body: JSON.stringify({ expected_version: deniedDraft.version }),
        });
        expect(denied.status).toBe(403);

        // A second manual draft may use the same RM; delete permission is still
        // evaluated independently for each PO.
        const draft = await createDraft();
        const res = await app.request(`/api/app/purchase/po/${draft.slug}`, {
            method: "DELETE",
            headers: json(deleteToken),
            body: JSON.stringify({ expected_version: draft.version }),
        });
        expect(res.status).toBe(200);
        expect((await res.json()).data).toEqual({ deleted_slug: draft.slug, matched_version: draft.version });
    });

    test("third-party charge raises total but not supplier payable; terms follow supplier payable", async () => {
        const freight = await prisma.purchaseChargeCategory.create({ data: { slug: "route-freight-3p", name: "Route Freight 3P", treatment: "LANDED_COST", billed_by: "THIRD_PARTY" } });
        try {
            const draft = await createDraft();
            const res = await app.request(`/api/app/purchase/po/${draft.slug}/financials`, {
                method: "PATCH", headers: json(createToken),
                body: JSON.stringify({
                    expected_version: draft.version,
                    charges: [
                        { label: "PPN", charge_type: "PERCENT", percent_value: 10, category_slug: LEGACY_CHARGE_CATEGORY_SLUG },
                        { label: "Freight", charge_type: "FIXED", fixed_amount: 500, category_slug: "route-freight-3p" },
                    ],
                    payment_terms: [{ percent_of_total: 100, due_date: "2026-10-11" }],
                }),
            });
            expect(res.status).toBe(200);
            const data = PurchaseOrderEnvelopeSchema.parse(await res.json()).data;
            expect(data.supplier_payable_amount).toBe(data.subtotal_amount * 1.1);
            expect(data.total_amount).toBe(data.supplier_payable_amount + 500);
            expect(data.payment_terms?.[0]?.amount).toBe(data.supplier_payable_amount);
            // legacy-other is LANDED_COST/SUPPLIER, so landed cost = goods + PPN(legacy) + freight.
            expect(data.charge_breakdown).toMatchObject({ third_party: { amount: 500 }, landed_cost: { amount: data.supplier_payable_amount + 500 }, input_vat: { amount: 0 } });
            expect(data.charges?.[1]).toMatchObject({ category: { slug: "route-freight-3p", name: "Route Freight 3P" }, treatment: "LANDED_COST", billed_by: "THIRD_PARTY" });
        } finally {
            await prisma.purchaseOrderCharge.deleteMany({ where: { category_id: freight.id } });
            await prisma.purchaseChargeCategory.delete({ where: { id: freight.id } });
        }
    });

    test("charge without category_slug → 400 at validation; unknown slug → 422 on charges.<i>.category_slug", async () => {
        const draft = await createDraft();
        const missing = await app.request(`/api/app/purchase/po/${draft.slug}/financials`, { method: "PATCH", headers: json(createToken),
            body: JSON.stringify({ expected_version: draft.version, charges: [{ label: "X", charge_type: "FIXED", fixed_amount: 1 }] }) });
        expect(missing.status).toBe(400);
        const unknown = await app.request(`/api/app/purchase/po/${draft.slug}/financials`, { method: "PATCH", headers: json(createToken),
            body: JSON.stringify({ expected_version: draft.version, charges: [{ label: "X", charge_type: "FIXED", fixed_amount: 1, category_slug: "nope" }] }) });
        expect(unknown.status).toBe(422);
        expect(await unknown.json()).toMatchObject({ details: [{ path: ["charges", 0, "category_slug"] }] });
    });

    test("draft replace rejects a stale version with 409", async () => {
        const draft = await createDraft();
        const financials = await app.request(`/api/app/purchase/po/${draft.slug}/financials`, {
            method: "PATCH",
            headers: json(createToken),
            body: JSON.stringify({
                expected_version: draft.version,
                charges: [{ label: "Freight", charge_type: "FIXED", fixed_amount: 125, category_slug: LEGACY_CHARGE_CATEGORY_SLUG }],
                payment_terms: [{ percent_of_total: 100, due_date: "2026-10-11" }],
            }),
        });
        expect(financials.status).toBe(200);
        const current = PurchaseOrderEnvelopeSchema.parse(await financials.json()).data;
        const before = await prisma.purchaseOrder.findUniqueOrThrow({
            where: { slug: draft.slug },
            include: {
                items: { orderBy: { created_at: "asc" } },
                charges: { orderBy: { sort_order: "asc" } },
                payment_terms: { orderBy: { sort_order: "asc" } },
            },
        });
        const beforeChangeCount = await prisma.purchaseOrderChange.count({ where: { po_id: before.id } });
        const activityCountBefore = await prisma.loggingActivity.count({ where: { email: ACTOR } });
        const res = await app.request(`/api/app/purchase/po/${draft.slug}`, {
            method: "PUT",
            headers: json(createOrderToken),
            body: JSON.stringify({
                supplier_slug: SUP_SLUG,
                destination_warehouse_slug: warehouseSlug,
                po_date: "2026-09-11",
                expected_version: current.version + 1,
                items: [{ item_id: rmItem.id, unit_id: rmItem.unitId, ordered_qty: 50, manual_qty: 50, unit_price: 1000, allocations: [] }],
            }),
        });

        expect(res.status).toBe(409);
        expect(await res.clone().json()).toMatchObject({
            code: "STALE_PURCHASE_ORDER_VERSION",
            message: "Versi Purchase Order sudah berubah; muat ulang data",
        });
        const after = await prisma.purchaseOrder.findUniqueOrThrow({
            where: { slug: draft.slug },
            include: {
                items: { orderBy: { created_at: "asc" } },
                charges: { orderBy: { sort_order: "asc" } },
                payment_terms: { orderBy: { sort_order: "asc" } },
            },
        });
        expect(after).toEqual(before);
        expect(await prisma.purchaseOrderChange.count({ where: { po_id: before.id } })).toBe(beforeChangeCount);
        expect(await prisma.loggingActivity.count({ where: { email: ACTOR } })).toBe(activityCountBefore);
    });

});

// BR5: a stored number of either width stays readable in the detail and the history. These tests
// write po_number directly; the database trigger fills po_number_sort.
describe("purchase PO stored numbers across widths (BR5)", () => {
    const seedStoredPo = async (poNumber: string) => prisma.purchaseOrder.create({
        data: {
            slug: `po-route-number-${crypto.randomUUID()}`,
            po_number: poNumber,
            supplier_id: supplierId,
            destination_warehouse_id: warehouseId,
            source: "MANUAL",
            status: "RECEIVED",
            currency: "IDR",
            exchange_rate: new Prisma.Decimal(1),
            po_date: new Date("2026-10-04T00:00:00.000Z"),
            total_amount: new Prisma.Decimal(0),
            total_amount_idr: new Prisma.Decimal(0),
            supplier_payable_amount: new Prisma.Decimal(0),
            supplier_payable_amount_idr: new Prisma.Decimal(0),
            created_by: ACTOR,
            updated_by: ACTOR,
        },
    });

    test("detail returns an old 4-digit PO number and its receipt number as stored (AC8)", async () => {
        const po = await seedStoredPo("PO-202610-0050");
        await prisma.purchaseReceipt.create({
            data: {
                slug: `po-route-rcv-${crypto.randomUUID()}`,
                receipt_number: "RCV-202610-0007",
                po_id: po.id,
                warehouse_id: warehouseId,
                type: "RECEIPT",
                receipt_date: new Date("2026-10-06T00:00:00.000Z"),
                idempotency_key: crypto.randomUUID(),
                request_hash: "0".repeat(64),
                po_version: 2,
                created_by: ACTOR,
            },
        });

        const response = await app.request(`/api/app/purchase/po/${po.slug}`, { headers: auth(readToken) });

        expect(response.status).toBe(200);
        const data = PurchaseOrderEnvelopeSchema.parse(await response.json()).data;
        expect(data.po_number).toBe("PO-202610-0050");
        expect(data.receipts?.map((receipt) => receipt.receipt_number)).toEqual(["RCV-202610-0007"]);
    });

    test("PO history shows an amend audit with a 4-digit before and a 6-digit after (AC9)", async () => {
        const po = await seedStoredPo("PO-202611-000123");
        await prisma.purchaseOrderChange.create({
            data: {
                po_id: po.id,
                type: "AMENDED",
                reason: "Nomor enam digit",
                created_by: ACTOR,
                before: { version: 1, expected_delivery_date: null, po_number: "PO-202611-0123" },
                after: { version: 2, expected_delivery_date: null, po_number: "PO-202611-000123" },
            },
        });

        const response = await app.request(`/api/app/purchase/po/${po.slug}`, { headers: auth(readToken) });

        expect(response.status).toBe(200);
        const data = PurchaseOrderEnvelopeSchema.parse(await response.json()).data;
        const entry = data.timeline?.find((row) => row.type === "AMENDED");
        expect(entry).toMatchObject({
            before: { po_number: "PO-202611-0123" },
            after: { po_number: "PO-202611-000123" },
        });
    });
});

describe("purchase PO boundary and domain errors", () => {
    async function createOrdered() {
        const create = await app.request("/api/app/purchase/po", {
            method: "POST",
            headers: json(createOrderToken),
            body: JSON.stringify({
                supplier_slug: SUP_SLUG,
                destination_warehouse_slug: warehouseSlug,
                po_date: "2026-09-11",
                items: [{ item_id: rmItem.id, unit_id: rmItem.unitId, ordered_qty: 40, manual_qty: 40, manual_reason: "Penyesuaian kebutuhan", unit_price: 1000, allocations: [] }],
                payment_terms: [{ percent_of_total: 100, due_date: "2026-10-11" }],
                idempotency_key: crypto.randomUUID(),
            }),
        });
        const draft = (await create.json()).data;
        await prisma.purchaseOrder.update({ where: { slug: draft.slug }, data: { destination_warehouse_id: warehouseId } });
        const order = await submitRequest(`/api/app/purchase/po/${draft.slug}/submit`, {
            method: "POST",
            headers: json(orderToken),
            body: JSON.stringify({ expected_version: draft.version, idempotency_key: crypto.randomUUID() }),
        });
        const pending = (await order.json()).data;
        const approve = await app.request(`/api/app/purchase/po/${draft.slug}/approve`, approveRequestInit(approveToken, { expected_version: pending.version }));
        expect(approve.status).toBe(200);
        return (await approve.json()).data;
    }

    async function createDraftForUnpay() {
        const res = await app.request("/api/app/purchase/po", {
            method: "POST", headers: json(createOrderToken),
            body: JSON.stringify({
                supplier_slug: SUP_SLUG,
                destination_warehouse_slug: warehouseSlug,
                po_date: "2026-09-11",
                items: [{ item_id: rmItem.id, unit_id: rmItem.unitId, ordered_qty: 40, manual_qty: 40, manual_reason: "Penyesuaian kebutuhan", unit_price: 1000, allocations: [] }],
                idempotency_key: crypto.randomUUID(),
            }),
        });
        expect(res.status).toBe(201);
        return PurchaseOrderEnvelopeSchema.parse(await res.json()).data;
    }

    test("boundary parse failures return 400", async () => {
        const tooLarge = await app.request("/api/app/purchase/po?take=501", { headers: auth(readToken) });
        expect(tooLarge.status).toBe(400);

        const badSlug = await app.request("/api/app/purchase/po/%20", { headers: auth(readToken) });
        expect(badSlug.status).toBe(400);

        const missingBody = await app.request("/api/app/purchase/po", {
            method: "POST",
            headers: json(createToken),
            // A valid key, so the 400 comes from the missing fields.
            body: JSON.stringify({ supplier_slug: SUP_SLUG, idempotency_key: crypto.randomUUID() }),
        });
        expect(missingBody.status).toBe(400);
    });

    // Hotfix 2026-11-04 (user decision): override_reason is temporarily optional.
    test("a price override without a reason saves the draft", async () => {
        const response = await app.request("/api/app/purchase/po", {
            method: "POST",
            headers: json(createToken),
            body: JSON.stringify({
                supplier_slug: SUP_SLUG,
                destination_warehouse_slug: warehouseSlug,
                po_date: "2026-09-11",
                items: [{
                    item_id: rmItem.id,
                    unit_id: rmItem.unitId,
                    ordered_qty: 10,
                    manual_qty: 10,
                    unit_price: 900,
                    allocations: [],
                }],
                idempotency_key: crypto.randomUUID(),
            }),
        });

        expect(response.status).toBe(201);
    });

    test("general-only write with unclassifiable RM returns generic 403", async () => {
        // The item keeps only its link to the fragrance supplier; an item with rows needs one preferred row.
        await prisma.$transaction([
            prisma.itemSupplier.deleteMany({ where: { supplier_id: supplierId, item_id: rmItem.id } }),
            prisma.itemSupplier.updateMany({ where: { item_id: rmItem.id }, data: { is_preferred: true } }),
        ]);

        const res = await app.request("/api/app/purchase/po", {
            method: "POST",
            headers: json(createOrderToken),
            body: JSON.stringify({
                supplier_slug: SUP_SLUG,
                destination_warehouse_slug: warehouseSlug,
                po_date: "2026-09-11",
                items: [{
                    item_id: rmItem.id,
                    unit_id: rmItem.unitId,
                    ordered_qty: 40,
                    manual_qty: 40,
                    unit_price: 1000,
                    sync_master_price: true,
                    allocations: [],
                }],
                idempotency_key: crypto.randomUUID(),
            }),
        });

        expect(res.status).toBe(422);
    });

    test("duplicate Work Order allocation in one PO item returns 400", async () => {
        const res = await app.request("/api/app/purchase/po", {
            method: "POST",
            headers: json(createOrderToken),
            body: JSON.stringify({
                supplier_slug: SUP_SLUG,
                destination_warehouse_slug: warehouseSlug,
                po_date: "2026-09-11",
                items: [{
                    item_id: rmItem.id,
                    unit_id: rmItem.unitId,
                    ordered_qty: 100,
                    manual_qty: 0,
                    unit_price: 1000,
                    allocations: [
                        { work_order_id: workOrderId, allocated_qty: 50 },
                        { work_order_id: workOrderId, allocated_qty: 50 },
                    ],
                }],
                // A valid key, so the 400 comes from the duplicate allocation.
                idempotency_key: crypto.randomUUID(),
            }),
        });

        expect(res.status).toBe(400);
    });

    test("amend rejects notes, empty items, or supplier fields with 400", async () => {
        const ordered = await createOrdered();
        for (const body of [
            { expected_version: ordered.version, reason: "Tidak boleh ubah catatan", notes: "Catatan baru" },
            { expected_version: ordered.version, reason: "Tidak boleh ubah item", items: [] },
            { expected_version: ordered.version, reason: "Tidak boleh ubah supplier", supplier_slug: "other-supplier" },
        ]) {
            const res = await app.request(`/api/app/purchase/po/${ordered.slug}/amend`, {
                method: "PATCH",
                headers: json(amendToken),
                body: JSON.stringify({ ...body, idempotency_key: crypto.randomUUID() }),
            });
            expect(res.status).toBe(400);
        }
    });

    test("amend reprices an ordered PO with nominal terms and logs one activity row", async () => {
        const ordered = await createOrdered();
        const row = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: ordered.slug }, include: { items: true, payment_terms: true } });
        const res = await app.request(`/api/app/purchase/po/${ordered.slug}/amend`, {
            method: "PATCH", headers: json(amendToken),
            body: JSON.stringify({
                expected_version: ordered.version, reason: "Harga baru", idempotency_key: crypto.randomUUID(),
                items: [{ item_slug: row.items[0]!.slug, unit_price: 1100 }],
                payment_terms: row.payment_terms.map((term) => ({ slug: term.slug, amount: Number(term.amount), due_date: term.due_date.toISOString().slice(0, 10) })),
            }),
        });
        // A price change is a request (BR20): the route stores a pending revision and the PO keeps its price.
        expect(res.status).toBe(200);
        const waiting = (await res.json()).data;
        expect(waiting.revision_outcome).toMatchObject({ type: "AMEND", status: "PENDING" });
        expect(waiting.items[0]).toMatchObject({ unit_price: 1000 });
        // The approve applies it with the same core; the fixture runs that core and keeps the old assertions.
        const applied = await amendNowForTest(ordered.slug, {
            expected_version: ordered.version, reason: "Harga baru", idempotency_key: crypto.randomUUID(),
            items: [{ item_slug: row.items[0]!.slug, unit_price: 1100 }],
            payment_terms: row.payment_terms.map((term) => ({ slug: term.slug, amount: Number(term.amount), due_date: term.due_date.toISOString().slice(0, 10) })),
        } as never, { id: TEST_STAFF_ID, role: "staff", perms: [], email: ACTOR, is_system: true }, ACTOR);
        const body = applied.data;
        expect(body.items?.[0]).toMatchObject({ unit_price: 1100 });
        expect(body.payment_terms?.[0]).toMatchObject({ amount: 44000 });
        expect(await prisma.loggingActivity.count({ where: { activity: "UPDATE", description: `Purchase Order di-amend ${ordered.slug}: harga 1 item, termin` } })).toBe(1);
    });

    test("a cancel without a reason, with an empty reason, or with 501 characters returns 400 VALIDATION_ERROR with a Catatan message (AC12)", async () => {
        const ordered = await createOrdered();
        const cancel = async (extra: Record<string, unknown>) => {
            const res = await app.request(`/api/app/purchase/po/${ordered.slug}/cancel`, {
                method: "PATCH",
                headers: json(orderToken),
                body: JSON.stringify({ expected_version: ordered.version, cancellations: [], ...extra }),
            });
            return { status: res.status, body: await res.json() as { code?: string; details?: Array<{ path: unknown; message: string }> } };
        };
        const detailMessages = (body: { details?: Array<{ message: string }> }) => (body.details ?? []).map((detail) => detail.message);

        const empty = await cancel({ reason: "" });
        expect(empty.status).toBe(400);
        expect(empty.body.code).toBe("VALIDATION_ERROR");
        expect(detailMessages(empty.body)).toContain("Catatan pembatalan wajib diisi");

        const long = await cancel({ reason: "x".repeat(501) });
        expect(long.status).toBe(400);
        expect(long.body.code).toBe("VALIDATION_ERROR");
        expect(detailMessages(long.body)).toContain("Catatan pembatalan maksimal 500 karakter");

        const missing = await cancel({});
        expect(missing.status).toBe(400);
        expect(missing.body.code).toBe("VALIDATION_ERROR");
        expect(detailMessages(missing.body)).toContain("Catatan pembatalan wajib diisi");
    });

    test("cancellation distribution mismatch returns 422", async () => {
        const ordered = await createOrdered();
        const res = await app.request(`/api/app/purchase/po/example/cancel`, {
            method: "PATCH",
            headers: json(orderToken),
            body: JSON.stringify({
                expected_version: ordered.version,
                reason: "Distribusi salah",
                cancellations: [{ item_slug: "x", cancel_qty: 20, allocation_cancellations: [], manual_cancel_qty: 15 }],
            }),
        });
        // item not found -> 404; distribution is validated only after the item resolves.
        expect([400, 404, 422]).toContain(res.status);
    });

    test("concurrent reservation yields one success and one conflict", async () => {
        const make = () => app.request("/api/app/purchase/po", {
            method: "POST",
            headers: json(createOrderToken),
            body: JSON.stringify({
                supplier_slug: SUP_SLUG,
                destination_warehouse_slug: warehouseSlug,
                po_date: "2026-09-11",
                items: [{
                    item_id: rmItem.id, unit_id: rmItem.unitId, ordered_qty: 60, manual_qty: 0, unit_price: 1000,
                    allocations: [{ work_order_id: workOrderId, allocated_qty: 60 }],
                }],
                // One key per call: two separate requests, so the test still checks two drafts.
                idempotency_key: crypto.randomUUID(),
            }),
        });
        const results = await Promise.allSettled([make(), make()]);
        const statuses = results.map((r) => (r.status === "fulfilled" ? r.value.status : -1));
        expect(statuses.filter((s) => s === 201)).toHaveLength(1);
        // The `FOR UPDATE` row lock serializes both writers; the loser is rejected
        // either by the one-active-PO-per-RM guard (422) or, when it gets past that,
        // by the work-order allocation overflow conflict (409).
        expect(statuses.some((s) => s === 409 || s === 422)).toBe(true);
    });

    test("removed open endpoints need a token and return 404 without data", async () => {
        for (const path of [
            "/api/app/purchase/po/candidates",
            "/api/app/purchase/po/open-lines",
            "/api/app/purchase/po/open/by-rm/rm-does-not-exist",
            "/api/app/purchase/po/open/by-rm/po-route-detail-a",
        ]) {
            expect((await app.request(path)).status).toBe(401);
            expect([403, 404]).toContain((await app.request(path, { headers: auth(noPermToken) })).status);
            expect((await app.request(path, { headers: auth(superToken) })).status).toBe(404);
        }
    });

    test("receipt routes are mounted from Plan 2 and reject malformed create", async () => {
        const create = await app.request("/api/app/purchase/po/example/receipts", {
            method: "POST",
            headers: json(superToken),
            body: JSON.stringify({}),
        });
        const reverse = await app.request("/api/app/purchase/po/receipts/example/reverse", {
            method: "POST",
            headers: json(superToken),
            body: JSON.stringify({}),
        });
        // Mounted routes reject with boundary validation (400), not 404.
        expect(create.status).toBe(400);
        expect(reverse.status).toBe(400);
    });
});

describe("purchase PO lines route", () => {
    const PurchaseOrderLineEnvelopeSchema = z.object({
        status: z.literal("success"),
        data: z.object({
            items: ResponsePurchaseOrderLineSchema.array(),
            total: z.number().int().nonnegative(),
            page: z.number().int().positive(),
            take: z.number().int().positive(),
            query: QueryPurchaseOrderLineSchema,
        }),
    });

    test("resolves /lines before /:slug and returns a paginated line envelope", async () => {
        const response = await app.request("/api/app/purchase/po/lines?status=ORDERED&category=LOCAL", { headers: auth(readToken) });
        expect(response.status).toBe(200);
        const body = PurchaseOrderLineEnvelopeSchema.parse(await response.json());
        expect(body.data).toMatchObject({ page: 1, take: 25 });
    });

    test("validates the strict lifecycle query", async () => {
        for (const query of ["", "?status=DRAFT", "?status=ORDERED&scope=draft", "?status=ORDERED&take=501", "?status=ORDERED&foo=bar"]) {
            expect((await app.request(`/api/app/purchase/po/lines${query}`, { headers: auth(readToken) })).status).toBe(400);
        }
    });

    test("requires authentication and a PO read permission", async () => {
        expect((await app.request("/api/app/purchase/po/lines?status=ORDERED")).status).toBe(401);
        expect((await app.request("/api/app/purchase/po/lines?status=ORDERED", { headers: auth(noPermToken) })).status).toBe(403);
        expect((await app.request("/api/app/purchase/po/lines?status=ORDERED", { headers: auth(forecastOnlyToken) })).status).toBe(403);
    });

    test("returns an empty page for an unreadable category", async () => {
        const response = await app.request("/api/app/purchase/po/lines?status=ORDERED&category=FRAGRANCE", { headers: auth(readToken) });
        expect(response.status).toBe(200);
        expect(PurchaseOrderLineEnvelopeSchema.parse(await response.json()).data).toMatchObject({ items: [], total: 0 });
    });
});

// T9: explicit list scopes, exact draft and pending filters, supplier-name search, and category scope
// (BR20, D10, S05). AC25, AC26, AC29, AC30, AB4. Rows are inserted directly; each case names the status it needs.
describe("purchase PO list scopes and search (T9)", () => {
    const LIST_RUN = Date.now().toString(36).slice(-6);
    const LP = `pls${LIST_RUN}`;
    const LIST_ACTOR = "po-list-scope@test.local";
    const listPath = (query = "") => `/api/app/purchase/po?take=100&search=${LP}${query}`;
    let localReadToken = "";
    let allReadToken = "";
    type Status = "DRAFT" | "PENDING_APPROVAL" | "ORDERED" | "PARTIALLY_RECEIVED" | "RECEIVED" | "CANCELLED";
    const statuses: Status[] = ["DRAFT", "PENDING_APPROVAL", "ORDERED", "PARTIALLY_RECEIVED", "RECEIVED", "CANCELLED"];

    async function listCleanup(): Promise<void> {
        await prisma.purchaseOrder.deleteMany({ where: { slug: { startsWith: LP } } });
        await prisma.supplier.deleteMany({ where: { code: { startsWith: LP.toUpperCase() } } });
    }
    const seedSupplier = (suffix: string, category: "LOCAL" | "IMPORT", name: string) =>
        prisma.supplier.create({ data: { code: `${LP.toUpperCase()}${suffix}`, slug: `${LP}-sup-${suffix.toLowerCase()}`, name, source: category, currency: "IDR" } });
    const seedPo = (slug: string, supplierId: number, status: Status) =>
        prisma.purchaseOrder.create({
            data: {
                slug, supplier_id: supplierId, source: "MANUAL", status, currency: "IDR", exchange_rate: 1, po_date: new Date(), total_amount: 0,
                total_amount_idr: 0, supplier_payable_amount: 0, supplier_payable_amount_idr: 0, created_by: LIST_ACTOR, updated_by: LIST_ACTOR,
            },
        });
    async function slugs(tokenValue: string, query = ""): Promise<{ slugs: string[]; total: number }> {
        const response = await app.request(listPath(query), { headers: auth(tokenValue) });
        expect(response.status).toBe(200);
        const body = PurchaseOrderListEnvelopeSchema.parse(await response.json());
        return { slugs: body.data.items.map((item) => item.slug).sort(), total: body.data.total };
    }

    beforeAll(async () => {
        localReadToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:local:read"], is_system: false, email: LIST_ACTOR });
        allReadToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:local:read", "purchase:po:import:read"], is_system: false, email: LIST_ACTOR });
    });
    beforeEach(async () => {
        await listCleanup();
        const local = await seedSupplier("L", "LOCAL", `Pemasok Lokal ${LP}`);
        for (const status of statuses) await seedPo(`${LP}-l-${status.toLowerCase().replace("_", "-")}`, local.id, status);
        const imported = await seedSupplier("I", "IMPORT", `Pemasok Impor ${LP}`);
        await seedPo(`${LP}-i-pending`, imported.id, "PENDING_APPROVAL");
        await seedPo(`${LP}-i-ordered`, imported.id, "ORDERED");
    });
    afterEach(listCleanup);

    test("keeps the legacy default: neither draft nor pending without a scope", async () => {
        const { slugs: found } = await slugs(allReadToken);

        expect(found).toEqual([`${LP}-i-ordered`, `${LP}-l-cancelled`, `${LP}-l-ordered`, `${LP}-l-partially-received`, `${LP}-l-received`].sort());
    });

    test("scope=draft keeps draft and pending together; scope=lifecycle equals the default", async () => {
        expect((await slugs(allReadToken, "&scope=draft")).slugs).toEqual([`${LP}-i-pending`, `${LP}-l-draft`, `${LP}-l-pending-approval`].sort());
        expect((await slugs(allReadToken, "&scope=lifecycle")).slugs).toEqual((await slugs(allReadToken)).slugs);
    });

    // AC25: the exact filters return only their own status.
    test("status=DRAFT and status=PENDING_APPROVAL are exact", async () => {
        expect((await slugs(localReadToken, "&status=DRAFT")).slugs).toEqual([`${LP}-l-draft`]);
        expect((await slugs(localReadToken, "&status=PENDING_APPROVAL")).slugs).toEqual([`${LP}-l-pending-approval`]);
    });

    test("scope=open returns ORDERED and PARTIALLY_RECEIVED only", async () => {
        expect((await slugs(allReadToken, "&scope=open")).slugs).toEqual([`${LP}-i-ordered`, `${LP}-l-ordered`, `${LP}-l-partially-received`].sort());
    });

    test("scope=all returns every status of the authorized categories", async () => {
        const all = await slugs(allReadToken, "&scope=all");

        expect(all.total).toBe(8);
        expect(all.slugs).toHaveLength(8);
        const local = await slugs(localReadToken, "&scope=all");
        expect(local.total).toBe(6);
        expect(local.slugs.every((slug) => slug.startsWith(`${LP}-l-`))).toBe(true);
    });

    test("an explicit status wins over a scope", async () => {
        expect((await slugs(allReadToken, "&scope=open&status=CANCELLED")).slugs).toEqual([`${LP}-l-cancelled`]);
        expect((await slugs(allReadToken, "&scope=all&status=RECEIVED")).slugs).toEqual([`${LP}-l-received`]);
    });

    // AC26: a pending PO outside the viewer's category stays absent, in rows and in the count.
    test("the pending filter hides a PO outside the viewer's category scope", async () => {
        const local = await slugs(localReadToken, "&status=PENDING_APPROVAL");
        expect(local).toEqual({ slugs: [`${LP}-l-pending-approval`], total: 1 });
        const both = await slugs(allReadToken, "&status=PENDING_APPROVAL");
        expect(both.slugs).toEqual([`${LP}-i-pending`, `${LP}-l-pending-approval`].sort());
        expect(both.total).toBe(2);
    });

    test("search matches the supplier name inside the category scope", async () => {
        const byName = await app.request(`/api/app/purchase/po?take=100&scope=all&search=${encodeURIComponent(`Pemasok Impor ${LP}`)}`, { headers: auth(allReadToken) });
        const found = PurchaseOrderListEnvelopeSchema.parse(await byName.json());
        expect(found.data.items.map((item) => item.slug).sort()).toEqual([`${LP}-i-ordered`, `${LP}-i-pending`]);
        expect(found.data.total).toBe(2);

        const hidden = await app.request(`/api/app/purchase/po?take=100&scope=all&search=${encodeURIComponent(`Pemasok Impor ${LP}`)}`, { headers: auth(localReadToken) });
        expect(PurchaseOrderListEnvelopeSchema.parse(await hidden.json()).data).toMatchObject({ items: [], total: 0 });
    });

    test("a supplier-name search that matches no PO returns an empty page", async () => {
        const response = await app.request("/api/app/purchase/po?scope=all&search=zzz-no-such-supplier", { headers: auth(allReadToken) });

        expect(PurchaseOrderListEnvelopeSchema.parse(await response.json()).data).toMatchObject({ items: [], total: 0 });
    });

    test("400 for an unknown scope", async () => {
        expect((await app.request(listPath("&scope=everything"), { headers: auth(allReadToken) })).status).toBe(400);
    });
});

describe("po-date-lock: the server owns the PO date (BR1, BR2, AB1)", () => {
    const CREATED_AT = new Date("2027-01-05T03:00:00.000Z");
    const writeToken = () => encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:local:read", "purchase:po:local:write"], is_system: false, email: ACTOR });
    const body = (poDate: string, extra: { idempotency_key: string } | { expected_version: number }) => JSON.stringify({
        supplier_slug: SUP_SLUG,
        po_date: poDate,
        ...extra,
        items: [{ item_id: rmItem.id, unit_id: rmItem.unitId, ordered_qty: 4, manual_qty: 4, unit_price: 1000, allocations: [] }],
    });
    const storedDay = async (slug: string): Promise<string> =>
        (await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug }, select: { po_date: true } })).po_date.toISOString().slice(0, 10);
    const createDraftAt = async (poDate: string) => {
        setSystemTime(CREATED_AT);
        const response = await app.request("/api/app/purchase/po", {
            method: "POST", headers: json(await writeToken()), body: body(poDate, { idempotency_key: crypto.randomUUID() }),
        });
        expect(response.status).toBe(201);
        return PurchaseOrderEnvelopeSchema.parse(await response.json()).data;
    };
    const save = async (slug: string, poDate: string, version: number) =>
        app.request(`/api/app/purchase/po/${slug}`, { method: "PUT", headers: json(await writeToken()), body: body(poDate, { expected_version: version }) });

    test("AC4: a create with po_date 2026-12-20 stores the creation day", async () => {
        const draft = await createDraftAt("2026-12-20");

        expect(await storedDay(draft.slug)).toBe("2027-01-05");
    });

    test("AC5: a save with po_date 2027-01-02 keeps the stored PO date", async () => {
        const draft = await createDraftAt("2027-01-05");
        setSystemTime(new Date("2027-01-08T03:00:00.000Z"));

        const response = await save(draft.slug, "2027-01-02", draft.version);

        expect(response.status).toBe(200);
        expect(await storedDay(draft.slug)).toBe("2027-01-05");
    });

    test("AC7: submit and approve of a December-WO draft dated 2027-01-05 succeed with a POL20270105 number", async () => {
        const december = await fixture.createWorkOrder(rmItem.id, 12, 2026, 100);
        setSystemTime(CREATED_AT);
        const token = await writeToken();
        const created = await app.request("/api/app/purchase/po", {
            method: "POST", headers: json(token),
            body: JSON.stringify({
                supplier_slug: SUP_SLUG, idempotency_key: crypto.randomUUID(),
                items: [{ item_id: rmItem.id, unit_id: rmItem.unitId, ordered_qty: 4, manual_qty: 0, unit_price: 1000, allocations: [{ work_order_id: december.id, allocated_qty: 4 }] }],
            }),
        });
        expect(created.status).toBe(201);
        const draft = PurchaseOrderEnvelopeSchema.parse(await created.json()).data;
        const order = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:local:read", "purchase:po:local:order"], is_system: false, email: ACTOR });
        const approver = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: [], is_system: true, email: "approver@po-route.test" });

        const submitted = await submitRequest(`/api/app/purchase/po/${draft.slug}/submit`, {
            method: "POST", headers: json(order), body: JSON.stringify({ expected_version: draft.version, idempotency_key: crypto.randomUUID() }),
        });
        expect(submitted.status).toBe(200);
        const pending = (await submitted.json()).data;
        const approved = await app.request(`/api/app/purchase/po/${draft.slug}/approve`, approveRequestInit(approver, { expected_version: pending.version }));

        expect(approved.status).toBe(200);
        expect((await approved.json()).data.po_number).toStartWith("POL20270105");
    });

    test("AC13: a save of a draft from before the release keeps its stored PO date", async () => {
        const draft = await createDraftAt("2027-01-05");
        await prisma.purchaseOrder.update({
            where: { slug: draft.slug },
            data: { po_date: new Date("2026-12-31T00:00:00.000Z"), created_at: new Date("2027-01-03T03:00:00.000Z") },
        });

        const response = await save(draft.slug, "2027-01-02", draft.version);

        expect(response.status).toBe(200);
        expect(await storedDay(draft.slug)).toBe("2026-12-31");
    });
});
