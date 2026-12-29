import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { ResponseRecommendationHistoryListSchema, ResponseRecommendationPurchaseTotalsSchema } from "@erp/shared/forecast/recommendation/recommendation.schema";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { env } from "../../../config/env.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { fetchItemWorkOrderPoGapMap, fetchItemWorkOrderUnboughtMap } from "../../../modules/application/forecast/rm/internal/rm-open-po.shared.js";
import type { RmPlanningGroupDTO } from "@erp/shared/forecast/rm/rm-planning.schema";
import { unitsOfWorkOrders } from "../../../modules/application/forecast/internal/sign-off/recommendation-stage.shared.js";
import { useApprovalRelease } from "../../fixtures/recommendation-release.js";
import { cleanupUnitFixtures } from "../../forecast/sign-off/sign-off.fixtures.js";
import { TEST_STAFF_ID } from "../../setup.js";
import { approveRequestInit, completeDraftForGate } from "./po-gate.fixture.js";
import { makeDiscountFixture } from "./po-discount.fixture.js";
import { poItemFixture } from "./po-item.fixture.js";

// PU2 T66 (integration, BE; BR12, BR15, BR16, BR21, BR23; AC19, AC24, AC25, AC31, AC33, AB6): the cross-track proofs that no single
// track shows alone. Each case runs the actions of the supplier-change, split, merge, and submit tracks through the HTTP routes, then
// reads the result through the routes of the read tracks (history, detail, approvals, unit history, unit purchase totals) and the
// two RM Recommendation maps. The service rules and the single-track reads have their own files in this folder.
const PREFIX = "PXT-";
const ACTOR = "pxt-buyer@test.local";
const APPROVER = "pxt-approver@test.local";
const SIGNER = "pxt-signer@test.local";
const fixture = poItemFixture(PREFIX);
const fx = makeDiscountFixture("pxtsc");
const PO = "/api/app/purchase/po";
const UNIT_BASE = "/api/app/forecast/recommendation";
const keys: string[] = [];

// The WO period is three months back, so the "WO belum dibelikan" read (a month before the current business month) sees it.
const periodBack = ((): { month: number; year: number } => {
    const now = new Date();
    const index = now.getUTCFullYear() * 12 + now.getUTCMonth() - 3;
    return { year: Math.floor(index / 12), month: (index % 12) + 1 };
})();
const anchor = ((): { month: number; year: number } => {
    const now = new Date();
    return { year: now.getUTCFullYear(), month: now.getUTCMonth() + 1 };
})();

let writeToken = "";
let orderToken = "";
let approveToken = "";
let unitToken = "";
const staff = (perms: string[], email = ACTOR) => encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email });
const call = (token: string, method: string, path: string, body?: unknown, base = PO) => app.request(`${base}${path}`, {
    method,
    headers: { "content-type": "application/json", Authorization: `Bearer ${token}` },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
});
const dataOf = async <T>(res: Response, status = 200): Promise<T> => {
    const text = await res.text();
    expect(`${res.status} ${status === res.status ? "" : text}`.trim()).toBe(`${status}`);
    return (JSON.parse(text) as { data: T }).data;
};
const newKey = (): string => {
    const key = randomUUID();
    keys.push(key);
    return key;
};

async function cleanup(): Promise<void> {
    await prisma.purchaseOrderActionRequest.deleteMany({ where: { idempotency_key: { in: keys } } });
    keys.length = 0;
    await prisma.recommendationUnitEvent.deleteMany({ where: { sign_off: { signer_email: SIGNER } } });
    await prisma.purchaseOrderDeletionAudit.deleteMany({ where: { actor_email: ACTOR } });
    await prisma.loggingActivity.deleteMany({ where: { email: { in: [ACTOR, APPROVER] } } });
    await fixture.cleanup();
    await prisma.recommendationSignOff.deleteMany({ where: { signer_email: SIGNER } });
    await prisma.rMWorkOrder.deleteMany({ where: { created_by: ACTOR } });
    await prisma.supplier.deleteMany({ where: { code: { startsWith: `${PREFIX}S-` } } });
    // A supplier change moves the draft to supplier B; the fixture cleanup finds POs by the code of supplier A, so move them back first.
    const supplierA = await prisma.supplier.findFirst({ where: { code: fx.code }, select: { id: true } });
    if (supplierA) await prisma.purchaseOrder.updateMany({ where: { supplier: { code: `${fx.code}B` } }, data: { supplier_id: supplierA.id } });
    await prisma.itemSupplier.deleteMany({ where: { supplier: { code: `${fx.code}B` } } });
    await fx.cleanup();
    await prisma.supplier.deleteMany({ where: { code: `${fx.code}B` } });
    await cleanupUnitFixtures();
}

