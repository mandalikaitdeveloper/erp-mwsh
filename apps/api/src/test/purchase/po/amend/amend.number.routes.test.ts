import { afterAll, afterEach, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import { ResponsePurchaseOrderSchema } from "@erp/shared/purchase/po/po.schema";
import app from "../../../../app.js";
import prisma from "../../../../config/prisma.js";
import { encryptAccess } from "../../../../lib/paseto.js";
import { TEST_STAFF_ID } from "../../../setup.js";
import { createDraft } from "../../../../modules/application/purchase/po/po.service.js";
import { approveAndClearChoices, completeDraftForGate, submitCompleteDraft } from "../po-gate.fixture.js";
import type { RequestUser } from "../../../../types/index.js";

// T10: the amend route with the PO date and number change. 401, AC17 (403 other category), AC22
// (409 on po_number), AC25 (blank reason refused, activity log row), AC27/AB2 (parallel stale).

const RUN = Date.now().toString(36).slice(-6);
const PREFIX = `anr-${RUN}-`;
const RM_ID = `${PREFIX}rm`;
const CODE = `ANR${RUN}`.slice(0, 15);
const FRAGRANCE_CODE = `ANF${RUN}`.slice(0, 15);
const ACTOR = "number-route@test.local";
const system: RequestUser = { id: "system", role: "staff", perms: [], email: ACTOR, is_system: true };
const NOVEMBER_25 = new Date("2026-11-25T03:00:00Z");

let supplierId = 0;
let fragranceSupplierId = 0;
let amendToken = "";
let writeToken = "";
let otherCategoryToken = "";

const staff = (perms: string[], email: string) => encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email });

async function cleanup(): Promise<void> {
    const suppliers = await prisma.supplier.findMany({ where: { code: { in: [CODE, FRAGRANCE_CODE] } }, select: { id: true } });
    const poIds = (await prisma.purchaseOrder.findMany({ where: { supplier_id: { in: suppliers.map((row) => row.id) } }, select: { id: true } })).map((po) => po.id);
    await prisma.qCIncoming.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseApproval.deleteMany({ where: { purchase_order_id: { in: poIds } } });
    await prisma.purchaseOrderChange.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.pOWorkOrderAllocation.deleteMany({ where: { po_item: { po_id: { in: poIds } } } });
    await prisma.purchaseOrderItem.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrderPaymentTerm.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrderCharge.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrder.deleteMany({ where: { id: { in: poIds } } });
    await prisma.supplierMaterial.deleteMany({ where: { raw_material_id: { startsWith: PREFIX } } });
    await prisma.rawMaterial.deleteMany({ where: { id: { startsWith: PREFIX } } });
    await prisma.supplier.deleteMany({ where: { code: { in: [CODE, FRAGRANCE_CODE] } } });
    await prisma.loggingActivity.deleteMany({ where: { email: { startsWith: "number-route" } } });
    await prisma.purchaseDocumentSequence.deleteMany({ where: { document_type: "PO", period_key: { in: ["202610", "202611"] } } });
}

beforeEach(async () => {
    setSystemTime(NOVEMBER_25);
    await cleanup();
    const supplier = await prisma.supplier.create({ data: { code: CODE, slug: `${PREFIX}sup`, name: `ANR ${RUN}`, source: "LOCAL", currency: "IDR" } });
    supplierId = supplier.id;
    const fragrance = await prisma.supplier.create({ data: { code: FRAGRANCE_CODE, slug: `${PREFIX}frag`, name: `ANF ${RUN}`, source: "LOCAL", currency: "IDR", is_fragrance: true } });
    fragranceSupplierId = fragrance.id;
    await prisma.rawMaterial.create({ data: { id: RM_ID, slug: RM_ID, barcode: RM_ID, name: `RM ${RM_ID}`, is_others: false } });
    await prisma.supplierMaterial.createMany({ data: [
        { supplier_id: supplierId, currency: "IDR", raw_material_id: RM_ID, unit_price: 1000, min_buy: 1, lead_time: 7, is_preferred: true },
        { supplier_id: fragranceSupplierId, currency: "IDR", raw_material_id: RM_ID, unit_price: 1000, min_buy: 1, lead_time: 7, is_preferred: false },
    ] });
    amendToken = await staff(["purchase:po:local:amend", "purchase:po:local:read"], "number-route-amend@test.local");
    writeToken = await staff(["purchase:po:local:write", "purchase:po:local:read"], "number-route-write@test.local");
    otherCategoryToken = await staff(["purchase:po:import:amend", "purchase:po:import:read"], "number-route-import@test.local");
});

