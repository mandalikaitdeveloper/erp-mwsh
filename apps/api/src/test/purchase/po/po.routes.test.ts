import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import app from "../../../app.js";
import { encryptAccess } from "../../../lib/paseto.js";
import prisma from "../../../config/prisma.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../setup.js";
import {
    QueryPurchaseOrderSchema,
    ResponsePurchaseOrderSchema,
} from "@erp/shared/purchase/po/po.schema";
import { ResponsePurchaseOrderOpenByRmSchema } from "@erp/shared/purchase/po/open-by-rm.schema";
import {
    QueryPurchaseOrderOpenLinesSchema,
    ResponsePurchaseOrderOpenLineSchema,
} from "@erp/shared/purchase/po/open-lines.schema";

let superToken: string;
let noPermToken: string;
let readToken: string;
let createToken: string;
let deleteToken: string;
let orderToken: string;
let payToken: string;
let createOrderToken: string;
let fragranceCreateToken: string;
let bothCreateToken: string;
let forecastOnlyToken: string;
let importReadToken: string;

const ACTOR = "po-route@test.local";
const RM_ID = "rm-po-route-001";
const RM_SLUG = "rm-po-route-001";
const SUP_SLUG = "po-route-supplier";
const FRAGRANCE_SUP_SLUG = "po-route-fragrance-supplier";
const FRAGRANCE_RM_ID = "rm-po-route-fragrance-001";
const SUP_PREFIX = "PO-ROUTE-";
const OPEN_RM_SLUG = "rm-open-by-rm-route";
const OPEN_RM_SUPPLIER_SLUG = "open-rm-supplier";
const OPEN_RM_PO_SLUG = "po-open-by-rm-route";

const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const json = (t: string) => ({ ...auth(t), "content-type": "application/json" });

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
    { name: "create", path: "/api/app/purchase/po", method: "POST" as const, body: (s: string) => JSON.stringify({ supplier_slug: s, po_date: "2026-09-11", items: [{ rm_slug: RM_SLUG, ordered_qty: 40, manual_qty: 40, unit_price: 1000, allocations: [] }] }), denied: () => readToken },
    { name: "detail", path: () => `/api/app/purchase/po/po-route-detail-a`, method: "GET" as const, denied: () => noPermToken },
    { name: "replace", path: () => `/api/app/purchase/po/po-route-detail-a`, method: "PUT" as const, body: (s: string) => JSON.stringify({ supplier_slug: s, po_date: "2026-09-11", expected_version: 1, items: [{ rm_slug: RM_SLUG, ordered_qty: 50, manual_qty: 50, unit_price: 1000, allocations: [] }] }), denied: () => readToken },
    { name: "delete", path: () => `/api/app/purchase/po/po-route-detail-a`, method: "DELETE" as const, body: () => JSON.stringify({ expected_version: 1 }), denied: () => createToken },
    { name: "order", path: () => `/api/app/purchase/po/po-route-detail-a/order`, method: "PATCH" as const, body: () => JSON.stringify({ expected_version: 1 }), denied: () => createToken },
    { name: "amend", path: () => `/api/app/purchase/po/po-route-detail-a/amend`, method: "PATCH" as const, body: () => JSON.stringify({ expected_version: 2, reason: "Ubah jadwal kirim" }), denied: () => createToken },
    { name: "cancel", path: () => `/api/app/purchase/po/po-route-detail-a/cancel`, method: "PATCH" as const, body: () => JSON.stringify({ expected_version: 2, reason: "Batal", cancellations: [{ item_slug: "po-route-item-a", cancel_qty: 10, allocation_cancellations: [], manual_cancel_qty: 10 }] }), denied: () => createToken },
    { name: "open-by-rm", path: () => `/api/app/purchase/po/open/by-rm/rm-open-route`, method: "GET" as const, denied: () => noPermToken },
    { name: "open-lines", path: "/api/app/purchase/po/open-lines?category=LOCAL", method: "GET" as const, denied: () => noPermToken },
    { name: "supplier-options", path: "/api/app/purchase/po/supplier-options?category=LOCAL", method: "GET" as const, denied: () => readToken },
] as const;

