import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { ResponseRecommendationApproveSchema, type RecommendationApproveEntryDTO } from "@erp/shared/forecast/recommendation/recommendation-approval.schema";
import prisma from "../../../../config/prisma.js";
import { computeRecommendationState } from "../../../../modules/application/forecast/internal/sign-off/recommendation-stage.shared.js";
import { loadUnitContent, type SignOffUnit } from "../../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { useApprovalRelease } from "../../../fixtures/recommendation-release.js";
import { markLegacyUnits, setRecommendationStage } from "../../../fixtures/recommendation-units.js";
import { discontinueUnit } from "../../../forecast/sign-off/recommendation-flow.fixtures.js";
import { dataOf, postJson, tokenFor } from "../../../forecast/sign-off/sign-off.route-helpers.js";
import { createItemRm, createSigner, createWorkOrder, type SignerFixture } from "../../../forecast/sign-off/sign-off.fixtures.js";
import { createSupplier } from "../../../fixtures/legacy-move.fixture.js";
import {
    addItem, cleanupApproveFlow, createSnapshot, draftPosOf, emptyEntry, groupUnitOf, holdRows, holdUnit, only, refOf, sleep, waitingUnit, waitUntilBlocked,
} from "./recommendation-approval.fixtures.js";

// T37 (be-approve): the order of the checks of the approve (flow.md → Replay and idempotency, checks 5 to 7) through the route, the
// error status of a refused single unit, the cause of a refused unit in a multi-unit request, and the held-lock races. Every
// refusal leaves no row. Units are Discontinue units of 2082 (and group units of 2084), far from the other files.
const URL = "/api/app/purchase/po/recommendation-approval/approve";
const YEAR = 2082;
const GROUP_YEAR = 2084;
const APPROVE_SCOPE = "recommendation:approve:";

let manager: SignerFixture;
let token: string;

beforeEach(async () => {
    await cleanupApproveFlow();
    manager = await createSigner("ra-order");
    token = await tokenFor(manager, ["forecast:rm:approve"]);
});
afterAll(cleanupApproveFlow);
useApprovalRelease();

const bodyOf = (units: RecommendationApproveEntryDTO[], extra: Record<string, unknown> = {}) => ({ idempotency_key: crypto.randomUUID(), units, ...extra });
const approve = async (body: unknown) => postJson(URL, body, token);
const approved = async (res: Response) => ResponseRecommendationApproveSchema.parse(await dataOf(res));
type ErrorBody = { code?: string; details?: Record<string, unknown> };
const errorOf = async (res: Response) => (await res.json()) as ErrorBody;

const writtenRows = async () => ({
    approvers: await prisma.recommendationSignOff.count({ where: { role: "APPROVER" } }),
    approvedWorkOrders: await prisma.rMWorkOrder.count({ where: { status: "APPROVED", item: { sku: { startsWith: "WOSG-" } } } }),
    changes: await prisma.rMWorkOrderChange.count({ where: { type: "APPROVED", item: { sku: { startsWith: "WOSG-" } } } }),
    purchaseOrders: await prisma.purchaseOrder.count(),
    allocations: await prisma.pOWorkOrderAllocation.count({ where: { recommendation_sign_off_id: { not: null } } }),
    events: await prisma.recommendationUnitEvent.count(),
    requests: await prisma.recommendationActionRequest.count({ where: { idempotency_scope: { startsWith: APPROVE_SCOPE } } }),
    logs: await prisma.loggingActivity.count({ where: { email: { endsWith: "@wosg.test" } } }),
});

/** A unit that a single-unit request refuses: the status, the code, and no row. */
const expectRefused = async (res: Response, status: number, code: string, before: Awaited<ReturnType<typeof writtenRows>>) => {
    expect(res.status).toBe(status);
    expect((await errorOf(res)).code).toBe(code);
    expect(await writtenRows()).toEqual(before);
};

