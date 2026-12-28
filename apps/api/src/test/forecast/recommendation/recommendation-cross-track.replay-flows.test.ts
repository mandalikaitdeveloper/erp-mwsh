import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, mock, spyOn, test } from "bun:test";
import { Prisma } from "@prisma/client";
import { ResponseRecommendationApproveSchema, type RecommendationApproveEntryDTO } from "@erp/shared/forecast/recommendation/recommendation-approval.schema";
import { ResponseRecommendationUnitsSchema, type ResponseRecommendationUnitsDTO } from "@erp/shared/forecast/recommendation/recommendation.schema";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { recommendationActionRequests, type ActionRequestKey } from "../../../modules/application/forecast/internal/sign-off/recommendation-action-request.shared.js";
import { loadUnitContent, unitKeyOf, type SignOffUnit } from "../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { updateItem } from "../../../modules/application/item/item.service.js";
import * as PoService from "../../../modules/application/purchase/po/po.service.js";
import { unitShape } from "../../fixtures/recommendation-units.js";
import { useApprovalRelease } from "../../fixtures/recommendation-release.js";
import { createCandidateItem, createSupplier } from "../../purchase/po/candidates/prodev-source.fixture.js";
import { cleanupDeleteFlow, deleteDraftRequest } from "../../purchase/po/recommendation-approval/recommendation-approval.delete.fixtures.js";
import { addItem, createSnapshot, groupUnitOf, refOf, waitingUnit } from "../../purchase/po/recommendation-approval/recommendation-approval.fixtures.js";
import { ACTOR as PRODEV_ACTOR, createGroup } from "../../prodev/prodev.fixtures.js";
import { discontinueUnit } from "../sign-off/recommendation-flow.fixtures.js";
import { ACTOR, createItemRm, createSigner } from "../sign-off/sign-off.fixtures.js";
import { dataOf, postJson, tokenFor } from "../sign-off/sign-off.route-helpers.js";
import { fingerprintNow, lifecycleNow, rowsOf, stageNow, unitBody } from "./recommendation.action.fixtures.js";
import { unitsUrl } from "./recommendation.fixtures.js";
import { postRevise, reviseBody } from "./recommendation.revise.fixtures.js";

// T78 (integration, BE): the replay flows of N17 on the merged branch, through the real endpoints of be-core (submit, revise, units, the WO save)
// and be-approve (approve, the draft delete) (plan T78, P1-R4-F6, P2-R4-F5). A flow starts from rows that the routes cannot make (a WO, an item,
// a supplier, a Projection) and then uses only routes. Every race is deterministic: a barrier, a held step, and `pg_locks` decide the order; no
// sleep decides one. The names carry the mutation rows of the plan (N18): `[M78-n]` is the row that turns the test RED.
//   M78-1  AB12, KS1 before S2         M78-5  AC16b, K1 again               M78-9   AC43, the READY filter before the page
//   M78-2  AB12, KS1 after S2          M78-6  AC16j, APPROVED clause        M78-10  the K3 race, check 4 under the unit lock
//   M78-3  AB12, a new key, old id     M78-7  AC16i, the WO bound
//   M78-4  AC16b K2, AB8, AC16j        M78-8  AC16e, the stored result of a key
const YEAR = 2095;
const YEAR_43 = 2096;
const APPROVE_URL = "/api/app/purchase/po/recommendation-approval/approve";
const SUBMIT_URL = "/api/app/forecast/recommendation/submit";
const WORK_ORDER_URL = "/api/app/forecast/rm/workorder";
const LOCK_NAMESPACE = "recommendation_unit";
const MAKER_EMAIL = "t78.maker@wosg.test";
const WRITER = "t78.writer@wosg.test";

let ppicToken: string;
let approveToken: string;
let deleteToken: string;

async function cleanup() {
    await prisma.recommendationActionRequest.deleteMany({ where: { idempotency_scope: { startsWith: "recommendation:" } } });
    await prisma.recommendationUnitEvent.deleteMany({ where: { year: { in: [YEAR, YEAR_43] } } });
    await cleanupDeleteFlow();
}
beforeEach(async () => {
    await cleanup();
    const ppic = await createSigner("t78-ppic");
    const manager = await createSigner("t78-manager");
    const purchaser = await createSigner("t78-purchaser");
    ppicToken = await tokenFor(ppic, ["forecast:rm:submit", "forecast:rm:workorder-write", "forecast:rm:read", "prodev:read"]);
    approveToken = await tokenFor(manager, ["forecast:rm:approve", "forecast:rm:read", "prodev:read"]);
    deleteToken = await tokenFor(purchaser, ["purchase:po:local:delete"]);
});
beforeAll(cleanup);
afterAll(cleanup);
useApprovalRelease();
// A test that fails before it lets its held request go would leave that request in its transaction and block the next test (L036): every
// gate and barrier is released here, and every request that was left in flight settles before the next test starts.
const releases: Array<() => void> = [];
const inFlight: Array<Promise<unknown>> = [];
afterEach(async () => {
    for (const release of releases.splice(0)) release();
    await Promise.allSettled(inFlight.splice(0));
    mock.restore();
});

