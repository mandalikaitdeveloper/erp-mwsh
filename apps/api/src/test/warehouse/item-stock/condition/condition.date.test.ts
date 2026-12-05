import { afterAll, afterEach, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import { create } from "../../../../modules/application/warehouse/item-stock/condition/condition.service.js";
import {
    GFG_SLUG,
    REJECT_ACTOR,
    balanceQty,
    cleanupRejects,
    dbClock,
    documentsOf,
    movementsOf,
    newRejectFixture,
    rejectBody,
    type RejectFixture,
} from "./condition.fixture.js";

// Date window of the reject document (api.md → Request rules; README BR15, AC98; SOP 35). The clock is fixed on
// 2026-12-02 in Asia/Jakarta, so the oldest allowed date is 2026-06-01. The movement time is the posting time, never the date.

const SYSTEM_NOW = new Date("2026-12-02T03:00:00Z");
let fixture: RejectFixture;

beforeEach(async () => {
    setSystemTime(SYSTEM_NOW);
    fixture = await newRejectFixture();
});

afterEach(() => {
    setSystemTime();
});

afterAll(async () => {
    await cleanupRejects();
});

describe("reject create: document date window (AC98)", () => {
    test("AC98: a document date of 2026-06-01, the first day of the window, is accepted", async () => {
        const before = await dbClock();

        const result = await create(rejectBody(fixture, { occurred_on: "2026-06-01" }), REJECT_ACTOR);

        expect(result.document.occurred_on).toBe("2026-06-01");
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "REJECT")).toBe(4);
        const documents = await documentsOf(fixture.fgId);
        expect(documents).toHaveLength(1);
        expect(Number(documents[0]!.qty)).toBe(4);
        for (const movement of await movementsOf(documents[0]!.id)) {
            expect(movement.created_at.getTime()).toBeGreaterThanOrEqual(before.getTime());
        }
    });

    test("AC98: a document date of 2026-05-31, one day before the window, gives 400 STOCK_DATE_INVALID and posts nothing", async () => {
        await expect(create(rejectBody(fixture, { occurred_on: "2026-05-31" }), REJECT_ACTOR)).rejects.toMatchObject({
            statusCode: 400,
            code: "STOCK_DATE_INVALID",
            message: "Tanggal kejadian maksimal 6 bulan ke belakang",
        });

        expect(await documentsOf(fixture.fgId)).toHaveLength(0);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "GOOD")).toBe(10);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "REJECT")).toBe(0);
    });

    test("AC98: a document date after today, 2026-12-03, gives 400 STOCK_DATE_INVALID and posts nothing", async () => {
        await expect(create(rejectBody(fixture, { occurred_on: "2026-12-03" }), REJECT_ACTOR)).rejects.toMatchObject({
            statusCode: 400,
            code: "STOCK_DATE_INVALID",
            message: "Tanggal tidak boleh melewati hari ini",
        });

        expect(await documentsOf(fixture.fgId)).toHaveLength(0);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "GOOD")).toBe(10);
    });
});