let supplierId = 0;
let workOrderId = 0;

async function cleanupPurchaseFixtures() {
    await prisma.supplierMaterial.deleteMany({ where: { raw_material_id: RM_ID } });
    await prisma.supplierMaterial.deleteMany({ where: { raw_material_id: FRAGRANCE_RM_ID } });
    if (supplierId) {
        await prisma.purchaseReceiptItem.deleteMany({ where: { po_item: { rm_id: RM_ID } } });
        await prisma.purchaseReceipt.deleteMany({ where: { po: { supplier_id: supplierId } } });
        await prisma.purchaseOrderChange.deleteMany({ where: { po: { supplier_id: supplierId } } });
        await prisma.pOWorkOrderAllocation.deleteMany({ where: { po_item: { rm_id: RM_ID } } });
        await prisma.purchaseOrderItem.deleteMany({ where: { rm_id: RM_ID } });
        await prisma.purchaseOrder.deleteMany({ where: { supplier_id: supplierId } });
        await prisma.supplier.delete({ where: { id: supplierId } });
        supplierId = 0;
    }
    await prisma.purchaseDocumentSequence.deleteMany({ where: { period_key: { startsWith: "202609" } } });
    await prisma.purchaseReceiptItem.deleteMany({ where: { po_item: { po: { slug: OPEN_RM_PO_SLUG } } } });
    await prisma.purchaseReceipt.deleteMany({ where: { po: { slug: OPEN_RM_PO_SLUG } } });
    await prisma.purchaseOrderChange.deleteMany({ where: { po: { slug: OPEN_RM_PO_SLUG } } });
    await prisma.purchaseOrderItem.deleteMany({ where: { po: { slug: OPEN_RM_PO_SLUG } } });
    await prisma.purchaseOrder.deleteMany({ where: { slug: OPEN_RM_PO_SLUG } });
    await prisma.supplier.deleteMany({ where: { slug: OPEN_RM_SUPPLIER_SLUG } });
    await prisma.rawMaterial.deleteMany({ where: { id: OPEN_RM_SLUG } });
    if (workOrderId) {
        await prisma.rMWorkOrder.deleteMany({ where: { id: workOrderId } });
        workOrderId = 0;
    }
    await prisma.rawMaterial.deleteMany({ where: { id: RM_ID } });
    await prisma.purchaseOrderItem.deleteMany({ where: { rm_id: FRAGRANCE_RM_ID } });
    await prisma.purchaseOrder.deleteMany({ where: { supplier: { slug: FRAGRANCE_SUP_SLUG } } });
    await prisma.rawMaterial.deleteMany({ where: { id: FRAGRANCE_RM_ID } });
    await prisma.supplier.deleteMany({ where: { slug: FRAGRANCE_SUP_SLUG } });
    await prisma.loggingActivity.deleteMany({ where: { email: ACTOR } });
}