const approvalFlag = env as { PURCHASE_PO_APPROVAL_ENABLED: boolean };
let savedFlag = true;
beforeAll(async () => {
    savedFlag = approvalFlag.PURCHASE_PO_APPROVAL_ENABLED;
    approvalFlag.PURCHASE_PO_APPROVAL_ENABLED = true;
    writeToken = await staff(["purchase:po:local:write", "purchase:po:local:read"]);
    orderToken = await staff(["purchase:po:local:write", "purchase:po:local:read", "purchase:po:local:order"]);
    approveToken = await staff(["purchase:po:local:approve", "purchase:po:local:read"], APPROVER);
    unitToken = await staff(["forecast:rm:submit", "forecast:rm:read"]);
    await cleanup();
});
beforeEach(cleanup);
afterEach(cleanup);
afterAll(async () => {
    approvalFlag.PURCHASE_PO_APPROVAL_ENABLED = savedFlag;
    await cleanup();
});

// ---------------------------------------------------------------------------------------------------------------------
// Seeds: a draft with Recommendation allocations (the split and merge cases)
// ---------------------------------------------------------------------------------------------------------------------

let unitGroup: RmPlanningGroupDTO = "FFO";
async function createSignOff(): Promise<string> {
    const row = await prisma.recommendationSignOff.create({
        data: {
            scope: "RM_GROUP", planning_group: unitGroup, month: periodBack.month, year: periodBack.year, fingerprint: "f".repeat(64), signer_account_id: "pxt-signer",
            signer_email: SIGNER, signer_name: "PXT signer", role: "APPROVER", ended_at: new Date(), ended_by: SIGNER, end_reason: "REVOKED",
        },
    });
    return row.id;
}

type SeedLine = { itemId: string; unitId: number; sku: string; ordered: number; woId?: number; signOffId?: string };
type Seeded = { slug: string; version: number; poId: string; lineSlugs: string[] };

async function seedDraft(supplierId: number, lines: SeedLine[], tag: string): Promise<Seeded> {
    const total = lines.reduce((sum, line) => sum + line.ordered * 100, 0);
    const po = await prisma.purchaseOrder.create({
        data: {
            slug: `${PREFIX}po-${tag}`.toLowerCase(), supplier_id: supplierId, source: "FORECAST_WORK_ORDER", status: "DRAFT", currency: "IDR", exchange_rate: 1, version: 1,
            po_date: new Date(Date.UTC(periodBack.year, periodBack.month - 1, 1)),
            subtotal_amount: total, subtotal_amount_idr: total, total_amount: total, total_amount_idr: total, supplier_payable_amount: total, supplier_payable_amount_idr: total,
            created_by: ACTOR, updated_by: ACTOR,
        },
    });
    const lineSlugs: string[] = [];
    for (const [index, line] of lines.entries()) {
        const row = await prisma.purchaseOrderItem.create({
            data: {
                slug: `${PREFIX}line-${tag}-${index}`.toLowerCase(), po_id: po.id, item_id: line.itemId, item_type: "RM", unit_id: line.unitId, item_unit_ratio_n: 1, item_unit_ratio_d: 1,
                rm_code_snapshot: line.sku, rm_name_snapshot: `Item ${tag}`, rm_uom_snapshot: "KG", ordered_qty: line.ordered, manual_qty: 0, unit_price: 100, unit_price_idr: 100,
                line_total: line.ordered * 100, line_total_idr: line.ordered * 100,
            },
        });
        if (line.woId !== undefined) {
            await prisma.pOWorkOrderAllocation.create({
                data: {
                    work_order_id: line.woId, po_item_id: row.id, allocated_qty: line.ordered, created_by: ACTOR,
                    ...(line.signOffId ? { recommendation_sign_off_id: line.signOffId, work_order_priority: "PRIORITY" as const } : {}),
                },
            });
        }
        lineSlugs.push(row.slug);
    }
    return { slug: po.slug, version: 1, poId: po.id, lineSlugs };
}

