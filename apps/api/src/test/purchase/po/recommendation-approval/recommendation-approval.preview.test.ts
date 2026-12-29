import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import { ResponseRecommendationApprovePreviewSchema, type RecommendationApproveEntryDTO } from "@erp/shared/forecast/recommendation/recommendation-approval.schema";
import prisma from "../../../../config/prisma.js";
import { previewApproval } from "../../../../modules/application/purchase/po/recommendation-approval/recommendation-approval.service.js";
import type { SignOffUnit } from "../../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { loadUnitContent } from "../../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { markLegacyUnits, setRecommendationStage } from "../../../fixtures/recommendation-units.js";
import { statementsOf } from "../../../fixtures/statements.js";
import { createItemRm, createWorkOrder } from "../../../forecast/sign-off/sign-off.fixtures.js";
import { cleanupRecommendationFlow, discontinueUnit, periodOf } from "../../../forecast/sign-off/recommendation-flow.fixtures.js";
import { cleanupPurchaseProdev, createPoLine, createSupplier } from "../../../fixtures/legacy-move.fixture.js";
import { markPoLinked } from "./recommendation-approval.fixtures.js";

// T35 (be-approve): the preview of the approve (api.md → `POST preview`, flow.md → Approve algorithm steps 2 to 5). It
// classifies each entry set-based, builds the grouping plan, and writes nothing. Every unit is a Discontinue unit of
// 2041 (and 2060 to 2064 for the statement count), far from the periods of the other files.
const YEAR = 2041;

// The PO lines of `createPoLine` hold allocations that restrict the WO delete: `cleanupPurchaseProdev` removes them first.
const cleanup = async () => {
    await cleanupPurchaseProdev();
    await cleanupRecommendationFlow();
    await prisma.exchangeRateHistory.deleteMany({ where: { work_orders: { none: {} }, purchase_orders: { none: {} } } });
};
beforeEach(cleanup);
afterAll(cleanup);

const refOf = (unit: SignOffUnit) => ({ kind: "DISCONTINUE" as const, key: "DISCONTINUE", month: unit.month, year: unit.year });

type ItemSpec = { suffix: string; quantity: number; supplierId?: number; currency?: "IDR" | "USD"; minBuy?: number; priority?: "PRIORITY" | "NON_PRIORITY" };

/** An item with a preferred supplier link (or none) and its Discontinue WO in the unit. */
async function addItem(unit: SignOffUnit, spec: ItemSpec) {
    const item = await createItemRm(spec.suffix, "NONE");
    if (spec.supplierId !== undefined) {
        await prisma.itemSupplier.create({
            data: {
                item_id: item.id, supplier_id: spec.supplierId, unit_price: 10, currency: spec.currency ?? "IDR",
                min_buy: spec.minBuy === undefined ? null : new Prisma.Decimal(spec.minBuy), is_preferred: true,
            },
        });
    }
    const workOrder = await createWorkOrder(item.id, spec.quantity, { source: "DISCONTINUE", period: periodOf(unit) });
    if (spec.priority) await prisma.rMWorkOrder.update({ where: { id: workOrder.id }, data: { priority: spec.priority } });
    return { item, workOrder };
}

/** A WAITING_APPROVAL unit with its items, and the SIGNED entry that the screen would send. */
async function waitingUnit(unit: SignOffUnit, specs: ItemSpec[]) {
    const items = [];
    for (const spec of specs) items.push(await addItem(unit, spec));
    const { maker } = await setRecommendationStage(unit, "WAITING_APPROVAL");
    const fingerprint = (await loadUnitContent(prisma, unit)).fingerprint;
    const entry: RecommendationApproveEntryDTO = { mode: "SIGNED", unit: refOf(unit), fingerprint, maker_sign_off_id: maker!.id };
    return { items, maker: maker!, fingerprint, entry };
}

const preview = async (...entries: RecommendationApproveEntryDTO[]) =>
    ResponseRecommendationApprovePreviewSchema.parse(await previewApproval({ units: entries }));

const rowCounts = async () => ({
    workOrders: await prisma.rMWorkOrder.count({ where: { status: "APPROVED", item: { sku: { startsWith: "WOSG-" } } } }),
    purchaseOrders: await prisma.purchaseOrder.count(),
    allocations: await prisma.pOWorkOrderAllocation.count(),
    changes: await prisma.rMWorkOrderChange.count(),
    signOffs: await prisma.recommendationSignOff.count(),
    unitEvents: await prisma.recommendationUnitEvent.count(),
    requests: await prisma.recommendationActionRequest.count(),
});