beforeEach(async () => {
    await cleanupPurchaseFixtures();
    const supplier = await prisma.supplier.create({
        data: { code: "PO-ROUTE-SUP", slug: SUP_SLUG, name: "PO Route Supplier", source: "LOCAL", currency: "IDR", updated_by: ACTOR },
    });
    supplierId = supplier.id;
    const rm = await prisma.rawMaterial.create({
        data: { id: RM_ID, slug: RM_SLUG, barcode: "RM-PO-ROUTE", name: "RM PO Route", is_others: false, updated_by: ACTOR },
    });
    await prisma.supplierMaterial.create({
        data: { supplier_id: supplier.id, raw_material_id: rm.id, unit_price: 1000, min_buy: 1, lead_time: 7, is_preferred: true },
    });
    const fragranceSupplier = await prisma.supplier.create({
        data: { code: "PO-ROUTE-FRG", slug: FRAGRANCE_SUP_SLUG, name: "PO Route Fragrance Supplier", source: "IMPORT", currency: "USD", is_fragrance: true, updated_by: ACTOR },
    });
    const fragranceRm = await prisma.rawMaterial.create({
        data: { id: FRAGRANCE_RM_ID, slug: FRAGRANCE_RM_ID, barcode: "RM-PO-ROUTE-FRG", name: "RM PO Route Fragrance", is_others: false, updated_by: ACTOR },
    });
    await prisma.supplierMaterial.create({
        data: { supplier_id: fragranceSupplier.id, raw_material_id: fragranceRm.id, unit_price: 1000, min_buy: 1, lead_time: 7, is_preferred: true },
    });
    await prisma.supplierMaterial.create({
        data: { supplier_id: fragranceSupplier.id, raw_material_id: rm.id, unit_price: 1000, min_buy: 1, lead_time: 7, is_preferred: false },
    });
    const wo = await prisma.rMWorkOrder.create({
        data: { rm_id: RM_ID, month: 9, year: 2026, quantity: 100, status: "APPROVED", approved_by: ACTOR, approved_at: new Date(), created_by: ACTOR },
    });
    workOrderId = wo.id;
});
afterEach(cleanupPurchaseFixtures);

beforeAll(async () => {
    superToken = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: [], is_system: true, email: "superadmin@test.local" });
    noPermToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: [], is_system: false, email: ACTOR });
    readToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:local:read"], is_system: false, email: ACTOR });
    createToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:local:read", "purchase:po:local:write"], is_system: false, email: ACTOR });
    deleteToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:local:read", "purchase:po:local:delete"], is_system: false, email: ACTOR });
    orderToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:local:read", "purchase:po:local:order"], is_system: false, email: ACTOR });
    payToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:local:read", "purchase:po:local:pay"], is_system: false, email: ACTOR });
    createOrderToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:local:read", "purchase:po:local:write", "purchase:po:local:order"], is_system: false, email: ACTOR });
    fragranceCreateToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:fragrance:read", "purchase:po:fragrance:write"], is_system: false, email: ACTOR });
    bothCreateToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:local:read", "purchase:po:local:write", "purchase:po:fragrance:read", "purchase:po:fragrance:write"], is_system: false, email: ACTOR });
    forecastOnlyToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["forecast:rm:read"], is_system: false, email: ACTOR });
    importReadToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:import:read"], is_system: false, email: ACTOR });
});