/** One supplier, one RM item, an APPROVED WO of 10,000 in the past period, and a draft that holds the whole WO with its sign-off link. */
async function seedWorkOrderDraft() {
    const tag = randomUUID().slice(0, 8);
    const supplier = await fixture.createSupplier(tag);
    const item = await fixture.createItem(`${PREFIX}${tag}`);
    // The preferred supplier link puts the item in a planning group, so the WO belongs to a real Recommendation unit.
    await fixture.linkSupplier(item.id, supplier.id, 100);
    const wo = await prisma.rMWorkOrder.create({
        data: {
            item_id: item.id, item_type: "RM", month: periodBack.month, year: periodBack.year, quantity: 10_000, status: "APPROVED",
            approved_by: ACTOR, approved_at: new Date(), created_by: ACTOR,
        },
    });
    const [unit] = await unitsOfWorkOrders(prisma, [{ id: wo.id, rm_id: null, item_id: item.id, month: wo.month, year: wo.year, source: wo.source, prodev_projection_id: null }]);
    if (unit?.scope !== "RM_GROUP") throw new Error("The seeded WO has no RM group unit");
    unitGroup = unit.group;
    const signOffId = await createSignOff();
    const draft = await seedDraft(supplier.id, [{ itemId: item.id, unitId: item.unitId, sku: item.sku, ordered: 10_000, woId: wo.id, signOffId }], tag);
    const creation = await prisma.recommendationUnitEvent.create({
        data: {
            scope: "RM_GROUP", planning_group: unitGroup, month: periodBack.month, year: periodBack.year, event_type: "DRAFT_PO_CREATED", actor_email: ACTOR,
            sign_off_id: signOffId, po_slug: draft.slug, po_number: null, supplier_name: supplier.name, note: null,
        },
    });
    return { supplier, item, wo, draft, signOffId, creationId: creation.id };
}

// ---------------------------------------------------------------------------------------------------------------------
// Route helpers
// ---------------------------------------------------------------------------------------------------------------------

type HistoryRow = { type: string; actor: string; reason: string | null; changes: Array<{ field: string; line_slug: string | null; before: unknown; after: unknown }> };
const historyOf = async (slug: string): Promise<HistoryRow[]> => (await dataOf<{ items: HistoryRow[] }>(await call(writeToken, "GET", `/${slug}/history?take=100`))).items;
const splitRequest = (draft: Seeded, keepQty: number, moveQty: number) => call(writeToken, "POST", `/${draft.slug}/split`, {
    expected_version: draft.version, kind: "LINES", reason: null, idempotency_key: newKey(),
    keep: [{ line_slug: draft.lineSlugs[0], quantity: keepQty }], parts: [{ lines: [{ line_slug: draft.lineSlugs[0], quantity: moveQty }] }],
});
const mergeRequest = (main: { slug: string; version: number }, others: Array<{ slug: string; version: number }>) => call(writeToken, "POST", "/merge", {
    drafts: [main, ...others].map((draft) => ({ slug: draft.slug, expected_version: draft.version })), main_slug: main.slug, reason: null, idempotency_key: newKey(),
});
const versionOf = async (slug: string) => (await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug }, select: { version: true } })).version;
const unitQuery = (): string => `kind=RM_GROUP&key=${unitGroup}&month=${periodBack.month}&year=${periodBack.year}`;
const unitRead = (path: string) => call(unitToken, "GET", `/unit/${path}?${unitQuery()}&take=100`, undefined, UNIT_BASE);
const unitHistory = async () => ResponseRecommendationHistoryListSchema.parse(await dataOf(await unitRead("history"))).items;
const unitTotals = async () => ResponseRecommendationPurchaseTotalsSchema.parse(await dataOf(await unitRead("purchase-totals"))).items;

