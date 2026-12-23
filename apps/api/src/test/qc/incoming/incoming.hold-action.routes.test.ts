import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { QC_HOLD_ACTION_FIELDS, ResponseQCIncomingSchema, type ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { PERMISSIONS, type PermissionKey } from "@erp/shared/rbac/permissions";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { logger } from "../../../lib/logger.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { TEST_SUPERADMIN_ID } from "../../setup.js";
import { seedHold, seedHoldRevisions, type HoldKind } from "../qc.fixture.js";
import {
    correct, endHold, FOUR_TEXTS, HOLD_KINDS, readLot, revisionsOf, rowsOf, seedHeldLot, textsOf, upload, type HeldLot,
} from "./incoming.hold-action.fixture.js";
import { auth, BASE, OVER_JSON_LIMIT, token } from "./incoming.routes.fixture.js";
import { cleanupItemAndPlanIncoming } from "./incoming.item-cleanup.fixture.js";

// PATCH /qc/incoming/:slug/decisions/:decisionSlug/hold-action and .../counts/:countSlug/hold-action (docs/modules/qc/form-templates:
// BR9-BR11; AC11, AC12, AC14; AB3, AB4, AB6, AB8; api.md; plan 2026-12-22 T15), for an account that is not a system account.
// The service cases and the races stand in incoming.hold-action.test.ts and incoming.hold-action.race.test.ts.

beforeEach(cleanupItemAndPlanIncoming);
afterEach(cleanupItemAndPlanIncoming);

/** The exact minimum keys of each path (api.md → table). */
const KEYS: Record<HoldKind, PermissionKey[]> = {
    decision: [PERMISSIONS.qc.incomingDecide, PERMISSIONS.qc.categoryLocalRead],
    count: [PERMISSIONS.qc.incomingCount, PERMISSIONS.qc.categoryLocalRead, PERMISSIONS.purchase.localReceive],
};
const SEGMENTS = { decision: "decisions", count: "counts" } as const;
const pathOf = (lot: HeldLot, over: { slug?: string; hold?: string } = {}) =>
    `${BASE}/${over.slug ?? lot.slug}/${SEGMENTS[lot.kind]}/${over.hold ?? lot.hold.slug}/hold-action`;

/** Sends with the real Content-Length, so the request logger may read a small refused body again. */
const patch = async (path: string, payload: Record<string, unknown>, t?: string) => {
    const body = JSON.stringify(payload);
    const response = await app.request(path, {
        method: "PATCH", headers: { ...(t && auth(t)), "content-type": "application/json", "content-length": String(Buffer.byteLength(body)) }, body,
    });
    return { status: response.status, body: (await response.json()) as { code?: string; details?: unknown; data: ResponseQCIncomingDTO & { replayed: boolean } } };
};
const logsOf = (lot: HeldLot) => prisma.loggingActivity.findMany({ where: { description: { contains: lot.slug } }, select: { activity: true, email: true, description: true } });
/** Every row, version, event, and activity log that a change could write. */
const stateOf = async (lot: HeldLot) => ({ ...await rowsOf(lot), logs: await logsOf(lot) });
const unchangedBy = async (lot: HeldLot, call: () => Promise<{ status: number; body: { code?: string } }>, status: number, code: string) => {
    const before = await stateOf(lot);
    const result = await call();
    expect([result.status, result.body.code]).toEqual([status, code]);
    expect(await stateOf(lot)).toEqual(before);
    return result;
};

describe.each([...HOLD_KINDS])("PATCH hold-action of a %s HOLD", (kind) => {
    const officer = () => token(KEYS[kind]);

    test("AC14, AB8: the minimum keys save a text of 2.000 characters unchanged; one activity log names the BA number and holds no text", async () => {
        const lot = await seedHeldLot(kind);
        const long = `Baris satu\n${"x".repeat(1_989)}`;
        expect(long).toHaveLength(2_000);

        const { status, body } = await patch(pathOf(lot), await textsOf(lot, { ...FOUR_TEXTS, root_cause: long }), await officer());

        expect(status).toBe(200);
        expect(body.data.replayed).toBe(false);
        const row = ResponseQCIncomingSchema.parse(body.data).items![0]!.lots[0]!;
        expect((kind === "decision" ? row.decisions : row.counts)[0]!.ba_number).toBe(lot.hold.ba_number);
        expect(await revisionsOf(lot)).toMatchObject([{ ...FOUR_TEXTS, root_cause: long, changed_by: "staff@test.local" }]);
        const logs = await logsOf(lot);
        expect(logs).toMatchObject([{ activity: "UPDATE", email: "staff@test.local" }]);
        expect(logs[0]!.description).toContain(lot.hold.ba_number);
        for (const text of [long.slice(0, 10), ...Object.values(FOUR_TEXTS)]) expect(logs[0]!.description).not.toContain(text);
    });

    test("F1: an account without qc:incoming:read gets no text from its change, its replay, a batch change, and that replay", async () => {
        const lot = await seedHeldLot(kind);
        const other = await seedHold(kind === "count" ? "decision" : "count", { incoming_id: lot.incomingId, lot_id: lot.lotId });
        await seedHoldRevisions(other, [{ revision: 1, root_cause: "TEKS-LAIN", changed_at: new Date() }]);
        const receiver = await token([PERMISSIONS.qc.incomingReceive, PERMISSIONS.qc.categoryLocalRead, PERMISSIONS.purchase.localReceive]);
        const batch = {
            idempotency_key: crypto.randomUUID(), lots: [{ lot_slug: lot.lot_slugs[0], expected_supplier_batch: "B-1", supplier_batch: "B-2" }],
        };
        const texts = await textsOf(lot, { root_cause: "TEKS-SENDIRI" });
        const writes = [
            [pathOf(lot), texts, await officer()], [pathOf(lot), texts, await officer()],
            [`${BASE}/${lot.slug}/supplier-batches`, batch, receiver], [`${BASE}/${lot.slug}/supplier-batches`, batch, receiver],
        ] as const;

        const answers = [];
        for (const [path, payload, t] of writes) answers.push(await patch(path, payload, t));

        expect(answers.map(({ status, body }) => [status, body.data.replayed])).toEqual([[200, false], [200, true], [200, false], [200, true]]);
        for (const { body } of answers) {
            const wire = JSON.stringify(body);
            for (const absent of ["hold_action", "inspection_form", "TEKS-"]) expect(wire).not.toContain(absent);
        }
        // The detail has the texts, and it needs the read key.
        const read = async (t: string) => app.request(`${BASE}/${lot.slug}`, { headers: auth(t) });
        expect((await read(await officer())).status).toBe(403);
        const shown = await (await read(await token([PERMISSIONS.qc.incomingRead, PERMISSIONS.qc.categoryLocalRead]))).text();
        for (const text of ["TEKS-LAIN", "TEKS-SENDIRI"]) expect(shown).toContain(text);
    });

    test("AC11, AC12, AB4: 401 without a token, and 403 for each missing key alone", async () => {
        const lot = await seedHeldLot(kind);
        const request = await textsOf(lot, FOUR_TEXTS);
        await unchangedBy(lot, () => patch(pathOf(lot), request), 401, "UNAUTHORIZED");
        for (const missing of KEYS[kind]) {
            const t = await token(KEYS[kind].filter((key) => key !== missing));
            await unchangedBy(lot, () => patch(pathOf(lot), request, t), 403, "FORBIDDEN");
        }
        // The key of the other kind opens nothing here.
        const other = await token([...KEYS[kind].slice(1), kind === "decision" ? PERMISSIONS.qc.incomingCount : PERMISSIONS.qc.incomingDecide]);
        await unchangedBy(lot, () => patch(pathOf(lot), request, other), 403, "FORBIDDEN");
    });

    test("AC14: 2.001 characters, a missing key, an unknown key, and a NUL in the path answer 422 at their field", async () => {
        const [lot, t] = [await seedHeldLot(kind), await officer()];
        const request = await textsOf(lot, FOUR_TEXTS);
        for (const field of QC_HOLD_ACTION_FIELDS) {
            const long = await unchangedBy(lot, () => patch(pathOf(lot), { ...request, [field]: "x".repeat(2_001) }, t), 422, "VALIDATION_ERROR");
            expect(long.body).toMatchObject({ details: [{ path: [field], message: "Maksimal 2.000 karakter" }] });
            const missing = await unchangedBy(lot, () => patch(pathOf(lot), { ...request, [field]: undefined }, t), 422, "VALIDATION_ERROR");
            expect(missing.body).toMatchObject({ details: [{ path: [field] }] });
        }
        const forged = await unchangedBy(lot, () => patch(pathOf(lot), { ...request, changed_by: "lain@test.local" }, t), 422, "VALIDATION_ERROR");
        expect(forged.body).toMatchObject({ details: [{ code: "unrecognized_keys", keys: ["changed_by"] }] });
        const nul = await unchangedBy(lot, () => patch(pathOf(lot, { hold: `${lot.hold.slug}%00` }), request, t), 422, "VALIDATION_ERROR");
        expect(nul.body).toMatchObject({ details: [{ path: [kind === "decision" ? "decisionSlug" : "countSlug"] }] });
    });

    test("a body above 2 MiB answers 413, and unchanged texts answer 400", async () => {
        const [lot, t] = [await seedHeldLot(kind), await officer()];
        const request = await textsOf(lot, FOUR_TEXTS);
        await unchangedBy(lot, () => patch(pathOf(lot), { ...request, root_cause: "x".repeat(OVER_JSON_LIMIT) }, t), 413, "PAYLOAD_TOO_LARGE");
        await unchangedBy(lot, async () => patch(pathOf(lot), await textsOf(lot), t), 400, "QC_HOLD_ACTION_UNCHANGED");
    });

    test("AB4: a HOLD of another Incoming, a Cek ulang, and a Release answer 404", async () => {
        const [lot, other, t] = [await seedHeldLot(kind, { recheck: true }), await seedHeldLot(kind), await officer()];
        await unchangedBy(lot, async () => patch(pathOf(lot, { hold: other.hold.slug }), await textsOf(lot, FOUR_TEXTS), t), 404, "QC_DOCUMENT_NOT_FOUND");
        await endHold(lot);
        const { row } = await readLot(lot);
        const checks = kind === "decision" ? row.decisions.map((check) => [check.result, check.slug]) : row.counts.map((check) => [check.outcome, check.slug]);
        expect(checks.map(([result]) => result)).toEqual(["RECHECK", "HOLD", "RELEASED"]);
        for (const [, hold] of checks.filter(([result]) => result !== "HOLD")) {
            await unchangedBy(lot, async () => patch(pathOf(lot, { hold: hold! }), await textsOf(lot, FOUR_TEXTS), t), 404, "QC_DOCUMENT_NOT_FOUND");
        }
    });

    test("AB3: two accounts from one version: the second gets 409 and loads again; the same key of another account is a new request", async () => {
        const lot = await seedHeldLot(kind);
        const second = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "staff", perms: KEYS[kind], is_system: false, email: "superadmin@test.local" });
        const request = await textsOf(lot, FOUR_TEXTS);
        expect((await patch(pathOf(lot), request, await officer())).status).toBe(200);

        await unchangedBy(lot, () => patch(pathOf(lot), { ...request, root_cause: "Akun lain" }, second), 409, "STALE_VERSION");

        const again = await patch(pathOf(lot), await textsOf(lot, { ...FOUR_TEXTS, root_cause: "Akun lain", idempotency_key: request.idempotency_key }), second);
        expect([again.status, again.body.data.replayed]).toEqual([200, false]);
        expect((await revisionsOf(lot)).map((row) => [row.revision, row.root_cause, row.changed_by])).toEqual([
            [1, FOUR_TEXTS.root_cause, "staff@test.local"], [2, "Akun lain", "superadmin@test.local"],
        ]);
    });

    test("AB6: a replay gives the first result after an ended HOLD, a lock, and a correction, adds nothing, and needs every key again", async () => {
        const [lot, t] = [await seedHeldLot(kind), await officer()];
        const request = await textsOf(lot, FOUR_TEXTS);
        const first = await patch(pathOf(lot), request, t);
        expect(first.status).toBe(200);
        const replays = async () => {
            const before = await stateOf(lot);
            const again = await patch(pathOf(lot), request, t);
            expect(again.status).toBe(200);
            expect(again.body.data).toEqual({ ...first.body.data, replayed: true });
            expect(await stateOf(lot)).toEqual(before);
        };
        await endHold(lot);
        await replays();
        await correct(lot);
        await upload(lot);
        await replays();
        await correct(lot);
        await replays();
        for (const lost of KEYS[kind]) {
            const poorer = await token(KEYS[kind].filter((key) => key !== lost));
            await unchangedBy(lot, () => patch(pathOf(lot), request, poorer), 403, "FORBIDDEN");
        }
    });

    test("AB6: the same key with other texts, another version, or another HOLD answers 409", async () => {
        const [lot, other, t] = [await seedHeldLot(kind), await seedHeldLot(kind), await officer()];
        const request = await textsOf(lot, FOUR_TEXTS);
        expect((await patch(pathOf(lot), request, t)).status).toBe(200);
        const conflict = [409, "IDEMPOTENCY_CONFLICT"] as const;
        await unchangedBy(lot, () => patch(pathOf(lot), { ...request, conclusion: "Lain" }, t), ...conflict);
        await unchangedBy(lot, () => patch(pathOf(lot), { ...request, expected_lot_version: request.expected_lot_version + 1 }, t), ...conflict);
        await unchangedBy(other, () => patch(pathOf(other), request, t), ...conflict);
    });

    test("F7: the same key with texts that differ only in outer white space is a replay, and another inner space is a conflict", async () => {
        const [lot, t] = [await seedHeldLot(kind), await officer()];
        const request = await textsOf(lot, FOUR_TEXTS);
        const first = await patch(pathOf(lot), request, t);
        const padded = Object.fromEntries(QC_HOLD_ACTION_FIELDS.map((field) => [field, ` \n${FOUR_TEXTS[field]}\t `]));
        const before = await stateOf(lot);

        const again = await patch(pathOf(lot), { ...request, ...padded }, t);

        expect([again.status, again.body.data]).toEqual([200, { ...first.body.data, replayed: true }]);
        expect(await stateOf(lot)).toEqual(before);
        await unchangedBy(lot, () => patch(pathOf(lot), { ...request, root_cause: "Segel  box rusak" }, t), 409, "IDEMPOTENCY_CONFLICT");
    });

    test("AB8: no log line and no activity log holds a text for 200, a replay, 400, 401, 403, 409, 413, and 422", async () => {
        const [lot, t] = [await seedHeldLot(kind), await officer()];
        const secret = { root_cause: "RAHASIA-1", corrective_action: "RAHASIA-2", preventive_action: "RAHASIA-3", conclusion: "RAHASIA-4" };
        const request = await textsOf(lot, secret);
        const spies = (["error", "warn", "info", "http", "debug"] as const).map((level) => spyOn(logger, level));
        for (const spy of spies) spy.mockClear();
        try {
            const statuses = [
                await patch(pathOf(lot), request),
                await patch(pathOf(lot), request, await token([])),
                await patch(pathOf(lot), { ...request, conclusion: `RAHASIA-4${"x".repeat(2_000)}` }, t),
                await patch(pathOf(lot), { ...request, conclusion: `RAHASIA-4${"x".repeat(OVER_JSON_LIMIT)}` }, t),
                await patch(pathOf(lot), request, t),
                await patch(pathOf(lot), request, t),
                await patch(pathOf(lot), { ...request, idempotency_key: crypto.randomUUID() }, t),
                await patch(pathOf(lot), await textsOf(lot, secret), t),
            ].map(({ status }) => status);

            expect(statuses).toEqual([401, 403, 422, 413, 200, 200, 409, 400]);
            const lines = Bun.inspect(spies.flatMap((spy) => spy.mock.calls as unknown[][]), { depth: 10 });
            // The log lines themselves exist: the request metadata stays.
            expect(lines).toContain(`${pathOf(lot)} 422`);
            expect(lines).not.toContain("RAHASIA");
            // No request of this list is an unexpected error.
            expect(spies[0]).not.toHaveBeenCalled();
        } finally {
            for (const spy of spies) spy.mockRestore();
        }
        expect(await logsOf(lot)).toHaveLength(1);
        expect(await prisma.loggingActivity.count({ where: { description: { contains: "RAHASIA" } } })).toBe(0);
    });
});