describe("preview classification (flow.md → Approve algorithm, step 3)", () => {
    test("AC9: Given a WAITING_APPROVAL unit with a supplier, then the unit is counted, nothing is skipped, and the preview writes no row", async () => {
        const supplier = await createSupplier("a", "LOCAL");
        const unit = discontinueUnit(1, YEAR);
        const { entry } = await waitingUnit(unit, [{ suffix: "P1", quantity: 10, supplierId: supplier.id }, { suffix: "P2", quantity: 0, supplierId: supplier.id }]);
        const before = await rowCounts();

        const result = await preview(entry);

        expect(result).toMatchObject({ unit_count: 1, work_order_count: 1, empty_unit_count: 0, skipped: [], merge_po_count: 1, separate_po_count: 1, grouping_required: false });
        expect(await rowCounts()).toEqual(before);
    });

    test("AC9: Given a DRAFT unit that a stale screen sends as ready, then it is skipped with WRONG_STAGE and current_stage DRAFT, not SIGN_OFF_STALE (R34)", async () => {
        const supplier = await createSupplier("a", "LOCAL");
        const unit = discontinueUnit(2, YEAR);
        await addItem(unit, { suffix: "D1", quantity: 5, supplierId: supplier.id });
        const fingerprint = (await loadUnitContent(prisma, unit)).fingerprint;

        const result = await preview({ mode: "SIGNED", unit: refOf(unit), fingerprint, maker_sign_off_id: crypto.randomUUID() });

        expect(result.unit_count).toBe(0);
        expect(result.skipped).toHaveLength(1);
        expect(result.skipped[0]).toMatchObject({ cause: "WRONG_STAGE", current_stage: "DRAFT", unit: refOf(unit) });
        expect(result.skipped[0]?.label).toContain("Discontinue");
    });

    // Each request fails one check only, so the test proves the two refusals, not their order (A1-R1-F9). The order is in the approve order test.
    test("Given a maker id that is not the active one, or a request fingerprint that differs, then each is SIGN_OFF_STALE", async () => {
        const supplier = await createSupplier("a", "LOCAL");
        const unit = discontinueUnit(3, YEAR);
        const { entry, fingerprint } = await waitingUnit(unit, [{ suffix: "S1", quantity: 5, supplierId: supplier.id }]);
        const other = discontinueUnit(4, YEAR);
        const second = await waitingUnit(other, [{ suffix: "S2", quantity: 5, supplierId: supplier.id }]);

        const wrongId = await preview({ ...entry, maker_sign_off_id: crypto.randomUUID() } as RecommendationApproveEntryDTO);
        const wrongFingerprint = await preview({ ...second.entry, fingerprint: "0".repeat(64) } as RecommendationApproveEntryDTO);

        expect(fingerprint).toHaveLength(64);
        expect(wrongId.skipped[0]).toMatchObject({ cause: "SIGN_OFF_STALE", unit: refOf(unit) });
        expect(wrongFingerprint.skipped[0]).toMatchObject({ cause: "SIGN_OFF_STALE", unit: refOf(other) });
    });

    test("Given the content changed after the submit, then the maker fingerprint no longer matches and the unit is SIGN_OFF_STALE", async () => {
        const supplier = await createSupplier("a", "LOCAL");
        const unit = discontinueUnit(5, YEAR);
        const { items, entry } = await waitingUnit(unit, [{ suffix: "C1", quantity: 5, supplierId: supplier.id }]);
        await prisma.rMWorkOrder.update({ where: { id: items[0]!.workOrder.id }, data: { quantity: new Prisma.Decimal(6) } });
        const fresh = (await loadUnitContent(prisma, unit)).fingerprint;

        const result = await preview({ ...entry, fingerprint: fresh } as RecommendationApproveEntryDTO);

        expect(result.skipped[0]).toMatchObject({ cause: "SIGN_OFF_STALE" });
    });

    test("Given an APPROVED unit whose APPROVER row names the request id, then ALREADY_APPROVED; a legacy unit is LEGACY", async () => {
        const supplier = await createSupplier("a", "LOCAL");
        const approvedUnit = discontinueUnit(6, YEAR);
        const approved = await addItem(approvedUnit, { suffix: "AA1", quantity: 5, supplierId: supplier.id });
        const { maker } = await setRecommendationStage(approvedUnit, "APPROVED");
        const legacyUnit = discontinueUnit(7, YEAR);
        await addItem(legacyUnit, { suffix: "LG1", quantity: 5, supplierId: supplier.id });
        await markLegacyUnits([legacyUnit]);
        const fingerprintOf = async (unit: SignOffUnit) => (await loadUnitContent(prisma, unit)).fingerprint;

        const result = await preview(
            { mode: "SIGNED", unit: refOf(approvedUnit), fingerprint: await fingerprintOf(approvedUnit), maker_sign_off_id: maker!.id },
            { mode: "SIGNED", unit: refOf(legacyUnit), fingerprint: await fingerprintOf(legacyUnit), maker_sign_off_id: crypto.randomUUID() },
        );

        expect(approved.workOrder.id).toBeGreaterThan(0);
        expect(result.unit_count).toBe(0);
        expect(result.skipped.map((skip) => [skip.unit.month, skip.cause])).toEqual([[6, "ALREADY_APPROVED"], [7, "LEGACY"]]);
    });

    test("Given an item with quantity above 0 and a finalized period, then RM_PERIOD_FINALIZED", async () => {
        const supplier = await createSupplier("a", "LOCAL");
        const unit = discontinueUnit(8, YEAR);
        const { items, entry } = await waitingUnit(unit, [{ suffix: "F1", quantity: 5, supplierId: supplier.id }]);
        await prisma.rMForecast.create({
            data: {
                item_id: items[0]!.item.id, item_type: "RM", month: unit.month, year: unit.year, status: "FINALIZED",
                base_forecast: 1, final_forecast: 1, forecast_for: new Date(Date.UTC(YEAR, 7, 1)), generated_in: new Date(Date.UTC(YEAR, 6, 1)),
            },
        });

        const result = await preview(entry);

        expect(result.skipped[0]).toMatchObject({ cause: "RM_PERIOD_FINALIZED" });
        expect(result.unit_count).toBe(0);
    });

    test("SF2 (P3-R29-F1): Given an item with no preferred supplier, then SUPPLIER_MISSING and the rows keep item_id, sku, name, and the item cause after the response parse", async () => {
        const supplier = await createSupplier("a", "LOCAL");
        const unit = discontinueUnit(9, YEAR);
        const { items, entry } = await waitingUnit(unit, [
            { suffix: "M1", quantity: 5 },
            { suffix: "M2", quantity: 5, supplierId: supplier.id },
            { suffix: "M3", quantity: 0 },
        ]);

        const result = await preview(entry);

        expect(result.skipped).toHaveLength(1);
        const skip = result.skipped[0];
        expect(skip?.cause).toBe("SUPPLIER_MISSING");
        expect(skip?.rows).toEqual([{ item_id: items[0]!.item.id, sku: items[0]!.item.sku, name: expect.any(String), cause: "NO_PREFERRED_SUPPLIER" }]);
    });

    test("Given a preferred link to a deleted supplier, then the item counts as having no preferred supplier", async () => {
        const supplier = await createSupplier("gone", "LOCAL");
        const unit = discontinueUnit(10, YEAR);
        const { entry } = await waitingUnit(unit, [{ suffix: "G1", quantity: 5, supplierId: supplier.id }]);
        await prisma.supplier.update({ where: { id: supplier.id }, data: { deleted_at: new Date() } });

        const result = await preview(entry);

        expect(result.skipped[0]).toMatchObject({ cause: "SUPPLIER_MISSING", rows: [{ cause: "NO_PREFERRED_SUPPLIER" }] });
    });

    test("Given a USD link and no valid rate snapshot, then RATE_MISSING with the item row; with a valid snapshot the unit passes", async () => {
        const supplier = await createSupplier("usd", "IMPORT");
        const unit = discontinueUnit(11, YEAR);
        const { items, entry } = await waitingUnit(unit, [{ suffix: "U1", quantity: 5, supplierId: supplier.id, currency: "USD" }]);

        const missing = await preview(entry);
        await prisma.exchangeRateHistory.create({ data: { usd_sell: 16000, cny_sell: 2200, eur_sell: 17500, jpy_sell: 100, fetched_at: new Date() } });
        const present = await preview(entry);

        expect(missing.skipped[0]).toMatchObject({ cause: "RATE_MISSING", rows: [{ item_id: items[0]!.item.id, cause: "RATE_MISSING" }] });
        expect(present).toMatchObject({ unit_count: 1, skipped: [] });
    });
});

