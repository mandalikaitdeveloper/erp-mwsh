import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { QC_BATCH_OR_ABSENT_MESSAGE, QC_INTERNAL_BATCH_UNUSED_MESSAGE, ResponseQCIncomingSchema } from "@erp/shared/qc/incoming/incoming.schema";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { auth, BASE, OVER_JSON_LIMIT, send, token } from "./incoming.routes.fixture.js";
import { cleanupPlanIncoming, countedLot, pcsItem, seedPlanIncoming, type SeededPlanIncoming } from "./incoming.sampling-plan.fixture.js";

// bun run --cwd apps/api test src/test/qc/incoming/incoming.supplier-batch.routes.test.ts
// PATCH /qc/incoming/:slug/supplier-batches, "Ubah Terima Fisik" (final-decision BR41, BR42, BR46; AC51, AC52; AB16, AB19, AB21,
// AB22; plan T10). The service cases (AB17, AB18, AB21 races) are in incoming.supplier-batch.test.ts.

beforeEach(cleanupPlanIncoming);
afterEach(cleanupPlanIncoming);

/** The keys of Terima Fisik (BR46): the receive key and the PO category read and receive keys of a LOCAL PO. */
const RECEIVER_KEYS = [PERMISSIONS.qc.incomingReceive, PERMISSIONS.qc.categoryLocalRead, PERMISSIONS.purchase.localReceive];

const pathOf = (seeded: Pick<SeededPlanIncoming, "slug">) => `${BASE}/${seeded.slug}/supplier-batches`;
type Line = Record<string, unknown>;
const lineOf = (seeded: SeededPlanIncoming, extra: Line = {}): Line => ({
    lot_slug: seeded.lot_slugs[0], expected_supplier_batch: null, supplier_batch: "B-2412", ...extra,
});
const bodyOf = (seeded: SeededPlanIncoming, extra: Line = {}, line: Line = {}) => ({
    idempotency_key: crypto.randomUUID(), lots: [lineOf(seeded, line)], ...extra,
});
/** One received Incoming with one open counted lot of 100 and no supplier batch. */
const seedOpen = () => seedPlanIncoming([pcsItem({ ...countedLot("100"), supplier_batch: null })]);

/** Batches, history rows, batch audit events, and activity log rows of the Incoming. */
const stateOf = async (seeded: SeededPlanIncoming) => ({
    batches: (await prisma.qCLot.findMany({ where: { id: { in: seeded.lot_ids } }, orderBy: { id: "asc" }, select: { supplier_batch: true } }))
        .map((lot) => lot.supplier_batch),
    history: await prisma.qCLotBatchChange.count({ where: { lot_id: { in: seeded.lot_ids } } }),
    events: await prisma.qCAuditEvent.count({ where: { incoming_id: seeded.id, source_type: "QC_SUPPLIER_BATCH" } }),
    logs: await prisma.loggingActivity.count({ where: { description: { contains: seeded.slug } } }),
});
const UNCHANGED = { batches: [null], history: 0, events: 0, logs: 0 };

