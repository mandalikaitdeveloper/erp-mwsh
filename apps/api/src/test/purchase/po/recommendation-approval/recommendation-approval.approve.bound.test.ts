import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { ResponseRecommendationApproveSchema, type RecommendationApproveEntryDTO } from "@erp/shared/forecast/recommendation/recommendation-approval.schema";
import prisma from "../../../../config/prisma.js";
import { loadUnitContent, type SignOffUnit } from "../../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { useApprovalRelease } from "../../../fixtures/recommendation-release.js";
import { setRecommendationStage } from "../../../fixtures/recommendation-units.js";
import { traceStatements } from "../../../fixtures/statements.js";
import { discontinueUnit } from "../../../forecast/sign-off/recommendation-flow.fixtures.js";
import { dataOf, postJson, tokenFor } from "../../../forecast/sign-off/sign-off.route-helpers.js";
import { createItemRm, createSigner } from "../../../forecast/sign-off/sign-off.fixtures.js";
import { createSupplier } from "../../../fixtures/legacy-move.fixture.js";
import { cleanupApproveFlow, emptyEntry, holdUnit, refOf, waitUntilBlocked } from "./recommendation-approval.fixtures.js";

// T37 (be-approve): the 2000-WO bound of a request of several units (S15, S22, R18, R31) and the chunk size of the batch
// statements. 2600 items with a preferred supplier exist in each test; the units are Discontinue units of 2083.
const URL = "/api/app/purchase/po/recommendation-approval/approve";
const YEAR = 2083;
const APPROVE_SCOPE = "recommendation:approve:";
const ITEM_COUNT = 2600;
const WRITER = "wosg.writer@wosg.test";

let itemIds: string[] = [];
let token: string;

beforeEach(async () => {
    await cleanupApproveFlow();
    const manager = await createSigner("ra-bound");
    token = await tokenFor(manager, ["forecast:rm:approve"]);
    const supplier = await createSupplier("a", "LOCAL");
    const sample = await createItemRm("BND0", "NONE");
    const base = await prisma.item.findUniqueOrThrow({ where: { id: sample.id }, select: { category_id: true, unit_id: true, updated_by: true } });
    await prisma.item.createMany({
        data: Array.from({ length: ITEM_COUNT }, (_unused, index) => ({
            sku: `WOSG-BND-${String(index).padStart(4, "0")}`, type: "RM" as const, name: `WOSG bound ${index}`,
            category_id: base.category_id, unit_id: base.unit_id, updated_by: base.updated_by,
        })),
    });
    itemIds = (await prisma.item.findMany({ where: { sku: { startsWith: "WOSG-BND-" } }, select: { id: true }, orderBy: { sku: "asc" } })).map((row) => row.id);
    await prisma.itemSupplier.createMany({ data: itemIds.map((item_id) => ({ item_id, supplier_id: supplier.id, unit_price: 10, currency: "IDR", is_preferred: true })) });
}, 120_000);
afterAll(cleanupApproveFlow, 120_000);
useApprovalRelease();

/** WOs of the items `from` to `to` (exclusive) in the unit, written directly. */
const addWorkOrders = (unit: SignOffUnit, from: number, to: number, quantity = 1) =>
    prisma.rMWorkOrder.createMany({
        data: itemIds.slice(from, to).map((item_id) => ({
            item_id, item_type: "RM" as const, source: "DISCONTINUE" as const, month: unit.month, year: unit.year, quantity, created_by: WRITER, updated_by: WRITER,
        })),
    });

const randomSigned = (unit: SignOffUnit): RecommendationApproveEntryDTO => ({
    mode: "SIGNED", unit: refOf(unit), fingerprint: "a".repeat(64), maker_sign_off_id: crypto.randomUUID(),
});
const readySigned = async (unit: SignOffUnit): Promise<RecommendationApproveEntryDTO> => {
    const { maker } = await setRecommendationStage(unit, "WAITING_APPROVAL");
    return { mode: "SIGNED", unit: refOf(unit), fingerprint: (await loadUnitContent(prisma, unit)).fingerprint, maker_sign_off_id: maker!.id };
};
const approve = async (body: unknown) => postJson(URL, body, token);
const bodyOf = (units: RecommendationApproveEntryDTO[], extra: Record<string, unknown> = {}) => ({ idempotency_key: crypto.randomUUID(), units, ...extra });
type ErrorBody = { code?: string };

