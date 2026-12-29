import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, setSystemTime, spyOn, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { z } from "zod";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { createDraft, detail } from "../../../modules/application/purchase/po/po.service.js";
import { amendNowForTest } from "../../fixtures/revision.js";
import { addToDraft } from "../../../modules/application/purchase/po/candidates/candidates.service.js";
import { ResponsePurchaseOrderSchema } from "@erp/shared/purchase/po/po.schema";
import type { RequestUser } from "../../../types/index.js";
import { addPeriodMonths, currentPeriodMonth } from "@erp/shared/lib/period-month";
import { TEST_STAFF_ID } from "../../setup.js";
import { approvePurchaseOrderData, completeDraftForGate, submitCompleteDraft, submitPurchaseOrderData } from "./po-gate.fixture.js";
import { poItemFixture, type PoItemRef } from "./po-item.fixture.js";
import { cleanupUnitFixtures } from "../../forecast/sign-off/sign-off.fixtures.js";
import { useApprovalRelease } from "../../fixtures/recommendation-release.js";

// L1-R2-F1 (N9): a new "Tambah ke PO" request answers 503 before the release, so these tests run in the released state.
useApprovalRelease();

// T9: the detail read path of the new response fields (N3): item_extras with wo_open_qty (AC28, D09),
// completeness_missing, amend_choice_changes (AC34), manual_reason kept by the candidate rebuild
// (AC30) and by a replace from the editor (AC36), and the AC20 rows of GET /po, /po/:slug, /po/approvals.

const RUN = Date.now().toString(36).slice(-6);
const CODE = `PDX${RUN}`;
const SLUG = `pdx-${RUN}`;
const ACTOR = "pdx@test.local";
// A seeded approver (setup.ts LEGACY_PO_APPROVER_EMAILS) passes the Position hierarchy.
const APPROVER = "approver@test.local";
const fixture = poItemFixture(`PDX${RUN}-`);
const RM_ITEMS: PoItemRef[] = [];
const system: RequestUser = { id: "system", role: "staff", perms: [], email: ACTOR, is_system: true };
// CODE be r2 F4 (plan N5): every WO month, period key, and draft date comes from this instant.
const FIXED_NOW = new Date("2026-11-15T03:00:00.000Z");
const BUSINESS_PERIOD = currentPeriodMonth(FIXED_NOW);
const BUSINESS_YEAR = Number(BUSINESS_PERIOD.slice(0, 4));
const BUSINESS_MONTH = Number(BUSINESS_PERIOD.slice(5, 7));
const listEnvelope = z.object({ status: z.literal("success"), data: z.object({ items: z.array(ResponsePurchaseOrderSchema) }) });
const detailEnvelope = z.object({ status: z.literal("success"), data: ResponsePurchaseOrderSchema });
const workOrderIds: number[] = [];
let supplierId = 0;
let readToken = "";
let writeToken = "";
let approveToken = "";
let noPermToken = "";

async function cleanup(): Promise<void> {
    const pos = await prisma.purchaseOrder.findMany({ where: { supplier: { code: CODE } }, select: { id: true } });
    const poIds = pos.map((po) => po.id);
    await prisma.purchaseCandidateDraftRequest.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrderDecisionRequest.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrderSignedDocument.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrderRevision.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseApproval.deleteMany({ where: { purchase_order_id: { in: poIds } } });
    await prisma.purchaseTrackingPoEta.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrderChange.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.pOWorkOrderAllocation.deleteMany({ where: { po_item: { po_id: { in: poIds } } } });
    await prisma.purchaseOrderItem.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrderPaymentTerm.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrderCharge.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrder.deleteMany({ where: { id: { in: poIds } } });
    await fixture.cleanup();
    await prisma.supplier.deleteMany({ where: { code: CODE } });
    await prisma.warehouse.deleteMany({ where: { slug: SLUG } });
    await prisma.loggingActivity.deleteMany({ where: { email: { in: [ACTOR, APPROVER] } } });
}

