import { afterAll, afterEach, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import { create, update } from "../../../../modules/application/warehouse/item-stock/disposal/disposal.service.js";
import { cleanupOpnames } from "../../stock-opname/fixtures.js";
import { CREATOR, IPM_PREFIX, cleanupDisposals, disposalBody, newDisposalFixture, rejectBalance, type DisposalFixture } from "./disposal.fixture.js";

// D1-F1 (code review r1): two edits of one waiting disposal with the same expected version run in parallel. The document row
// lock (D12, D14) serializes them. One edit wins and moves the version to 2. The other answers 409 STALE_VERSION. The REJECT
// reservation equals the winner's lines: 5 or 2, never a sum of both edits.

const SYSTEM_NOW = new Date("2026-12-02T03:00:00Z");
let fixture: DisposalFixture;

type Settled<T> = { ok: true; value: T } | { ok: false; error: unknown };
const settle = <T>(promise: Promise<T>): Promise<Settled<T>> =>
    promise.then((value): Settled<T> => ({ ok: true, value }), (error: unknown): Settled<T> => ({ ok: false, error }));

// The body of an edit that keeps the version 1 as the expected version. Each edit names its own quantity.
const editBody = (qty: number) => ({
    expected_version: 1,
    occurred_on: "2026-12-01",
    reason: "Barang rusak, revisi",
    lines: [{ item_id: fixture.fgId, qty }],
});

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

describe("disposal edit versus edit on one document (D12, D14, T07)", () => {
    test("two edits with the same expected version in parallel: one version winner, and the reservation equals its lines", async () => {
        const { document } = await create(disposalBody(fixture), CREATOR);

        const [raise, lower] = await Promise.all([settle(update(document.slug, editBody(5), CREATOR)), settle(update(document.slug, editBody(2), CREATOR))]);

        const outcomes = [raise, lower];
        const winners = outcomes.filter((outcome): outcome is { ok: true; value: Awaited<ReturnType<typeof update>> } => outcome.ok);
        const losers = outcomes.filter((outcome) => !outcome.ok);
        expect(winners).toHaveLength(1);
        expect(losers).toHaveLength(1);
        expect(losers[0]).toMatchObject({ ok: false, error: { statusCode: 409, code: "STALE_VERSION" } });
        const winner = winners[0]?.value.document;
        if (!winner) throw new Error("expected one edit winner");
        expect(winner.version).toBe(2);
        expect(winner.total_qty === 5 || winner.total_qty === 2).toBe(true);
        expect(await rejectBalance(fixture.fgId)).toEqual({ qty: 5, reserved: winner.total_qty });
    });
});