/** The two RM Recommendation maps of the item for the current business month: the WO gap (ordered differs) and the unbought WO. */
async function rmReads(itemId: string) {
    const [gaps, unbought] = await Promise.all([
        fetchItemWorkOrderPoGapMap(prisma, [itemId], anchor.year, anchor.month),
        fetchItemWorkOrderUnboughtMap(prisma, [itemId], anchor.year, anchor.month),
    ]);
    return { gaps: gaps.get(itemId) ?? [], unbought: unbought.get(itemId) ?? [] };
}
const woEntry = (poQuantity: number) => ({ year: periodBack.year, month: periodBack.month, work_order_quantity: 10_000, po_quantity: poQuantity });

// ---------------------------------------------------------------------------------------------------------------------
// AC31, BR21: supplier change → submit → approvals, detail, approve
// ---------------------------------------------------------------------------------------------------------------------

describe("AC31, BR21: a supplier change, then the submit, then the approval reads", () => {
    test("GET /approvals shows supplier_changed true, GET /:slug shows the supplier_changes row, and the approve needs no other step", async () => {
        await fx.setup();
        const rm = fx.item();
        const supplierB = await prisma.supplier.create({ data: { code: `${fx.code}B`, slug: `${fx.run}-b`, name: `SINAR ${fx.run}`, source: "LOCAL", currency: "IDR" } });
        await prisma.itemSupplier.create({ data: { item_id: rm.id, supplier_id: supplierB.id, unit_price: 900, currency: "IDR", lead_time: 7, is_preferred: false } });
        const item = fx.draftBody().items[0] as Record<string, unknown>;
        const created = await dataOf<{ slug: string; version: number }>(await call(writeToken, "POST", "", {
            supplier_slug: fx.run, po_date: new Date().toISOString().slice(0, 10), items: [item], idempotency_key: newKey(),
        }), 201);

        await dataOf(await call(writeToken, "POST", `/${created.slug}/supplier-change`, {
            expected_version: created.version, supplier_slug: supplierB.slug, note: "Harga lebih murah", idempotency_key: newKey(),
        }));
        await completeDraftForGate(created.slug);
        const version = await versionOf(created.slug);
        const submitted = await dataOf<{ status: string; version: number }>(await call(orderToken, "POST", `/${created.slug}/submit`, { expected_version: version, idempotency_key: newKey() }));
        expect(submitted.status).toBe("PENDING_APPROVAL");

        const approvals = await dataOf<{ items: Array<{ slug: string; supplier_changed?: boolean }> }>(await call(approveToken, "GET", "/approvals?take=100"));
        expect(approvals.items.find((row) => row.slug === created.slug)?.supplier_changed).toBe(true);
        const detail = await dataOf<{ supplier_changes?: Array<{ from_supplier: { slug: string }; to_supplier: { slug: string }; note: string | null; actor: string; lines: Array<{ unit_price_before: number; unit_price_after: number | null }> }> }>(await call(approveToken, "GET", `/${created.slug}`));
        expect(detail.supplier_changes).toHaveLength(1);
        expect(detail.supplier_changes?.[0]).toMatchObject({ from_supplier: { slug: fx.run }, to_supplier: { slug: supplierB.slug }, note: "Harga lebih murah", actor: ACTOR });
        expect(detail.supplier_changes?.[0]?.lines[0]).toMatchObject({ unit_price_before: 1000, unit_price_after: 900 });

        const approved = await dataOf<{ status: string }>(await app.request(`${PO}/${created.slug}/approve`, approveRequestInit(approveToken, { expected_version: submitted.version, idempotency_key: newKey() })));
        expect(approved.status).toBe("ORDERED");
        await prisma.purchaseOrderDecisionRequest.deleteMany({ where: { idempotency_key: { in: keys } } });
    });
});

// ---------------------------------------------------------------------------------------------------------------------
// AC24, AC25, AC33: the history reads after a split and a merge
// ---------------------------------------------------------------------------------------------------------------------