type ErrorBody = { code?: string; details?: Record<string, unknown> };
const errorOf = async (res: Response) => (await res.json()) as ErrorBody;
const approved = async (res: Response) => ResponseRecommendationApproveSchema.parse(await dataOf(res));
type SubmitData = { unit: unknown; stage: string; maker_sign_off_id: string; replayed: boolean };

const approve = async (body: unknown): Promise<Response> => postJson(APPROVE_URL, body, approveToken);
const submit = async (body: unknown): Promise<Response> => postJson(SUBMIT_URL, body, ppicToken);

// ---------------------------------------------------------------------------------------------------------------------
// What a request may write: the rows that a submit and an approve add, as counts and ids
// ---------------------------------------------------------------------------------------------------------------------

/** Every row that the actions of this file can write, so a refused or replayed request is proved to change nothing. */
const writtenRows = async (units: readonly SignOffUnit[]) => ({
    signOffs: (await Promise.all(units.map(async (unit) => (await rowsOf(unit)).map((row) => `${row.id}:${row.role}:${row.ended_at === null ? "open" : row.end_reason}`)))).flat(),
    purchaseOrders: await prisma.purchaseOrder.count(),
    purchaseOrderLines: await prisma.purchaseOrderItem.count(),
    allocations: await prisma.pOWorkOrderAllocation.count({ where: { recommendation_sign_off_id: { not: null } } }),
    approvedWorkOrders: await prisma.rMWorkOrder.count({ where: { status: "APPROVED", year: { in: [YEAR, YEAR_43] } } }),
    events: await prisma.recommendationUnitEvent.count({ where: { year: { in: [YEAR, YEAR_43] } } }),
    requests: await prisma.recommendationActionRequest.count({ where: { idempotency_scope: { startsWith: "recommendation:" } } }),
});

// ---------------------------------------------------------------------------------------------------------------------
// The routes of a cycle
// ---------------------------------------------------------------------------------------------------------------------

const submitBody = async (unit: SignOffUnit, key = crypto.randomUUID()) => ({
    idempotency_key: key, unit: unitBody(unit), fingerprint: await fingerprintNow(unit), lifecycle_id: await lifecycleNow(unit),
});

async function approverOf(unit: SignOffUnit) {
    return prisma.recommendationSignOff.findFirstOrThrow({ where: { ...unitShape(unit), role: "APPROVER", ended_at: null } });
}

const signedEntryFor = async (unit: SignOffUnit, makerId: string): Promise<RecommendationApproveEntryDTO> =>
    ({ mode: "SIGNED", unit: refOf(unit), fingerprint: await fingerprintNow(unit), maker_sign_off_id: makerId });

/** The real submit of the unit as it reads now; it answers 201 with the id of the new MAKER row. */
async function submitNow(unit: SignOffUnit, key?: `${string}-${string}-${string}-${string}-${string}`) {
    const body = await submitBody(unit, key);
    const res = await submit(body);
    expect(res.status).toBe(201);
    const data = await dataOf<SubmitData>(res);
    expect(data).toMatchObject({ stage: "WAITING_APPROVAL", replayed: false });
    return { body, data };
}

/** The real draft delete with a reason, for each Draft PO slug (T38). The version comes from the row as it is now. */
async function deleteDrafts(slugs: readonly string[]) {
    for (const slug of slugs) {
        const current = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug }, select: { version: true } });
        const res = await deleteDraftRequest(slug, { expected_version: current.version, reason: "Salah supplier" }, deleteToken);
        expect(res.status).toBe(200);
    }
}

type Cycle = {
    unit: SignOffUnit;
    supplierId: number;
    ks1: string;
    s1Body: Awaited<ReturnType<typeof submitBody>>;
    s1: SubmitData;
    k1: string;
    approveBody: { idempotency_key: string; units: RecommendationApproveEntryDTO[] };
    firstApprove: ReturnType<typeof ResponseRecommendationApproveSchema.parse>;
};

/**
 * The cycle of N17 up to the revise: the submit S1 with key KS1, the approve with key K1, the draft delete with a reason for each Draft PO
 * (T38; a deleted Draft PO never blocks the revise), and the revise. The unit ends in REVISION_REQUIRED. WOs and the supplier are fixture rows.
 */
async function runCycle(month: number): Promise<Cycle> {
    const supplier = await createSupplier(`c${month}`, "LOCAL");
    const unit = discontinueUnit(month, YEAR);
    await addItem(unit, { suffix: `T78C${month}`, quantity: 5, supplierId: supplier.id });
    const ks1 = crypto.randomUUID();
    const { body: s1Body, data: s1 } = await submitNow(unit, ks1);
    const k1 = crypto.randomUUID();
    const approveBody = { idempotency_key: k1, units: [await signedEntryFor(unit, s1.maker_sign_off_id)] };
    const approvedRes = await approve(approveBody);
    expect(approvedRes.status).toBe(200);
    const firstApprove = await approved(approvedRes);
    expect(firstApprove).toMatchObject({ replayed: false, approved_count: 1, draft_po_count: 1 });
    expect(firstApprove.results[0]!.draft_pos).toHaveLength(1);
    await deleteDrafts(firstApprove.results[0]!.draft_pos.map((po) => po.po_slug));
    expect(await prisma.purchaseOrder.count()).toBe(0);
    const revised = await postRevise(reviseBody(unit, (await approverOf(unit)).id), ppicToken);
    expect(revised.status).toBe(200);
    expect(await stageNow(unit)).toBe("REVISION_REQUIRED");
    return { unit, supplierId: supplier.id, ks1, s1Body, s1, k1, approveBody, firstApprove };
}

