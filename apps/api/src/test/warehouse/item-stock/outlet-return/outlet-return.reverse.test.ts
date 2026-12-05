import { afterAll, afterEach, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import { randomUUID } from "node:crypto";
import prisma from "../../../../config/prisma.js";
import { create as createCondition } from "../../../../modules/application/warehouse/item-stock/condition/condition.service.js";
import { create, reverse } from "../../../../modules/application/warehouse/item-stock/outlet-return/outlet-return.service.js";
import {
    GFG_SLUG,
    TEST_ACTOR,
    balanceQty,
    cleanupOutletReturns,
    newOutletReturnFixture,
    outletReturnBody,
    receiptsOf,
    type OutletReturnFixture,
} from "./outlet-return.fixture.js";

// Service tests of the outlet return reversal (api.md → S7e delta, Endpoints; flow.md → Reversal; README BR68, AC130, AC131).
// The receipt reversal changes the document in place: status REVERSED, version + 1, and no new document (flow.md → Reversal, step 3).

const SYSTEM_NOW = new Date("2026-12-02T03:00:00Z");
let fixture: OutletReturnFixture;

beforeEach(async () => {
    setSystemTime(SYSTEM_NOW);
    fixture = await newOutletReturnFixture();
});

afterEach(() => {
    setSystemTime();
});

afterAll(async () => {
    await cleanupOutletReturns();
});

const reverseBody = (over: { expected_version?: number; reason?: string; idempotency_key?: string } = {}) => ({
    expected_version: 1,
    reason: "Salah input",
    idempotency_key: randomUUID(),
    ...over,
});

describe("outlet return reversal (AC130)", () => {
    test("takes the RETURN out, marks the receipt REVERSED with version 2, and adds no document", async () => {
        const { document } = await create(outletReturnBody(fixture), TEST_ACTOR);

        const result = await reverse(document.slug, reverseBody(), TEST_ACTOR);

        expect(result.replayed).toBe(false);
        expect(result.document).toMatchObject({
            slug: document.slug,
            status: "REVERSED",
            version: 2,
            reversed_by: TEST_ACTOR.email,
            reversal_reason: "Salah input",
        });
        expect(result.document.reversed_at).toBeInstanceOf(Date);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "RETURN")).toBe(0);
        expect(await balanceQty(fixture.fgTwoId, GFG_SLUG, "RETURN")).toBe(0);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "GOOD")).toBe(10);
        expect(await receiptsOf(GFG_SLUG)).toHaveLength(1);
    });

    test("a second reversal answers 409 once the receipt is reversed", async () => {
        const { document } = await create(outletReturnBody(fixture), TEST_ACTOR);
        await reverse(document.slug, reverseBody(), TEST_ACTOR);

        await expect(reverse(document.slug, reverseBody({ expected_version: 2 }), TEST_ACTOR))
            .rejects.toMatchObject({ statusCode: 409, code: "STOCK_DOCUMENT_REVERSED" });
        await expect(reverse(document.slug, reverseBody({ expected_version: 1 }), TEST_ACTOR))
            .rejects.toMatchObject({ statusCode: 409, code: "STALE_VERSION" });
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "RETURN")).toBe(0);
    });

    test("an identical retry of the reversal answers the first reversal and changes nothing", async () => {
        const { document } = await create(outletReturnBody(fixture), TEST_ACTOR);
        const body = reverseBody();
        await reverse(document.slug, body, TEST_ACTOR);

        const retry = await reverse(document.slug, body, TEST_ACTOR);

        expect(retry.replayed).toBe(true);
        expect(retry.document.version).toBe(2);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "RETURN")).toBe(0);
    });

    test("the same reverse key with another reason answers 409 IDEMPOTENCY_CONFLICT", async () => {
        const { document } = await create(outletReturnBody(fixture), TEST_ACTOR);
        const body = reverseBody();
        await reverse(document.slug, body, TEST_ACTOR);

        await expect(reverse(document.slug, { ...body, reason: "Alasan lain" }, TEST_ACTOR))
            .rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
    });

    test("is refused when RETURN Sisa is low: a later RETURN to REJECT move took the stock (AC131)", async () => {
        const { document } = await create(outletReturnBody(fixture), TEST_ACTOR);
        const move = await createCondition({
            item_id: fixture.fgId,
            location_slug: GFG_SLUG,
            occurred_on: "2026-12-01",
            qty: 2,
            reason: "Kemasan rusak",
            from_condition: "RETURN",
            to_condition: "REJECT",
            idempotency_key: randomUUID(),
        }, { id: TEST_ACTOR.id, email: TEST_ACTOR.email, hasKey: () => true });
        expect(move.replayed).toBe(false);

        await expect(reverse(document.slug, reverseBody(), TEST_ACTOR))
            .rejects.toMatchObject({ statusCode: 400, code: "STOCK_INSUFFICIENT" });

        expect(await balanceQty(fixture.fgId, GFG_SLUG, "RETURN")).toBe(0);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "REJECT")).toBe(2);
        const [row] = await receiptsOf(GFG_SLUG);
        expect(row).toMatchObject({ status: "POSTED", version: 1 });
    });

    test("answers 404 for an unknown receipt slug", async () => {
        await expect(reverse(`${randomUUID()}`, reverseBody(), TEST_ACTOR))
            .rejects.toMatchObject({ statusCode: 404, code: "STOCK_DOCUMENT_NOT_FOUND" });
    });
});
