import { createHash } from "node:crypto";
import { afterAll, afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { RequestQCIncomingDecisionSchema } from "@erp/shared/qc/incoming/incoming-decision.schema";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import prisma from "../../../config/prisma.js";
import * as s3Lib from "../../../lib/s3.js";
import type { DecideIncomingInput } from "../../../modules/application/qc/incoming/incoming.decision.service.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import { qcRequestHash, toQcResultJson } from "../../../modules/application/qc/internal/qc.shared.js";
import { holdLock, waitForLockWaiters } from "../../fixtures/race.js";
import { lotState } from "../qc-item.fixture.js";
import { connectTestClient } from "../sampling-standard/sampling-standard.fixture.js";
import { defectItem, photoFile, sendDecision, type DefectItem } from "./incoming.decision-body.fixture.js";
import { correctDecisionOf, decide, decisionsOf, issuePaths, requestOf, seedSampledLot, THREE, type Entry } from "./incoming.decision-lot.fixture.js";
import { seedHold } from "./incoming.decision-place.fixture.js";
import { LOCAL_PURCHASE_KEYS, staffActor, SYSTEM_ACTOR } from "./incoming.fixture.js";
import { BASE, routeTokens } from "./incoming.routes.fixture.js";
import { cleanupPlanIncoming, countedLot, decisionStateOf, planKeysOf, seedPlanIncoming } from "./incoming.sampling-plan.fixture.js";

// The quality check of a lot with its baris reject and photos (final-decision BR8-BR14, AC8-AC11; lot-inspection BR41, BR44, BR45).
// The lot of S2 AC42 has 1.000 pcs under "Umum AQL 4,0": 80 unit, Ac 7 / Re 8.

const observer = await connectTestClient();
const put = spyOn(s3Lib, "putObject").mockImplementation(async () => {});
const del = spyOn(s3Lib, "deleteObject").mockImplementation(async () => {});
afterAll(async () => {
    put.mockRestore();
    del.mockRestore();
    await observer.end();
});
beforeEach(async () => {
    await cleanupPlanIncoming();
    put.mockReset().mockImplementation(async () => {});
    del.mockReset().mockImplementation(async () => {});
});
afterEach(cleanupPlanIncoming);

const storedKeys = () => put.mock.calls.map(([key]) => key).sort();
const deletedKeys = () => del.mock.calls.map(([key]) => key).sort();

describe("the first check", () => {
    test.each([["a lot in Gudang QC", "QC_WAREHOUSE"], ["an older lot", undefined]] as const)(
        "AC14 %s: Total Reject 3 with two lines is released; no stock moves and no follow-up exists before the final decision", async (_label, place) => {
            const seeded = await seedSampledLot(observer, place ? { place } : {});
            const [key] = await planKeysOf(seeded);
            const before = await lotState(seeded.lot_slugs[0]!);
            const movements = await prisma.itemStockMovement.count();

            await decide(seeded, await requestOf(seeded, { defects: THREE, sampling_plan_key: key }));

            const [decision] = await decisionsOf(seeded.lot_ids[0]!);
            expect(decision).toMatchObject({ result: "RELEASED", recommendation: "ACCEPT", deviation_reason: null, sample_decision_id: null, posting_group_id: null });
            expect([decision!.good_qty, decision!.reject_qty, decision!.defect_qty].map(Number)).toEqual([0, 0, 3]);
            expect(decision!.sampling_plan).toMatchObject({ sample_size: 80, ac: 7 });
            expect(decision!.defects.map((defect) => [defect.source, Number(defect.defect_qty), defect.reason, defect.photos.map((photo) => photo.original_name)]))
                .toEqual([["SAMPLE", 2, "Tutup bocor", ["foto-1.jpg"]], ["SAMPLE", 1, "Cetakan miring", ["foto-2.jpg"]]]);
            expect(decision!.defects.flatMap((defect) => defect.photos.map((photo) => photo.file_key)).sort()).toEqual(storedKeys());
            expect(await lotState(seeded.lot_slugs[0]!)).toEqual({ ...before, version: before.version + 1 });
            expect(await prisma.itemStockMovement.count()).toBe(movements);
            expect(await prisma.purchaseRejectFollowup.count({ where: { qc_lot_id: seeded.lot_ids[0]! } })).toBe(0);
            expect(deletedKeys()).toEqual([]);
        },
    );

    test("a Total Reject of 0 needs no line, and the recommendation is Terima", async () => {
        const seeded = await seedSampledLot(observer);
        await decide(seeded, await requestOf(seeded, {}));
        const [decision] = await decisionsOf(seeded.lot_ids[0]!);
        expect(decision).toMatchObject({ result: "RELEASED", recommendation: "ACCEPT", defects: [] });
        expect(Number(decision!.defect_qty)).toBe(0);
    });

    test("AC8: a line without a photo is saved", async () => {
        const seeded = await seedSampledLot(observer);
        await decide(seeded, await requestOf(seeded, { defects: [defectItem(2, "Penyok", [])] }));
        expect((await decisionsOf(seeded.lot_ids[0]!))[0]!.defects.map((defect) => [defect.reason, defect.photos])).toEqual([["Penyok", []]]);
        expect(storedKeys()).toEqual([]);
    });

    test("AC11: a Release at 8 of 80 needs a typed reason; the refusal deletes the new photo, and the saved reason stays", async () => {
        const seeded = await seedSampledLot(observer);
        const before = await decisionStateOf(seeded);
        expect(await issuePaths(decide(seeded, await requestOf(seeded, { defects: [defectItem(8)] })))).toEqual([["decision_items", 0, "deviation_reason"]]);
        expect(await decisionStateOf(seeded)).toEqual(before);
        expect(storedKeys()).toHaveLength(1);
        expect(deletedKeys()).toEqual(storedKeys());

        await decide(seeded, await requestOf(seeded, { defects: [defectItem(8)], deviation_reason: "Disetujui kepala QC" }));
        expect((await decisionsOf(seeded.lot_ids[0]!))[0]).toMatchObject({ result: "RELEASED", recommendation: "HOLD", deviation_reason: "Disetujui kepala QC" });
    });

    test("a reason that no rule asks for is not stored", async () => {
        const seeded = await seedSampledLot(observer);
        await decide(seeded, await requestOf(seeded, { defects: THREE, deviation_reason: "Tidak perlu" }));
        expect((await decisionsOf(seeded.lot_ids[0]!))[0]!.deviation_reason).toBeNull();
    });

    test("Total Reject above the sample and a fraction are refused for a lot with a plan", async () => {
        const seeded = await seedSampledLot(observer);
        expect(await issuePaths(decide(seeded, await requestOf(seeded, { defects: [defectItem(81)], deviation_reason: "x" })))).toEqual([["decision_items", 0, "total_reject_qty"]]);
        expect(await issuePaths(decide(seeded, await requestOf(seeded, { defects: [defectItem(1.5)] }))))
            .toEqual([["decision_items", 0, "total_reject_qty"], ["decision_items", 0, "defects", 0, "defect_qty"]]);
    });

    test("a KG lot has no plan and no recommendation; 5 'Basah' is released", async () => {
        // The unit of the item is KG (BR16): only a lot in PCS has a sampling plan.
        const lot = await seedPlanIncoming([{ rm_unit: "KG", lots: [countedLot("100")] }]);
        await decide(lot, await requestOf(lot, { defects: [defectItem(5, "Basah")] }));
        const [decision] = await decisionsOf(lot.lot_ids[0]!);
        expect(decision).toMatchObject({ result: "RELEASED", recommendation: null, sampling_plan: null });
        expect(Number(decision!.defect_qty)).toBe(5);
    });

    test("AB3: a released lot waits for its final decision and refuses another check", async () => {
        const seeded = await seedSampledLot(observer);
        await decide(seeded, await requestOf(seeded, {}));
        for (const result of ["RECHECK", "HOLD", "RELEASED", "REJECT_LOT"] as const) {
            await expect(decide(seeded, await requestOf(seeded, { result, defects: THREE, deviation_reason: "x" }))).rejects.toMatchObject({ statusCode: 400, code: "QC_STATE_INVALID" });
        }
        expect(await decisionsOf(seeded.lot_ids[0]!)).toHaveLength(1);
    });

    test("A15: after a decision from before the release, the plan covers the undecided quantity", async () => {
        const seeded = await seedSampledLot(observer);
        const lotId = seeded.lot_ids[0]!;
        await prisma.qCDecision.create({
            data: {
                slug: `qcd-${crypto.randomUUID()}`, incoming_id: seeded.id, lot_id: lotId, good_qty: 900, reject_qty: 0, posting_group_id: crypto.randomUUID(),
                occurred_on: new Date("2026-12-01"), created_at: new Date("2026-12-01"), created_by: "old@test.local", created_by_id: "old",
            },
        });
        await prisma.qCLot.update({ where: { id: lotId }, data: { good_qty: 900, hold_qty: 100 } });
        await decide(seeded, await requestOf(seeded, {}));
        const decision = (await decisionsOf(lotId)).at(-1)!;
        expect(decision.sampling_plan).toMatchObject({ lot_min: 91, lot_max: 150, sample_size: 20 });
        expect(Number(decision.sampling_plan!.lot_qty)).toBe(100);
        expect(decision.sample_decision_id).toBeNull();
    });
});

describe("Cek ulang (BR12, AC10)", () => {
    const recheck: Entry = { result: "RECHECK", defects: THREE, deviation_reason: "Sampel salah ambil" };

    test("three are saved without a stock change, the fourth is refused, and a Release is then the first decision of the lot", async () => {
        const seeded = await seedSampledLot(observer);
        const before = await lotState(seeded.lot_slugs[0]!);
        for (let round = 0; round < 3; round += 1) {
            const [key] = await planKeysOf(seeded);
            await decide(seeded, await requestOf(seeded, { ...recheck, sampling_plan_key: key }));
        }
        expect(await lotState(seeded.lot_slugs[0]!)).toEqual({ ...before, version: before.version + 3 });
        await expect(decide(seeded, await requestOf(seeded, recheck))).rejects.toMatchObject({ statusCode: 409, code: "QC_RECHECK_LIMIT" });

        await decide(seeded, await requestOf(seeded, { defects: [defectItem(1)] }));
        const rows = await decisionsOf(seeded.lot_ids[0]!);
        expect(rows.map((row) => [row.result, Number(row.defect_qty), row.sample_decision_id])).toEqual([["RECHECK", 3, null], ["RECHECK", 3, null], ["RECHECK", 3, null], ["RELEASED", 1, null]]);
        expect(rows.at(-1)!.defects.map((defect) => defect.source)).toEqual(["SAMPLE"]);
    });

    test("AB5: two checks at the same time with one Cek ulang left store one", async () => {
        const seeded = await seedSampledLot(observer);
        for (let round = 0; round < 2; round += 1) await decide(seeded, await requestOf(seeded, recheck));
        const requests = [await requestOf(seeded, recheck), await requestOf(seeded, recheck)];
        const lock = await holdLock(async (tx) => { await tx.$queryRaw`SELECT id FROM qc_incomings WHERE id = ${seeded.id}::uuid FOR UPDATE`; });
        const settled = Promise.allSettled(requests.map((request) => decide(seeded, request)));
        await waitForLockWaiters(2);
        await lock.release();
        expect((await settled).map((result) => result.status).sort()).toEqual(["fulfilled", "rejected"]);
        expect((await settled).find((result) => result.status === "rejected")).toMatchObject({ reason: { statusCode: 409, code: "STALE_VERSION" } });
        expect(await decisionsOf(seeded.lot_ids[0]!)).toHaveLength(3);
    });

    test("a corrected Cek ulang gives its turn back", async () => {
        const seeded = await seedSampledLot(observer);
        for (let round = 0; round < 3; round += 1) await decide(seeded, await requestOf(seeded, recheck));
        await correctDecisionOf(seeded, (await decisionsOf(seeded.lot_ids[0]!)).at(-1)!.slug);
        await decide(seeded, await requestOf(seeded, recheck));
        expect(await decisionsOf(seeded.lot_ids[0]!)).toHaveLength(4);
    });
});

describe("the photos", () => {
    test("AB9: the storage fails for one photo: the other object is deleted, and nothing is stored", async () => {
        const seeded = await seedSampledLot(observer);
        const before = await decisionStateOf(seeded);
        put.mockImplementationOnce(async () => {}).mockImplementationOnce(() => Promise.reject(new Error("storage down")));
        await expect(decide(seeded, await requestOf(seeded, { defects: THREE }))).rejects.toThrow("storage down");
        expect(await decisionStateOf(seeded)).toEqual(before);
        expect(deletedKeys()).toEqual([put.mock.calls[0]![0]]);
    });

    test.each([
        ["a PDF", new File(["%PDF-1.7 isi"], "cacat.pdf", { type: "application/pdf" })],
        ["a PDF with a photo name and type", new File(["%PDF-1.7 isi"], "cacat.jpg", { type: "image/jpeg" })],
    ])("AB10: %s is refused with 400 on its position, and nothing reaches the storage", async (_label, file) => {
        const seeded = await seedSampledLot(observer);
        const request = await requestOf(seeded, { defects: THREE });
        await expect(decide(seeded, { ...request, photos: [photoFile(), file] }))
            .rejects.toMatchObject({ statusCode: 400, code: "DOCUMENT_FILE_INVALID", details: [{ path: ["photos", 1] }] });
        expect(storedKeys()).toEqual([]);
        expect(await decisionsOf(seeded.lot_ids[0]!)).toEqual([]);
    });

    test("a photo above 10 MiB answers 413 before it is read", async () => {
        const seeded = await seedSampledLot(observer);
        const request = await requestOf(seeded, { defects: [defectItem(1)] });
        const large = new File([new Uint8Array(10 * 1024 * 1024 + 1)], "besar.jpg", { type: "image/jpeg" });
        await expect(decide(seeded, { ...request, photos: [large] })).rejects.toMatchObject({ statusCode: 413, code: "DOCUMENT_FILE_TOO_LARGE" });
        expect(storedKeys()).toEqual([]);
    });

    const positions = (...named: number[]): DefectItem[] => named.map((position) => defectItem(1, "Tutup bocor", [position]));
    test.each([
        ["a photo named twice", positions(1, 1), 1],
        ["a file that no baris cacat names", positions(1), 2],
        ["a position without a file", positions(1, 2), 1],
    ])("%s answers 422 QC_DEFECT_PHOTO_INVALID", async (_label, defects, files) => {
        const seeded = await seedSampledLot(observer);
        const request = await requestOf(seeded, { defects });
        await expect(decide(seeded, { ...request, photos: Array.from({ length: files }, (_value, index) => photoFile(`f${index}`)) }))
            .rejects.toMatchObject({ statusCode: 422, code: "QC_DEFECT_PHOTO_INVALID" });
        expect(storedKeys()).toEqual([]);
    });

    test("AB11: only a photo of a corrected decision of the same lot can be used again", async () => {
        const seeded = await seedSampledLot(observer, { lots: 2 });
        await decide(seeded, await requestOf(seeded, { defects: [defectItem(1)] }));
        const [first] = await decisionsOf(seeded.lot_ids[0]!);
        const photo = first!.defects[0]!.photos[0]!;
        const again: Entry = { defects: [{ ...defectItem(1), photos: [{ photo_slug: photo.slug }] }, defectItem(1, "Penyok", [1])] };
        const refused = { statusCode: 422, code: "QC_DEFECT_PHOTO_INVALID" };

        // Of another lot, also after the correction of its decision.
        await correctDecisionOf(seeded, first!.slug);
        put.mockClear();
        await expect(decide(seeded, await requestOf(seeded, again, 1))).rejects.toMatchObject(refused);
        expect(deletedKeys()).toEqual(storedKeys());
        expect(await decisionsOf(seeded.lot_ids[1]!)).toEqual([]);

        await decide(seeded, await requestOf(seeded, again));
        const second = (await decisionsOf(seeded.lot_ids[0]!))[1]!;
        expect(second.defects[0]!.photos[0]).toMatchObject({ file_key: photo.file_key, sha256: photo.sha256, original_name: photo.original_name });
        expect(second.defects[0]!.photos[0]!.slug).not.toBe(photo.slug);
    });

    test("AB11: a photo of an active decision of the lot is refused", async () => {
        const seeded = await seedSampledLot(observer);
        await decide(seeded, await requestOf(seeded, { result: "RECHECK", defects: [defectItem(1)], deviation_reason: "Sampel salah ambil" }));
        const slug = (await decisionsOf(seeded.lot_ids[0]!))[0]!.defects[0]!.photos[0]!.slug;
        await expect(decide(seeded, await requestOf(seeded, { defects: [{ defect_qty: 1, reason: "Bocor", photos: [{ photo_slug: slug }] }] })))
            .rejects.toMatchObject({ statusCode: 422, code: "QC_DEFECT_PHOTO_INVALID" });
    });
});

describe("replay (S11)", () => {
    test("a resend returns the first result and stores no photo; another photo with the same key is a conflict", async () => {
        const seeded = await seedSampledLot(observer);
        const request = await requestOf(seeded, { defects: [defectItem(1)] });
        expect((await decide(seeded, request)).replayed).toBe(false);
        put.mockClear();
        expect((await decide(seeded, request)).replayed).toBe(true);
        await expect(decide(seeded, { ...request, photos: [photoFile("lain", "foto-1.jpg")] })).rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
        expect(storedKeys()).toEqual([]);
        expect(deletedKeys()).toEqual([]);
    });

    test("one key of two officers is two requests: each one stores and replays its own decision (T08)", async () => {
        const seeded = await seedSampledLot(observer, { lots: 2 });
        const officers = [SYSTEM_ACTOR, staffActor([PERMISSIONS.qc.incomingDecide, ...LOCAL_PURCHASE_KEYS])];
        const idempotency_key = crypto.randomUUID();
        const sent = [];
        for (const [lot, actor] of officers.entries()) {
            const request = { ...await requestOf(seeded, { defects: [defectItem(1)] }, lot), idempotency_key };
            const result = await incomingService.recordDecisions(seeded.slug, request, actor);
            expect(result.replayed).toBe(false);
            sent.push({ request, actor, incoming: result.incoming });
        }
        for (const { request, actor, incoming } of sent) {
            expect(await incomingService.recordDecisions(seeded.slug, request, actor)).toEqual({ incoming, replayed: true });
        }
        for (const id of seeded.lot_ids) expect(await decisionsOf(id)).toHaveLength(1);
    });

    test("two equal sends at the same time: one decision, and the photos of the second send are deleted", async () => {
        const seeded = await seedSampledLot(observer);
        const request = await requestOf(seeded, { defects: [defectItem(1)] });
        // Both sends pass the replay check first: the storage answers after both photos arrived.
        let arrived = 0;
        let open: () => void = () => {};
        const both = new Promise<void>((resolve) => { open = resolve; });
        put.mockImplementation(async () => {
            arrived += 1;
            if (arrived === 2) open();
            await both;
        });
        const results = await Promise.all([decide(seeded, request), decide(seeded, request)]);
        expect(results.map((result) => result.replayed).sort()).toEqual([false, true]);
        const rows = await decisionsOf(seeded.lot_ids[0]!);
        expect(rows).toHaveLength(1);
        const kept = rows[0]!.defects[0]!.photos[0]!.file_key;
        expect(deletedKeys()).toEqual(storedKeys().filter((key) => key !== kept));
        expect(deletedKeys()).toHaveLength(1);
    });
});

test("AC8, AC9, AB7: the route refuses lines that do not add up, an empty reason, and quantities of the final decision; a stale version answers 409", async () => {
    const { local } = await routeTokens();
    const seeded = await seedSampledLot(observer);
    const path = `${BASE}/${seeded.slug}/decisions`;
    const request = await requestOf(seeded, { total_reject_qty: 3, defects: THREE });
    const [item] = request.decision_items;
    const [defect] = item!.defects!;
    const issuesOf = async (change: Record<string, unknown>, photos = request.photos) => {
        const res = await sendDecision(local, path, { ...request, photos, decision_items: [{ ...item, ...change }] });
        expect(res.status).toBe(422);
        return ((await res.json()) as { details: Array<{ path: unknown; message: string }> }).details;
    };
    const pathsOf = async (...input: Parameters<typeof issuesOf>) => (await issuesOf(...input)).map((issue) => issue.path);
    const at = (...rest: Array<string | number>) => [["decision_items", 0, ...rest]];
    const short = await issuesOf({ defects: [defect] }, request.photos!.slice(0, 1));
    expect(short).toMatchObject([{ message: "Jumlah baris 2 dari 3" }]);
    expect(await pathsOf({ defects: [{ ...defect, defect_qty: 0 }] })).toContainEqual(at("defects", 0, "defect_qty")[0]);
    expect(await pathsOf({ total_reject_qty: 2, defects: [{ ...defect, reason: " " }] })).toEqual(at("defects", 0, "reason"));
    for (const extra of [{ good_qty: 997 }, { reject_qty: 3 }, { samples: [] }, { source: "SAMPLE" }]) expect((await issuesOf(extra)).length).toBeGreaterThan(0);
    const stale = await sendDecision(local, path, { ...request, expected_version: request.expected_version + 1 });
    expect(stale.status).toBe(409);
    expect(((await stale.json()) as { code: string }).code).toBe("STALE_VERSION");
    expect(await decisionsOf(seeded.lot_ids[0]!)).toEqual([]);
});

describe("the photo rules (final-decision BR50, BR53)", () => {
    const bare = (qty: number, reason = "Penyok"): DefectItem => defectItem(qty, reason, []);
    /** `count` lines of one unit, each with its own new file. */
    const lines = (count: number): DefectItem[] => Array.from({ length: count }, (_value, index) => defectItem(1, `Cacat ${index + 1}`, [index + 1]));
    const refusedAt = async (call: Promise<unknown>, code: string, path: Array<string | number>) => {
        const error = await call.then(() => null, (reason: unknown) => reason);
        expect(error).toMatchObject({ statusCode: 422, code });
        expect((error as { details: Array<{ path: unknown }> }).details.map((issue) => issue.path)).toEqual([path]);
    };
    /** The request hash of the decision service: the item as the service receives it, and the content of each photo. */
    const requestHashOf = async (slug: string, request: DecideIncomingInput) => qcRequestHash({
        slug,
        expected_version: request.expected_version,
        item: JSON.parse(JSON.stringify(request.decision_items[0])),
        photos: await Promise.all((request.photos ?? []).map(async (file) => ({
            name: file.name, mime: "image/jpeg", size: file.size, sha256: createHash("sha256").update(Buffer.from(await file.arrayBuffer())).digest("hex"),
        }))),
    });
    /**
     * AB26: an older server version saved requests that BR50 and BR53 refuse now. Saved photo rows refuse a delete and an
     * update, so the fixture only adds rows, with the values that the service stores for a file.
     * An older check with 6 photos: the saved check of the same lines, plus the sixth file of the older request in the last line.
     */
    const addOlderPhoto = async (lotId: string, file: File) => {
        const [decision] = await decisionsOf(lotId);
        const line = decision!.defects.at(-1)!;
        const buffer = Buffer.from(await file.arrayBuffer());
        await prisma.qCDecisionDefectPhoto.create({
            data: {
                slug: `qdp-${crypto.randomUUID()}`, defect_id: line.id, position: line.photos.length + 1,
                file_key: `qc-fixture/${crypto.randomUUID()}.jpg`, original_name: file.name, mime_type: "image/jpeg",
                size_bytes: file.size, sha256: createHash("sha256").update(buffer).digest("hex"),
            },
        });
    };
    /** The first answer of a request: the detail after its rows and its audit event exist. */
    const firstAnswerOf = (slug: string) => incomingService.detail(slug, SYSTEM_ACTOR);
    const withResult = (payload: unknown, answer: object) =>
        ({ ...(payload !== null && typeof payload === "object" && !Array.isArray(payload) ? payload : {}), result: toQcResultJson(answer) });
    /** Moves the audit event of the saved request (key `savedKey`) to the key and the hash of `older`. */
    const moveEvent = async (client: Pick<typeof prisma, "qCAuditEvent">, savedKey: string, slug: string, older: DecideIncomingInput) => {
        const moved = await client.qCAuditEvent.updateMany({
            where: { idempotency_key: savedKey }, data: { idempotency_key: older.idempotency_key, request_hash: await requestHashOf(slug, older) },
        });
        expect(moved.count).toBe(1);
    };
    /** Stores `answer` as the first answer of the request with key `key`. */
    const storeAnswer = async (client: Pick<typeof prisma, "qCAuditEvent">, key: string, answer: object) => {
        const event = await client.qCAuditEvent.findFirstOrThrow({ where: { idempotency_key: key }, select: { id: true, payload: true } });
        await client.qCAuditEvent.update({ where: { id: event.id }, data: { payload: withResult(event.payload, answer) } });
    };
    /**
     * An older Hold of 9 with one baris cacat without a photo, and its audit event, as that version stored them
     * (`incoming-decision-posting.shared.ts` → INCOMING_DECIDED). `sender` is the scope and the identity of the actor that sends it.
     */
    const seedOlderHold = async (lotId: string, slug: string, older: DecideIncomingInput, sender: Awaited<ReturnType<typeof senderOf>>) => {
        const hold = await seedHold(lotId, 9);
        await prisma.qCDecisionDefect.create({ data: { decision_id: hold.id, position: 1, source: "SAMPLE", defect_qty: 9, reason: "Kemasan rusak" } });
        const stored = await prisma.qCDecision.findUniqueOrThrow({ where: { id: hold.id }, select: { incoming_id: true, held_qty: true, ba_number: true } });
        await prisma.qCAuditEvent.create({
            data: {
                slug: `qae-${crypto.randomUUID()}`, event_type: "INCOMING_DECIDED", incoming_id: stored.incoming_id, lot_id: lotId,
                source_type: "QC_DECISION", source_id: hold.id, ...sender, idempotency_key: older.idempotency_key,
                request_hash: await requestHashOf(slug, older),
                payload: { result: "HOLD", good_qty: "0.00", reject_qty: "0.00", held_qty: stored.held_qty!.toFixed(2), ba_number: stored.ba_number, defect_qty: "9.00" },
            },
        });
    };
    /** The scope and the identity of the actor of a saved request: production takes all three from the same actor. */
    const senderOf = (key: string) => prisma.qCAuditEvent.findFirstOrThrow({
        where: { idempotency_key: key }, select: { idempotency_scope: true, actor_id: true, actor_email: true },
    });
    /** The photo names of each line of the decision of one lot in an answer. */
    const answerPhotos = (incoming: Awaited<ReturnType<typeof firstAnswerOf>>, lotSlug: string) =>
        incoming.items!.flatMap((item) => item.lots).find((lot) => lot.slug === lotSlug)!.decisions.at(-1)!.defects
            .map((defect) => defect.photos.map((photo) => photo.original_name));
    /** The photo names of each line of a request. */
    const requestPhotos = (request: DecideIncomingInput) =>
        (request.decision_items[0]!.defects ?? []).map((defect) => defect.photos.map((photo) => request.photos![("file_position" in photo ? photo.file_position : 0) - 1]!.name));
    /** 5 lines of one unit with 6 photos, two in the last line. The saved request has the same lines with one photo each. */
    const sixPhotos = (): DefectItem[] => [...[1, 2, 3, 4].map((line) => defectItem(1, `Cacat ${line}`, [line])), defectItem(1, "Cacat 5", [5, 6])];
    const photoCount = async (lotId: string) => (await decisionsOf(lotId)).flatMap((decision) => decision.defects.flatMap((defect) => defect.photos)).length;

    test("AC65, AB23: a Hold with a line without a photo is refused at that line; nothing is saved, no BA number, the new photo is deleted", async () => {
        const seeded = await seedSampledLot(observer);
        const before = await decisionStateOf(seeded);

        const call = decide(seeded, await requestOf(seeded, { result: "HOLD", defects: [defectItem(5, "Tutup bocor"), bare(4)] }));

        await refusedAt(call, "QC_HOLD_PHOTO_REQUIRED", ["decision_items", 0, "defects", 1, "photos"]);
        expect(await decisionStateOf(seeded)).toEqual(before);
        expect(await prisma.qCDecision.count({ where: { lot_id: seeded.lot_ids[0]!, ba_number: { not: null } } })).toBe(0);
        expect(deletedKeys()).toEqual(storedKeys());
    });

    test.each(["RECHECK", "RELEASED"] as const)("AC66: %s with Total Reject 5 in two lines without photos is saved", async (result) => {
        const seeded = await seedSampledLot(observer);

        await decide(seeded, await requestOf(seeded, { result, defects: [bare(3, "Tutup bocor"), bare(2)], ...(result === "RECHECK" && { deviation_reason: "Sampel salah ambil" }) }));

        expect((await decisionsOf(seeded.lot_ids[0]!)).map((decision) => [decision.result, decision.defects.map((defect) => defect.photos.length)])).toEqual([[result, [0, 0]]]);
    });

    test("AC67: a corrected Hold is saved again with only an earlier photo of the lot", async () => {
        const seeded = await seedSampledLot(observer);
        await decide(seeded, await requestOf(seeded, { result: "HOLD", defects: [defectItem(9, "Tutup bocor")] }));
        const [first] = await decisionsOf(seeded.lot_ids[0]!);
        await correctDecisionOf(seeded, first!.slug);

        await decide(seeded, await requestOf(seeded, { result: "HOLD", defects: [{ defect_qty: 9, reason: "Tutup bocor", photos: [{ photo_slug: first!.defects[0]!.photos[0]!.slug }] }] }));

        const second = (await decisionsOf(seeded.lot_ids[0]!))[1]!;
        expect(second.result).toBe("HOLD");
        expect(second.defects[0]!.photos.map((photo) => photo.file_key)).toEqual([first!.defects[0]!.photos[0]!.file_key]);
    });

    test("AC71, AC72: 6 new photos over several lines, or 6 lines with one photo each, are refused with QC_DEFECT_PHOTO_LIMIT; 5 are saved", async () => {
        const seeded = await seedSampledLot(observer);
        const before = await decisionStateOf(seeded);
        const split: DefectItem[] = [defectItem(3, "Tutup bocor", [1, 2, 3]), defectItem(3, "Penyok", [4, 5, 6])];

        await refusedAt(decide(seeded, await requestOf(seeded, { defects: split })), "QC_DEFECT_PHOTO_LIMIT", ["decision_items", 0, "defects"]);
        await refusedAt(decide(seeded, await requestOf(seeded, { result: "HOLD", defects: lines(6) })), "QC_DEFECT_PHOTO_LIMIT", ["decision_items", 0, "defects"]);

        expect(await decisionStateOf(seeded)).toEqual(before);
        // special-test N4, AB5: a request above the limit stores no file.
        expect(storedKeys()).toEqual([]);
        await decide(seeded, await requestOf(seeded, { defects: lines(5) }));
        expect(await photoCount(seeded.lot_ids[0]!)).toBe(5);
    });

    test("AC71: 6 in one line that skip the parse are still refused by the cap of the service", async () => {
        const seeded = await seedSampledLot(observer);

        const call = decide(seeded, await requestOf(seeded, { defects: [defectItem(6, "Tutup bocor", [1, 2, 3, 4, 5, 6])] }));

        // The route refuses this payload in the parse (the route test below); the service checks the cap again.
        await expect(call).rejects.toMatchObject({ statusCode: 422, code: "QC_DEFECT_PHOTO_LIMIT" });
    });

    test("AC71: 6 earlier photos, and a mix of earlier and new photos, are refused with QC_DEFECT_PHOTO_LIMIT", async () => {
        const seeded = await seedSampledLot(observer);
        await decide(seeded, await requestOf(seeded, { defects: lines(5) }));
        const [first] = await decisionsOf(seeded.lot_ids[0]!);
        // A sixth photo of a decision saved before BR53 (up to 30 photos).
        const extra = first!.defects[0]!.photos[0]!;
        await prisma.qCDecisionDefectPhoto.create({
            data: { ...extra, id: undefined, slug: `qdp-${crypto.randomUUID()}`, position: 2, defect_id: first!.defects[0]!.id, created_at: undefined },
        });
        const earlier = (await decisionsOf(seeded.lot_ids[0]!))[0]!.defects.flatMap((defect) => defect.photos.map((photo) => ({ photo_slug: photo.slug })));
        expect(earlier).toHaveLength(6);
        await correctDecisionOf(seeded, first!.slug);
        const withEarlier = (photos: DefectItem["photos"][], extra: DefectItem[] = []): Entry => ({
            defects: [...photos.map((group, index) => ({ defect_qty: 1, reason: `Lama ${index + 1}`, photos: group })), ...extra],
        });

        await refusedAt(decide(seeded, await requestOf(seeded, withEarlier([earlier.slice(0, 3), earlier.slice(3)]))), "QC_DEFECT_PHOTO_LIMIT", ["decision_items", 0, "defects"]);
        await refusedAt(decide(seeded, await requestOf(seeded, withEarlier([earlier.slice(0, 3)], [defectItem(1, "Baru", [1, 2, 3])]))), "QC_DEFECT_PHOTO_LIMIT", ["decision_items", 0, "defects"]);

        expect(await decisionsOf(seeded.lot_ids[0]!)).toHaveLength(1);
    });

    test("AB26: a resend of an older saved Hold without a photo, and of an older check with 6 photos, replays its own first answer", async () => {
        const seeded = await seedSampledLot(observer, { lots: 2 });
        const saved = await requestOf(seeded, { defects: lines(5) }, 1);
        await decide(seeded, saved);
        const check = await requestOf(seeded, { defects: sixPhotos() }, 1);
        await addOlderPhoto(seeded.lot_ids[1]!, check.photos![5]!);
        await moveEvent(prisma, saved.idempotency_key, seeded.slug, check);
        const checkAnswer = await firstAnswerOf(seeded.slug);
        await storeAnswer(prisma, check.idempotency_key, checkAnswer);
        const hold = await requestOf(seeded, { result: "HOLD", defects: [bare(9, "Kemasan rusak")] });
        await seedOlderHold(seeded.lot_ids[0]!, seeded.slug, hold, await senderOf(check.idempotency_key));
        const holdAnswer = await firstAnswerOf(seeded.slug);
        await storeAnswer(prisma, hold.idempotency_key, holdAnswer);
        expect(holdAnswer).not.toEqual(checkAnswer);
        put.mockClear();

        const resent = [await decide(seeded, hold), await decide(seeded, check)];

        expect(resent).toEqual([{ incoming: holdAnswer, replayed: true }, { incoming: checkAnswer, replayed: true }]);
        expect(answerPhotos(resent[0]!.incoming, seeded.lot_slugs[0]!)).toEqual([[]]);
        expect(answerPhotos(resent[1]!.incoming, seeded.lot_slugs[1]!)).toEqual(requestPhotos(check));
        for (const id of seeded.lot_ids) expect(await decisionsOf(id)).toHaveLength(1);
        expect([await photoCount(seeded.lot_ids[0]!), await photoCount(seeded.lot_ids[1]!)]).toEqual([0, 6]);
        expect(storedKeys()).toEqual([]);
    });

    test("AB26: a resend that waits on the Incoming lock of the running older request replays its first answer", async () => {
        const seeded = await seedSampledLot(observer);
        const saved = await requestOf(seeded, { defects: lines(5) });
        await decide(seeded, saved);
        const older = await requestOf(seeded, { defects: sixPhotos() });
        await addOlderPhoto(seeded.lot_ids[0]!, older.photos![5]!);
        const answer = await firstAnswerOf(seeded.slug);
        put.mockClear();
        del.mockClear();
        // The older request holds the Incoming lock and commits its audit event only after the resend waits on that lock.
        const lock = await holdLock(async (tx) => {
            await tx.$queryRaw`SELECT id FROM qc_incomings WHERE slug = ${seeded.slug} FOR UPDATE`;
            await moveEvent(tx, saved.idempotency_key, seeded.slug, older);
            await storeAnswer(tx, older.idempotency_key, answer);
        });

        const resend = decide(seeded, older);
        await waitForLockWaiters(1);
        await lock.release();

        expect(await resend).toEqual({ incoming: answer, replayed: true });
        expect(answerPhotos(answer, seeded.lot_slugs[0]!)).toEqual(requestPhotos(older));
        expect(await decisionsOf(seeded.lot_ids[0]!)).toHaveLength(1);
        // The replay adds no photo row to the stored decision.
        expect(await photoCount(seeded.lot_ids[0]!)).toBe(6);
        // special-test N4: 6 photos are above the limit, so the resend stores no file before the lock, and has none to delete.
        expect(storedKeys()).toEqual([]);
        expect(deletedKeys()).toEqual([]);
    });

    test("AC65, AC71, AB26 through the route: the new codes at their paths, a parse error for 6 in one line, and the replay of an older request", async () => {
        const { local } = await routeTokens();
        const seeded = await seedSampledLot(observer, { lots: 2 });
        const path = `${BASE}/${seeded.slug}/decisions`;
        const errorOf = async (request: Awaited<ReturnType<typeof requestOf>>) => {
            const res = await sendDecision(local, path, request);
            expect(res.status).toBe(422);
            const body = (await res.json()) as { code: string; details: Array<{ path: unknown }> };
            return [body.code, body.details.map((issue) => issue.path)];
        };

        expect(await errorOf(await requestOf(seeded, { result: "HOLD", defects: [defectItem(5), bare(4)] })))
            .toEqual(["QC_HOLD_PHOTO_REQUIRED", [["decision_items", 0, "defects", 1, "photos"]]]);
        expect(await errorOf(await requestOf(seeded, { defects: [defectItem(3, "Tutup bocor", [1, 2, 3]), defectItem(3, "Penyok", [4, 5, 6])] })))
            .toEqual(["QC_DEFECT_PHOTO_LIMIT", [["decision_items", 0, "defects"]]]);
        expect(await errorOf(await requestOf(seeded, { defects: [defectItem(6, "Tutup bocor", [1, 2, 3, 4, 5, 6])] })))
            .toEqual(["VALIDATION_ERROR", [["decision_items", 0, "defects", 0, "photos"]]]);
        // A NUL in an earlier photo slug is refused by the parse, not by the database.
        expect(await errorOf(await requestOf(seeded, { defects: [{ defect_qty: 1, reason: "Lama", photos: [{ photo_slug: "qdp-a\u0000" }] }] })))
            .toEqual(["VALIDATION_ERROR", [["decision_items", 0, "defects", 0, "photos", 0, "photo_slug"]]]);
        expect(await decisionsOf(seeded.lot_ids[0]!)).toEqual([]);

        // AB26 through the route: an older check with 6 photos (lot 1) and an older Hold without a photo (lot 2).
        const saved = await requestOf(seeded, { defects: lines(5) });
        expect((await sendDecision(local, path, saved)).status).toBe(201);
        // The route hashes the parsed item.
        const parsed = (request: DecideIncomingInput): DecideIncomingInput => {
            const { photos: _files, ...payload } = request;
            return { ...request, decision_items: RequestQCIncomingDecisionSchema.parse(payload).decision_items };
        };
        const check = await requestOf(seeded, { defects: sixPhotos() });
        await addOlderPhoto(seeded.lot_ids[0]!, check.photos![5]!);
        await moveEvent(prisma, saved.idempotency_key, seeded.slug, parsed(check));
        const checkAnswer = await firstAnswerOf(seeded.slug);
        await storeAnswer(prisma, check.idempotency_key, checkAnswer);
        const hold = await requestOf(seeded, { result: "HOLD", defects: [bare(9, "Kemasan rusak")] }, 1);
        await seedOlderHold(seeded.lot_ids[1]!, seeded.slug, parsed(hold), await senderOf(check.idempotency_key));
        const holdAnswer = await firstAnswerOf(seeded.slug);
        await storeAnswer(prisma, hold.idempotency_key, holdAnswer);
        // The Hold event carries the route actor, as the event of its sibling request.
        expect(await senderOf(hold.idempotency_key)).toEqual(await senderOf(check.idempotency_key));
        for (const [request, answer] of [[check, checkAnswer], [hold, holdAnswer]] as const) {
            const resend = await sendDecision(local, path, request);
            expect(resend.status).toBe(200);
            expect(((await resend.json()) as { data: unknown }).data).toEqual({ ...toQcResultJson(answer), replayed: true });
        }
        expect(answerPhotos(checkAnswer, seeded.lot_slugs[0]!)).toEqual(requestPhotos(check));
        expect(answerPhotos(holdAnswer, seeded.lot_slugs[1]!)).toEqual([[]]);
        for (const id of seeded.lot_ids) expect(await decisionsOf(id)).toHaveLength(1);
    });
});