// ---------------------------------------------------------------------------------------------------------------------
// AB12: the replay of a submit across the cycle
// ---------------------------------------------------------------------------------------------------------------------

describe("AB12: the replay of a submit after reject, revise, and a new submit (BR12, S11)", () => {
    test("[M78-1] [M78-3] AB12, after the revise and before S2: KS1 again returns the stored first result with replayed true and writes no sign-off row; a new key with the lifecycle id of S1 answers 409 SIGN_OFF_STALE and writes nothing", async () => {
        const cycle = await runCycle(1);
        const before = await writtenRows([cycle.unit]);
        expect(cycle.s1Body.lifecycle_id).toBeNull();

        // The unit is REVISION_REQUIRED, so its stage accepts a submit: only the key lookup and the id check decide (flow.md → Order of checks).
        const replay = await submit(cycle.s1Body);
        expect(replay.status).toBe(200);
        expect(await dataOf<SubmitData>(replay)).toEqual({ ...cycle.s1, replayed: true });
        expect(await writtenRows([cycle.unit])).toEqual(before);

        const stale = await submit({ ...cycle.s1Body, idempotency_key: crypto.randomUUID() });
        expect(stale.status).toBe(409);
        expect((await errorOf(stale)).code).toBe("SIGN_OFF_STALE");
        expect(await writtenRows([cycle.unit])).toEqual(before);
        expect(await stageNow(cycle.unit)).toBe("REVISION_REQUIRED");
    }, 90_000);

    test("[M78-2] AB12, after S2 while the unit is WAITING_APPROVAL: KS1 again returns the same stored first result and writes nothing, and a new key is refused by the stage", async () => {
        const cycle = await runCycle(2);
        const second = await submitNow(cycle.unit);
        expect(second.body.fingerprint).toBe(cycle.s1Body.fingerprint);
        expect(second.data.maker_sign_off_id).not.toBe(cycle.s1.maker_sign_off_id);
        const before = await writtenRows([cycle.unit]);

        // The control (PS2): the unit is WAITING_APPROVAL and refuses a submit with a new key, so the replay below is the key lookup alone.
        const refused = await submit(await submitBody(cycle.unit));
        expect(refused.status).toBe(409);
        expect(await errorOf(refused)).toMatchObject({ code: "RECOMMENDATION_WRONG_STAGE", details: { current_stage: "WAITING_APPROVAL" } });
        expect(await writtenRows([cycle.unit])).toEqual(before);

        const replay = await submit(cycle.s1Body);
        expect(replay.status).toBe(200);
        expect(await dataOf<SubmitData>(replay)).toEqual({ ...cycle.s1, replayed: true });
        expect(await writtenRows([cycle.unit])).toEqual(before);
        expect(await stageNow(cycle.unit)).toBe("WAITING_APPROVAL");
    }, 90_000);
});

// ---------------------------------------------------------------------------------------------------------------------
// AC16b, AB8, AC16j: the approve of an old sign-off after the cycle
// ---------------------------------------------------------------------------------------------------------------------

describe("AC16b, AB8, AC16j: an old approve request after the revise and a new submit (BR12, S11, R34)", () => {
    test("[M78-4] AC16b (K2), AB8, AC16j (WAITING_APPROVAL clause): a new key with the sign-off S1 answers 409 SIGN_OFF_STALE and creates no Draft PO", async () => {
        const cycle = await runCycle(3);
        const second = await submitNow(cycle.unit);
        const before = await writtenRows([cycle.unit]);
        expect(second.data.maker_sign_off_id).not.toBe(cycle.s1.maker_sign_off_id);

        // K2 sends the entry of S1 (the same content, the old MAKER id): the stage fits, the id is not the active MAKER row (check 6).
        for (const label of ["AC16b K2", "AB8", "AC16j"]) {
            const stale = await approve({ ...cycle.approveBody, idempotency_key: crypto.randomUUID() });
            expect({ label, status: stale.status }).toEqual({ label, status: 409 });
            expect((await errorOf(stale)).code).toBe("SIGN_OFF_STALE");
            expect(await prisma.purchaseOrder.count()).toBe(0);
            expect(await writtenRows([cycle.unit])).toEqual(before);
        }
        expect(await stageNow(cycle.unit)).toBe("WAITING_APPROVAL");
        // The control: the entry of S2 approves the unit with a new key, so the refusal above is the id and nothing else.
        const good = await approve({ idempotency_key: crypto.randomUUID(), units: [await signedEntryFor(cycle.unit, second.data.maker_sign_off_id)] });
        expect(good.status).toBe(200);
        expect(await prisma.purchaseOrder.count()).toBe(1);
    }, 90_000);

    test("[M78-5] AC16b (K1 again): K1 again returns the stored first result with replayed true and creates nothing", async () => {
        const cycle = await runCycle(4);
        await submitNow(cycle.unit);
        const before = await writtenRows([cycle.unit]);

        const replay = await approve(cycle.approveBody);

        expect(replay.status).toBe(200);
        expect(await approved(replay)).toEqual({ ...cycle.firstApprove, replayed: true });
        expect(await prisma.purchaseOrder.count()).toBe(0);
        expect(await writtenRows([cycle.unit])).toEqual(before);
        expect(await stageNow(cycle.unit)).toBe("WAITING_APPROVAL");
    }, 90_000);

    test("[M78-6] AC16j (APPROVED clause): after S2 is approved, a new key with S1 answers 409 RECOMMENDATION_WRONG_STAGE with current_stage APPROVED", async () => {
        const cycle = await runCycle(5);
        const second = await submitNow(cycle.unit);
        const again = await approve({ idempotency_key: crypto.randomUUID(), units: [await signedEntryFor(cycle.unit, second.data.maker_sign_off_id)] });
        expect(again.status).toBe(200);
        expect(await stageNow(cycle.unit)).toBe("APPROVED");
        const before = await writtenRows([cycle.unit]);

        // The stage check comes before the id check (R34): S1 is not the active MAKER row, and the answer is still the stage.
        const stale = await approve({ ...cycle.approveBody, idempotency_key: crypto.randomUUID() });

        expect(stale.status).toBe(409);
        expect(await errorOf(stale)).toMatchObject({ code: "RECOMMENDATION_WRONG_STAGE", details: { current_stage: "APPROVED" } });
        expect(await writtenRows([cycle.unit])).toEqual(before);
    }, 90_000);
});