describe("PATCH /qc/incoming/:slug/supplier-batches: access (BR46, AC51, AB19)", () => {
    test("401 without a token and with a malformed Bearer token; nothing changes", async () => {
        const seeded = await seedOpen();
        const body = JSON.stringify(bodyOf(seeded));

        const anonymous = await app.request(pathOf(seeded), { method: "PATCH", headers: { "content-type": "application/json" }, body });
        const malformed = await app.request(pathOf(seeded), { method: "PATCH", headers: { ...auth("not-a-token"), "content-type": "application/json" }, body });

        expect([anonymous.status, malformed.status]).toEqual([401, 401]);
        expect(await stateOf(seeded)).toEqual(UNCHANGED);
    });

    test("AC51, AB19: 403 without qc:incoming:receive, without the PO category read key, and without the receive key; nothing changes", async () => {
        const seeded = await seedOpen();
        const withoutReceiveKey = await token([PERMISSIONS.qc.incomingRead, PERMISSIONS.qc.incomingCreate, PERMISSIONS.qc.categoryLocalRead, PERMISSIONS.purchase.localReceive]);
        const withoutCategoryRead = await token([PERMISSIONS.qc.incomingReceive, PERMISSIONS.purchase.localReceive]);
        const withoutCategoryReceive = await token([PERMISSIONS.qc.incomingReceive, PERMISSIONS.qc.categoryLocalRead, PERMISSIONS.purchase.localReverse]);

        const statuses = [];
        for (const t of [withoutReceiveKey, withoutCategoryRead, withoutCategoryReceive]) {
            const res = await send(t, "PATCH", pathOf(seeded), bodyOf(seeded));
            statuses.push([res.status, ((await res.json()) as { code?: string }).code]);
        }

        expect(statuses).toEqual([[403, "FORBIDDEN"], [403, "FORBIDDEN"], [403, "FORBIDDEN"]]);
        expect(await stateOf(seeded)).toEqual(UNCHANGED);
    });

    test("BR46: a non-system account with exactly the keys of Terima Fisik saves the batch; one activity log row, none on a replay", async () => {
        const seeded = await seedOpen();
        const receiver = await token(RECEIVER_KEYS);
        const body = bodyOf(seeded);

        const saved = await send(receiver, "PATCH", pathOf(seeded), body);
        const savedBody = (await saved.json()) as { data: { replayed: boolean } };
        const replay = await send(receiver, "PATCH", pathOf(seeded), body);
        const replayBody = (await replay.json()) as { data: { replayed: boolean } };

        expect(saved.status).toBe(200);
        expect(savedBody.data.replayed).toBe(false);
        expect(ResponseQCIncomingSchema.safeParse(savedBody.data).success).toBe(true);
        expect(replay.status).toBe(200);
        expect(replayBody.data.replayed).toBe(true);
        expect({ ...replayBody.data, replayed: false }).toEqual(savedBody.data);
        expect(await stateOf(seeded)).toEqual({ batches: ["B-2412"], history: 1, events: 1, logs: 1 });
    });

    test("AB21, AB19: a replay by the same account after it lost a key answers 403, not the stored answer", async () => {
        const seeded = await seedOpen();
        const body = bodyOf(seeded);
        expect((await send(await token(RECEIVER_KEYS), "PATCH", pathOf(seeded), body)).status).toBe(200);
        const lostReceiveKey = await token([PERMISSIONS.qc.incomingRead, PERMISSIONS.qc.categoryLocalRead, PERMISSIONS.purchase.localReceive]);
        const lostCategoryRead = await token([PERMISSIONS.qc.incomingReceive, PERMISSIONS.purchase.localReceive]);
        const lostCategoryReceive = await token([PERMISSIONS.qc.incomingReceive, PERMISSIONS.qc.categoryLocalRead]);

        const statuses = [];
        for (const t of [lostReceiveKey, lostCategoryRead, lostCategoryReceive]) statuses.push((await send(t, "PATCH", pathOf(seeded), body)).status);

        expect(statuses).toEqual([403, 403, 403]);
        expect(await stateOf(seeded)).toEqual({ batches: ["B-2412"], history: 1, events: 1, logs: 1 });
    });
});

