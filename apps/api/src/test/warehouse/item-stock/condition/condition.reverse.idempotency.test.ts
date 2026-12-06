import { afterAll, afterEach, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import { reverse } from "../../../../modules/application/warehouse/item-stock/condition/condition.service.js";
import {
    GFG_SLUG,
    REJECT_ACTOR,
    REVERSAL_NOW,
    balanceQty,
    cleanupRejects,
    documentsOf,
    movementsOf,
    newRejectFixture,
    postNovemberReject,
    reverseBody,
    sequenceNext,
    type RejectFixture,
} from "./condition.fixture.js";

// Replay of the reject reverse (api.md → Behavior rules, S11, L363; flow.md → Reject and reverse (S7b), reverse check 2).
// The replay lookup runs before the version check, so a retry after a success answers the first reversal, never 409 (L363).
// Each assertion reads the rows back (T08).

let fixture: RejectFixture;

beforeEach(async () => {
    setSystemTime(REVERSAL_NOW);
    fixture = await newRejectFixture();
});

afterEach(() => {
    setSystemTime();
});

afterAll(async () => {
    await cleanupRejects();
});

describe("reject reverse: idempotency (S11, L363)", () => {
    test("a retry with the same key after the version changed returns the first reversal with replayed true", async () => {
        const original = await postNovemberReject(fixture);
        const body = reverseBody({ expected_version: 1 });
        const first = await reverse(original.slug, body, REJECT_ACTOR);
        const numberBefore = await sequenceNext("IRR", "202612");

        // The original is at version 2 now. The same body still carries expected_version 1.
        const second = await reverse(original.slug, body, REJECT_ACTOR);

        expect(first.replayed).toBe(false);
        expect(second.replayed).toBe(true);
        expect(second.document.slug).toBe(first.document.slug);
        expect(second.document.document_number).toBe(first.document.document_number);
        expect(await documentsOf(fixture.fgId)).toHaveLength(2);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "GOOD")).toBe(10);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "REJECT")).toBe(0);
        expect(await sequenceNext("IRR", "202612")).toBe(numberBefore);
    });

    test("the replay posts no movement again: the reversal keeps its two movements", async () => {
        const original = await postNovemberReject(fixture);
        const body = reverseBody();
        const first = await reverse(original.slug, body, REJECT_ACTOR);
        const reversalId = (await documentsOf(fixture.fgId)).find((row) => row.operation === "REVERSAL")!.id;

        await reverse(original.slug, body, REJECT_ACTOR);

        expect(first.document.slug).toBe((await documentsOf(fixture.fgId)).find((row) => row.operation === "REVERSAL")!.slug);
        expect(await movementsOf(reversalId)).toHaveLength(2);
        // The original keeps its own two movements (GOOD out, REJECT in); the replay adds none.
        expect(await movementsOf(original.id)).toHaveLength(2);
    });

    test("the same key with another payload gives 409 IDEMPOTENCY_CONFLICT and posts nothing", async () => {
        const original = await postNovemberReject(fixture);
        const body = reverseBody();
        await reverse(original.slug, body, REJECT_ACTOR);
        const numberBefore = await sequenceNext("IRR", "202612");

        await expect(reverse(original.slug, { ...body, reason: "Alasan lain" }, REJECT_ACTOR)).rejects.toMatchObject({
            statusCode: 409,
            code: "IDEMPOTENCY_CONFLICT",
        });

        expect(await documentsOf(fixture.fgId)).toHaveLength(2);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "GOOD")).toBe(10);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "REJECT")).toBe(0);
        expect(await sequenceNext("IRR", "202612")).toBe(numberBefore);
    });
});