describe("preview EMPTY entries (BR14)", () => {
    test("Given a unit with no WO above 0 and no confirmation, then an EMPTY entry is counted as an empty unit with no Draft PO", async () => {
        const unit = discontinueUnit(1, YEAR + 1);
        const fingerprint = (await loadUnitContent(prisma, unit)).fingerprint;

        const result = await preview({ mode: "EMPTY", unit: refOf(unit), fingerprint, lifecycle_id: null });

        expect(result).toMatchObject({ unit_count: 1, empty_unit_count: 1, work_order_count: 0, merge_po_count: 0, separate_po_count: 0, skipped: [] });
    });

    test("Given an EMPTY entry for a unit with a WO above 0 it is NOT_EMPTY; a WAITING_APPROVAL unit is WRONG_STAGE; an old lifecycle id is SIGN_OFF_STALE", async () => {
        const supplier = await createSupplier("a", "LOCAL");
        const full = discontinueUnit(2, YEAR + 1);
        await addItem(full, { suffix: "E1", quantity: 5, supplierId: supplier.id });
        const waiting = discontinueUnit(3, YEAR + 1);
        await waitingUnit(waiting, [{ suffix: "E2", quantity: 5, supplierId: supplier.id }]);
        const zero = discontinueUnit(4, YEAR + 1);
        await addItem(zero, { suffix: "E3", quantity: 0, supplierId: supplier.id });
        const fingerprintOf = async (unit: SignOffUnit) => (await loadUnitContent(prisma, unit)).fingerprint;

        const result = await preview(
            { mode: "EMPTY", unit: refOf(full), fingerprint: await fingerprintOf(full), lifecycle_id: null },
            { mode: "EMPTY", unit: refOf(waiting), fingerprint: await fingerprintOf(waiting), lifecycle_id: null },
            { mode: "EMPTY", unit: refOf(zero), fingerprint: await fingerprintOf(zero), lifecycle_id: crypto.randomUUID() },
        );

        expect(result.skipped.map((skip) => [skip.unit.month, skip.cause])).toEqual([[2, "NOT_EMPTY"], [3, "WRONG_STAGE"], [4, "SIGN_OFF_STALE"]]);
        expect(result.empty_unit_count).toBe(0);
    });
});