// ---------------------------------------------------------------------------------------------------------------------
// Bulk data builders (T74 pattern): RM items that prefer one supplier, with or without a WO of quantity 0 in a unit
// ---------------------------------------------------------------------------------------------------------------------

const RM_ITEM_BASE = async () => {
    const sample = (await prisma.item.findUnique({ where: { sku: "WOSG-T78SAMPLE" }, select: { id: true } })) ?? await createItemRm("T78SAMPLE", "NONE");
    return prisma.item.findUniqueOrThrow({ where: { id: sample.id }, select: { category_id: true, unit_id: true, updated_by: true } });
};

/** `count` RM items that prefer `supplierId`. With `unit` each gets one General WO of `quantity` in the period of the unit. */
async function bulkItems(tag: string, count: number, supplierId: number, unit?: SignOffUnit, quantity = 0): Promise<string[]> {
    const base = await RM_ITEM_BASE();
    await prisma.item.createMany({
        data: Array.from({ length: count }, (_unused, index) => ({
            sku: `WOSG-${tag}-${String(index).padStart(4, "0")}`, type: "RM" as const, name: `WOSG ${tag} ${index}`,
            category_id: base.category_id, unit_id: base.unit_id, updated_by: base.updated_by,
        })),
    });
    const ids = (await prisma.item.findMany({ where: { sku: { startsWith: `WOSG-${tag}-` } }, select: { id: true }, orderBy: { sku: "asc" } })).map((row) => row.id);
    await prisma.itemSupplier.createMany({ data: ids.map((item_id) => ({ item_id, supplier_id: supplierId, unit_price: 10, currency: "IDR", is_preferred: true })) });
    if (unit) {
        await prisma.rMWorkOrder.createMany({
            data: ids.map((item_id) => ({
                item_id, item_type: "RM" as const, source: "GENERAL" as const, month: unit.month, year: unit.year, quantity: new Prisma.Decimal(quantity),
                created_by: WRITER, updated_by: WRITER,
            })),
        });
    }
    return ids;
}

// ---------------------------------------------------------------------------------------------------------------------
// AC16i: the replay of a bulk approve that is bigger than the bound now
// ---------------------------------------------------------------------------------------------------------------------

