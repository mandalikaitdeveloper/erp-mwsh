import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { QC_HOLD_ACTION_FIELDS } from "@erp/shared/qc/incoming/incoming.schema";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import prisma from "../../../config/prisma.js";
import type { HoldActionInput } from "../../../modules/application/qc/incoming/incoming.hold-action.service.js";
import { seedHold, seedHoldRevisions } from "../qc.fixture.js";
import { staffActor, SYSTEM_ACTOR } from "./incoming.fixture.js";
import {
    change, correct, endHold, FOUR_TEXTS, HOLD_KINDS, holdRow, lotVersion, NO_TEXTS, readLot, removeFile, revisionsOf, rowsOf, seedHeldLot, send, stockOf, textsOf,
    upload, type HeldLot,
} from "./incoming.hold-action.fixture.js";
import { cleanupItemAndPlanIncoming } from "./incoming.item-cleanup.fixture.js";

// The change of the four Berita Acara texts of a HOLD (docs/modules/qc/form-templates: BR1, BR5-BR10; api.md → Change request; flow.md →
// Change the texts; plan 2026-12-22 T14), for a quality and a quantity HOLD. The races stand in incoming.hold-action.race.test.ts.

beforeEach(cleanupItemAndPlanIncoming);
afterEach(cleanupItemAndPlanIncoming);

const LOCKED = { statusCode: 409, code: "QC_HOLD_ACTION_LOCKED" };
const CLOSED = { statusCode: 400, code: "QC_STATE_INVALID" };
const UNCHANGED = { statusCode: 400, code: "QC_HOLD_ACTION_UNCHANGED" };
const STALE = { statusCode: 409, code: "STALE_VERSION" };
const NOT_FOUND = { statusCode: 404, code: "QC_DOCUMENT_NOT_FOUND" };
const FORBIDDEN = { statusCode: 403, code: "FORBIDDEN" };

/** The change is refused with the exact code, and no row changes. */
const refused = async (lot: HeldLot, error: { statusCode: number; code: string }, over: Partial<HoldActionInput> = { root_cause: "Ditolak" }, ...rest: [Parameters<typeof send>[2]?, Parameters<typeof send>[3]?]) => {
    const before = await rowsOf(lot);
    await expect(send(lot, await textsOf(lot, over), ...rest)).rejects.toMatchObject(error);
    expect(await rowsOf(lot)).toEqual(before);
};
/** The HOLD in the detail read, the only read with the texts. */
const shownHold = async (lot: HeldLot) => {
    const { row } = await readLot(lot);
    return (lot.kind === "decision" ? row.decisions : row.counts).find((check) => check.slug === lot.hold.slug)!;
};