describe("PATCH /qc/incoming/:slug/supplier-batches: the request (BR41, BR42, AC52, AB16, AB22)", () => {
    // AB16: only the batch changes. Each hidden field of Terima Fisik, at the top level and in a line, is refused by the strict body.
    const HIDDEN_FIELDS: ReadonlyArray<[string, Line]> = [
        ["a quantity", { received_qty: 90 }],
        ["a box line", { packing_lines: [{ box_content_qty: 25, box_count: 40 }] }],
        ["an item", { po_item_slug: "po-item-other" }],
        ["a Surat Jalan field", { delivery_note_number: "SJ-OTHER" }],
    ];
    for (const [name, field] of HIDDEN_FIELDS) {
        test(`AB16: ${name} at the top level answers 422 at the body with no change`, async () => {
            const seeded = await seedOpen();

            const res = await send(await token(RECEIVER_KEYS), "PATCH", pathOf(seeded), bodyOf(seeded, field));

            expect(res.status).toBe(422);
            expect(await res.json()).toMatchObject({ code: "VALIDATION_ERROR", details: [{ code: "unrecognized_keys", path: [], keys: Object.keys(field) }] });
            expect(await stateOf(seeded)).toEqual(UNCHANGED);
        });

        test(`AB16: ${name} in a line answers 422 at the line with no change`, async () => {
            const seeded = await seedOpen();

            const res = await send(await token(RECEIVER_KEYS), "PATCH", pathOf(seeded), bodyOf(seeded, {}, field));

            expect(res.status).toBe(422);
            expect(await res.json()).toMatchObject({ code: "VALIDATION_ERROR", details: [{ code: "unrecognized_keys", path: ["lots", 0], keys: Object.keys(field) }] });
            expect(await stateOf(seeded)).toEqual(UNCHANGED);
        });
    }

    const BAD_BATCHES: ReadonlyArray<[string, string, string]> = [
        ["AC52: 101 characters", "B".repeat(101), "Batch supplier maksimal 100 karakter"],
        ["AB22: a NUL character", "B-24\u000012", "Teks tidak boleh berisi karakter NUL"],
        ["AC52: an empty batch", "", "Batch supplier wajib diisi"],
        ["AC52: a batch of spaces only", "   ", "Batch supplier wajib diisi"],
    ];
    for (const [name, batch, message] of BAD_BATCHES) {
        test(`${name} answers 422 with the field details at lots.0.supplier_batch and no change`, async () => {
            const seeded = await seedOpen();

            const res = await send(await token(RECEIVER_KEYS), "PATCH", pathOf(seeded), bodyOf(seeded, {}, { supplier_batch: batch }));

            expect(res.status).toBe(422);
            expect(await res.json()).toMatchObject({ code: "VALIDATION_ERROR", details: [{ path: ["lots", 0, "supplier_batch"], message }] });
            expect(await stateOf(seeded)).toEqual(UNCHANGED);
        });
    }

    test("BR42: a null batch answers 422 at lots.0.supplier_batch: the dialog cannot empty a batch", async () => {
        const seeded = await seedOpen();

        const res = await send(await token(RECEIVER_KEYS), "PATCH", pathOf(seeded), bodyOf(seeded, {}, { supplier_batch: null }));

        expect(res.status).toBe(422);
        expect(await res.json()).toMatchObject({ code: "VALIDATION_ERROR", details: [{ path: ["lots", 0, "supplier_batch"] }] });
        expect(await stateOf(seeded)).toEqual(UNCHANGED);
    });

    test("AB22: a body above 2 MiB answers 413 before the parse, also when it is not JSON", async () => {
        const seeded = await seedOpen();
        const receiver = await token(RECEIVER_KEYS);
        const headers = { ...auth(receiver), "content-type": "application/json" };

        const overJson = await app.request(pathOf(seeded), {
            method: "PATCH", headers, body: JSON.stringify(bodyOf(seeded, {}, { supplier_batch: "x".repeat(OVER_JSON_LIMIT) })),
        });
        const overText = await app.request(pathOf(seeded), { method: "PATCH", headers, body: "{".repeat(OVER_JSON_LIMIT) });

        expect([overJson.status, overText.status]).toEqual([413, 413]);
        expect([((await overJson.json()) as { code?: string }).code, ((await overText.json()) as { code?: string }).code]).toEqual(["PAYLOAD_TOO_LARGE", "PAYLOAD_TOO_LARGE"]);
        expect(await stateOf(seeded)).toEqual(UNCHANGED);
    });

    test("a lot of another Incoming answers 404 and changes neither Incoming", async () => {
        const seeded = await seedOpen();
        const other = await seedOpen();

        const res = await send(await token(RECEIVER_KEYS), "PATCH", pathOf(seeded), bodyOf(seeded, {}, { lot_slug: other.lot_slugs[0] }));

        expect(res.status).toBe(404);
        expect(await res.json()).toMatchObject({ message: "Lot tidak ditemukan pada Incoming ini" });
        expect(await stateOf(seeded)).toEqual(UNCHANGED);
        expect(await stateOf(other)).toEqual(UNCHANGED);
    });

    test("AB22, BE1-01: a NUL character in lot_slug answers 422 at lots.0.lot_slug before any lookup; no lot, history, or audit change", async () => {
        const seeded = await seedOpen();

        const res = await send(await token(RECEIVER_KEYS), "PATCH", pathOf(seeded), bodyOf(seeded, {}, { lot_slug: `${seeded.lot_slugs[0]}\u0000` }));

        expect(res.status).toBe(422);
        expect(await res.json()).toMatchObject({
            code: "VALIDATION_ERROR", details: [{ path: ["lots", 0, "lot_slug"], message: "Teks tidak boleh berisi karakter NUL" }],
        });
        expect(await stateOf(seeded)).toEqual(UNCHANGED);
    });

    test("AB22, BR1-S1-01: an encoded NUL in the path slug answers 422 at the slug before any lookup; nothing changes", async () => {
        const seeded = await seedOpen();

        const res = await send(await token(RECEIVER_KEYS), "PATCH", `${BASE}/${seeded.slug}%00/supplier-batches`, bodyOf(seeded));

        expect(res.status).toBe(422);
        expect(await res.json()).toMatchObject({
            code: "VALIDATION_ERROR", details: [{ path: ["slug"], message: "Teks tidak boleh berisi karakter NUL" }],
        });
        expect(await stateOf(seeded)).toEqual(UNCHANGED);
    });
});