describe("stage, then id, then content (R34)", () => {
    test("AC9: Given a DRAFT unit that a stale screen sends as ready, then 409 RECOMMENDATION_WRONG_STAGE with current_stage DRAFT, not SIGN_OFF_STALE", async () => {
        const supplier = await createSupplier("a", "LOCAL");
        const unit = discontinueUnit(1, YEAR);
        await addItem(unit, { suffix: "O1", quantity: 5, supplierId: supplier.id });
        const entry: RecommendationApproveEntryDTO = { mode: "SIGNED", unit: refOf(unit), fingerprint: (await loadUnitContent(prisma, unit)).fingerprint, maker_sign_off_id: crypto.randomUUID() };
        const before = await writtenRows();

        const res = await approve(bodyOf([entry]));

        expect(res.status).toBe(409);
        const body = await errorOf(res);
        expect(body).toMatchObject({ code: "RECOMMENDATION_WRONG_STAGE", details: { current_stage: "DRAFT" } });
        expect(await writtenRows()).toEqual(before);
    });

    test("AB3, AC16b, AB8: Given the unit was approved, revised, and submitted again as S2 with the same content, then a new key with S1 answers 409 SIGN_OFF_STALE and creates no Draft PO; the first key still returns its stored result", async () => {
        const supplier = await createSupplier("a", "LOCAL");
        const unit = discontinueUnit(2, YEAR);
        const { entry } = await waitingUnit(unit, [{ suffix: "O2", quantity: 5, supplierId: supplier.id }]);
        const k1 = crypto.randomUUID();
        const first = await approved(await approve({ idempotency_key: k1, units: [entry] }));
        // The revise and the second submit, as direct rows (S1 fixture): the active MAKER row is now S2 and the unit is WAITING_APPROVAL.
        await setRecommendationStage(unit, "WAITING_APPROVAL");
        const before = await writtenRows();

        const stale = await approve(bodyOf([entry]));
        const replay = await approve({ idempotency_key: k1, units: [entry] });

        await expectRefused(stale, 409, "SIGN_OFF_STALE", before);
        expect(await approved(replay)).toEqual({ ...first, replayed: true });
        expect(await draftPosOf(supplier.id)).toHaveLength(1);
    });

    test("AC16j: Given the unit is approved by A2 for M1, then a new key with M1 is ALREADY_APPROVED with the slugs now; after a second submit M2 it is SIGN_OFF_STALE; after the unit is APPROVED again by A3 it is WRONG_STAGE with current_stage APPROVED", async () => {
        const supplier = await createSupplier("a", "LOCAL");
        const unit = discontinueUnit(3, YEAR);
        const { entry } = await waitingUnit(unit, [{ suffix: "O3", quantity: 5, supplierId: supplier.id }]);
        await approve(bodyOf([entry]));
        const po = only(await draftPosOf(supplier.id));
        const before = await writtenRows();

        const already = await approved(await approve(bodyOf([entry])));

        expect(already.results[0]).toMatchObject({ result: "ALREADY_APPROVED", cause: null, draft_pos: [{ po_slug: po.slug }] });
        expect(await writtenRows()).toEqual({ ...before, requests: before.requests + 1 });

        await setRecommendationStage(unit, "WAITING_APPROVAL");
        const afterSubmit = await writtenRows();
        await expectRefused(await approve(bodyOf([entry])), 409, "SIGN_OFF_STALE", afterSubmit);

        await setRecommendationStage(unit, "APPROVED");
        const afterApprove = await writtenRows();
        const wrongStage = await approve(bodyOf([entry]));
        expect((await errorOf(wrongStage)).details).toEqual({ current_stage: "APPROVED" });
        expect(wrongStage.status).toBe(409);
        expect(await writtenRows()).toEqual(afterApprove);
    });

    test("AC16k: Given the MAKER and the APPROVER row have the same signed_at, then the lifecycle id is the APPROVER row and an approve replay with the maker id reads it as ALREADY_APPROVED", async () => {
        const unit = discontinueUnit(4, YEAR);
        await waitingUnit(unit, [{ suffix: "O4", quantity: 5 }]);
        const signedAt = new Date("2082-04-10T08:00:00.000Z");
        const { maker, approver } = await setRecommendationStage(unit, "APPROVED", { makerRow: { signedAt, seq: 9_200_000_001n }, approverRow: { signedAt, seq: 9_200_000_002n } });
        const fingerprint = (await loadUnitContent(prisma, unit)).fingerprint;

        const body = bodyOf([{ mode: "SIGNED", unit: refOf(unit), fingerprint, maker_sign_off_id: maker!.id }]);
        const res = await approve(body);

        expect(res.status).toBe(200);
        expect((await computeRecommendationState(prisma, unit)).lifecycleId).toBe(approver!.id);
        const first = await approved(res);
        expect(first.results[0]).toMatchObject({ result: "ALREADY_APPROVED" });

        // The replay (T08, A2-R1-F8): the same body and key return the stored first result and write nothing.
        const afterFirst = await writtenRows();
        const replay = await approve(body);

        expect(replay.status).toBe(200);
        expect(await approved(replay)).toEqual({ ...first, replayed: true });
        expect(await writtenRows()).toEqual(afterFirst);
    });

    test("AC8: Given the unit and its MAKER row still match but the request fingerprint is wrong (the screen is stale), then 409 SIGN_OFF_STALE and no WO or Draft PO is stored", async () => {
        const supplier = await createSupplier("a", "LOCAL");
        const unit = discontinueUnit(5, YEAR);
        const { entry } = await waitingUnit(unit, [{ suffix: "O5", quantity: 5, supplierId: supplier.id }]);
        // Only the request fingerprint differs (A2-R1-F9): the MAKER fingerprint equals the fingerprint now.
        const stale = { ...entry, fingerprint: "0".repeat(64) } as RecommendationApproveEntryDTO;
        const before = await writtenRows();

        await expectRefused(await approve(bodyOf([stale])), 409, "SIGN_OFF_STALE", before);

        expect(await draftPosOf(supplier.id)).toHaveLength(0);
    });

    test("AC8b: Given a WO changed by a direct update and the screen reloaded (the request fingerprint equals the unit now), then the MAKER fingerprint differs and the approve answers 409 SIGN_OFF_STALE with nothing stored", async () => {
        const supplier = await createSupplier("a", "LOCAL");
        const unit = discontinueUnit(6, YEAR);
        const { entry, items } = await waitingUnit(unit, [{ suffix: "O6", quantity: 5, supplierId: supplier.id }]);
        await prisma.rMWorkOrder.update({ where: { id: items[0]!.workOrder.id }, data: { quantity: 9, version: { increment: 1 } } });
        const reloaded = { ...entry, fingerprint: (await loadUnitContent(prisma, unit)).fingerprint } as RecommendationApproveEntryDTO;
        const before = await writtenRows();

        await expectRefused(await approve(bodyOf([reloaded])), 409, "SIGN_OFF_STALE", before);

        expect(await prisma.rMWorkOrder.count({ where: { id: items[0]!.workOrder.id, status: "APPROVED" } })).toBe(0);
    });

    test("AB3 (fingerprint clause): Given a direct change of the MAKER row on a unit that passes the stage and the id checks, then 409 SIGN_OFF_STALE", async () => {
        const supplier = await createSupplier("a", "LOCAL");
        const unit = discontinueUnit(7, YEAR);
        const { entry, makerId } = await waitingUnit(unit, [{ suffix: "O7", quantity: 5, supplierId: supplier.id }]);
        await prisma.recommendationSignOff.update({ where: { id: makerId }, data: { fingerprint: "e".repeat(64) } });
        const before = await writtenRows();

        await expectRefused(await approve(bodyOf([entry])), 409, "SIGN_OFF_STALE", before);
    });

    test("AC16b (Priority fingerprint): Given a direct Priority update after the MAKER row, then the approve is stale: 409 SIGN_OFF_STALE", async () => {
        const supplier = await createSupplier("a", "LOCAL");
        const unit = discontinueUnit(8, YEAR);
        const { entry, items } = await waitingUnit(unit, [{ suffix: "O8", quantity: 5, supplierId: supplier.id }]);
        await prisma.rMWorkOrder.update({ where: { id: items[0]!.workOrder.id }, data: { priority: "PRIORITY" } });
        const reloaded = { ...entry, fingerprint: (await loadUnitContent(prisma, unit)).fingerprint } as RecommendationApproveEntryDTO;
        const before = await writtenRows();

        await expectRefused(await approve(bodyOf([reloaded])), 409, "SIGN_OFF_STALE", before);
    });
});