afterEach(async () => {
    await cleanup();
    setSystemTime();
});
afterAll(() => { setSystemTime(); });

const isoDate = (value: string): Date => new Date(`${value}T00:00:00.000Z`);
const manualLine = { rm_slug: RM_ID, ordered_qty: 5, manual_qty: 5, manual_reason: "Stok cadangan", unit_price: 1000, allocations: [] };

async function orderedManualPo(supplierSlug: string, poDate: string): Promise<{ slug: string; version: number; po_number: string | null }> {
    const draft = await createDraft({ supplier_slug: supplierSlug, po_date: isoDate(poDate), items: [manualLine] } as never, system, undefined, ACTOR);
    await completeDraftForGate(draft.slug);
    const submitted = await submitCompleteDraft(draft.slug, { expected_version: 1 }, system, "number-route-submitter@test.local");
    await approveAndClearChoices(draft.slug, { expected_version: submitted.version }, system, "number-route-approver@test.local");
    const stored = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: draft.slug }, select: { version: true, po_number: true } });
    return { slug: draft.slug, ...stored };
}

const seedSequence = (periodKey: string, nextValue: number) => prisma.purchaseDocumentSequence.create({ data: { document_type: "PO", period_key: periodKey, next_value: nextValue } });
const storedPo = (slug: string) =>
    prisma.purchaseOrder.findUniqueOrThrow({ where: { slug }, select: { po_number: true, po_date: true, version: true } });

const amendRequest = (token: string | null, slug: string, body: unknown) => app.request(`/api/app/purchase/po/${slug}/amend`, {
    method: "PATCH",
    headers: { "content-type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
});
type ErrorEnvelope = { code?: string; message?: string; details?: unknown };
type SuccessEnvelope = { data?: unknown };

describe("PATCH /:slug/amend — auth and scope", () => {
    test("401 without a token", async () => {
        const po = await orderedManualPo(`${PREFIX}sup`, "2026-11-03");

        const res = await amendRequest(null, po.slug, { expected_version: po.version, reason: "Geser", po_date: "2026-10-15" });

        expect(res.status).toBe(401);
        const stored = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: po.slug }, select: { po_date: true, version: true } });
        expect([stored.po_date.toISOString().slice(0, 10), stored.version]).toEqual(["2026-11-03", po.version]);
    });

    test("AC17: a local amend key cannot change a fragrance PO (403)", async () => {
        const po = await orderedManualPo(`${PREFIX}frag`, "2026-11-03");

        const res = await amendRequest(amendToken, po.slug, { expected_version: po.version, reason: "Geser", po_date: "2026-10-15" });

        expect(res.status).toBe(403);
        expect(((await res.json()) as ErrorEnvelope).code).toBe("FORBIDDEN");
        const stored = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: po.slug }, select: { po_date: true, version: true, po_number: true } });
        expect([stored.po_date.toISOString().slice(0, 10), stored.version, stored.po_number]).toEqual(["2026-11-03", po.version, po.po_number]);
    });
});