describe("AC16i: a replay returns its first result before the 2000-WO bound (BR12, S22)", () => {
    const units = [1, 2, 3].map((month): SignOffUnit => ({ scope: "RM_GROUP", group: "FP_LOCAL", month, year: YEAR }));

    test("[M78-7] AC16i: a bulk approve of 3 units with key K approves 1900 WOs; after the delete, the revise, and 200 real General saves the units hold 2100 WOs; K again returns the stored result with replayed true, and a new key answers 422 RECOMMENDATION_BATCH_TOO_LARGE", async () => {
        const supplier = await createSupplier("t78i", "LOCAL");
        // 1900 WOs, every one above 0 (T1-R1-F6): one real item of 5 kg and WOs of 1 kg in each unit, so the approve signs all 1900.
        const bulkPerUnit = [632, 632, 633];
        for (const [index, unit] of units.entries()) {
            await addItem(unit, { suffix: `T78I${index}`, quantity: 5, supplierId: supplier.id });
            await bulkItems(`T78IB${index}`, bulkPerUnit[index]!, supplier.id, unit, 1);
        }
        const firstSubmits: Array<Awaited<ReturnType<typeof submitNow>>> = [];
        for (const unit of units) firstSubmits.push(await submitNow(unit));
        const k = crypto.randomUUID();
        const body = {
            idempotency_key: k, grouping: "MERGE" as const,
            units: await Promise.all(units.map((unit, index) => signedEntryFor(unit, firstSubmits[index]!.data.maker_sign_off_id))),
        };
        const res = await approve(body);
        expect(res.status).toBe(200);
        const first = await approved(res);
        // 1900 lines of 1900 distinct items, at most 100 lines per Draft PO (BR11): 19 Draft POs.
        expect(first).toMatchObject({ replayed: false, approved_count: 3, draft_po_count: 19 });
        expect(await prisma.rMWorkOrder.count({ where: { month: { in: [1, 2, 3] }, year: YEAR } })).toBe(1900);
        // The approve signed every one of the 1900 WOs (T78: the 1900 WOs approve before the revise).
        expect(await prisma.rMWorkOrder.count({ where: { month: { in: [1, 2, 3] }, year: YEAR, status: "APPROVED" } })).toBe(1900);
        await deleteDrafts(first.results.flatMap((row) => row.draft_pos.map((po) => po.po_slug)).filter((slug, index, all) => all.indexOf(slug) === index));
        for (const unit of units) expect((await postRevise(reviseBody(unit, (await approverOf(unit)).id), ppicToken)).status).toBe(200);

        // PPIC adds 200 WOs with the real General save (T24): 67, 67, and 66 items that prefer the supplier, so each joins its FP_LOCAL unit.
        const saveItemIds = await bulkItems("T78IS", 200, supplier.id);
        for (const [index, itemId] of saveItemIds.entries()) {
            const unit = units[index % 3]!;
            const saved = await app.request(WORK_ORDER_URL, {
                method: "PUT", headers: { "content-type": "application/json", Authorization: `Bearer ${ppicToken}` },
                body: JSON.stringify({ item_id: itemId, month: unit.month, year: unit.year, work_order_quantity: 1, expected_work_order_id: null, expected_version: 0 }),
            });
            expect(saved.status).toBe(200);
        }
        const secondSubmits: Array<Awaited<ReturnType<typeof submitNow>>> = [];
        for (const unit of units) secondSubmits.push(await submitNow(unit));
        expect(await prisma.rMWorkOrder.count({ where: { month: { in: [1, 2, 3] }, year: YEAR } })).toBe(2100);
        const before = await writtenRows(units);

        const replay = await approve(body);
        expect(replay.status).toBe(200);
        expect(await approved(replay)).toEqual({ ...first, replayed: true });
        expect(await writtenRows(units)).toEqual(before);

        const tooLarge = await approve({
            idempotency_key: crypto.randomUUID(), grouping: "MERGE",
            units: await Promise.all(units.map((unit, index) => signedEntryFor(unit, secondSubmits[index]!.data.maker_sign_off_id))),
        });
        expect(tooLarge.status).toBe(422);
        expect((await errorOf(tooLarge)).code).toBe("RECOMMENDATION_BATCH_TOO_LARGE");
        expect(await writtenRows(units)).toEqual(before);
    }, 300_000);
});

// ---------------------------------------------------------------------------------------------------------------------
// AC16e with a real writer: the stored result of a key, and the spy on the draft write step
// ---------------------------------------------------------------------------------------------------------------------

type DraftWrite = { workOrderIds: number[] };
/** Records each write of the draft write step of T36 (`writeDraftPos`) that holds at least one PO, with the WO ids of its allocations. */
function watchDraftWrites() {
    const original = PoService.writeDraftPos;
    const writes: DraftWrite[] = [];
    spyOn(PoService, "writeDraftPos").mockImplementation(async (tx, prepared) => {
        if (prepared.length > 0) writes.push({ workOrderIds: prepared.flatMap((po) => po.lines.flatMap((line) => line.allocations.map((allocation) => allocation.work_order_id))) });
        return original(tx, prepared);
    });
    return writes;
}

