import { afterAll, afterEach, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import { create } from "../../../../modules/application/warehouse/item-stock/condition/condition.service.js";
import {
    REJECT_ACTOR,
    cleanupRejects,
    newRejectFixture,
    rejectBody,
    sequenceNext,
    type RejectFixture,
} from "./condition.fixture.js";

// Document number of the reject (flow.md → Document number; SOP 36, S7b-4). The month key is the Asia/Jakarta month, not
// the UTC month. A refused request uses no number. The sequence rows are read back from the table (T07).

// 2026-11-30 20:00 UTC is 2026-12-01 03:00 in Asia/Jakarta: the number takes the month 202612, not 202611.
const JAKARTA_NEW_MONTH = new Date("2026-11-30T20:00:00Z");
let fixture: RejectFixture;

beforeEach(async () => {
    setSystemTime(JAKARTA_NEW_MONTH);
    fixture = await newRejectFixture();
});

afterEach(() => {
    setSystemTime();
});

afterAll(async () => {
    await cleanupRejects();
});

describe("reject create: document number (SOP 36)", () => {
    test("the first reject of the Jakarta month is IRJ-202612-00001 at 2026-11-30T20:00Z", async () => {
        const result = await create(rejectBody(fixture, { occurred_on: "2026-12-01" }), REJECT_ACTOR);

        expect(result.document.document_number).toBe("IRJ-202612-00001");
        expect(await sequenceNext("IRJ", "202612")).toBe(2);
        expect(await sequenceNext("IRJ", "202611")).toBeNull();
    });

    test("the next reject takes IRJ-202612-00002 and the sequence moves by one", async () => {
        await create(rejectBody(fixture, { occurred_on: "2026-12-01" }), REJECT_ACTOR);

        const second = await create(rejectBody(fixture, { occurred_on: "2026-12-01", qty: 4 }), REJECT_ACTOR);

        expect(second.document.document_number).toBe("IRJ-202612-00002");
        expect(await sequenceNext("IRJ", "202612")).toBe(3);
    });

    test("a refused request uses no number: the sequence stays where it was", async () => {
        await create(rejectBody(fixture, { occurred_on: "2026-12-01" }), REJECT_ACTOR);
        const before = await sequenceNext("IRJ", "202612");

        // After the first reject GOOD is 6, so a qty of 7 is refused by the pre-check.
        await expect(create(rejectBody(fixture, { occurred_on: "2026-12-01", qty: 7 }), REJECT_ACTOR)).rejects.toMatchObject({
            code: "STOCK_INSUFFICIENT",
        });
        await expect(create(rejectBody(fixture, { occurred_on: "2026-12-03" }), REJECT_ACTOR)).rejects.toMatchObject({
            code: "STOCK_DATE_INVALID",
        });

        expect(await sequenceNext("IRJ", "202612")).toBe(before);
    });
});