// CODE be r2 F4 (plan N5): the clock is fixed, never the wall time.
beforeAll(() => { setSystemTime(FIXED_NOW); });
beforeAll(async () => {
    const staff = (perms: string[], email = ACTOR) => encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email });
    readToken = await staff(["purchase:po:local:read"]);
    writeToken = await staff(["purchase:po:local:read", "purchase:po:local:write"]);
    approveToken = await staff(["purchase:po:local:approve"], APPROVER);
    // No PO read key at all: a read key of another category still lists (filtered), so it is not a 403.
    noPermToken = await staff(["warehouse:read"]);
});
afterEach(async () => { await cleanupUnitFixtures(); });
beforeEach(async () => {
    await cleanup();
    workOrderIds.length = 0;
    const supplier = await prisma.supplier.create({ data: { code: CODE, slug: SLUG, name: `PDX ${RUN}`, source: "LOCAL", currency: "IDR" } });
    supplierId = supplier.id;
    RM_ITEMS.length = 0;
    for (const index of [0, 1, 2]) {
        const item = await fixture.createItem(`PDX${RUN}-${index}`);
        RM_ITEMS.push(item);
        await fixture.linkSupplier(item.id, supplier.id, 1000);
        const wo = await fixture.createWorkOrder(item.id, BUSINESS_MONTH, BUSINESS_YEAR, 100);
        workOrderIds.push(wo.id);
    }
    await prisma.warehouse.create({ data: { slug: SLUG, name: `PDX ${RUN}`, type: ["RAW_MATERIAL"], updated_by: ACTOR } });
});
afterEach(cleanup);
afterAll(async () => { setSystemTime(); await cleanup(); });

const nextMonth = () => new Date(`${addPeriodMonths(BUSINESS_PERIOD, 1)}-15T00:00:00.000Z`);
const woLine = (index: number, qty: number, extra: Record<string, unknown> = {}) => ({
    item_id: RM_ITEMS[index]!.id, unit_id: RM_ITEMS[index]!.unitId, ordered_qty: qty, manual_qty: 0, unit_price: 1000,
    allocations: [{ work_order_id: workOrderIds[index]!, allocated_qty: qty }], ...extra,
});
const draftOf = (lines: ReturnType<typeof woLine>[], poDate = FIXED_NOW) =>
    createDraft({ supplier_slug: SLUG, destination_warehouse_slug: SLUG, po_date: poDate, items: lines } as never, system, undefined, ACTOR);
/**
 * Legacy data: a draft that allocates `qty` of the WO but is dated in another month. BR2 (T7) pins a
 * new Work Order-backed draft to the WO month, so a fixture that needs an earlier allocation of the
 * same WO in another month writes the rows directly.
 */
async function legacyAllocatingDraft(index: number, qty: number, poDate: Date): Promise<string> {
    const po = await prisma.purchaseOrder.create({
        data: {
            slug: `${SLUG}-legacy-${index}`, supplier_id: supplierId, source: "FORECAST_WORK_ORDER",
            status: "DRAFT", currency: "IDR", exchange_rate: 1, po_date: poDate,
            total_amount: qty * 1000, total_amount_idr: qty * 1000,
            supplier_payable_amount: qty * 1000, supplier_payable_amount_idr: qty * 1000,
            created_by: ACTOR, updated_by: ACTOR,
        },
    });
    const item = await prisma.purchaseOrderItem.create({
        data: {
            slug: `${po.slug}-item`, po_id: po.id, item_id: RM_ITEMS[index]!.id, item_type: "RM",
            unit_id: RM_ITEMS[index]!.unitId, item_unit_ratio_n: 1, item_unit_ratio_d: 1,
            rm_code_snapshot: RM_ITEMS[index]!.sku, rm_name_snapshot: RM_ITEMS[index]!.sku, ordered_qty: qty, manual_qty: 0, unit_price: 1000,
        },
    });
    await prisma.pOWorkOrderAllocation.create({
        data: { work_order_id: workOrderIds[index]!, po_item_id: item.id, allocated_qty: qty, created_by: ACTOR },
    });
    return po.slug;
}
const json = (token: string) => ({ Authorization: `Bearer ${token}`, "Content-Type": "application/json" });