describe("PATCH /qc/incoming/:slug/supplier-batches: Tidak ada batch (BR61, AB29; plan T12)", () => {
    const NUMBER = "SJ-2612-LCL-001";
    const MARKED: Line = { supplier_batch: undefined, supplier_batch_absent: true };

    test("BR61: a marked line with the number saves the number with the mark (200); one activity log row", async () => {
        const seeded = await seedOpen();

        const res = await send(await token(RECEIVER_KEYS), "PATCH", pathOf(seeded), bodyOf(seeded, { internal_batch_number: NUMBER }, MARKED));

        expect(res.status).toBe(200);
        const body = (await res.json()) as { data: unknown };
        const parsed = ResponseQCIncomingSchema.parse(body.data);
        expect(parsed.internal_batch_number).toBe(NUMBER);
        expect(parsed.items!.flatMap((item) => item.lots).map((lot) => [lot.supplier_batch, lot.supplier_batch_internal])).toEqual([[NUMBER, true]]);
        expect(await stateOf(seeded)).toEqual({ batches: [NUMBER], history: 1, events: 1, logs: 1 });
    });

    test("a number without a marked line answers 422 at internal_batch_number with no change", async () => {
        const seeded = await seedOpen();

        const res = await send(await token(RECEIVER_KEYS), "PATCH", pathOf(seeded), bodyOf(seeded, { internal_batch_number: NUMBER }));

        expect(res.status).toBe(422);
        expect(await res.json()).toMatchObject({
            code: "VALIDATION_ERROR", details: [{ path: ["internal_batch_number"], message: QC_INTERNAL_BATCH_UNUSED_MESSAGE }],
        });
        expect(await stateOf(seeded)).toEqual(UNCHANGED);
        expect((await prisma.qCIncoming.findUniqueOrThrow({ where: { id: seeded.id } })).internal_batch_number).toBeNull();
    });

    const FORGED: ReadonlyArray<[string, Line, unknown]> = [
        ["a line with a batch and the mark", { supplier_batch_absent: true }, { path: ["lots", 0], message: QC_BATCH_OR_ABSENT_MESSAGE }],
        ["a line without a batch and without the mark", { supplier_batch: undefined }, { path: ["lots", 0], message: QC_BATCH_OR_ABSENT_MESSAGE }],
        ["a line-level internal_batch_number", { ...MARKED, internal_batch_number: "SJ-2612-LCL-002" }, { code: "unrecognized_keys", path: ["lots", 0] }],
    ];
    for (const [name, line, detail] of FORGED) {
        test(`AB29: ${name} answers 422 at the line; nothing is saved`, async () => {
            const seeded = await seedOpen();

            const res = await send(await token(RECEIVER_KEYS), "PATCH", pathOf(seeded), bodyOf(seeded, { internal_batch_number: NUMBER }, line));

            expect(res.status).toBe(422);
            expect(((await res.json()) as { details: unknown[] }).details).toContainEqual(expect.objectContaining(detail as object));
            expect(await stateOf(seeded)).toEqual(UNCHANGED);
            expect((await prisma.qCIncoming.findUniqueOrThrow({ where: { id: seeded.id } })).internal_batch_number).toBeNull();
        });
    }
});

describe("PATCH /qc/incoming/:slug/supplier-batches: the activity log (S02)", () => {
    test("BE1-08: the log counts the changed lots, not the request lines; a replay writes none", async () => {
        const seeded = await seedPlanIncoming([pcsItem({ ...countedLot("100"), supplier_batch: "B-2411" }, { ...countedLot("100"), supplier_batch: null })]);
        const receiver = await token(RECEIVER_KEYS);
        const body = {
            idempotency_key: crypto.randomUUID(),
            lots: [
                { lot_slug: seeded.lot_slugs[0], expected_supplier_batch: "B-2411", supplier_batch: "B-2411" },
                { lot_slug: seeded.lot_slugs[1], expected_supplier_batch: null, supplier_batch: "B-2412" },
            ],
        };

        const statuses = [(await send(receiver, "PATCH", pathOf(seeded), body)).status, (await send(receiver, "PATCH", pathOf(seeded), body)).status];

        expect(statuses).toEqual([200, 200]);
        const logs = await prisma.loggingActivity.findMany({ where: { description: { contains: seeded.slug } }, select: { description: true } });
        expect(logs.map((log) => log.description)).toEqual([expect.stringMatching(/: 1 lot$/)]);
    });
});