describe("AC16e: the stored result of a key after the cause is fixed (BR12, PU1)", () => {
    test("[M78-8] AC16e: a bulk approve with key K approves unit A and skips unit B with SUPPLIER_MISSING; after the real item save K again returns the stored result and creates nothing, and a new key K2 approves B; the draft write step records no write for B under K and one under K2", async () => {
        await createSnapshot();
        const supplier = await createSupplier("t78e", "IMPORT");
        const unitA: SignOffUnit = { scope: "RM_GROUP", group: "FP_IMPORT", month: 1, year: YEAR };
        const unitB: SignOffUnit = { scope: "RM_GROUP", group: "FP_IMPORT", month: 2, year: YEAR };
        const a = await addItem(unitA, { suffix: "T78EA", quantity: 5, supplierId: supplier.id, currency: "USD" });
        const b = await addItem(unitB, { suffix: "T78EB", quantity: 5, supplierId: supplier.id, currency: "USD" });
        // BR5 refuses a submit without a preferred supplier, so both units are submitted with their one preferred IMPORT supplier first.
        const submitA = await submitNow(unitA);
        const submitB = await submitNow(unitB);

        // PK2: the one fixture transaction deletes the only `item_suppliers` row of B. The deferred trigger passes an item with no row, and the
        // category fallback of the item keeps its planning group (`rm-planning.item-scope.shared.ts:105-106`).
        await prisma.$transaction(async (tx) => { await tx.itemSupplier.deleteMany({ where: { item_id: b.item.id } }); });
        expect(await prisma.itemSupplier.count({ where: { item_id: b.item.id } })).toBe(0);
        expect(unitKeyOf(await groupUnitOf(b.workOrder))).toBe(unitKeyOf(unitB));

        const writes = watchDraftWrites();
        const k = crypto.randomUUID();
        const body = { idempotency_key: k, units: [await signedEntryFor(unitA, submitA.data.maker_sign_off_id), await signedEntryFor(unitB, submitB.data.maker_sign_off_id)] };
        const res = await approve(body);
        expect(res.status).toBe(200);
        const first = await approved(res);
        expect(first.results).toMatchObject([{ result: "APPROVED", cause: null }, { result: "SKIPPED", cause: "SUPPLIER_MISSING" }]);
        expect(first).toMatchObject({ approved_count: 1, skipped_count: 1, draft_po_count: 1 });
        // Under K the write step ran once, for A only.
        expect(writes.map((write) => write.workOrderIds)).toEqual([[a.workOrder.id]]);

        // The real item save (T25) sets one preferred supplier through `replaceItemSuppliers`; the source gives the same group, so no move.
        const row = await prisma.item.findUniqueOrThrow({ where: { id: b.item.id }, include: { category: true, unit: true } });
        await updateItem({
            type: "RM", id: b.item.id,
            data: { name: row.name, category: row.category.name, unit: row.unit.name, version: row.version, suppliers: [{ supplier_slug: supplier.slug, unit_price: 1, currency: "USD", is_preferred: true }] },
        }, ACTOR);
        expect(await prisma.itemSupplier.count({ where: { item_id: b.item.id, is_preferred: true } })).toBe(1);
        expect(await stageNow(unitB)).toBe("WAITING_APPROVAL");
        const before = await writtenRows([unitA, unitB]);

        // K again: the stored result with B still skipped, and nothing is created. The spy shows the draft write step did not run for B.
        const replay = await approve(body);
        expect(replay.status).toBe(200);
        expect(await approved(replay)).toEqual({ ...first, replayed: true });
        expect(await writtenRows([unitA, unitB])).toEqual(before);
        expect(writes.map((write) => write.workOrderIds)).toEqual([[a.workOrder.id]]);

        // A new key K2: B is approved (the control: the same spy records the write for B, so it can detect one).
        const second = await approve({ ...body, idempotency_key: crypto.randomUUID() });
        expect(second.status).toBe(200);
        expect((await approved(second)).results).toMatchObject([{ result: "ALREADY_APPROVED" }, { result: "APPROVED", cause: null }]);
        expect(writes.map((write) => write.workOrderIds)).toEqual([[a.workOrder.id], [b.workOrder.id]]);
    }, 120_000);
});

// ---------------------------------------------------------------------------------------------------------------------
// The key race: two first requests with one new key meet at the unit lock (check 4)
// ---------------------------------------------------------------------------------------------------------------------

type Waiter = { pid: number; kind: "UNIT" | "OTHER"; unitKey: string | null; blockedBy: number[] };
type WaiterRow = { pid: number; locktype: string; classid: bigint; objid: bigint; objsubid: number; blocked_by: number[] };

/** The backends of this database that wait for a lock, read from `pg_locks`. An advisory lock with two keys is a unit lock (`lockUnits`). */
async function waiters(known: readonly SignOffUnit[]): Promise<Waiter[]> {
    const rows = await prisma.$queryRaw<WaiterRow[]>`
        SELECT DISTINCT ON (l.pid) l.pid, l.locktype, l.classid::bigint AS classid, l.objid::bigint AS objid, l.objsubid,
               pg_blocking_pids(l.pid) AS blocked_by
        FROM pg_locks l JOIN pg_stat_activity a ON a.pid = l.pid
        WHERE NOT l.granted AND a.datname = current_database() AND l.pid <> pg_backend_pid()
        ORDER BY l.pid`;
    const hashes = new Map<string, string>();
    for (const unit of known) {
        const key = unitKeyOf(unit);
        const [row] = await prisma.$queryRaw<Array<{ ns: bigint; k: bigint }>>`
            SELECT hashtext(${LOCK_NAMESPACE}::text)::oid::bigint AS ns, hashtext(${key}::text)::oid::bigint AS k`;
        hashes.set(`${row!.ns}:${row!.k}`, key);
    }
    return rows.map((row): Waiter => (row.locktype === "advisory" && row.objsubid === 2
        ? { pid: row.pid, kind: "UNIT", unitKey: hashes.get(`${row.classid}:${row.objid}`) ?? `unknown:${row.classid}:${row.objid}`, blockedBy: row.blocked_by }
        : { pid: row.pid, kind: "OTHER", unitKey: null, blockedBy: row.blocked_by }));
}

async function waitForWaiters(count: number, known: readonly SignOffUnit[]): Promise<Waiter[]> {
    for (let attempt = 0; attempt < 600; attempt += 1) {
        const now = await waiters(known);
        if (now.length === count) return now;
        await Bun.sleep(25);
    }
    throw new Error(`Expected ${count} lock waiter(s), found ${JSON.stringify(await waiters(known))}`);
}