describe("AC28 / D09: item_extras.wo_open_qty", () => {
    // PU1 T10 (BR6): a line above its allocation (manual_qty 10) needs a note, so the gate lists the key now.
    test("WO 100 with 30 on another PO gives wo_open_qty 70; the gate lists the reason for a line of 80 above its allocation", async () => {
        await legacyAllocatingDraft(0, 30, nextMonth());
        const at80 = await draftOf([woLine(0, 70)]);
        // 70 + 30 fills the WO; move the line to 80 directly, as a manual quantity of 10 would.
        await prisma.purchaseOrderItem.updateMany({ where: { po: { slug: at80.slug } }, data: { ordered_qty: 80, manual_qty: 10 } });

        const response = await detail(at80.slug, system);

        const itemSlug = response.items?.[0]?.slug ?? "";
        expect(response.item_extras?.[itemSlug]).toEqual({ manual_reason: null, wo_open_qty: 70 });
        expect(response.completeness_missing).toContain(`items[${itemSlug}].manual_reason`);
    });

    test("a line equal to the open WO quantity has no reason gap", async () => {
        await legacyAllocatingDraft(0, 30, nextMonth());
        const at70 = await draftOf([woLine(0, 70)]);

        const response = await detail(at70.slug, system);

        const itemSlug = response.items?.[0]?.slug ?? "";
        expect(response.item_extras?.[itemSlug]?.wo_open_qty).toBe(70);
        expect(response.completeness_missing ?? []).not.toContain(`items[${itemSlug}].manual_reason`);
    });

    test("detail runs the same number of queries for 1 and 3 WO lines", async () => {
        const countQueries = async (slug: string): Promise<number> => {
            const querySpy = spyOn(Client.prototype, "query");
            try {
                await detail(slug, system);
                return querySpy.mock.calls.length;
            } finally {
                querySpy.mockRestore();
            }
        };
        const one = await draftOf([woLine(0, 10)]);
        const oneCount = await countQueries(one.slug);
        await prisma.pOWorkOrderAllocation.deleteMany({ where: { po_item: { po: { slug: one.slug } } } });
        await prisma.purchaseOrderChange.deleteMany({ where: { po: { slug: one.slug } } });
        await prisma.purchaseOrderItem.deleteMany({ where: { po: { slug: one.slug } } });
        await prisma.purchaseOrder.delete({ where: { slug: one.slug } });
        const three = await draftOf([woLine(0, 10), woLine(1, 10), woLine(2, 10)]);

        expect(oneCount).toBeGreaterThan(0);
        expect(await countQueries(three.slug)).toBe(oneCount);
    });
});

describe("completeness_missing", () => {
    test("a complete DRAFT has []; an ORDERED PO has null", async () => {
        const draft = await draftOf([woLine(0, 100)]);
        await completeDraftForGate(draft.slug);
        expect((await detail(draft.slug, system)).completeness_missing).toEqual([]);

        const pending = await submitPurchaseOrderData(draft.slug, { expected_version: 1 }, system, "submitter@test.local");
        expect(pending.completeness_missing).toEqual([]);
        const ordered = await approvePurchaseOrderData(draft.slug, { expected_version: pending.version }, system, APPROVER);
        expect(ordered.completeness_missing).toBeNull();
    });
});

describe("AC34 / BR17: amend_choice_changes", () => {
    test("an amend of vat_exempt false → true is listed with its change time", async () => {
        const draft = await draftOf([woLine(0, 100)]);
        await completeDraftForGate(draft.slug);
        const pending = await submitPurchaseOrderData(draft.slug, { expected_version: 1 }, system, "submitter@test.local");
        const ordered = await approvePurchaseOrderData(draft.slug, { expected_version: pending.version }, system, APPROVER);
        await prisma.purchaseOrder.update({ where: { slug: draft.slug }, data: { vat_exempt: false } });

        await amendNowForTest(draft.slug, { expected_version: ordered.version, reason: "Non-PPN", vat_exempt: true, idempotency_key: crypto.randomUUID() } as never, system, ACTOR);

        const response = await detail(draft.slug, system);
        const change = await prisma.purchaseOrderChange.findFirstOrThrow({ where: { po: { slug: draft.slug }, type: "AMENDED" } });
        expect(response.amend_choice_changes).toEqual([{ change_created_at: change.created_at, field: "vat_exempt", before: false, after: true }]);
    });

    test("a PO without a flag amend has []", async () => {
        const draft = await draftOf([woLine(0, 100)]);
        expect((await detail(draft.slug, system)).amend_choice_changes).toEqual([]);
    });
});

describe("AC30: the candidate add-to-draft rebuild keeps manual_reason", () => {
    test("a stored reason on another line is still stored and returned after add-to-draft", async () => {
        const draft = await draftOf([woLine(0, 80, { manual_qty: 0, manual_reason: "Sisa stok gudang" })]);
        const wo = await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: workOrderIds[1]! } });

        await addToDraft("LOCAL", RM_ITEMS[1]!.id, {
            supplier_slug: SLUG, qty: 10, unit_price: 1000, currency: "IDR",
            work_order_id: wo.id, expected_work_order_version: wo.version, month: wo.month, year: wo.year, idempotency_key: randomUUID(),
        }, system, ACTOR);

        const response = await detail(draft.slug, system);
        const kept = response.items?.find((item) => item.item?.sku === RM_ITEMS[0]?.sku);
        expect(response.items).toHaveLength(2);
        expect(response.item_extras?.[kept?.slug ?? ""]?.manual_reason).toBe("Sisa stok gudang");
    });
});