describe("EMPTY entries (BR14, AC20f)", () => {
    const groupItem = async (suffix: string, kind: "FFO" | "FP_LOCAL" | "FP_IMPORT", month: number) => {
        const item = await createItemRm(suffix, kind);
        const workOrder = await createWorkOrder(item.id, 5, { period: { month, year: GROUP_YEAR } });
        return { item, workOrder, unit: await groupUnitOf(workOrder) };
    };

    test("AC20f: Given three EMPTY entries of one month, then the checks run in the order stage, id, NOT_EMPTY: an APPROVED unit gets WRONG_STAGE, a DRAFT unit with an old lifecycle id gets SIGN_OFF_STALE, a DRAFT unit with the current id gets NOT_EMPTY", async () => {
        const approvedUnit = (await groupItem("EM1", "FFO", 4)).unit;
        const staleUnit = (await groupItem("EM2", "FP_LOCAL", 4)).unit;
        const notEmptyUnit = (await groupItem("EM3", "FP_IMPORT", 4)).unit;
        await setRecommendationStage(approvedUnit, "APPROVED");
        const before = await writtenRows();

        // The NOT_EMPTY entry has the current lifecycle id, a WO above 0, and a wrong fingerprint: NOT_EMPTY comes before the fingerprint (A2-R1-F9).
        const notEmptyEntry = { ...(await emptyEntry(notEmptyUnit)), fingerprint: "0".repeat(64) } as RecommendationApproveEntryDTO;
        const res = await approve(bodyOf([
            await emptyEntry(approvedUnit),
            await emptyEntry(staleUnit, crypto.randomUUID()),
            notEmptyEntry,
        ]));

        expect(res.status).toBe(200);
        const data = await approved(res);
        expect(data.results.map((row) => [row.result, row.cause])).toEqual([["SKIPPED", "WRONG_STAGE"], ["SKIPPED", "SIGN_OFF_STALE"], ["SKIPPED", "NOT_EMPTY"]]);
        expect(data.results[0]).toMatchObject({ current_stage: "APPROVED" });
        expect(await writtenRows()).toEqual({ ...before, requests: 1 });
    });

    test("AC20: Given a single EMPTY entry of a unit with a WO above 0, then 422 RECOMMENDATION_NOT_EMPTY and nothing is stored", async () => {
        const { unit } = await groupItem("EM4", "FFO", 5);
        const before = await writtenRows();

        await expectRefused(await approve(bodyOf([await emptyEntry(unit)])), 422, "RECOMMENDATION_NOT_EMPTY", before);
    });
});