describe("the key race: two first requests with one new key K3 for one ready unit (BR12, PU1, flow.md → Replay and idempotency)", () => {
    test("[M78-10] Given a barrier holds both after their first lookup misses, the first takes the unit lock and the second waits on it in pg_locks; after the first commits, the second reads the key row again under the lock (check 4) and returns the first result with replayed true, and it reaches neither the draft write step nor the store step", async () => {
        const supplier = await createSupplier("t78k", "LOCAL");
        const unit = discontinueUnit(6, YEAR);
        const { entry } = await waitingUnit(unit, [{ suffix: "T78K", quantity: 5, supplierId: supplier.id }]);
        const k3 = crypto.randomUUID();
        const body = { idempotency_key: k3, units: [entry] };
        const writes = watchDraftWrites();

        // The barrier: each request stops after its first lookup (on the client, outside the transaction) found no row.
        const lookup = recommendationActionRequests.find.bind(recommendationActionRequests);
        let arrived = 0;
        let open!: () => void;
        const barrier = new Promise<void>((resolve) => { open = resolve; });
        spyOn(recommendationActionRequests, "find").mockImplementation((async (db: Prisma.TransactionClient, request: ActionRequestKey, parse: (stored: unknown) => unknown) => {
            const found = await lookup(db, request, parse);
            if ((db as unknown) === prisma && request.key === k3 && found === null) {
                arrived += 1;
                if (arrived === 2) open();
                await barrier;
            }
            return found;
        }) as typeof recommendationActionRequests.find);

        // The first request that takes the unit lock stops before its store step; the test reads `pg_locks` while it holds the lock.
        const store = recommendationActionRequests.insert.bind(recommendationActionRequests);
        const inserts: string[] = [];
        let reached!: () => void;
        let proceed!: () => void;
        const firstReached = new Promise<void>((resolve) => { reached = resolve; });
        const gate = new Promise<void>((resolve) => { proceed = resolve; });
        spyOn(recommendationActionRequests, "insert").mockImplementation(async (tx, request, result) => {
            if (request.key === k3) {
                inserts.push(request.key);
                if (inserts.length === 1) { reached(); await gate; }
            }
            return store(tx, request, result);
        });

        releases.push(open, proceed);
        const requests = [approve(body), approve(body)];
        inFlight.push(...requests);
        await firstReached;
        const waiting = await waitForWaiters(1, [unit]);
        expect(arrived).toBe(2);
        expect(waiting[0]).toMatchObject({ kind: "UNIT", unitKey: unitKeyOf(unit) });
        expect(waiting[0]!.blockedBy).toHaveLength(1);
        // The first request has written its rows in its own transaction; the committed state shows no Draft PO and no key row yet.
        expect(await prisma.recommendationActionRequest.count({ where: { idempotency_key: k3.toLowerCase() } })).toBe(0);
        expect(await prisma.purchaseOrder.count()).toBe(0);
        proceed();
        const [one, two] = await Promise.all(requests);

        expect([one!.status, two!.status]).toEqual([200, 200]);
        const results = [await approved(one!), await approved(two!)].sort((left, right) => Number(left.replayed) - Number(right.replayed));
        expect(results.map((result) => result.replayed)).toEqual([false, true]);
        expect(results[1]).toEqual({ ...results[0]!, replayed: true });
        expect(results[0]).toMatchObject({ approved_count: 1, draft_po_count: 1 });
        // One key row, one Draft PO set, one writer of rows. The second request stopped at check 4: no draft write and no insert attempt by it.
        expect(await prisma.recommendationActionRequest.count({ where: { idempotency_key: k3.toLowerCase() } })).toBe(1);
        expect(await prisma.purchaseOrder.count()).toBe(1);
        expect(await prisma.recommendationSignOff.count({ where: { ...unitShape(unit), role: "APPROVER" } })).toBe(1);
        expect(writes).toHaveLength(1);
        expect(inserts).toHaveLength(1);
    }, 90_000);
});

// ---------------------------------------------------------------------------------------------------------------------
// AC43: 201 ready units, the server pages, and the filter comes before the page
// ---------------------------------------------------------------------------------------------------------------------