describe("AC24, AC33, AC25, BR15, BR16: the history of the PO and of the unit", () => {
    useApprovalRelease();

    test("AC24: after a split, GET /:slug/history of both drafts shows the DRAFT_SPLIT row with split_to and split_from", async () => {
        const { draft } = await seedWorkOrderDraft();

        const result = await dataOf<{ created: Array<{ slug: string }> }>(await splitRequest(draft, 6_000, 4_000));

        const origin = (await historyOf(draft.slug)).find((row) => row.type === "DRAFT_SPLIT");
        const created = (await historyOf(result.created[0]!.slug)).find((row) => row.type === "DRAFT_SPLIT");
        expect(origin?.changes.find((change) => change.field === "ordered_qty")).toMatchObject({ line_slug: draft.lineSlugs[0], before: "10000.00", after: "6000.00" });
        expect(JSON.stringify(origin?.changes.find((change) => change.field === "split_to")?.after)).toContain(result.created[0]!.slug);
        expect(JSON.stringify(created?.changes.find((change) => change.field === "split_from")?.after)).toContain(draft.slug);
    });

    test("AC33: after a merge, GET /:slug/history of the main draft shows the DRAFT_MERGED row with merged_from", async () => {
        const { supplier, draft } = await seedWorkOrderDraft();
        const other = await fixture.createItem(`${PREFIX}${randomUUID().slice(0, 8)}`);
        const second = await seedDraft(supplier.id, [{ itemId: other.id, unitId: other.unitId, sku: other.sku, ordered: 50 }], randomUUID().slice(0, 8));

        await dataOf(await mergeRequest(draft, [second]));

        const merged = (await historyOf(draft.slug)).find((row) => row.type === "DRAFT_MERGED");
        expect(merged).toBeDefined();
        expect(JSON.stringify(merged?.changes.find((change) => change.field === "merged_from")?.after)).toContain(second.slug);
    });

    test("AC25: after a split, GET unit/history shows DRAFT_PO_SPLIT and keeps the earlier DRAFT_PO_CREATED row", async () => {
        const { draft, creationId } = await seedWorkOrderDraft();

        const result = await dataOf<{ created: Array<{ slug: string }> }>(await splitRequest(draft, 6_000, 4_000));

        const rows = await unitHistory();
        const splits = rows.filter((row) => row.event === "DRAFT_PO_SPLIT");
        expect(splits).toHaveLength(1);
        expect(splits[0]).toMatchObject({ po_slug: draft.slug, note: "Dipisah ke 1 draft", actor_email: ACTOR });
        expect(rows.filter((row) => row.event === "DRAFT_PO_CREATED").map((row) => row.po_slug).sort()).toEqual([draft.slug, result.created[0]!.slug].sort());
        expect(await prisma.recommendationUnitEvent.findUniqueOrThrow({ where: { id: creationId } })).toMatchObject({ event_type: "DRAFT_PO_CREATED", po_slug: draft.slug });
    });
});

// ---------------------------------------------------------------------------------------------------------------------
// AC19, D5: a split and a merge back keep the WO totals; the RM reads follow the ordered quantity
// ---------------------------------------------------------------------------------------------------------------------

