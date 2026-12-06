import { afterAll, afterEach, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import { create } from "../../../../modules/application/warehouse/item-stock/disposal/disposal.service.js";
import { cleanupOpnames } from "../../stock-opname/fixtures.js";
import {
    CREATOR,
    GFG_SLUG,
    IPM_PREFIX,
    cleanupDisposals,
    disposalBody,
    disposalsOf,
    newDisposalFixture,
    rejectBalance,
    type DisposalFixture,
} from "./disposal.fixture.js";

// Parallel identical disposal creates with one idempotency key (AB32, S11, T08). One request wins and takes the REJECT
// reservation. Each other request answers the first document as a replay. The reservation changes once.

const SYSTEM_NOW = new Date("2026-12-02T03:00:00Z");
const PARALLEL = 3;
let fixture: DisposalFixture;

beforeEach(async () => {
    setSystemTime(SYSTEM_NOW);
    await cleanupOpnames(IPM_PREFIX);
    fixture = await newDisposalFixture();
});

afterEach(() => {
    setSystemTime();
});

afterAll(async () => {
    await cleanupOpnames(IPM_PREFIX);
    await cleanupDisposals();
});

describe("disposal create: parallel identical requests (AB32, S11, T08)", () => {
    test("three identical creates in parallel make one document and one reservation; the others answer the replay", async () => {
        const body = disposalBody(fixture);

        const results = await Promise.all(Array.from({ length: PARALLEL }, () => create(body, CREATOR)));

        expect(results.filter((result) => !result.replayed)).toHaveLength(1);
        expect(new Set(results.map((result) => result.document.slug)).size).toBe(1);
        expect(await disposalsOf(GFG_SLUG)).toHaveLength(1);
        expect(await rejectBalance(fixture.fgId)).toEqual({ qty: 5, reserved: 4 });
    });
});
