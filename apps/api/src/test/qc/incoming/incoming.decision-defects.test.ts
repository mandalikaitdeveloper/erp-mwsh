import { afterAll, afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as s3Lib from "../../../lib/s3.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import type { DecideIncomingInput } from "../../../modules/application/qc/incoming/incoming.service.js";
import { seedCountedLot } from "../qc-flow.fixture.js";
import { connectTestClient } from "../sampling-standard/sampling-standard.fixture.js";
import { decisionBody, defectItem, photoFile, sendDecision, type DecisionItem, type DefectItem } from "./incoming.decision-body.fixture.js";
import { balanceOf, jakartaPeriod, SYSTEM_ACTOR } from "./incoming.fixture.js";
import { BASE, routeTokens } from "./incoming.routes.fixture.js";
import { cleanupPlanIncoming, countedLot, decisionStateOf, pcsItem, planKeysOf, publishNamedVersion, seedPlanIncoming, type SeededPlanIncoming } from "./incoming.sampling-plan.fixture.js";

// The baris cacat of a decision with their photos (lot-inspection BR36-BR38, BR40, BR41, BR44, BR45; plan T12). The lot of S2
// AC42 has 1.000 pcs under "Umum AQL 4,0": 80 unit, Ac 7 / Re 8.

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

/** The lot of AC42. `place` QC_WAREHOUSE makes it a lot of the new flow; no writer makes one before plan T22. */
const seedLot = async (input: { place?: "QC_WAREHOUSE"; lots?: number } = {}): Promise<SeededPlanIncoming> => {
    await publishNamedVersion(observer, 1, { name: "Umum AQL 4,0", aql: 4 });
    const seeded = await seedPlanIncoming([pcsItem(...Array.from({ length: input.lots ?? 1 }, () => countedLot("1000")))], { coverage_rule: "COUNT", hold_balance: true });
    if (input.place) {
        await prisma.qCIncoming.update({ where: { id: seeded.id }, data: { coverage_rule: "DIRECT" } });
        await prisma.qCLot.updateMany({ where: { incoming_id: seeded.id }, data: { stock_place: input.place } });
    }
    return seeded;
};

type Entry = Omit<Partial<DecisionItem>, "lot_slug" | "expected_lot_version">;
/** The request of one lot on a fresh detail read. The photos are one per position that the baris cacat name. */
const requestOf = async (seeded: { slug: string; lot_slugs: string[] }, entry: Entry, lot = 0): Promise<DecideIncomingInput> => {
    const view = await incomingService.detail(seeded.slug, SYSTEM_ACTOR);
    const row = view.items!.flatMap((item) => item.lots).find((candidate) => candidate.slug === seeded.lot_slugs[lot])!;
    return decisionBody(view, [{ lot_slug: row.slug, expected_lot_version: row.version, result: "DECIDED", ...entry }]);
};
const decide = (seeded: { slug: string }, request: DecideIncomingInput) => incomingService.recordDecisions(seeded.slug, request, SYSTEM_ACTOR);

const THREE: DefectItem[] = [defectItem(2, "Tutup bocor", [1]), defectItem(1, "Cetakan miring", [2])];
const decisionsOf = (lotId: string) => prisma.qCDecision.findMany({
    where: { lot_id: lotId },
    orderBy: { created_at: "asc" },
    include: { sampling_plan: true, defects: { orderBy: { position: "asc" }, include: { photos: { orderBy: { position: "asc" } } } } },
});
const correct = async (seeded: SeededPlanIncoming, decisionSlug: string) => {
    const view = await incomingService.detail(seeded.slug, SYSTEM_ACTOR);
    await incomingService.correct(seeded.slug, {
        expected_version: view.version, idempotency_key: crypto.randomUUID(), correction_kind: "DECISION", source_event_slug: decisionSlug, reason: "Salah input",
    }, SYSTEM_ACTOR);
};
const issuePaths = async (call: Promise<unknown>): Promise<unknown> => {
    const error = await call.then(() => null, (reason: unknown) => reason);
    expect(error).toMatchObject({ statusCode: 422, code: "VALIDATION_ERROR" });
    return (error as { details: Array<{ path: unknown }> }).details.map((issue) => issue.path);
};

describe("the first decision", () => {
    test.each([["a lot in Gudang QC (S3 AC3)", "QC_WAREHOUSE"], ["an older lot", undefined]] as const)(
        "S2 AC44 %s: 2 'Tutup bocor' and 1 'Cetakan miring' save GOOD 997 and REJECT 3 without another reason", async (_label, place) => {
            const seeded = await seedLot(place ? { place } : {});
            const [key] = await planKeysOf(seeded);

            await decide(seeded, await requestOf(seeded, { good_qty: 997, reject_qty: 3, defects: THREE, sampling_plan_key: key }));

            const [decision] = await decisionsOf(seeded.lot_ids[0]!);
            expect(decision).toMatchObject({ result: "DECIDED", recommendation: "ACCEPT", deviation_reason: null, reason: null, sample_decision_id: null });
            expect([decision!.good_qty, decision!.reject_qty, decision!.defect_qty].map(Number)).toEqual([997, 3, 3]);
            expect(decision!.sampling_plan).toMatchObject({ sample_size: 80, ac: 7 });
            expect(decision!.defects.map((defect) => [defect.source, Number(defect.defect_qty), defect.reason, defect.photos.map((photo) => photo.original_name)]))
                .toEqual([["SAMPLE", 2, "Tutup bocor", ["foto-1.jpg"]], ["SAMPLE", 1, "Cetakan miring", ["foto-2.jpg"]]]);
            expect(decision!.defects.flatMap((defect) => defect.photos.map((photo) => photo.file_key)).sort()).toEqual(storedKeys());
            const stock = (condition: "GOOD" | "HOLD" | "REJECT") => balanceOf(seeded.rm_ids[0]!, seeded.qc_warehouse_id, condition, jakartaPeriod());
            expect([await stock("GOOD"), await stock("REJECT"), await stock("HOLD")]).toEqual([997, 3, 0]);
            expect(await prisma.purchaseRejectFollowup.count({ where: { qc_lot_id: seeded.lot_ids[0]! } })).toBe(1);
            expect(deletedKeys()).toEqual([]);
        },
    );

    test("S2 AC50: the tick 'Tidak ada cacat' stores 0 and the recommendation Terima", async () => {
        const seeded = await seedLot();
        await decide(seeded, await requestOf(seeded, { good_qty: 1000, reject_qty: 0, no_defects: true }));
        const [decision] = await decisionsOf(seeded.lot_ids[0]!);
        expect(decision).toMatchObject({ recommendation: "ACCEPT", defects: [] });
        expect(Number(decision!.defect_qty)).toBe(0);
    });

    test("S2 AC42: no baris cacat and no tick is refused on the field defects; nothing is stored", async () => {
        const seeded = await seedLot();
        const before = await decisionStateOf(seeded);
        expect(await issuePaths(decide(seeded, await requestOf(seeded, { good_qty: 1000, reject_qty: 0 })))).toEqual([["decision_items", 0, "defects"]]);
        expect(await decisionStateOf(seeded)).toEqual(before);
    });

    test.each([8, 81])("%d cacat sampel with a decided result answers 422 QC_HOLD_REQUIRED and deletes the new photo", async (defects) => {
        const seeded = await seedLot();
        const before = await decisionStateOf(seeded);
        await expect(decide(seeded, await requestOf(seeded, { good_qty: 1000 - defects, reject_qty: defects, defects: [defectItem(defects)] })))
            .rejects.toMatchObject({ statusCode: 422, code: "QC_HOLD_REQUIRED" });
        expect(await decisionStateOf(seeded)).toEqual(before);
        expect(storedKeys()).toHaveLength(1);
        expect(deletedKeys()).toEqual(storedKeys());
    });

    test("S2 AC46: 3 cacat sampel with GOOD 1.000 needs a typed reason, and the decision stores it", async () => {
        const seeded = await seedLot();
        const entry: Entry = { good_qty: 1000, reject_qty: 0, defects: THREE };
        expect(await issuePaths(decide(seeded, await requestOf(seeded, entry)))).toEqual([["decision_items", 0, "deviation_reason"]]);
        await decide(seeded, await requestOf(seeded, { ...entry, deviation_reason: "Cacat ringan, disetujui" }));
        expect((await decisionsOf(seeded.lot_ids[0]!))[0]).toMatchObject({ recommendation: "ACCEPT", deviation_reason: "Cacat ringan, disetujui" });
    });

    test("REJECT above the baris cacat is refused; a fraction is refused for a lot with a plan", async () => {
        const seeded = await seedLot();
        expect(await issuePaths(decide(seeded, await requestOf(seeded, { good_qty: 996, reject_qty: 4, defects: THREE })))).toEqual([["decision_items", 0, "reject_qty"]]);
        expect(await issuePaths(decide(seeded, await requestOf(seeded, { good_qty: 998.5, reject_qty: 1.5, defects: [defectItem(1.5)] }))))
            .toEqual([["decision_items", 0, "defects", 0, "defect_qty"]]);
    });

    test("S2 AC48: a KG lot has no plan and no recommendation; 5 'Basah' saves GOOD 95 and REJECT 5", async () => {
        const lot = await seedCountedLot({ qty: 100 });
        await decide(lot.incoming, await requestOf({ slug: lot.incoming.slug, lot_slugs: [lot.lotSlug] }, { good_qty: 95, reject_qty: 5, defects: [defectItem(5, "Basah")] }));
        const [decision] = await decisionsOf(lot.lotId);
        expect(decision).toMatchObject({ recommendation: null, sampling_plan: null });
        expect([decision!.good_qty, decision!.reject_qty, decision!.defect_qty].map(Number)).toEqual([95, 5, 5]);
    });

    test("A15: after a decision from before the release, the plan covers the undecided quantity", async () => {
        const seeded = await seedLot();
        const lotId = seeded.lot_ids[0]!;
        await prisma.qCDecision.create({
            data: {
                slug: `qcd-${crypto.randomUUID()}`, incoming_id: seeded.id, lot_id: lotId, good_qty: 900, reject_qty: 0, posting_group_id: crypto.randomUUID(),
                occurred_on: new Date("2026-12-01"), created_at: new Date("2026-12-01"), created_by: "old@test.local", created_by_id: "old",
            },
        });
        await prisma.qCLot.update({ where: { id: lotId }, data: { good_qty: 900, hold_qty: 100 } });
        await decide(seeded, await requestOf(seeded, { good_qty: 100, reject_qty: 0, no_defects: true }));
        const decision = (await decisionsOf(lotId)).at(-1)!;
        expect(decision.sampling_plan).toMatchObject({ lot_min: 91, lot_max: 150, sample_size: 20 });
        expect(Number(decision.sampling_plan!.lot_qty)).toBe(100);
        expect(decision.sample_decision_id).toBeNull();
    });
});

describe("a later decision (S2 AC49, BR44)", () => {
    test("it asks for no cacat sampel and no reason, links the first decision, and stores a copy of its plan", async () => {
        const seeded = await seedLot();
        await decide(seeded, await requestOf(seeded, { good_qty: 597, reject_qty: 3, defects: THREE }));
        // A new default does not change the plan of the lot.
        const strict = await publishNamedVersion(observer, 2, { name: "Kritis AQL 1,0", aql: 1 });
        await prisma.$transaction([
            prisma.qCSamplingStandard.updateMany({ where: { is_default: true }, data: { is_default: false } }),
            prisma.qCSamplingStandard.update({ where: { id: strict.id }, data: { is_default: true } }),
        ]);

        await decide(seeded, await requestOf(seeded, { good_qty: 400, reject_qty: 0 }));

        const [first, later] = await decisionsOf(seeded.lot_ids[0]!);
        expect(later).toMatchObject({ sample_decision_id: first!.id, defect_qty: null, recommendation: null, deviation_reason: null, defects: [] });
        const { decision_id: _first, ...plan } = first!.sampling_plan!;
        expect(later!.sampling_plan).toEqual({ ...plan, decision_id: later!.id });
    });

    test("the tick, a cacat sampel, and a plan key are refused; a cacat sortir covers more REJECT", async () => {
        const seeded = await seedLot();
        await decide(seeded, await requestOf(seeded, { good_qty: 597, reject_qty: 3, defects: THREE }));
        expect(await issuePaths(decide(seeded, await requestOf(seeded, { good_qty: 400, reject_qty: 0, no_defects: true })))).toEqual([["decision_items", 0, "no_defects"]]);
        expect(await issuePaths(decide(seeded, await requestOf(seeded, { good_qty: 399, reject_qty: 1, defects: [defectItem(1)] }))))
            .toEqual([["decision_items", 0, "defects", 0, "source"]]);
        await expect(decide(seeded, await requestOf(seeded, { good_qty: 400, reject_qty: 0, sampling_plan_key: "ab".repeat(32) })))
            .rejects.toMatchObject({ statusCode: 409, code: "SAMPLING_PLAN_CHANGED" });

        await decide(seeded, await requestOf(seeded, { good_qty: 390, reject_qty: 10, defects: [defectItem(10, "Tutup bocor", [1], "SORTING")] }));
        expect((await decisionsOf(seeded.lot_ids[0]!))[1]!.defects.map((defect) => [defect.source, Number(defect.defect_qty)])).toEqual([["SORTING", 10]]);
    });
});

describe("the photos", () => {
    test("AB9: the storage fails for one photo: the other object is deleted, and nothing is stored", async () => {
        const seeded = await seedLot();
        const before = await decisionStateOf(seeded);
        put.mockImplementationOnce(async () => {}).mockImplementationOnce(() => Promise.reject(new Error("storage down")));
        await expect(decide(seeded, await requestOf(seeded, { good_qty: 997, reject_qty: 3, defects: THREE }))).rejects.toThrow("storage down");
        expect(await decisionStateOf(seeded)).toEqual(before);
        expect(deletedKeys()).toEqual([put.mock.calls[0]![0]]);
    });

    test.each([
        ["a PDF", new File(["%PDF-1.7 isi"], "cacat.pdf", { type: "application/pdf" })],
        ["a PDF with a photo name and type", new File(["%PDF-1.7 isi"], "cacat.jpg", { type: "image/jpeg" })],
    ])("AB10: %s is refused with 400 on its position, and nothing reaches the storage", async (_label, file) => {
        const seeded = await seedLot();
        const request = await requestOf(seeded, { good_qty: 997, reject_qty: 3, defects: THREE });
        await expect(decide(seeded, { ...request, photos: [photoFile(), file] }))
            .rejects.toMatchObject({ statusCode: 400, code: "DOCUMENT_FILE_INVALID", details: [{ path: ["photos", 1] }] });
        expect(storedKeys()).toEqual([]);
        expect(await decisionsOf(seeded.lot_ids[0]!)).toEqual([]);
    });

    test("a photo above 10 MiB answers 413 before it is read", async () => {
        const seeded = await seedLot();
        const request = await requestOf(seeded, { good_qty: 999, reject_qty: 1, defects: [defectItem(1)] });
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
        const seeded = await seedLot();
        const request = await requestOf(seeded, { good_qty: 1000 - defects.length, reject_qty: defects.length, defects });
        await expect(decide(seeded, { ...request, photos: Array.from({ length: files }, (_value, index) => photoFile(`f${index}`)) }))
            .rejects.toMatchObject({ statusCode: 422, code: "QC_DEFECT_PHOTO_INVALID" });
        expect(storedKeys()).toEqual([]);
    });

    test("AB11: only a photo of a corrected decision of the same lot can be used again", async () => {
        const seeded = await seedLot({ lots: 2 });
        await decide(seeded, await requestOf(seeded, { good_qty: 999, reject_qty: 1, defects: [defectItem(1)] }));
        const [first] = await decisionsOf(seeded.lot_ids[0]!);
        const photo = first!.defects[0]!.photos[0]!;
        const again: Entry = { good_qty: 998, reject_qty: 2, defects: [{ ...defectItem(1), photos: [{ photo_slug: photo.slug }] }, defectItem(1, "Penyok", [1])] };
        const refused = { statusCode: 422, code: "QC_DEFECT_PHOTO_INVALID" };

        // Of another lot, also after the correction of its decision.
        await correct(seeded, first!.slug);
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
        const seeded = await seedLot();
        await decide(seeded, await requestOf(seeded, { good_qty: 599, reject_qty: 1, defects: [defectItem(1)] }));
        const slug = (await decisionsOf(seeded.lot_ids[0]!))[0]!.defects[0]!.photos[0]!.slug;
        await expect(decide(seeded, await requestOf(seeded, { good_qty: 399, reject_qty: 1, defects: [{ source: "SORTING", defect_qty: 1, reason: "Bocor", photos: [{ photo_slug: slug }] }] })))
            .rejects.toMatchObject({ statusCode: 422, code: "QC_DEFECT_PHOTO_INVALID" });
    });
});

describe("replay (S11)", () => {
    test("a resend returns the first result and stores no photo; another photo with the same key is a conflict", async () => {
        const seeded = await seedLot();
        const request = await requestOf(seeded, { good_qty: 999, reject_qty: 1, defects: [defectItem(1)] });
        expect((await decide(seeded, request)).replayed).toBe(false);
        put.mockClear();
        expect((await decide(seeded, request)).replayed).toBe(true);
        await expect(decide(seeded, { ...request, photos: [photoFile("lain", "foto-1.jpg")] })).rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
        expect(storedKeys()).toEqual([]);
        expect(deletedKeys()).toEqual([]);
    });

    test("two equal sends at the same time: one decision, and the photos of the second send are deleted", async () => {
        const seeded = await seedLot();
        const request = await requestOf(seeded, { good_qty: 999, reject_qty: 1, defects: [defectItem(1)] });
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

test("S2 AC50, AC51: the route refuses the tick with a baris cacat, the number 0, an empty reason, and no photo; a stale version answers 409", async () => {
    const { local } = await routeTokens();
    const seeded = await seedLot();
    const path = `${BASE}/${seeded.slug}/decisions`;
    const request = await requestOf(seeded, { good_qty: 999, reject_qty: 1, defects: [defectItem(1)] });
    const [item] = request.decision_items;
    const [defect] = item!.defects!;
    const pathsOf = async (change: Record<string, unknown>, photos = request.photos): Promise<unknown> => {
        const res = await sendDecision(local, path, { ...request, photos, decision_items: [{ ...item, ...change }] });
        expect(res.status).toBe(422);
        return ((await res.json()) as { details: Array<{ path: unknown }> }).details.map((issue) => issue.path);
    };
    const at = (...rest: Array<string | number>) => [["decision_items", 0, ...rest]];
    expect(await pathsOf({ no_defects: true })).toEqual(at("no_defects"));
    expect(await pathsOf({ defects: [{ ...defect, defect_qty: 0 }] })).toEqual(at("defects", 0, "defect_qty"));
    expect(await pathsOf({ defects: [{ ...defect, reason: " " }] })).toEqual(at("defects", 0, "reason"));
    expect(await pathsOf({ defects: [{ ...defect, photos: [] }] }, [])).toEqual(at("defects", 0, "photos"));
    const stale = await sendDecision(local, path, { ...request, expected_version: request.expected_version + 1 });
    expect(stale.status).toBe(409);
    expect(((await stale.json()) as { code: string }).code).toBe("STALE_VERSION");
    expect(await decisionsOf(seeded.lot_ids[0]!)).toEqual([]);
});