describe("AC19, D5, BR12, BR23: a split and a merge back", () => {
    useApprovalRelease();

    test("the unit tab 'Total Pembelian' keeps WO 10,000 allocated after the split and after the merge back", async () => {
        const { wo, draft } = await seedWorkOrderDraft();
        const allocated = async () => (await unitTotals()).filter((row) => row.work_order_id === wo.id).map((row) => [row.quantity, row.allocated_qty, row.remaining_qty]);
        expect(await allocated()).toEqual([[10_000, 10_000, 0]]);

        const split = await dataOf<{ created: Array<{ slug: string; version: number }> }>(await splitRequest(draft, 6_000, 4_000));
        expect(await allocated()).toEqual([[10_000, 10_000, 0]]);
        const allocations = await prisma.pOWorkOrderAllocation.findMany({ where: { work_order_id: wo.id }, select: { allocated_qty: true } });
        expect(allocations.map((row) => row.allocated_qty.toString()).sort()).toEqual(["4000", "6000"]);

        await dataOf(await mergeRequest({ slug: draft.slug, version: await versionOf(draft.slug) }, [{ slug: split.created[0]!.slug, version: split.created[0]!.version }]));

        expect(await allocated()).toEqual([[10_000, 10_000, 0]]);
        const merged = await prisma.pOWorkOrderAllocation.findMany({ where: { work_order_id: wo.id }, select: { allocated_qty: true, po_item: { select: { po: { select: { slug: true } } } } } });
        expect(merged.map((row) => [row.po_item.po.slug, row.allocated_qty.toString()])).toEqual([[draft.slug, "10000"]]);
    });

    test("after each action the RM reads follow the ordered quantity: drafts count 0, ORDERED lines count their quantity", async () => {
        const { item, draft } = await seedWorkOrderDraft();
        // Drafts are not ordered yet: the WO is unbought and no gap exists.
        expect(await rmReads(item.id)).toEqual({ gaps: [], unbought: [woEntry(0)] });

        const split = await dataOf<{ created: Array<{ slug: string; version: number }> }>(await splitRequest(draft, 6_000, 4_000));
        expect(await rmReads(item.id)).toEqual({ gaps: [], unbought: [woEntry(0)] });

        // Only the 6,000 draft becomes ORDERED: 6,000 of 10,000 is bought, so there is a gap and the unbought entry shows 6,000.
        await prisma.purchaseOrder.update({ where: { slug: draft.slug }, data: { status: "ORDERED" } });
        expect(await rmReads(item.id)).toEqual({ gaps: [woEntry(6_000)], unbought: [woEntry(6_000)] });

        // The other 4,000 is ordered too: the ordered quantity equals the WO quantity, so both reads are empty.
        await prisma.purchaseOrder.update({ where: { slug: split.created[0]!.slug }, data: { status: "ORDERED" } });
        expect(await rmReads(item.id)).toEqual({ gaps: [], unbought: [] });
    });

    test("a merge of the two split drafts keeps the same RM reads, before and after the order", async () => {
        const { item, draft } = await seedWorkOrderDraft();
        const split = await dataOf<{ created: Array<{ slug: string; version: number }> }>(await splitRequest(draft, 6_000, 4_000));

        await dataOf(await mergeRequest({ slug: draft.slug, version: await versionOf(draft.slug) }, [{ slug: split.created[0]!.slug, version: split.created[0]!.version }]));

        expect(await rmReads(item.id)).toEqual({ gaps: [], unbought: [woEntry(0)] });
        await prisma.purchaseOrder.update({ where: { slug: draft.slug }, data: { status: "ORDERED" } });
        expect(await rmReads(item.id)).toEqual({ gaps: [], unbought: [] });
    });
});

// ---------------------------------------------------------------------------------------------------------------------
// AB6: a merge and a split of one draft at the same time
// ---------------------------------------------------------------------------------------------------------------------

describe("AB6: a merge and a split of one draft in parallel", () => {
    test("one request wins and the other is refused; the draft is never both merged and split", async () => {
        const { supplier, draft } = await seedWorkOrderDraft();
        const other = await fixture.createItem(`${PREFIX}${randomUUID().slice(0, 8)}`);
        const second = await seedDraft(supplier.id, [{ itemId: other.id, unitId: other.unitId, sku: other.sku, ordered: 50 }], randomUUID().slice(0, 8));

        const [merge, split] = await Promise.all([mergeRequest(draft, [second]), splitRequest(draft, 6_000, 4_000)]);

        const statuses = [merge.status, split.status].sort((a, b) => a - b);
        expect(statuses[0]).toBe(200);
        expect(statuses[1]).toBeGreaterThanOrEqual(400);
        const mergeWon = merge.status === 200;
        const poCount = await prisma.purchaseOrder.count({ where: { supplier_id: supplier.id } });
        // A merge removes the second draft (1 left); a split adds one draft (3 in total).
        expect(poCount).toBe(mergeWon ? 1 : 3);
        const types = (await historyOf(draft.slug)).map((row) => row.type);
        expect(types.includes("DRAFT_MERGED")).toBe(mergeWon);
        expect(types.includes("DRAFT_SPLIT")).toBe(!mergeWon);
    });
});
