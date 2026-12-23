import { afterAll, afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as s3Lib from "../../../lib/s3.js";
import { holdLock, waitForLockWaiters } from "../../fixtures/race.js";
import {
    activeFiles, change, correctionOf, FOUR_TEXTS, HOLD_KINDS, lotVersion, readLot, revisionsOf, seedHeldLot, send, textsOf, uploadOf, type HeldLot,
} from "./incoming.hold-action.fixture.js";
import { cleanupItemAndPlanIncoming } from "./incoming.item-cleanup.fixture.js";

// The races of a change of the Berita Acara texts (docs/modules/qc/form-templates: AB2, AB6, AB7, BR6, BR8; flow.md → Change the texts;
// plan 2026-12-22 T14; T07, T08, D14). A test transaction holds the row of the Incoming. Each call starts only after the one before it
// waits for that lock, so the queue order is the order of the calls.

const put = spyOn(s3Lib, "putObject").mockImplementation(async () => {});
const del = spyOn(s3Lib, "deleteObject").mockImplementation(async () => {});
beforeEach(async () => {
    await cleanupItemAndPlanIncoming();
    put.mockClear();
    del.mockClear();
});
afterEach(cleanupItemAndPlanIncoming);
afterAll(() => {
    put.mockRestore();
    del.mockRestore();
});

const LOCKED = { status: "rejected", reason: { statusCode: 409, code: "QC_HOLD_ACTION_LOCKED" } };
const CLOSED = { status: "rejected", reason: { statusCode: 400, code: "QC_STATE_INVALID" } };
const STALE = { status: "rejected", reason: { statusCode: 409, code: "STALE_VERSION" } };
const DONE = { status: "fulfilled" };

/** Queues the calls in their order on the lock of the Incoming, then lets them run. `released_at` is the time before the release. */
const inOrder = async <T>(lot: HeldLot, calls: ReadonlyArray<() => Promise<T>>) => {
    const holder = await holdLock(async (tx) => { await tx.$queryRaw`SELECT id FROM qc_incomings WHERE id = ${lot.incomingId}::uuid FOR UPDATE`; });
    const started: Array<Promise<PromiseSettledResult<T>[]>> = [];
    let released_at: number;
    try {
        for (const call of calls) {
            started.push(Promise.allSettled([call()]));
            await waitForLockWaiters(started.length);
        }
    } finally {
        released_at = Date.now();
        await holder.release();
        // Also after a failed wait: a call that still runs would meet the cleanup of the next test.
        await Promise.all(started);
    }
    return { results: (await Promise.all(started)).flat(), released_at };
};
/** A change on the versions of now, to start later. */
const changeOf = async (lot: HeldLot): Promise<() => Promise<unknown>> => {
    const request = await textsOf(lot, FOUR_TEXTS);
    return () => send(lot, request);
};
const noFileStored = async (lot: HeldLot) => {
    expect(await activeFiles(lot)).toBe(0);
    // The object goes to the storage before the lock, so each refused upload removes its own object (L233).
    expect(del.mock.calls.map(([key]) => key)).toEqual(put.mock.calls.map(([key]) => key));
};

describe.each([...HOLD_KINDS])("races on a %s HOLD", (kind) => {
    test("AB2: the texts first, then the signed upload: the texts are stored after the lock, and the upload is refused without a file", async () => {
        const lot = await seedHeldLot(kind);
        put.mockClear();

        const { results, released_at } = await inOrder<unknown>(lot, [await changeOf(lot), await uploadOf(lot)]);

        expect(results).toMatchObject([DONE, STALE]);
        const revisions = await revisionsOf(lot);
        expect(revisions).toMatchObject([{ ...FOUR_TEXTS, revision: 1 }]);
        // The time is the one after the lock, not the start of the transaction (data.md → Reads).
        expect(revisions[0]!.changed_at.getTime()).toBeGreaterThanOrEqual(released_at);
        expect(put).toHaveBeenCalledTimes(1);
        await noFileStored(lot);
    });

    test("AB2: the signed upload first, then the texts: the file is active, and no text changes", async () => {
        const lot = await seedHeldLot(kind);

        const { results } = await inOrder<unknown>(lot, [await uploadOf(lot), await changeOf(lot)]);

        expect(results).toMatchObject([DONE, LOCKED]);
        expect(await activeFiles(lot)).toBe(1);
        expect(await revisionsOf(lot)).toEqual([]);
    });

    test("BR8: the texts first, then the correction of the HOLD: the saved texts stay on the corrected HOLD", async () => {
        const lot = await seedHeldLot(kind);

        const { results } = await inOrder<unknown>(lot, [await changeOf(lot), (await correctionOf(lot)).write]);

        expect(results).toMatchObject([DONE, DONE]);
        const { row } = await readLot(lot);
        expect((kind === "decision" ? row.decisions : row.counts)[0]).toMatchObject({ reversed: true, hold_action: FOUR_TEXTS });
    });

    test("BR8: the correction of the HOLD first, then the texts: the change sees that correction alone under the lock", async () => {
        const lot = await seedHeldLot(kind);

        const { results } = await inOrder<unknown>(lot, [(await correctionOf(lot)).write, await changeOf(lot)]);

        expect(results).toMatchObject([DONE, CLOSED]);
        // Only the HOLD itself is corrected: the receipt of its lot is not, so the refusal comes from the correction of the HOLD.
        expect(await prisma.qCIncomingCorrection.findMany({ where: { incoming_id: lot.incomingId }, select: { kind: true } })).toEqual([{ kind: kind === "decision" ? "DECISION" : "COUNT" }]);
        expect(await revisionsOf(lot)).toEqual([]);
    });

    test("AB6: two parallel sends of one key store one change, and the second answer is the first result", async () => {
        const lot = await seedHeldLot(kind);
        const [request, version] = [await textsOf(lot, FOUR_TEXTS), await lotVersion(lot)];

        const { results } = await inOrder(lot, [() => send(lot, request), () => send(lot, request)]);

        expect(results).toMatchObject([{ value: { replayed: false, ba_number: lot.hold.ba_number } }, { value: { replayed: true, ba_number: null } }]);
        const [first, second] = results.flatMap((result) => (result.status === "fulfilled" ? [JSON.parse(JSON.stringify(result.value.incoming)) as unknown] : []));
        expect(second).toEqual(first);
        expect(await revisionsOf(lot)).toHaveLength(1);
        expect(await lotVersion(lot)).toBe(version + 1);
        expect(await prisma.qCAuditEvent.count({ where: { source_type: "QC_HOLD_ACTION" } })).toBe(1);
    });

    test("AB7: an upload with the version from before a change is refused and stores no file, also after a second change", async () => {
        const lot = await seedHeldLot(kind);
        put.mockClear();
        for (const root_cause of ["Pertama", "Kedua"]) {
            const upload = await uploadOf(lot);
            await change(lot, { root_cause });
            await expect(upload()).rejects.toMatchObject(STALE.reason);
        }
        expect(put).toHaveBeenCalledTimes(2);
        await noFileStored(lot);
    });
});

// Only a quantity HOLD: an active quality HOLD blocks the correction of the receipt (assertUndecided).
describe("races with a correction of the receipt (BR8)", () => {
    test("the texts first: the saved texts stay on the HOLD of the corrected receipt", async () => {
        const lot = await seedHeldLot("count");

        const { results } = await inOrder<unknown>(lot, [await changeOf(lot), (await correctionOf(lot, "receipt")).write]);

        expect(results).toMatchObject([DONE, DONE]);
        expect(await revisionsOf(lot)).toMatchObject([FOUR_TEXTS]);
        expect(await prisma.qCIncomingCorrection.count({ where: { lot_id: lot.lotId, kind: "RECEIVE" } })).toBe(1);
    });

    test("the correction first: the change is refused", async () => {
        const lot = await seedHeldLot("count");

        const { results } = await inOrder<unknown>(lot, [(await correctionOf(lot, "receipt")).write, await changeOf(lot)]);

        expect(results).toMatchObject([DONE, CLOSED]);
        expect(await revisionsOf(lot)).toEqual([]);
    });
});