describe("preview plan (AC10, AC10b, AC14, step 4 and 5)", () => {
    test("AC10: Given supplier A with PRIORITY and NON_PRIORITY lines and supplier B with one line, then Merge counts 2 and Separate 3 and the grouping is required", async () => {
        const a = await createSupplier("a", "LOCAL");
        const b = await createSupplier("b", "LOCAL");
        const unit = discontinueUnit(1, YEAR + 2);
        const { entry } = await waitingUnit(unit, [
            { suffix: "G1", quantity: 5, supplierId: a.id, priority: "PRIORITY" },
            { suffix: "G2", quantity: 5, supplierId: a.id },
            { suffix: "G3", quantity: 5, supplierId: b.id },
        ]);

        const result = await preview(entry);

        expect(result).toMatchObject({ merge_po_count: 2, separate_po_count: 3, grouping_required: true, unit_count: 1, work_order_count: 3 });
    });

    test("AC10b: Given supplier A prices X in IDR and Y in USD with a valid rate, then Merge counts 2 and Separate 2", async () => {
        const a = await createSupplier("a", "LOCAL");
        const unit = discontinueUnit(2, YEAR + 2);
        await prisma.exchangeRateHistory.create({ data: { usd_sell: 16000, cny_sell: 2200, eur_sell: 17500, jpy_sell: 100, fetched_at: new Date() } });
        const { entry } = await waitingUnit(unit, [{ suffix: "H1", quantity: 5, supplierId: a.id }, { suffix: "H2", quantity: 5, supplierId: a.id, currency: "USD" }]);

        const result = await preview(entry);

        expect(result).toMatchObject({ merge_po_count: 2, separate_po_count: 2, grouping_required: false });
    });

    test("AC10c, QA1-F3: Given 130 NON_PRIORITY lines of one supplier in one unit, then the preview counts 2 Draft POs for Merge (100 and 30 lines) and writes no row", async () => {
        const a = await createSupplier("a", "LOCAL");
        const unit = discontinueUnit(8, YEAR + 2);
        const specs: ItemSpec[] = Array.from({ length: 130 }, (_value, index) => ({ suffix: `Z${String(index).padStart(3, "0")}`, quantity: 3, supplierId: a.id }));
        const { entry } = await waitingUnit(unit, specs);
        const before = await rowCounts();

        const result = await preview(entry);

        expect(result).toMatchObject({ unit_count: 1, work_order_count: 130, skipped: [], merge_po_count: 2 });
        expect(await rowCounts()).toEqual(before);
    }, 180_000);

    test("AC42: Given ready units of two months with one supplier and Merge, then one Draft PO holds both months", async () => {
        const a = await createSupplier("a", "LOCAL");
        const january = discontinueUnit(3, YEAR + 2);
        const february = discontinueUnit(4, YEAR + 2);
        const first = await waitingUnit(january, [{ suffix: "J1", quantity: 5, supplierId: a.id }]);
        const second = await waitingUnit(february, [{ suffix: "J2", quantity: 5, supplierId: a.id }]);

        const result = await preview(first.entry, second.entry);

        expect(result).toMatchObject({ unit_count: 2, merge_po_count: 1, separate_po_count: 1 });
    });

    test("AC14: Given a WO of 40 and min_buy 100, then min_buy_notes holds one entry with the item, quantity 40, and min_buy 100", async () => {
        const a = await createSupplier("a", "LOCAL");
        const unit = discontinueUnit(5, YEAR + 2);
        const { items, entry } = await waitingUnit(unit, [
            { suffix: "K1", quantity: 40, supplierId: a.id, minBuy: 100 },
            { suffix: "K2", quantity: 100, supplierId: a.id, minBuy: 100 },
        ]);

        const result = await preview(entry);

        expect(result.min_buy_notes).toEqual([{ item_id: items[0]!.item.id, sku: items[0]!.item.sku, name: expect.any(String), quantity: 40, min_buy: 100 }]);
    });

    test("Given a WO of 100 with 60 already allocated on a draft PO, then the line is the remainder of 40 and a min_buy of 50 gives a note (BR10)", async () => {
        const a = await createSupplier("a", "LOCAL");
        const unit = discontinueUnit(6, YEAR + 2);
        const { items, entry } = await waitingUnit(unit, [{ suffix: "R1", quantity: 100, supplierId: a.id, minBuy: 50 }]);
        const { po: remPo } = await createPoLine({ key: "rem1", supplierId: a.id, currency: "IDR", itemId: items[0]!.item.id, allocations: [{ workOrderId: items[0]!.workOrder.id, qty: 60 }] });
        await markPoLinked(remPo.id);

        const result = await preview(entry);

        expect(result.min_buy_notes).toMatchObject([{ quantity: 40, min_buy: 50 }]);
        expect(result.merge_po_count).toBe(1);
    });

    test("Given a WO that a PO already covers in full, then no line, no Draft PO, and the unit still counts (AC23d)", async () => {
        const a = await createSupplier("a", "LOCAL");
        const unit = discontinueUnit(7, YEAR + 2);
        const { items, entry } = await waitingUnit(unit, [{ suffix: "Z1", quantity: 30, supplierId: a.id }]);
        await createPoLine({ key: "rem2", supplierId: a.id, currency: "IDR", itemId: items[0]!.item.id, allocations: [{ workOrderId: items[0]!.workOrder.id, qty: 30 }] });

        const result = await preview(entry);

        expect(result).toMatchObject({ unit_count: 1, merge_po_count: 0, separate_po_count: 0, min_buy_notes: [] });
    });
});