describe("one error per refused single unit, one cause per refused unit of a request (api.md → Single-unit rule)", () => {
    test("Given an item with no preferred supplier, then 422 RECOMMENDATION_SUPPLIER_MISSING carries the item rows and nothing is stored", async () => {
        const unit = discontinueUnit(1, YEAR + 1);
        const { entry, items } = await waitingUnit(unit, [{ suffix: "S1", quantity: 5 }]);
        const before = await writtenRows();

        const res = await approve(bodyOf([entry]));

        expect(res.status).toBe(422);
        expect(await errorOf(res)).toMatchObject({
            code: "RECOMMENDATION_SUPPLIER_MISSING",
            details: { rows: [{ item_id: items[0]!.item.id, sku: items[0]!.item.sku, cause: "NO_PREFERRED_SUPPLIER" }] },
        });
        expect(await writtenRows()).toEqual(before);
    });

    test("Given a USD link and no valid rate snapshot, then 422 RECOMMENDATION_RATE_MISSING and nothing is stored; with a snapshot the unit is approved", async () => {
        const supplier = await createSupplier("usd", "IMPORT");
        const unit = discontinueUnit(2, YEAR + 1);
        const { entry } = await waitingUnit(unit, [{ suffix: "S2", quantity: 5, supplierId: supplier.id, currency: "USD" }]);
        const before = await writtenRows();

        await expectRefused(await approve(bodyOf([entry])), 422, "RECOMMENDATION_RATE_MISSING", before);
        await createSnapshot();

        expect((await approved(await approve(bodyOf([entry])))).approved_count).toBe(1);
    });

    test("Given a finalized period of an item, then 409 RM_PERIOD_FINALIZED and nothing is stored", async () => {
        const supplier = await createSupplier("a", "LOCAL");
        const unit = discontinueUnit(3, YEAR + 1);
        const { entry, items } = await waitingUnit(unit, [{ suffix: "S3", quantity: 5, supplierId: supplier.id }]);
        await prisma.rMForecast.create({
            data: {
                item_id: items[0]!.item.id, item_type: "RM", month: unit.month, year: unit.year, status: "FINALIZED",
                base_forecast: 1, final_forecast: 1, forecast_for: new Date(Date.UTC(YEAR, 7, 1)), generated_in: new Date(Date.UTC(YEAR, 6, 1)),
            },
        });
        const before = await writtenRows();

        await expectRefused(await approve(bodyOf([entry])), 409, "RM_PERIOD_FINALIZED", before);
    });

    test("AC10: Given two Draft PO counts that differ and no grouping, then 409 RECOMMENDATION_GROUPING_REQUIRED with both counts and nothing is stored", async () => {
        const supplier = await createSupplier("a", "LOCAL");
        const unit = discontinueUnit(4, YEAR + 1);
        const { entry } = await waitingUnit(unit, [
            { suffix: "S4", quantity: 5, supplierId: supplier.id, priority: "PRIORITY" },
            { suffix: "S5", quantity: 5, supplierId: supplier.id },
        ]);
        const before = await writtenRows();

        const res = await approve(bodyOf([entry]));

        expect(res.status).toBe(409);
        expect(await errorOf(res)).toMatchObject({ code: "RECOMMENDATION_GROUPING_REQUIRED", details: { merge_po_count: 1, separate_po_count: 2 } });
        expect(await writtenRows()).toEqual(before);
    });

    test("Given one unit per cause in one request, then 200 with the cause of each unit, the ready unit is approved, and a refused unit leaves no row", async () => {
        const supplier = await createSupplier("a", "LOCAL");
        const usd = await createSupplier("usd", "IMPORT");
        const ready = await waitingUnit(discontinueUnit(1, YEAR + 2), [{ suffix: "C1", quantity: 5, supplierId: supplier.id }]);
        const noSupplier = await waitingUnit(discontinueUnit(2, YEAR + 2), [{ suffix: "C2", quantity: 5 }]);
        const noRate = await waitingUnit(discontinueUnit(3, YEAR + 2), [{ suffix: "C3", quantity: 5, supplierId: usd.id, currency: "USD" }]);
        const finalizedUnit = discontinueUnit(4, YEAR + 2);
        const finalized = await waitingUnit(finalizedUnit, [{ suffix: "C4", quantity: 5, supplierId: supplier.id }]);
        await prisma.rMForecast.create({
            data: {
                item_id: finalized.items[0]!.item.id, item_type: "RM", month: finalizedUnit.month, year: finalizedUnit.year, status: "FINALIZED",
                base_forecast: 1, final_forecast: 1, forecast_for: new Date(Date.UTC(YEAR, 7, 1)), generated_in: new Date(Date.UTC(YEAR, 6, 1)),
            },
        });
        const legacyUnit = discontinueUnit(5, YEAR + 2);
        await markLegacyUnits([legacyUnit]);
        const legacy: RecommendationApproveEntryDTO = { mode: "SIGNED", unit: refOf(legacyUnit), fingerprint: "f".repeat(64), maker_sign_off_id: crypto.randomUUID() };
        const before = await writtenRows();

        const res = await approve(bodyOf([ready.entry, noSupplier.entry, noRate.entry, finalized.entry, legacy]));

        expect(res.status).toBe(200);
        const data = await approved(res);
        expect(data.results.map((row) => [row.result, row.cause])).toEqual([
            ["APPROVED", null], ["SKIPPED", "SUPPLIER_MISSING"], ["SKIPPED", "RATE_MISSING"], ["SKIPPED", "RM_PERIOD_FINALIZED"], ["SKIPPED", "LEGACY"],
        ]);
        expect(data).toMatchObject({ approved_count: 1, skipped_count: 4 });
        const after = await writtenRows();
        expect(after.approvers - before.approvers).toBe(1);
        expect(after.purchaseOrders - before.purchaseOrders).toBe(1);
        expect(await prisma.rMWorkOrder.count({ where: { id: { in: [noSupplier, noRate, finalized].map((unit) => unit.items[0]!.workOrder.id) }, status: "APPROVED" } })).toBe(0);
    });
});