describe.each([...HOLD_KINDS])("the texts of a %s HOLD", (kind) => {
    test("AC2: the four texts are stored on the HOLD; the BA number, the held quantity, and the stock stay, and only the lot version rises", async () => {
        const lot = await seedHeldLot(kind);
        const [before, version] = [await stockOf(lot), await lotVersion(lot)];

        const result = await change(lot, FOUR_TEXTS);

        expect(result).toMatchObject({ replayed: false, ba_number: lot.hold.ba_number });
        expect(await shownHold(lot)).toMatchObject({ ba_number: lot.hold.ba_number, hold_action: FOUR_TEXTS });
        expect(result.incoming.items![0]!.lots[0]!.version).toBe(version + 1);
        expect(await stockOf(lot)).toEqual(before);
        expect(await lotVersion(lot)).toBe(version + 1);
        expect(await revisionsOf(lot)).toMatchObject([{ ...FOUR_TEXTS, revision: 1, changed_by: SYSTEM_ACTOR.email, changed_by_id: SYSTEM_ACTOR.id }]);
    });

    test("AC13: a change from A to B shows both, the account, and the time in the lot history, and all texts can be cleared", async () => {
        const lot = await seedHeldLot(kind);
        const started = Date.now();
        await change(lot, { root_cause: "A", conclusion: "Tetap" });
        const officer = staffActor([PERMISSIONS.qc.categoryLocalRead, PERMISSIONS.purchase.localReceive]);
        await send(lot, await textsOf(lot, { root_cause: "B", conclusion: "Tetap" }), officer);
        await change(lot, NO_TEXTS);

        const { row } = await readLot(lot);
        expect(row.hold_action_changes).toMatchObject([
            { ba_number: lot.hold.ba_number, changes: [{ field: "root_cause", from: null, to: "A" }, { field: "conclusion", from: null, to: "Tetap" }], changed_by: SYSTEM_ACTOR.email },
            { ba_number: lot.hold.ba_number, changes: [{ field: "root_cause", from: "A", to: "B" }], changed_by: officer.email },
            { ba_number: lot.hold.ba_number, changes: [{ field: "root_cause", from: "B", to: null }, { field: "conclusion", from: "Tetap", to: null }], changed_by: SYSTEM_ACTOR.email },
        ]);
        for (const { changed_at } of row.hold_action_changes!) {
            expect(new Date(changed_at).getTime()).toBeGreaterThanOrEqual(started);
            expect(new Date(changed_at).getTime()).toBeLessThanOrEqual(Date.now());
        }
    });

    test("F4: a change after a revision with a time in the future gets that time, so the history keeps the order of the revisions", async () => {
        const lot = await seedHeldLot(kind);
        const { id } = await holdRow(lot);
        // The clock of another host was one hour ahead.
        const future = new Date(Date.now() + 3_600_000);
        await seedHoldRevisions({ kind, id }, [{ revision: 1, root_cause: "A", changed_at: future }]);

        await change(lot, { root_cause: "B" });
        await change(lot, { root_cause: "C" });

        expect((await revisionsOf(lot)).map((row) => [row.revision, row.changed_at])).toEqual([[1, future], [2, future], [3, future]]);
        const { row } = await readLot(lot);
        expect(row.hold_action_changes!.map((shown) => shown.changes)).toEqual([
            [{ field: "root_cause", from: null, to: "A" }], [{ field: "root_cause", from: "A", to: "B" }], [{ field: "root_cause", from: "B", to: "C" }],
        ]);
    });

    test("the audit event names its source, the revision, and the lot; it holds the result, and the page timeline leaves it out", async () => {
        const lot = await seedHeldLot(kind);
        const timeline = (await readLot(lot)).view.timeline;

        await change(lot, FOUR_TEXTS);

        const [revision] = await revisionsOf(lot);
        const events = await prisma.qCAuditEvent.findMany({ where: { source_type: "QC_HOLD_ACTION" } });
        expect(events).toMatchObject([{ event_type: "INCOMING_UPDATED", incoming_id: lot.incomingId, lot_id: lot.lotId, source_id: revision!.id, actor_email: SYSTEM_ACTOR.email }]);
        expect(events[0]!.payload).toMatchObject({ kind: "HOLD_ACTION", ba_number: lot.hold.ba_number, revision: 1, result: { slug: lot.slug } });
        expect((await readLot(lot)).view.timeline).toEqual(timeline);
    });

    test("AC8, AC9: an ended HOLD takes a change without a signed file and refuses it with one; the lot status and the stock stay", async () => {
        const lot = await seedHeldLot(kind);
        await endHold(lot);
        const before = await stockOf(lot);

        await change(lot, { root_cause: "Segel rusak" });

        expect(await stockOf(lot)).toEqual(before);
        expect(await revisionsOf(lot)).toMatchObject([{ revision: 1, root_cause: "Segel rusak" }]);
        await upload(lot);
        await refused(lot, LOCKED);
    });

    test("AC6: with two signed files the first delete keeps the lock, and the last one opens it", async () => {
        const lot = await seedHeldLot(kind);
        const files = [await upload(lot), await upload(lot)];
        await refused(lot, LOCKED);

        await removeFile(lot, files[0]!);
        await refused(lot, LOCKED);

        await removeFile(lot, files[1]!);
        await change(lot, { root_cause: "Segel rusak" });
        expect(await revisionsOf(lot)).toHaveLength(1);
    });

    test("BR6: a reopened HOLD with a signed file stays locked until the file is deleted", async () => {
        const lot = await seedHeldLot(kind);
        const file = await upload(lot);
        await endHold(lot);
        await correct(lot);
        await refused(lot, LOCKED);

        await removeFile(lot, file);
        await change(lot, { root_cause: "Segel rusak" });
        expect(await revisionsOf(lot)).toHaveLength(1);
    });

    test("AC10: a corrected HOLD keeps its texts and refuses a change, also while it has an active signed file", async () => {
        const plain = await seedHeldLot(kind);
        await change(plain, FOUR_TEXTS);
        await correct(plain);
        await refused(plain, CLOSED);
        expect(await revisionsOf(plain)).toMatchObject([FOUR_TEXTS]);

        const signed = await seedHeldLot(kind);
        await upload(signed);
        await correct(signed);
        await refused(signed, CLOSED);
    });

    test("BR8: a HOLD whose receipt was corrected refuses a change", async () => {
        // An active quality HOLD blocks the receipt correction, so its row is added after the correction of a quantity HOLD lot.
        const held = await seedHeldLot("count");
        await correct(held, "receipt");
        const lot: HeldLot = kind === "count" ? held : { ...held, kind, hold: await seedHold(kind, { incoming_id: held.incomingId, lot_id: held.lotId }) };

        await refused(lot, CLOSED);
    });

    test("an old version and unchanged texts are refused, for a never-edited HOLD too", async () => {
        const lot = await seedHeldLot(kind);
        await refused(lot, UNCHANGED, NO_TEXTS);
        const old = await lotVersion(lot);
        await change(lot, FOUR_TEXTS);
        await refused(lot, STALE, { root_cause: "Lain", expected_lot_version: old });
        await refused(lot, UNCHANGED, FOUR_TEXTS);
    });

    test("the refusals keep their order: PO category, correction, signed file, version, unchanged texts", async () => {
        const lot = await seedHeldLot(kind);
        const [nobody, old] = [staffActor([]), { ...NO_TEXTS, expected_lot_version: 99 }];
        await refused(lot, STALE, old);
        await upload(lot);
        await refused(lot, LOCKED, old);
        await correct(lot);
        await refused(lot, CLOSED, old);
        await refused(lot, FORBIDDEN, old, nobody);
    });

    test("AB4: the HOLD of another Incoming, a check of the other kind, and a Release give 404", async () => {
        const [lot, other] = [await seedHeldLot(kind), await seedHeldLot(kind)];
        const twin = await seedHold(kind === "count" ? "decision" : "count", { incoming_id: lot.incomingId, lot_id: lot.lotId });
        await refused(lot, NOT_FOUND, undefined, SYSTEM_ACTOR, { slug: other.slug });
        await refused(lot, NOT_FOUND, undefined, SYSTEM_ACTOR, { hold_slug: twin.slug });
        await endHold(lot);
        const { row } = await readLot(lot);
        const release = (kind === "decision" ? row.decisions : row.counts).at(-1)!;
        await refused(lot, NOT_FOUND, undefined, SYSTEM_ACTOR, { hold_slug: release.slug });
    });

    test("AB6: a resend gives the first result after a later change, a lock, and a correction; it changes no row", async () => {
        const lot = await seedHeldLot(kind);
        const request = await textsOf(lot, FOUR_TEXTS);
        const first = await send(lot, request);
        const replays = async () => {
            const before = await rowsOf(lot);
            const again = await send(lot, request);
            expect(again).toMatchObject({ replayed: true, ba_number: null });
            expect(JSON.parse(JSON.stringify(again.incoming))).toEqual(JSON.parse(JSON.stringify(first.incoming)));
            expect(await rowsOf(lot)).toEqual(before);
        };
        await change(lot, { root_cause: "Kedua" });
        await replays();
        await upload(lot);
        await replays();
        await correct(lot);
        await replays();
        await expect(send(lot, request, { ...staffActor([]), id: SYSTEM_ACTOR.id })).rejects.toMatchObject(FORBIDDEN);
    });

    // One part differs at a time, so each part has to be in the hash of the request (T08, F7).
    test.each<{ part: string; over?: Partial<HoldActionInput>; target?: (lot: HeldLot) => Promise<Parameters<typeof send>[3]> }>([
        { part: "Incoming", target: async () => ({ slug: (await seedHeldLot(kind)).slug }) },
        {
            part: "HOLD of the same Incoming",
            target: async (lot) => ({ hold_slug: (await seedHold(kind, { incoming_id: lot.incomingId, lot_id: lot.lotId })).slug }),
        },
        { part: "kind", target: async () => ({ type: kind === "decision" ? "COUNT" : "DECISION" }) },
        { part: "version", over: { expected_lot_version: 99 } },
        ...QC_HOLD_ACTION_FIELDS.map((field) => ({ part: field, over: { [field]: "Lain" } })),
    ])("AB6, F7: the same key with another $part is a conflict", async ({ over, target }) => {
        const lot = await seedHeldLot(kind);
        const request = await textsOf(lot, FOUR_TEXTS);
        await send(lot, request);

        await refused(lot, { statusCode: 409, code: "IDEMPOTENCY_CONFLICT" }, { ...request, ...over }, SYSTEM_ACTOR, await target?.(lot));
    });

    test("the same key of another account is a new request", async () => {
        const lot = await seedHeldLot(kind);
        const request = await textsOf(lot, FOUR_TEXTS);
        await send(lot, request);

        const officer = staffActor([PERMISSIONS.qc.categoryLocalRead, PERMISSIONS.purchase.localReceive]);
        const own = await textsOf(lot, { idempotency_key: request.idempotency_key, root_cause: "Akun lain" });
        expect((await send(lot, own, officer)).replayed).toBe(false);
        expect(await revisionsOf(lot)).toHaveLength(2);
    });
});

test("BR9: a quality HOLD needs the PO category read key, a quantity HOLD the receive key too", async () => {
    const reader = staffActor([PERMISSIONS.qc.categoryLocalRead]);
    const quality = await seedHeldLot("decision");
    expect((await send(quality, await textsOf(quality, FOUR_TEXTS), reader)).replayed).toBe(false);
    const quantity = await seedHeldLot("count");
    await refused(quantity, FORBIDDEN, FOUR_TEXTS, reader);
});