describe("AC20: GET routes", () => {
    test("GET /po: 401, 403, and 200 with the PO-level fields and null detail-only fields", async () => {
        const draft = await draftOf([woLine(0, 100)]);
        expect((await app.request(`/api/app/purchase/po?supplier_slug=${SLUG}&scope=draft`)).status).toBe(401);
        expect((await app.request(`/api/app/purchase/po?supplier_slug=${SLUG}&scope=draft`, { headers: json(noPermToken) })).status).toBe(403);

        const res = await app.request(`/api/app/purchase/po?supplier_slug=${SLUG}&scope=draft`, { headers: json(readToken) });

        expect(res.status).toBe(200);
        const row = listEnvelope.parse(await res.json()).data.items.find((item) => item.slug === draft.slug);
        expect(row).toMatchObject({
            no_additional_charges: false, vat_exempt: false, published_without_approval: false,
            completeness_missing: null, item_extras: null, amend_choice_changes: null,
        });
    });

    test("GET /po/:slug: 401, 403, 404, and 200 with every new field", async () => {
        const draft = await draftOf([woLine(0, 100)]);
        expect((await app.request(`/api/app/purchase/po/${draft.slug}`)).status).toBe(401);
        expect((await app.request(`/api/app/purchase/po/${draft.slug}`, { headers: json(noPermToken) })).status).toBe(403);
        expect((await app.request(`/api/app/purchase/po/po-pdx-missing-${RUN}`, { headers: json(readToken) })).status).toBe(404);

        const res = await app.request(`/api/app/purchase/po/${draft.slug}`, { headers: json(readToken) });

        expect(res.status).toBe(200);
        const data = detailEnvelope.parse(await res.json()).data;
        const itemSlug = data.items?.[0]?.slug ?? "";
        expect(data).toMatchObject({ no_additional_charges: false, vat_exempt: false, published_without_approval: false, amend_choice_changes: [] });
        expect(data.item_extras).toEqual({ [itemSlug]: { manual_reason: null, wo_open_qty: 100 } });
        expect(Array.isArray(data.completeness_missing)).toBe(true);
    });

    test("GET /po/approvals: 401, 403, and 200 with null detail-only fields", async () => {
        const draft = await draftOf([woLine(0, 100)]);
        // The submitter of po.wo-locks.test.ts, which the seeded approver may decide (hierarchy, SoD).
        await submitCompleteDraft(draft.slug, { expected_version: 1 }, system, "submitter@test.local");
        // Other suites leave pending POs; keep this one first (the inbox sorts submitted_at by updated_at).
        // After any fixture row of this suite, so the inbox lists this PO first (N5: no wall time).
        const later = new Date("2027-01-15T00:00:00.000Z");
        await prisma.purchaseApproval.updateMany({ where: { purchase_order: { slug: draft.slug } }, data: { submitted_at: later } });
        await prisma.purchaseOrder.update({ where: { slug: draft.slug }, data: { updated_at: later } });
        expect((await app.request("/api/app/purchase/po/approvals")).status).toBe(401);
        expect((await app.request("/api/app/purchase/po/approvals", { headers: json(readToken) })).status).toBe(403);

        const res = await app.request("/api/app/purchase/po/approvals?take=100&sort_by=submitted_at&sort_order=desc", { headers: json(approveToken) });

        expect(res.status).toBe(200);
        const row = listEnvelope.parse(await res.json()).data.items.find((item) => item.slug === draft.slug);
        expect(row).toMatchObject({ published_without_approval: false, completeness_missing: null, item_extras: null, amend_choice_changes: null });
    });
});

describe("AC36: replace from the editor keeps manual_reason", () => {
    test("PUT with only the line notes changed and the reason echoed from item_extras keeps the reason", async () => {
        const draft = await draftOf([woLine(0, 80, { manual_reason: "Sisa stok gudang" })]);
        const before = await detail(draft.slug, system);
        const item = before.items?.[0];
        if (!item) throw new Error("draft has no item");

        const res = await app.request(`/api/app/purchase/po/${draft.slug}`, {
            method: "PUT", headers: json(writeToken),
            body: JSON.stringify({
                supplier_slug: SLUG, destination_warehouse_slug: SLUG, po_date: before.po_date, expected_version: before.version,
                items: [{ ...woLine(0, 80), item_slug: item.slug, notes: "Catatan baru", manual_reason: before.item_extras?.[item.slug]?.manual_reason ?? null }],
            }),
        });

        expect(res.status).toBe(200);
        // Replace writes new item rows with new slugs, so read the line back by its new slug.
        const data = detailEnvelope.parse(await res.json()).data;
        const saved = data.items?.[0];
        expect(saved?.notes).toBe("Catatan baru");
        expect(data.item_extras?.[saved?.slug ?? ""]?.manual_reason).toBe("Sisa stok gudang");
    });
});