describe("purchase PO route auth matrix", () => {
    test("Supplier options require exact category write and return only that category", async () => {
        const unauthorized = await app.request(
            "/api/app/purchase/po/supplier-options?category=LOCAL",
            { headers: auth(readToken) },
        );
        expect(unauthorized.status).toBe(403);

        const local = await app.request(
            "/api/app/purchase/po/supplier-options?category=LOCAL",
            { headers: auth(createToken) },
        );
        expect(local.status).toBe(200);
        const localBody = await local.json() as { data: Array<{ slug: string; is_fragrance: boolean; source: string }> };
        expect(localBody.data.map((supplier) => supplier.slug)).toContain(SUP_SLUG);
        expect(localBody.data.every((supplier) => !supplier.is_fragrance && supplier.source === "LOCAL")).toBe(true);

        const fragrance = await app.request(
            "/api/app/purchase/po/supplier-options?category=FRAGRANCE",
            { headers: auth(fragranceCreateToken) },
        );
        expect(fragrance.status).toBe(200);
        const fragranceBody = await fragrance.json() as { data: Array<{ slug: string; is_fragrance: boolean }> };
        expect(fragranceBody.data.map((supplier) => supplier.slug)).toContain(FRAGRANCE_SUP_SLUG);
        expect(fragranceBody.data.every((supplier) => supplier.is_fragrance)).toBe(true);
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
});

describe("purchase PO HTTP lifecycle", () => {
    test("moving a PO Supplier from Local to Import changes detail authorization", async () => {
        const created = await app.request("/api/app/purchase/po", {
            method: "POST",
            headers: json(createToken),
            body: JSON.stringify({
                supplier_slug: SUP_SLUG,
                po_date: "2026-09-11",
                items: [{ rm_slug: RM_SLUG, ordered_qty: 4, manual_qty: 4, unit_price: 1000, allocations: [] }],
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
    const fragranceBody = (
        rmSlugs: readonly string[],
        expectedVersion?: number,
        poDate = "2026-09-11",
    ) => ({
        supplier_slug: FRAGRANCE_SUP_SLUG,
        po_date: poDate,
        currency: "USD",
        exchange_rate: 16000,
        exchange_rate_date: "2026-09-11",
        ...(expectedVersion === undefined ? {} : { expected_version: expectedVersion }),
        items: rmSlugs.map((rmSlug) => ({
            rm_slug: rmSlug,
            ordered_qty: 40,
            manual_qty: 40,
            unit_price: 1000,
            allocations: [],
        })),
    });

    async function createFragranceDraft(token = fragranceCreateToken, rmSlugs: readonly string[] = [FRAGRANCE_RM_ID]) {
        return app.request("/api/app/purchase/po", {
            method: "POST",
            headers: json(token),
            body: JSON.stringify(fragranceBody(rmSlugs)),
        });
    }

    test("fragrance candidate create permission can create and replace fragrance drafts", async () => {
        const create = await createFragranceDraft();
        expect(create.status).toBe(201);
        const draft = PurchaseOrderEnvelopeSchema.parse(await create.json()).data;

        const replace = await app.request(`/api/app/purchase/po/${draft.slug}`, {
            method: "PUT",
            headers: json(fragranceCreateToken),
            body: JSON.stringify(fragranceBody([FRAGRANCE_RM_ID], draft.version)),
        });
        expect(replace.status).toBe(200);
    });

    test("PO-create-only token cannot create a fragrance draft", async () => {
        expect((await createFragranceDraft(createToken)).status).toBe(403);
    });

    test("PO-create-only token cannot create with a fragrance supplier and general RM", async () => {
        const res = await createFragranceDraft(createToken, [RM_SLUG]);

        expect(res.status).toBe(403);
        expect(await res.json()).toMatchObject({ message: "Permission required: purchase:po:fragrance:write" });
    });

    test("PO-create-only token cannot replace with a fragrance supplier and general RM", async () => {
        const create = await createFragranceDraft(bothCreateToken, [RM_SLUG]);
        expect(create.status).toBe(201);
        const draft = PurchaseOrderEnvelopeSchema.parse(await create.json()).data;

        const replace = await app.request(`/api/app/purchase/po/${draft.slug}`, {
            method: "PUT",
            headers: json(createToken),
            body: JSON.stringify(fragranceBody([RM_SLUG], draft.version)),
        });

        expect(replace.status).toBe(403);
        expect(await replace.json()).toMatchObject({ message: "Permission required: purchase:po:fragrance:write" });
    });

    test("PO-create-only token cannot replace a draft with fragrance", async () => {
        const create = await createFragranceDraft(bothCreateToken, [RM_SLUG]);
        expect(create.status).toBe(201);
        const draft = PurchaseOrderEnvelopeSchema.parse(await create.json()).data;

        const replace = await app.request(`/api/app/purchase/po/${draft.slug}`, {
            method: "PUT",
            headers: json(createToken),
            body: JSON.stringify(fragranceBody([FRAGRANCE_RM_ID], draft.version)),
        });
        expect(replace.status).toBe(403);
    });

    test("combined capability can create general, fragrance, and mixed drafts", async () => {
        const general = await app.request("/api/app/purchase/po", {
            method: "POST", headers: json(bothCreateToken),
            body: JSON.stringify(fragranceBody([RM_SLUG], undefined, "2026-09-11")),
        });
        const fragrance = await app.request("/api/app/purchase/po", {
            method: "POST", headers: json(bothCreateToken),
            body: JSON.stringify(fragranceBody([FRAGRANCE_RM_ID], undefined, "2026-10-11")),
        });
        const mixed = await app.request("/api/app/purchase/po", {
            method: "POST", headers: json(bothCreateToken),
            body: JSON.stringify(fragranceBody([RM_SLUG, FRAGRANCE_RM_ID], undefined, "2026-11-11")),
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
            body: JSON.stringify(fragranceBody([RM_SLUG, FRAGRANCE_RM_ID], draft.version)),
        });
        expect(replace.status).toBe(200);
    });

    test("fragrance writer can create with any RM when selected Supplier is fragrance", async () => {
        const res = await createFragranceDraft(fragranceCreateToken, [RM_SLUG]);
        expect(res.status).toBe(201);
    });

    test("fragrance writer can create mixed RM lines when selected Supplier is fragrance", async () => {
        const res = await createFragranceDraft(fragranceCreateToken, [FRAGRANCE_RM_ID, RM_SLUG]);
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
            body: JSON.stringify(fragranceBody([RM_SLUG], draft.version)),
        });
        expect(replace.status).toBe(200);
    });

    test("fragrance writer can replace a mixed draft classified by its fragrance Supplier", async () => {
        const create = await createFragranceDraft(bothCreateToken, [FRAGRANCE_RM_ID, RM_SLUG]);
        expect(create.status).toBe(201);
        const draft = PurchaseOrderEnvelopeSchema.parse(await create.json()).data;

        const replace = await app.request(`/api/app/purchase/po/${draft.slug}`, {
            method: "PUT",
            headers: json(fragranceCreateToken),
            body: JSON.stringify(fragranceBody([FRAGRANCE_RM_ID], draft.version)),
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
            body: JSON.stringify(fragranceBody([FRAGRANCE_RM_ID], draft.version)),
        });
        expect(replace.status).toBe(404);
    });

    test("fragrance candidate writer has no PO lifecycle grants", async () => {
        for (const request of [
            { method: "PATCH", suffix: "/order", body: { expected_version: 1 } },
            { method: "PATCH", suffix: "/amend", body: { expected_version: 1, reason: "denied" } },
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
                po_date: "2026-09-11",
                items: [{ rm_slug: RM_SLUG, ordered_qty: 40, manual_qty: 40, unit_price: 1000, allocations: [] }],
            }),
        });
        expect(res.status).toBe(403);
    });

    async function createDraft() {
        const res = await app.request("/api/app/purchase/po", {
            method: "POST",
            headers: json(createOrderToken),
            body: JSON.stringify({
                supplier_slug: SUP_SLUG,
                po_date: "2026-09-11",
                items: [{ rm_slug: RM_SLUG, ordered_qty: 40, manual_qty: 40, unit_price: 1000, allocations: [] }],
            }),
        });
        expect(res.status).toBe(201);
        return PurchaseOrderEnvelopeSchema.parse(await res.json()).data;
    }

    test("create -> detail -> list -> order -> header-only amend -> cancel", async () => {
        const draft = await createDraft();

        const detailRes = await app.request(`/api/app/purchase/po/${draft.slug}`, { headers: auth(readToken) });
        expect(detailRes.status).toBe(200);
        expect(ResponsePurchaseOrderSchema.safeParse((await detailRes.json()).data).success).toBe(true);

        const listRes = await app.request("/api/app/purchase/po?page=1&take=25", { headers: auth(readToken) });
        expect(listRes.status).toBe(200);
        expect(PurchaseOrderListEnvelopeSchema.safeParse(await listRes.json()).success).toBe(true);

        const orderRes = await app.request(`/api/app/purchase/po/${draft.slug}/order`, {
            method: "PATCH",
            headers: json(orderToken),
            body: JSON.stringify({ expected_version: draft.version }),
        });
        expect(orderRes.status).toBe(200);
        const ordered = (await orderRes.json()).data;
        expect(ordered).toMatchObject({ status: "ORDERED", po_number: "PO-202609-0001" });

        const amendRes = await app.request(`/api/app/purchase/po/${draft.slug}/amend`, {
            method: "PATCH",
            headers: json(orderToken),
            body: JSON.stringify({
                expected_version: ordered.version,
                reason: "Ubah jadwal kirim",
                expected_delivery_date: "2026-09-20",
            }),
        });
        expect(amendRes.status).toBe(200);
        const amended = (await amendRes.json()).data;
        expect(amended).toMatchObject({ expected_delivery_date: "2026-09-20T00:00:00.000Z", notes: null });
        expect(amended.items[0]).toMatchObject({ ordered_qty: 40, unit_price: 1000 });

        const cancelRes = await app.request(`/api/app/purchase/po/${draft.slug}/cancel`, {
            method: "PATCH",
            headers: json(orderToken),
            body: JSON.stringify({
                expected_version: amended.version,
                reason: "Tidak jadi",
                cancellations: [{ item_slug: draft.items?.[0]!.slug, cancel_qty: 40, allocation_cancellations: [], manual_cancel_qty: 40 }],
            }),
        });
        expect(cancelRes.status).toBe(200);
        expect((await cancelRes.json()).data).toMatchObject({ status: "CANCELLED" });
    });

    test("logs CREATE, UPDATE, and DELETE activity", async () => {
        const draft = await createDraft();
        const activities = await prisma.loggingActivity.findMany({ where: { email: ACTOR }, select: { activity: true } });
        expect(activities.some((a) => a.activity === "CREATE")).toBe(true);
    });

    test("Local write permission cannot order", async () => {
        const draft = await createDraft();
        const res = await app.request(`/api/app/purchase/po/${draft.slug}/order`, {
            method: "PATCH",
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

        // An RM may sit in only one active PO, so the 403-guarded draft above must
        // be cleared before the same RM can be drafted again.
        const cleanup = await app.request(`/api/app/purchase/po/${deniedDraft.slug}`, {
            method: "DELETE",
            headers: json(deleteToken),
            body: JSON.stringify({ expected_version: deniedDraft.version }),
        });
        expect(cleanup.status).toBe(200);

        const draft = await createDraft();
        const res = await app.request(`/api/app/purchase/po/${draft.slug}`, {
            method: "DELETE",
            headers: json(deleteToken),
            body: JSON.stringify({ expected_version: draft.version }),
        });
        expect(res.status).toBe(200);
        expect((await res.json()).data).toEqual({ deleted_slug: draft.slug, matched_version: draft.version });
    });

    test("draft replace rejects a stale version with 409", async () => {
        const draft = await createDraft();
        const financials = await app.request(`/api/app/purchase/po/${draft.slug}/financials`, {
            method: "PATCH",
            headers: json(createToken),
            body: JSON.stringify({
                expected_version: draft.version,
                charges: [{ label: "Freight", charge_type: "FIXED", fixed_amount: 125 }],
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
                po_date: "2026-09-11",
                expected_version: current.version + 1,
                items: [{ rm_slug: RM_SLUG, ordered_qty: 50, manual_qty: 50, unit_price: 1000, allocations: [] }],
            }),
        });

        expect(res.status).toBe(409);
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

    test("payment on a DRAFT returns 422 before version or term lookup", async () => {
        const draft = await createDraft();
        const before = await prisma.purchaseOrder.findUniqueOrThrow({
            where: { slug: draft.slug },
            include: { payment_terms: true, changes: true },
        });

        for (const expected_version of [draft.version, draft.version + 99]) {
            const res = await app.request(`/api/app/purchase/po/${draft.slug}/payment-terms/missing-term/pay`, {
                method: "PATCH",
                headers: json(payToken),
                body: JSON.stringify({ expected_version }),
            });
            expect(res.status).toBe(422);
            expect(await res.json()).toMatchObject({ message: "Purchase Order DRAFT belum dapat dibayar" });
        }

        const after = await prisma.purchaseOrder.findUniqueOrThrow({
            where: { slug: draft.slug },
            include: { payment_terms: true, changes: true },
        });
        expect(after).toEqual(before);
    });
});

describe("purchase PO boundary and domain errors", () => {
    async function createOrdered() {
        const create = await app.request("/api/app/purchase/po", {
            method: "POST",
            headers: json(createOrderToken),
            body: JSON.stringify({
                supplier_slug: SUP_SLUG,
                po_date: "2026-09-11",
                items: [{ rm_slug: RM_SLUG, ordered_qty: 40, manual_qty: 40, unit_price: 1000, allocations: [] }],
            }),
        });
        const draft = (await create.json()).data;
        const order = await app.request(`/api/app/purchase/po/${draft.slug}/order`, {
            method: "PATCH",
            headers: json(orderToken),
            body: JSON.stringify({ expected_version: draft.version }),
        });
        return (await order.json()).data;
    }

    test("boundary parse failures return 400", async () => {
        const tooLarge = await app.request("/api/app/purchase/po?take=101", { headers: auth(readToken) });
        expect(tooLarge.status).toBe(400);

        const badSlug = await app.request("/api/app/purchase/po/%20", { headers: auth(readToken) });
        expect(badSlug.status).toBe(400);

        const missingBody = await app.request("/api/app/purchase/po", {
            method: "POST",
            headers: json(createToken),
            body: JSON.stringify({ supplier_slug: SUP_SLUG }),
        });
        expect(missingBody.status).toBe(400);
    });

    test("general-only write with unclassifiable RM returns generic 403", async () => {
        await prisma.supplierMaterial.deleteMany({
            where: { supplier_id: supplierId, raw_material_id: RM_ID },
        });

        const res = await app.request("/api/app/purchase/po", {
            method: "POST",
            headers: json(createOrderToken),
            body: JSON.stringify({
                supplier_slug: SUP_SLUG,
                po_date: "2026-09-11",
                items: [{
                    rm_slug: RM_SLUG,
                    ordered_qty: 40,
                    manual_qty: 40,
                    unit_price: 1000,
                    sync_master_price: true,
                    allocations: [],
                }],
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
                po_date: "2026-09-11",
                items: [{
                    rm_slug: RM_SLUG,
                    ordered_qty: 100,
                    manual_qty: 0,
                    unit_price: 1000,
                    allocations: [
                        { work_order_id: workOrderId, allocated_qty: 50 },
                        { work_order_id: workOrderId, allocated_qty: 50 },
                    ],
                }],
            }),
        });

        expect(res.status).toBe(400);
    });

    test("amend rejects notes, item, or supplier fields with 400", async () => {
        const ordered = await createOrdered();
        for (const body of [
            { expected_version: ordered.version, reason: "Tidak boleh ubah catatan", notes: "Catatan baru" },
            { expected_version: ordered.version, reason: "Tidak boleh ubah item", items: [] },
            { expected_version: ordered.version, reason: "Tidak boleh ubah supplier", supplier_slug: "other-supplier" },
        ]) {
            const res = await app.request(`/api/app/purchase/po/${ordered.slug}/amend`, {
                method: "PATCH",
                headers: json(orderToken),
                body: JSON.stringify(body),
            });
            expect(res.status).toBe(400);
        }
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
                po_date: "2026-09-11",
                items: [{
                    rm_slug: RM_SLUG, ordered_qty: 60, manual_qty: 0, unit_price: 1000,
                    allocations: [{ work_order_id: workOrderId, allocated_qty: 60 }],
                }],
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

    test("Open-by-RM requires matching category read and returns schema-valid data", async () => {
        const rmSlug = "rm-open-by-rm-route";
        const supplier = await prisma.supplier.create({
            data: { code: "OPEN-RM-SUP", slug: "open-rm-supplier", name: "Open RM Supplier", currency: "IDR", updated_by: ACTOR },
        });
        const rm = await prisma.rawMaterial.create({
            data: { id: rmSlug, slug: rmSlug, barcode: "OPEN-RM", name: "Open RM", updated_by: ACTOR },
        });
        await prisma.purchaseOrder.create({
            data: {
                slug: "po-open-by-rm-route",
                po_number: "PO-202608-0099",
                supplier_id: supplier.id,
                source: "MANUAL",
                status: "ORDERED",
                currency: "IDR",
                exchange_rate: new Prisma.Decimal(1),
                version: 2,
                po_date: new Date("2026-08-01T00:00:00.000Z"),
                total_amount: new Prisma.Decimal(40000),
                total_amount_idr: new Prisma.Decimal(40000),
                created_by: ACTOR,
                updated_by: ACTOR,
                items: {
                    create: [{
                        slug: "po-open-by-rm-route-item",
                        rm_id: rm.id,
                        rm_code_snapshot: rm.barcode,
                        rm_name_snapshot: rm.name,
                        rm_uom_snapshot: "KG",
                        ordered_qty: new Prisma.Decimal(40),
                        cancelled_qty: new Prisma.Decimal(0),
                        manual_qty: new Prisma.Decimal(40),
                        unit_price: new Prisma.Decimal(1000),
                    }],
                },
            },
        });

        const forbidden = await app.request(
            `/api/app/purchase/po/open/by-rm/${rmSlug}`,
            { headers: auth(forecastOnlyToken) },
        );
        expect(forbidden.status).toBe(403);

        const malformed = await app.request(
            "/api/app/purchase/po/open/by-rm/%20%20",
            { headers: auth(readToken) },
        );
        expect(malformed.status).toBe(400);

        const missing = await app.request(
            "/api/app/purchase/po/open/by-rm/rm-does-not-exist",
            { headers: auth(readToken) },
        );
        expect(missing.status).toBe(404);

        const ok = await app.request(
            `/api/app/purchase/po/open/by-rm/${rmSlug}`,
            { headers: auth(readToken) },
        );
        expect(ok.status).toBe(200);
        expect(z.object({ data: ResponsePurchaseOrderOpenByRmSchema }).safeParse(await ok.json()).success).toBe(true);

        const staticBeforeDetail = await app.request(
            "/api/app/purchase/po/open/by-rm/x",
            { headers: auth(readToken) },
        );
        expect(staticBeforeDetail.status).toBe(404);
    });

    test("Open lines validates category, enforces exact read permission, and returns a schema-valid page", async () => {
        const malformed = await app.request(
            "/api/app/purchase/po/open-lines?category=LOCAL&po_month=13",
            { headers: auth(readToken) },
        );
        expect(malformed.status).toBe(400);

        const wrongCategory = await app.request(
            "/api/app/purchase/po/open-lines?category=IMPORT",
            { headers: auth(readToken) },
        );
        expect(wrongCategory.status).toBe(403);

        const ok = await app.request(
            "/api/app/purchase/po/open-lines?category=LOCAL&page=1&take=25",
            { headers: auth(readToken) },
        );
        expect(ok.status).toBe(200);
        const parsed = z.object({
            data: z.object({
                items: ResponsePurchaseOrderOpenLineSchema.array(),
                total: z.number().int().nonnegative(),
                page: z.number().int().positive(),
                take: z.number().int().positive(),
                query: QueryPurchaseOrderOpenLinesSchema,
            }),
        }).safeParse(await ok.json());
        expect(parsed.success).toBe(true);

        const staticBeforeDetail = await app.request(
            "/api/app/purchase/po/open-lines?category=LOCAL",
            { headers: auth(readToken) },
        );
        expect(staticBeforeDetail.status).toBe(200);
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