const storedRows = async () => ({
    requests: await prisma.recommendationActionRequest.count({ where: { idempotency_scope: { startsWith: APPROVE_SCOPE } } }),
    approvers: await prisma.recommendationSignOff.count({ where: { role: "APPROVER" } }),
    approvedWorkOrders: await prisma.rMWorkOrder.count({ where: { status: "APPROVED", item: { sku: { startsWith: "WOSG-" } } } }),
    purchaseOrders: await prisma.purchaseOrder.count(),
    events: await prisma.recommendationUnitEvent.count(),
});

describe("the 2000-WO bound (S15, AC54, AC54b, AB11)", () => {
    test("AC54, AB11: Given 3 units that hold 2505 WOs in total, then 422 RECOMMENDATION_BATCH_TOO_LARGE and nothing is stored", async () => {
        const units = [discontinueUnit(1, YEAR), discontinueUnit(2, YEAR), discontinueUnit(3, YEAR)];
        await addWorkOrders(units[0]!, 0, 2500);
        await addWorkOrders(units[1]!, 0, 3);
        await addWorkOrders(units[2]!, 0, 2);
        const before = await storedRows();

        const res = await approve(bodyOf(units.map(randomSigned)));

        expect(res.status).toBe(422);
        expect(((await res.json()) as ErrorBody).code).toBe("RECOMMENDATION_BATCH_TOO_LARGE");
        expect(await storedRows()).toEqual(before);
    }, 120_000);

    test("AC54: Given one unit of 2500 WOs alone, then it is approved (no bound for one unit), and each batch statement runs ceil(rows / 1000) chunks: 3 for the lines and the allocations, 1 for the 25 Draft POs", async () => {
        const unit = discontinueUnit(4, YEAR);
        await addWorkOrders(unit, 0, 2500);
        const entry = await readySigned(unit);

        const { result: res, statements } = await traceStatements(() => approve(bodyOf([entry])));

        expect(res.status).toBe(200);
        const data = ResponseRecommendationApproveSchema.parse(await dataOf(res));
        expect(data).toMatchObject({ approved_count: 1, skipped_count: 0, draft_po_count: 25 });
        expect(data.results[0]!.draft_pos).toHaveLength(25);
        const inserts = (table: string) => statements.filter((text) => new RegExp(`INSERT INTO\\s+(?:"public"\\.)?"?${table}"?\\s`).test(text)).length;
        expect(inserts("po_work_order_allocations")).toBe(3);
        expect(inserts("purchase_order_items")).toBe(3);
        expect(inserts("purchase_orders")).toBe(1);
        // The WO approval (flow.md:326-340, A2-R1-F11): three chunks of the WO update and of the change rows, and every row stored.
        const updates = (table: string) => statements.filter((text) => new RegExp(`UPDATE\\s+(?:"public"\\.)?"?${table}"?\\s+SET`).test(text)).length;
        expect(updates("rm_work_orders")).toBe(3);
        expect(inserts("rm_work_order_changes")).toBe(3);
        expect(await prisma.rMWorkOrder.count({ where: { status: "APPROVED", source: "DISCONTINUE", month: unit.month, year: unit.year } })).toBe(2500);
        expect(await prisma.rMWorkOrderChange.count({ where: { type: "APPROVED", unit_scope: "DISCONTINUE", month: unit.month, year: unit.year } })).toBe(2500);
        expect(await prisma.pOWorkOrderAllocation.count({ where: { recommendation_sign_off_id: { not: null } } })).toBe(2500);
    }, 300_000);

    test("AC54b: Given 2 units that held 1990 WOs when the request started and a WO writer adds 20 WOs before the request gets the unit locks, then the request reads under the locks, counts 2010, answers 422, and stores nothing", async () => {
        const unitA = discontinueUnit(5, YEAR);
        const unitB = discontinueUnit(6, YEAR);
        await addWorkOrders(unitA, 0, 1000);
        await addWorkOrders(unitB, 1000, 1990);
        const before = await storedRows();
        const holder = await holdUnit(unitA, () => addWorkOrders(unitB, 1990, 2010));

        const pending = approve(bodyOf([randomSigned(unitA), randomSigned(unitB)]));
        await waitUntilBlocked();
        holder.release();
        await holder.done;
        const res = await pending;

        expect(res.status).toBe(422);
        expect(((await res.json()) as ErrorBody).code).toBe("RECOMMENDATION_BATCH_TOO_LARGE");
        expect(await storedRows()).toEqual(before);
    }, 120_000);

    test("AC43f, S22, G1: Given an EMPTY unit of 1500 WOs of quantity 0 and a unit of 600 WOs, then 422 (the WOs of quantity 0 count); given the EMPTY unit alone with 2500 WOs of quantity 0, then it is confirmed", async () => {
        const emptyUnit = discontinueUnit(7, YEAR);
        const signedUnit = discontinueUnit(8, YEAR);
        await addWorkOrders(emptyUnit, 0, 1500, 0);
        await addWorkOrders(signedUnit, 0, 600);
        const before = await storedRows();

        const refused = await approve(bodyOf([await emptyEntry(emptyUnit), randomSigned(signedUnit)]));

        expect(refused.status).toBe(422);
        expect(((await refused.json()) as ErrorBody).code).toBe("RECOMMENDATION_BATCH_TOO_LARGE");
        expect(await storedRows()).toEqual(before);

        const largeEmpty = discontinueUnit(9, YEAR);
        await addWorkOrders(largeEmpty, 0, 2500, 0);

        const alone = await approve(bodyOf([await emptyEntry(largeEmpty)]));

        expect(alone.status).toBe(200);
        expect(ResponseRecommendationApproveSchema.parse(await dataOf(alone))).toMatchObject({ confirmed_empty_count: 1, skipped_count: 0 });
    }, 300_000);

    test("AC16i, AC46: Given a request of 3 units with key K that approved 1900 WOs and a revision then raised them to 2100, then the same K returns the stored first result with replayed true, not 422; a new key answers 422", async () => {
        const units = [discontinueUnit(10, YEAR), discontinueUnit(11, YEAR), discontinueUnit(12, YEAR)];
        await addWorkOrders(units[0]!, 0, 600);
        await addWorkOrders(units[1]!, 600, 1200);
        await addWorkOrders(units[2]!, 1200, 1900);
        const entries = [await readySigned(units[0]!), await readySigned(units[1]!), await readySigned(units[2]!)];
        const key = crypto.randomUUID();
        const first = await approve({ idempotency_key: key, grouping: "MERGE", units: entries });
        expect(first.status).toBe(200);
        const firstData = ResponseRecommendationApproveSchema.parse(await dataOf(first));
        expect(firstData.approved_count).toBe(3);
        await addWorkOrders(units[2]!, 1900, 2100);
        const before = await storedRows();

        const replay = await approve({ idempotency_key: key, grouping: "MERGE", units: entries });
        const fresh = await approve({ idempotency_key: crypto.randomUUID(), grouping: "MERGE", units: entries });

        expect(replay.status).toBe(200);
        expect(ResponseRecommendationApproveSchema.parse(await dataOf(replay))).toEqual({ ...firstData, replayed: true });
        expect(fresh.status).toBe(422);
        expect(((await fresh.json()) as ErrorBody).code).toBe("RECOMMENDATION_BATCH_TOO_LARGE");
        expect(await storedRows()).toEqual(before);
    }, 600_000);
});