describe("held-lock races: the checks run after the unit locks (PS3, P3-R16-F1)", () => {
    test("AB3, PS3: Given a second connection holds the unit lock, rejects the unit, and commits, then the waiting approve answers 409 RECOMMENDATION_WRONG_STAGE with current_stage REVISION_REQUIRED and nothing is stored", async () => {
        const supplier = await createSupplier("a", "LOCAL");
        const unit = discontinueUnit(1, YEAR + 3);
        const { entry, makerId } = await waitingUnit(unit, [{ suffix: "H1", quantity: 5, supplierId: supplier.id }]);
        const before = await writtenRows();
        const holder = await holdUnit(unit, (tx) => tx.recommendationSignOff.update({
            where: { id: makerId }, data: { ended_at: new Date(), ended_by: "holder@wosg.test", end_reason: "REJECTED", end_note: "Ditolak oleh penahan kunci" },
        }));

        const pending = approve(bodyOf([entry]));
        await waitUntilBlocked();
        expect(await Promise.race([pending.then(() => "done"), sleep(300).then(() => "waiting")])).toBe("waiting");
        holder.release();
        await holder.done;
        const res = await pending;

        expect(res.status).toBe(409);
        expect(await errorOf(res)).toMatchObject({ code: "RECOMMENDATION_WRONG_STAGE", details: { current_stage: "REVISION_REQUIRED" } });
        expect(await writtenRows()).toEqual(before);
    });

    test("AB3: Given the same race in a request of two units, then the refused unit is the cause WRONG_STAGE and the other unit is approved", async () => {
        const supplier = await createSupplier("a", "LOCAL");
        const first = await waitingUnit(discontinueUnit(2, YEAR + 3), [{ suffix: "H2", quantity: 5, supplierId: supplier.id }]);
        const second = await waitingUnit(discontinueUnit(3, YEAR + 3), [{ suffix: "H3", quantity: 5, supplierId: supplier.id }]);
        const holder = await holdUnit(discontinueUnit(2, YEAR + 3), (tx) => tx.recommendationSignOff.update({
            where: { id: first.makerId }, data: { ended_at: new Date(), ended_by: "holder@wosg.test", end_reason: "REJECTED", end_note: "Ditolak" },
        }));

        const pending = approve(bodyOf([first.entry, second.entry], { grouping: "MERGE" }));
        await waitUntilBlocked();
        holder.release();
        await holder.done;
        const data = await approved(await pending);

        expect(data.results.map((row) => [row.result, row.cause])).toEqual([["SKIPPED", "WRONG_STAGE"], ["APPROVED", null]]);
        expect(data.results[0]).toMatchObject({ current_stage: "REVISION_REQUIRED" });
    });

    test("AC55b, D14: Given the preferred supplier of an item changes while a single-unit approve waits for its item lock, then 409 RECOMMENDATION_SUPPLIER_CHANGED and nothing is stored", async () => {
        const a = await createSupplier("a", "LOCAL");
        const b = await createSupplier("b", "LOCAL");
        const unit = discontinueUnit(4, YEAR + 3);
        const { items, entry } = await waitingUnit(unit, [{ suffix: "H4", quantity: 5, supplierId: a.id }]);
        const itemId = items[0]!.item.id;
        const before = await writtenRows();
        const holder = await holdRows(
            (tx) => tx.$executeRaw`SELECT 1 FROM items WHERE id = ${itemId} FOR UPDATE`.then(() => undefined),
            async (tx) => {
                await tx.itemSupplier.deleteMany({ where: { item_id: itemId } });
                await tx.itemSupplier.create({ data: { item_id: itemId, supplier_id: b.id, unit_price: 10, currency: "IDR", is_preferred: true } });
            },
        );

        const pending = approve(bodyOf([entry]));
        await waitUntilBlocked();
        holder.release();
        await holder.done;

        await expectRefused(await pending, 409, "RECOMMENDATION_SUPPLIER_CHANGED", before);
    });

    test("AC55: Given item X moves from supplier A to B while item Y of the request already uses B, then the unit of X is SKIPPED with SUPPLIER_CHANGED, also when B is in the locked set", async () => {
        const a = await createSupplier("a", "LOCAL");
        const b = await createSupplier("b", "LOCAL");
        const unit = discontinueUnit(5, YEAR + 3);
        const { items, entry } = await waitingUnit(unit, [
            { suffix: "H5", quantity: 5, supplierId: a.id },
            { suffix: "H6", quantity: 5, supplierId: b.id },
        ]);
        const itemId = items[0]!.item.id;
        // X has a second, not preferred link to B. The second connection flips the preferred flag only: a change of the supplier
        // column would take a key lock on the supplier row B, which the approve already holds, and the two would deadlock.
        await prisma.itemSupplier.create({ data: { item_id: itemId, supplier_id: b.id, unit_price: 10, currency: "IDR", is_preferred: false } });
        const other = await waitingUnit(discontinueUnit(6, YEAR + 3), [{ suffix: "H7", quantity: 5, supplierId: b.id }]);
        const before = await writtenRows();
        const holder = await holdRows(
            (tx) => tx.$executeRaw`SELECT 1 FROM items WHERE id = ${itemId} FOR UPDATE`.then(() => undefined),
            async (tx) => {
                await tx.itemSupplier.updateMany({ where: { item_id: itemId, supplier_id: a.id }, data: { is_preferred: false } });
                await tx.itemSupplier.updateMany({ where: { item_id: itemId, supplier_id: b.id }, data: { is_preferred: true } });
            },
        );

        const pending = approve(bodyOf([entry, other.entry]));
        await waitUntilBlocked();
        holder.release();
        await holder.done;
        const data = await approved(await pending);

        expect(data.results.map((row) => [row.result, row.cause])).toEqual([["SKIPPED", "SUPPLIER_CHANGED"], ["APPROVED", null]]);
        const after = await writtenRows();
        expect(after.approvers - before.approvers).toBe(1);
        expect(await draftPosOf(a.id)).toHaveLength(0);
    });
});