describe("PATCH /:slug/amend — status codes", () => {
    test("AC22: a number held by another PO is 409 with the field po_number", async () => {
        await prisma.purchaseDocumentSequence.create({ data: { document_type: "PO", period_key: "202610", next_value: 5 } });
        const holder = await orderedManualPo(`${PREFIX}sup`, "2026-10-31");
        expect(holder.po_number).toBe("PO-202610-000005");
        const po = await orderedManualPo(`${PREFIX}sup`, "2026-11-03");

        const res = await amendRequest(amendToken, po.slug, { expected_version: po.version, reason: "Pinjam nomor", po_date: "2026-10-15", po_number: "PO-202610-000005" });

        expect(res.status).toBe(409);
        expect(await res.json()).toMatchObject({
            code: "PURCHASE_ORDER_NUMBER_TAKEN",
            message: "Nomor PO sudah dipakai",
            details: [{ path: ["po_number"], message: "Nomor PO sudah dipakai" }],
        });
        const stored = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: po.slug }, select: { po_number: true, po_date: true } });
        expect([stored.po_number, stored.po_date.toISOString().slice(0, 10)]).toEqual([po.po_number, "2026-11-03"]);
    });

    test("AC25: an empty or blank reason is refused by the shared schema and writes nothing", async () => {
        const po = await orderedManualPo(`${PREFIX}sup`, "2026-11-03");
        const activityBefore = await prisma.loggingActivity.count({ where: { email: "number-route-amend@test.local" } });

        // AC25 (CODE be r1 F1): the shared schema owns the constraint, so the route answers 400 on `reason`.
        for (const reason of ["", "   "]) {
            const res = await amendRequest(amendToken, po.slug, { expected_version: po.version, reason, po_date: "2026-10-15" });

            expect(res.status).toBe(400);
            const body = (await res.json()) as ErrorEnvelope & { details?: Array<{ path?: unknown; message?: string }> };
            expect(body.code).toBe("VALIDATION_ERROR");
            expect(body.details ?? []).toContainEqual(expect.objectContaining({ path: ["reason"], message: "Catatan amend wajib diisi" }));
        }
        const stored = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: po.slug }, select: { po_date: true, version: true, po_number: true } });
        expect([stored.po_date.toISOString().slice(0, 10), stored.version, stored.po_number]).toEqual(["2026-11-03", po.version, po.po_number]);
        expect(await prisma.loggingActivity.count({ where: { email: "number-route-amend@test.local" } })).toBe(activityBefore);
    });

    test("AC25: a valid change answers 200, the shared detail schema parses, and the activity log names it", async () => {
        const po = await orderedManualPo(`${PREFIX}sup`, "2026-11-03");

        const res = await amendRequest(amendToken, po.slug, { expected_version: po.version, reason: "PO Open Oktober", po_date: "2026-10-15" });

        expect(res.status).toBe(200);
        const data = ((await res.json()) as SuccessEnvelope).data;
        expect(ResponsePurchaseOrderSchema.safeParse(data).success).toBe(true);
        expect(ResponsePurchaseOrderSchema.parse(data)).toMatchObject({ po_number: "PO-202610-000001", version: po.version + 1 });
        const activity = await prisma.loggingActivity.findFirstOrThrow({
            where: { email: "number-route-amend@test.local", activity: "UPDATE" }, orderBy: { id: "desc" },
        });
        expect(activity.description).toContain(`Purchase Order di-amend ${po.slug}`);
        expect(activity.description).toContain("nomor PO-202611-000001→PO-202610-000001");
        const change = await prisma.purchaseOrderChange.findFirstOrThrow({ where: { po: { slug: po.slug }, type: "AMENDED" } });
        expect(change).toMatchObject({ reason: "PO Open Oktober", created_by: "number-route-amend@test.local", before: { po_date: "2026-11-03T00:00:00.000Z" }, after: { po_date: "2026-10-15T00:00:00.000Z" } });
    });

    test("six-digit AC10: a six-digit manual number is saved and the month sequence moves at least above it", async () => {
        await seedSequence("202611", 125);
        const po = await orderedManualPo(`${PREFIX}sup`, "2026-11-20");
        expect(po.po_number).toBe("PO-202611-000125");

        const res = await amendRequest(amendToken, po.slug, { expected_version: po.version, reason: "Nomor dari kantor", po_number: "PO-202611-000200" });

        expect(res.status).toBe(200);
        const data = ((await res.json()) as SuccessEnvelope).data;
        expect(ResponsePurchaseOrderSchema.parse(data).po_number).toBe("PO-202611-000200");
        const sequence = await prisma.purchaseDocumentSequence.findUniqueOrThrow({
            where: { document_type_period_key: { document_type: "PO", period_key: "202611" } },
        });
        expect(sequence.next_value).toBeGreaterThanOrEqual(201);
    });

    test("six-digit AC11: a short manual number is 400 VALIDATION_ERROR on po_number and changes nothing", async () => {
        const po = await orderedManualPo(`${PREFIX}sup`, "2026-11-03");

        const res = await amendRequest(amendToken, po.slug, { expected_version: po.version, reason: "Salah format", po_number: "PO-202611-0200" });

        expect(res.status).toBe(400);
        const body = (await res.json()) as ErrorEnvelope & { details?: Array<{ path?: unknown; message?: string }> };
        expect(body.code).toBe("VALIDATION_ERROR");
        expect(body.details ?? []).toContainEqual(expect.objectContaining({ path: ["po_number"], message: "Format nomor PO: PO-YYYYMM-NNNNNN" }));
        expect((await storedPo(po.slug)).po_number).toBe(po.po_number);
    });

    test("six-digit AB2: a four-digit manual number is 400 VALIDATION_ERROR on po_number and changes nothing", async () => {
        const po = await orderedManualPo(`${PREFIX}sup`, "2026-11-03");

        const res = await amendRequest(amendToken, po.slug, { expected_version: po.version, reason: "Format lama", po_number: "PO-202611-0123" });

        expect(res.status).toBe(400);
        const body = (await res.json()) as ErrorEnvelope & { details?: Array<{ path?: unknown; message?: string }> };
        expect(body.code).toBe("VALIDATION_ERROR");
        expect(body.details ?? []).toContainEqual(expect.objectContaining({ path: ["po_number"], message: "Format nomor PO: PO-YYYYMM-NNNNNN" }));
        const stored = await storedPo(po.slug);
        expect([stored.po_number, stored.version]).toEqual([po.po_number, po.version]);
    });

    test("six-digit AC15: a RECEIVED PO refuses the six-digit number with 422 and keeps its four-digit number", async () => {
        const po = await orderedManualPo(`${PREFIX}sup`, "2026-10-31");
        await prisma.purchaseOrder.update({ where: { slug: po.slug }, data: { po_number: "PO-202610-0050", status: "RECEIVED" } });

        const res = await amendRequest(amendToken, po.slug, { expected_version: po.version, reason: "Nomor enam digit", po_number: "PO-202610-000050" });

        expect(res.status).toBe(422);
        const blocked = "Tanggal dan nomor PO hanya bisa diubah saat status Ordered.";
        expect(await res.json()).toMatchObject({ message: blocked, details: [{ path: ["po_number"], message: blocked }] });
        expect((await storedPo(po.slug)).po_number).toBe("PO-202610-0050");
    });

    test("six-digit AC16: a six-digit number equal to another PO's current four-digit number is 409", async () => {
        const holder = await orderedManualPo(`${PREFIX}sup`, "2026-11-03");
        await prisma.purchaseOrder.update({ where: { slug: holder.slug }, data: { po_number: "PO-202611-0123" } });
        const po = await orderedManualPo(`${PREFIX}sup`, "2026-11-20");

        const res = await amendRequest(amendToken, po.slug, { expected_version: po.version, reason: "Nomor sama", po_number: "PO-202611-000123" });

        expect(res.status).toBe(409);
        expect(await res.json()).toMatchObject({
            code: "PURCHASE_ORDER_NUMBER_TAKEN",
            message: "Nomor PO sudah dipakai",
            details: [{ path: ["po_number"], message: "Nomor PO sudah dipakai" }],
        });
        expect((await storedPo(po.slug)).po_number).toBe(po.po_number);
    });

    test("six-digit AC17: a six-digit number equal to another PO's retired four-digit number is 409", async () => {
        const first = await orderedManualPo(`${PREFIX}sup`, "2026-11-03");
        await prisma.purchaseOrder.update({ where: { slug: first.slug }, data: { po_number: "PO-202611-0124" } });
        // The same PO takes the six-digit form of another value, so 0124 becomes a retired number.
        const moved = await amendRequest(amendToken, first.slug, { expected_version: first.version, reason: "Nomor baru", po_number: "PO-202611-000125" });
        expect(moved.status).toBe(200);
        const po = await orderedManualPo(`${PREFIX}sup`, "2026-11-20");

        const res = await amendRequest(amendToken, po.slug, { expected_version: po.version, reason: "Nomor lama", po_number: "PO-202611-000124" });

        expect(res.status).toBe(409);
        expect(await res.json()).toMatchObject({
            code: "PURCHASE_ORDER_NUMBER_TAKEN",
            message: "Nomor PO sudah dipakai",
            details: [{ path: ["po_number"], message: "Nomor PO sudah dipakai" }],
        });
        expect((await storedPo(po.slug)).po_number).toBe(po.po_number);
    });

    test("six-digit AC21: an amend of a legacy number answers 200 and the detail reads its audit (BR5)", async () => {
        const po = await orderedManualPo(`${PREFIX}sup`, "2026-11-03");
        await prisma.purchaseOrder.update({
            where: { slug: po.slug },
            data: { po_number: "POI20261003001", po_date: isoDate("2026-10-03") },
        });
        const stored = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: po.slug }, select: { id: true, version: true } });

        const res = await amendRequest(amendToken, po.slug, {
            expected_version: stored.version, reason: "Nomor lama ke enam digit", po_number: "PO-202610-000013",
        });

        expect(res.status).toBe(200);
        const data = ((await res.json()) as SuccessEnvelope).data;
        expect(ResponsePurchaseOrderSchema.parse(data).po_number).toBe("PO-202610-000013");
        const retired = await prisma.purchaseOrderNumber.findUniqueOrThrow({ where: { po_number: "POI20261003001" } });
        expect([retired.po_id, retired.current_po_id, retired.retired_at !== null]).toEqual([stored.id, null, true]);
        const current = await prisma.purchaseOrderNumber.findUniqueOrThrow({ where: { po_number: "PO-202610-000013" } });
        expect(current.current_po_id).toBe(stored.id);

        const detail = await app.request(`/api/app/purchase/po/${po.slug}`, {
            headers: { Authorization: `Bearer ${amendToken}` },
        });

        expect(detail.status).toBe(200);
        const parsed = ResponsePurchaseOrderSchema.parse(((await detail.json()) as SuccessEnvelope).data);
        const entry = parsed.timeline?.find((row) => row.type === "AMENDED");
        expect(entry).toMatchObject({ before: { po_number: "POI20261003001" }, after: { po_number: "PO-202610-000013" } });
    });

    test("AC27, AB2: two parallel changes on one version give one 200 and one stale 409", async () => {
        const po = await orderedManualPo(`${PREFIX}sup`, "2026-11-03");

        const [first, second] = await Promise.all([
            amendRequest(amendToken, po.slug, { expected_version: po.version, reason: "Geser", po_date: "2026-10-15" }),
            amendRequest(amendToken, po.slug, { expected_version: po.version, reason: "Geser", po_date: "2026-10-16" }),
        ]);

        const statuses = [first.status, second.status].sort();
        expect(statuses).toEqual([200, 409]);
        const loser = first.status === 409 ? first : second;
        expect(await loser.json()).toMatchObject({ code: "STALE_PURCHASE_ORDER_VERSION" });
        const stored = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: po.slug }, select: { version: true, po_date: true } });
        expect(stored.version).toBe(po.version + 1);
        expect(["2026-10-15", "2026-10-16"]).toContain(stored.po_date.toISOString().slice(0, 10));
        expect(await prisma.purchaseOrderNumber.count({ where: { po_id: (await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: po.slug }, select: { id: true } })).id } })).toBe(2);
    });

    test("AB5: a po_number in the draft replace body does not write it", async () => {
        const draft = await createDraft({ supplier_slug: `${PREFIX}sup`, po_date: isoDate("2026-11-03"), items: [manualLine] } as never, system, undefined, ACTOR);

        const res = await app.request(`/api/app/purchase/po/${draft.slug}`, {
            method: "PUT",
            headers: { "content-type": "application/json", Authorization: `Bearer ${writeToken}` },
            body: JSON.stringify({ supplier_slug: `${PREFIX}sup`, po_date: "2026-11-04", items: [manualLine], expected_version: 1, po_number: "PO-202611-000099" }),
        });

        expect(res.status).toBe(200);
        const stored = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: draft.slug }, select: { po_number: true, po_date: true } });
        expect([stored.po_number, stored.po_date.toISOString().slice(0, 10)]).toEqual([null, "2026-11-04"]);
        expect(await prisma.purchaseOrderNumber.count({ where: { po_number: "PO-202611-000099" } })).toBe(0);
    });
});