describe("preview statement count (D09)", () => {
    test("Given 1 unit and 50 units, then the preview sends the same number of statements", async () => {
        const a = await createSupplier("a", "LOCAL");
        const item = await createItemRm("Q1", "NONE");
        await prisma.itemSupplier.create({ data: { item_id: item.id, supplier_id: a.id, unit_price: 10, currency: "IDR", is_preferred: true } });
        const entries: RecommendationApproveEntryDTO[] = [];
        for (let index = 0; index < 50; index += 1) {
            const unit = discontinueUnit((index % 12) + 1, 2060 + Math.floor(index / 12));
            await createWorkOrder(item.id, 5, { source: "DISCONTINUE", period: periodOf(unit) });
            const { maker } = await setRecommendationStage(unit, "WAITING_APPROVAL");
            entries.push({ mode: "SIGNED", unit: refOf(unit), fingerprint: (await loadUnitContent(prisma, unit)).fingerprint, maker_sign_off_id: maker!.id });
        }

        let one = ResponseRecommendationApprovePreviewSchema.parse(await previewApproval({ units: entries.slice(0, 1) }));
        const few = await statementsOf(async () => { one = ResponseRecommendationApprovePreviewSchema.parse(await previewApproval({ units: entries.slice(0, 1) })); });
        let all = one;
        const lots = await statementsOf(async () => { all = ResponseRecommendationApprovePreviewSchema.parse(await previewApproval({ units: entries })); });

        expect(one.unit_count).toBe(1);
        expect(all).toMatchObject({ unit_count: 50, skipped: [] });
        expect(lots).toBe(few);
    });
});
