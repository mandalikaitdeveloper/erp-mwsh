import { afterAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { Client } from "pg";
import { ResponseRecommendationApprovePreviewSchema, type RecommendationApproveEntryDTO } from "@erp/shared/forecast/recommendation/recommendation-approval.schema";
import prisma from "../../../../config/prisma.js";
import { previewApproval } from "../../../../modules/application/purchase/po/recommendation-approval/recommendation-approval.service.js";
import { cleanupRecommendationFlow, discontinueUnit } from "../../../forecast/sign-off/recommendation-flow.fixtures.js";
import { cleanupPurchaseProdev, createSupplier } from "../../../fixtures/legacy-move.fixture.js";
import { coveredUnit, waitingUnit } from "./recommendation-approval.fixtures.js";

// CODE review r1 of be-approve (T42), preview: A1-R1-F3, A1-R1-F6, A1-R1-F7, and A2-R1-F3 on the preview, which runs the same
// classification as the approve. Discontinue units of 2096, far from the periods of the other files.
const YEAR = 2096;

const cleanup = async () => {
    await cleanupPurchaseProdev();
    await cleanupRecommendationFlow();
    await prisma.exchangeRateHistory.deleteMany({ where: { work_orders: { none: {} }, purchase_orders: { none: {} } } });
};
beforeEach(cleanup);
afterAll(cleanup);

const preview = async (...entries: RecommendationApproveEntryDTO[]) =>
    ResponseRecommendationApprovePreviewSchema.parse(await previewApproval({ units: entries }));

describe("A1-R1-F3: the period check of the preview covers every WO of the unit", () => {
    test("Given a WO of 30 in an open period and a WO of 0 in a FINALIZED period, then the unit is skipped with RM_PERIOD_FINALIZED", async () => {
        const supplier = await createSupplier("a", "LOCAL");
        const unit = discontinueUnit(1, YEAR);
        const { items, entry } = await waitingUnit(unit, [{ suffix: "PF1", quantity: 30, supplierId: supplier.id }, { suffix: "PF0", quantity: 0, supplierId: supplier.id }]);
        await prisma.rMForecast.create({
            data: {
                item_id: items[1]!.item.id, item_type: "RM", month: unit.month, year: unit.year, status: "FINALIZED",
                base_forecast: 1, final_forecast: 1, forecast_for: new Date(Date.UTC(YEAR, 7, 1)), generated_in: new Date(Date.UTC(YEAR, 6, 1)),
            },
        });

        const result = await preview(entry);

        expect(result.skipped[0]).toMatchObject({ cause: "RM_PERIOD_FINALIZED" });
        expect(result.unit_count).toBe(0);
    });
});

describe("A2-R1-F3: the preview needs the rate only for a line that is made", () => {
    test("Given a fully allocated WO on a USD link and no valid rate snapshot, then the unit passes with no Draft PO (not RATE_MISSING)", async () => {
        const usd = await createSupplier("usd", "IMPORT");
        const { entry } = await coveredUnit(discontinueUnit(2, YEAR), "PU1", usd.id);

        const result = await preview(entry);

        expect(result).toMatchObject({ unit_count: 1, skipped: [], merge_po_count: 0, separate_po_count: 0 });
    });
});

describe("A1-R1-F7: one form of the sign-off id", () => {
    test("Given the maker id in upper case, then the preview counts the unit (not SIGN_OFF_STALE)", async () => {
        const supplier = await createSupplier("a", "LOCAL");
        const { entry, makerId } = await waitingUnit(discontinueUnit(3, YEAR), [{ suffix: "PUP1", quantity: 5, supplierId: supplier.id }]);

        const result = await preview({ ...entry, maker_sign_off_id: makerId.toUpperCase() } as RecommendationApproveEntryDTO);

        expect(result).toMatchObject({ unit_count: 1, skipped: [] });
    });
});

describe("A1-R1-F6: the preview reads from one snapshot", () => {
    test("Given the preferred link of an item is deleted after the stage read and before the content read, then the preview still reads the link of its snapshot and the unit passes", async () => {
        const supplier = await createSupplier("a", "LOCAL");
        const { items, entry } = await waitingUnit(discontinueUnit(4, YEAR), [{ suffix: "PS1", quantity: 5, supplierId: supplier.id }]);
        const itemId = items[0]!.item.id;
        const original = Client.prototype.query;
        let injected = false;
        const spy = spyOn(Client.prototype, "query").mockImplementation(function (this: Client, ...args: unknown[]) {
            const first = args[0];
            const text = typeof first === "string" ? first : typeof first === "object" && first !== null && "text" in first && typeof first.text === "string" ? first.text : "";
            // The first statement of the content read of the classification: the stage read has run, so the snapshot of a single transaction is taken.
            if (!injected && text.includes("priority::text AS priority")) {
                injected = true;
                return (async () => {
                    await prisma.itemSupplier.deleteMany({ where: { item_id: itemId } });
                    return (original as (...rest: unknown[]) => unknown).apply(this, args);
                })();
            }
            return (original as (...rest: unknown[]) => unknown).apply(this, args);
        } as never);
        let result: Awaited<ReturnType<typeof preview>>;
        try {
            result = await preview(entry);
        } finally {
            spy.mockRestore();
        }

        expect(injected).toBe(true);
        expect(result).toMatchObject({ unit_count: 1, skipped: [], merge_po_count: 1 });
    });
});