describe("AC43: 201 ready units of 5 WOs each (BR8, S22)", () => {
    test("[M78-9] AC43: the READY pages hold 200 and 1 unit; an approve of the first 200 units succeeds; a new read with an empty cursor and limit 200 holds only the last unit, and its approve works", async () => {
        const supplier = await createSupplier("t78u", "LOCAL");
        const items: Array<Awaited<ReturnType<typeof createCandidateItem>>> = [];
        for (let index = 0; index < 5; index += 1) items.push(await createCandidateItem(`T78U${index}`, supplier.id));
        const reference = await createGroup("PRDV T78 ref");
        const groups = await prisma.forecastGroup.createManyAndReturn({
            data: Array.from({ length: 201 }, (_unused, index) => ({ name: `PRDV T78 unit ${index}`, name_key: `PRDV T78 UNIT ${index}`, created_by: PRODEV_ACTOR })),
            select: { id: true },
        });
        const projections = await prisma.prodevProjection.createManyAndReturn({
            data: groups.map((row) => ({ forecast_group_id: row.id, reference_group_id: reference.id, launch_month: 1, launch_year: YEAR_43, horizon: 3, created_by: PRODEV_ACTOR })),
            select: { id: true },
        });
        await prisma.rMWorkOrder.createMany({
            data: projections.flatMap((projection) => items.map((item) => ({
                item_id: item.id, item_type: "RM" as const, source: "PRODEV" as const, prodev_projection_id: projection.id, month: 1, year: YEAR_43,
                quantity: new Prisma.Decimal(5), created_by: WRITER, updated_by: WRITER,
            }))),
        });
        // The MAKER rows of the 201 units: each fingerprint comes from the content of its unit, so every unit is ready (WAITING_APPROVAL, no blocker).
        const makers = [];
        for (const projection of projections) {
            const unit: SignOffUnit = { scope: "PRODEV", projectionId: projection.id, month: 1, year: YEAR_43 };
            makers.push({
                ...unitShape(unit), role: "MAKER" as const, fingerprint: (await loadUnitContent(prisma, unit)).fingerprint,
                signer_account_id: "wosg-t78-maker", signer_email: MAKER_EMAIL, signer_name: "T78 Maker",
            });
        }
        await prisma.recommendationSignOff.createMany({ data: makers });

        const read = async (extra: Record<string, string>): Promise<ResponseRecommendationUnitsDTO> => {
            const res = await app.request(unitsUrl(`1-${YEAR_43}`, extra), { headers: { Authorization: `Bearer ${approveToken}` } });
            expect(res.status).toBe(200);
            return ResponseRecommendationUnitsSchema.parse(await dataOf(res));
        };
        const entriesOf = (page: ResponseRecommendationUnitsDTO): RecommendationApproveEntryDTO[] =>
            page.units.map((row) => ({ mode: "SIGNED", unit: row.unit, fingerprint: row.fingerprint, maker_sign_off_id: row.maker_sign_off_id! }));

        // The pages of READY: 200 units and a cursor, then the last unit. The counts cover every page.
        // The page checks are collected and asserted at the end, so the check of the new read below is the first assertion that a wrong filter order breaks.
        const pageProblems: string[] = [];
        const firstPage = await read({ filter: "READY", limit: "200" });
        if (firstPage.units.length !== 200) pageProblems.push(`first page holds ${firstPage.units.length} units`);
        if (firstPage.next_cursor === null) pageProblems.push("first page has no cursor");
        if (firstPage.counts.ready !== 201) pageProblems.push(`counts.ready is ${firstPage.counts.ready}`);
        const secondPage = firstPage.next_cursor === null ? null : await read({ filter: "READY", limit: "200", cursor: firstPage.next_cursor });
        if (secondPage?.units.length !== 1) pageProblems.push(`second page holds ${secondPage?.units.length} units`);
        if (secondPage?.next_cursor !== null) pageProblems.push("second page has a cursor");
        // The last ready unit in the cursor order: the Projection with the highest id (the kind and the month are the same for all 201 units).
        const lastKey = projections.map((projection) => projection.id).sort()[200]!;
        // The second page holds exactly the last unit, and the unit appears on no earlier page (a cursor that repeats a unit fails here; T1-R1-F7).
        const firstKeys = firstPage.units.map((row) => row.unit.key);
        if (firstKeys.includes(lastKey)) pageProblems.push("first page holds the last unit");
        if (new Set(firstKeys).size !== firstKeys.length) pageProblems.push("first page repeats a unit");
        if (secondPage?.units.map((row) => row.unit.key).join(",") !== lastKey) pageProblems.push(`second page holds ${secondPage?.units.map((row) => row.unit.key).join(",")}, not ${lastKey}`);
        if (secondPage?.units.some((row) => firstKeys.includes(row.unit.key))) pageProblems.push("second page repeats a unit of the first page");

        // The approve of the first 200 units (1000 WOs, within both bounds): the draft grouping is required because 200 units share one supplier.
        const res = await approve({ idempotency_key: crypto.randomUUID(), grouping: "MERGE", units: entriesOf(firstPage) });
        expect(res.status).toBe(200);
        const firstApprove = await approved(res);
        if (firstApprove.approved_count !== 200 || firstApprove.skipped_count !== 0) pageProblems.push(`the approve of the first page approved ${firstApprove.approved_count} and skipped ${firstApprove.skipped_count}`);

        // A new read: an empty cursor and limit 200. The 200 approved units come first in the cursor order and are DONE now, so the filter must
        // run before the page is cut: the READY page holds the last unit only.
        const again = await read({ filter: "READY", limit: "200" });
        expect(again.units.map((row) => `${row.unit.kind}:${row.unit.key}`)).toEqual([`PRODEV:${lastKey}`]);
        expect(again.counts).toMatchObject({ ready: 1, done: 200 });
        expect(again.next_cursor).toBeNull();
        const lastApprove = await approve({ idempotency_key: crypto.randomUUID(), units: entriesOf(again) });
        expect(lastApprove.status).toBe(200);
        expect(await approved(lastApprove)).toMatchObject({ approved_count: 1, skipped_count: 0 });
        expect(pageProblems).toEqual([]);
    }, 300_000);
});
