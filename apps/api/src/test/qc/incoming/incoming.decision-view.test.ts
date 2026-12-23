import { afterAll, afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { ResponseQCDefectPhotoLinkSchema } from "@erp/shared/qc/incoming/incoming-decision.schema";
import { ResponseQCIncomingSchema, type QCSamplingPlanStoredDTO } from "@erp/shared/qc/incoming/incoming.schema";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import * as s3Lib from "../../../lib/s3.js";
import * as incomingDecisionService from "../../../modules/application/qc/incoming/incoming.decision.service.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import { parseStoredIncoming } from "../../../modules/application/qc/incoming/internal/incoming-stored-result.shared.js";
import { seedCountBoxes } from "../qc.fixture.js";
import { connectTestClient } from "../sampling-standard/sampling-standard.fixture.js";
import { defectItem } from "./incoming.decision-body.fixture.js";
import { correctDecisionOf, decide, decisionsOf, finalRequestOf, finish, requestOf, seedSampledLot, THREE, type Entry } from "./incoming.decision-lot.fixture.js";
import { seedBaFiles } from "./incoming.decision-place.fixture.js";
import { LOCAL_PURCHASE_KEYS, SYSTEM_ACTOR } from "./incoming.fixture.js";
import { auth, BASE, token } from "./incoming.routes.fixture.js";
import { cleanupPlanIncoming, countedLot, pcsItem, planKeysOf, publishNamedVersion, seedPlanIncoming, wireOf } from "./incoming.sampling-plan.fixture.js";

// The quality decision in the Incoming detail, and the link of one photo (lot-inspection api.md → Response changes; AC47, AC49,
// AC61, AB12; lot-release BR5, BR11, BR12; plan T15).

const observer = await connectTestClient();
const put = spyOn(s3Lib, "putObject").mockImplementation(async () => {});
const presign = spyOn(s3Lib, "presignUrl").mockImplementation((key: string) => `https://s3.test/${key}`);
afterAll(async () => {
    put.mockRestore();
    presign.mockRestore();
    await observer.end();
});
beforeEach(cleanupPlanIncoming);
afterEach(cleanupPlanIncoming);

type Lot = { slug: string; lot_slugs: string[]; lot_ids: string[] };
const save = async (lot: Lot, entry: Entry) => decide(lot, await requestOf(lot, entry));
const detailOf = async (lot: Lot) => {
    const view = await incomingService.detail(lot.slug, SYSTEM_ACTOR);
    // The answer follows the shared contract: an unknown enum value or a wrong type fails here.
    expect(ResponseQCIncomingSchema.safeParse(JSON.parse(JSON.stringify(view))).error).toBeUndefined();
    return view.items![0]!.lots[0]!;
};

describe("the decisions of the detail", () => {
    test("AC47, AC61: a HOLD, its Release, and the final decision show the BA, 9 of 80, each baris cacat with its photo, the reason, and the samples", async () => {
        const lot = await seedSampledLot(observer, { place: "QC_WAREHOUSE" });
        await save(lot, { result: "HOLD", defects: [defectItem(9, "Tutup bocor")] });
        const [hold] = await decisionsOf(lot.lot_ids[0]!);
        await seedBaFiles(hold!, 2);
        const [removed] = await prisma.qCAttachment.findMany({ where: { decision_id: hold!.id } });
        await prisma.qCAttachment.update({ where: { id: removed!.id }, data: { deleted_at: new Date(), deleted_by: "x", delete_reason: "Salah file" } });

        expect(await detailOf(lot)).toMatchObject({ quality_status: "HOLD", stock_place: "QC_WAREHOUSE", available_qty: 0, hold_qty: 1000 });
        await save(lot, {
            deviation_reason: "Sudah disortir",
        });
        expect(await detailOf(lot)).toMatchObject({ quality_status: null, available_qty: 0, hold_qty: 1000 });
        await finish(lot, await finalRequestOf(lot, { samples: [{ purpose: "PRODEV", recipient_name: "Tim Prodev", qty: 10, purpose_detail: "Uji formula" }] }));

        const view = await detailOf(lot);
        expect(view).toMatchObject({ quality_status: "RELEASE", available_qty: 981, handed_over_qty: 0 });
        const [first, release, later] = view.decisions;
        expect(release).toMatchObject({ result: "RELEASED", sample_decision_slug: hold!.slug, deviation_reason: "Sudah disortir", good_qty: 0, reject_qty: 0, samples: [], ba_files: [] });
        expect(first).toMatchObject({
            result: "HOLD", recommendation: "HOLD", sample_defect_qty: 9, held_qty: 1000, ba_number: hold!.ba_number, deviation_reason: null, sample_decision_slug: null,
            sampling_plan: { sample_size: 80, ac: 7 }, samples: [],
            defects: [{ position: 1, source: "SAMPLE", defect_qty: 9, reason: "Tutup bocor", photos: [{ slug: hold!.defects[0]!.photos[0]!.slug, position: 1, original_name: "foto-1.jpg" }] }],
        });
        expect(first!.ba_files).toHaveLength(1);
        expect(later).toMatchObject({
            result: "DECIDED", recommendation: null, sample_defect_qty: null, sample_decision_slug: hold!.slug, deviation_reason: null, good_qty: 991, reject_qty: 9,
            ba_number: null, held_qty: null, ba_files: [], defects: [], sampling_plan: { sample_size: 80, ac: 7 },
            samples: [{ purpose: "PRODEV", recipient_name: "Tim Prodev", purpose_detail: "Uji formula", qty: 10, reversed: false }],
        });
    });

    test("AC47: a new default standard and a decision correction do not change the stored decision", async () => {
        const lot = await seedSampledLot(observer);
        await save(lot, { defects: THREE });
        const { reversed: _active, ...before } = (await detailOf(lot)).decisions[0]!;
        const strict = await publishNamedVersion(observer, 2, { name: "Kritis AQL 1,0", aql: 1 });
        await prisma.$transaction([
            prisma.qCSamplingStandard.updateMany({ where: { is_default: true }, data: { is_default: false } }),
            prisma.qCSamplingStandard.update({ where: { id: strict.id }, data: { is_default: true } }),
        ]);
        await correctDecisionOf(lot, before.slug);

        const view = await detailOf(lot);
        const { reversed, ...after } = view.decisions[0]!;
        expect(reversed).toBe(true);
        expect(after).toEqual(before);
        expect(view.quality_status).toBeNull();
    });

    test("AC49: an undecided rest shows the stored plan without a key; after the correction the live plan has a key again", async () => {
        const lot = await seedSampledLot(observer);
        await save(lot, { defects: THREE });
        const { version_number } = await prisma.qCSamplingStandard.findFirstOrThrow({ where: { is_default: true } });
        expect(version_number).toBe(1);

        const rest = await detailOf(lot);
        expect(rest.sampling_plan).toMatchObject({ lot_qty: 1000, sample_size: 80, ac: 7 });
        expect(rest.sampling_plan).not.toHaveProperty("plan_key");
        // BR44: a later decision has no version choice, so the dialog gets no plan of another version for this lot.
        const { slug } = await prisma.qCSamplingStandard.findFirstOrThrow({ where: { is_default: true } });
        expect((await incomingDecisionService.samplingPlans(lot.slug, { standard: slug }, SYSTEM_ACTOR)).lots).toEqual([]);

        await correctDecisionOf(lot, rest.decisions[0]!.slug);
        expect((await detailOf(lot)).sampling_plan).toHaveProperty("plan_key");
        expect((await incomingDecisionService.samplingPlans(lot.slug, { standard: slug }, SYSTEM_ACTOR)).lots.map((row) => row.lot_slug)).toEqual([lot.lot_slugs[0]!]);
    });

    test("A15: after a decision from before the release, the key of the detail is the key that the save accepts", async () => {
        const lot = await seedSampledLot(observer);
        await prisma.qCDecision.create({
            data: {
                slug: `qcd-${crypto.randomUUID()}`, incoming_id: lot.id, lot_id: lot.lot_ids[0]!, good_qty: 900, reject_qty: 0, posting_group_id: crypto.randomUUID(),
                occurred_on: new Date("2026-12-01"), created_at: new Date("2026-12-01"), created_by: "old@test.local", created_by_id: "old",
            },
        });
        await prisma.qCLot.update({ where: { id: lot.lot_ids[0]! }, data: { good_qty: 900, hold_qty: 100, quality_status: "RELEASE" } });

        const view = await detailOf(lot);
        expect(view.sampling_plan).toMatchObject({ lot_qty: 100, sample_size: 20 });
        expect(view.decisions[0]).toMatchObject({ result: "DECIDED", defects: [], sample_defect_qty: null, sample_decision_slug: null, recommendation: null, samples: [], ba_files: [] });
        const [key] = await planKeysOf(lot);
        await save(lot, { sampling_plan_key: key });
        expect((await detailOf(lot)).decisions.map((decision) => decision.result)).toEqual(["DECIDED", "RELEASED"]);
    });

    test("lot-release BR1, BR11: an old direct lot has its place and nothing to hand over; the boxes come from the last active count", async () => {
        const lot = await seedSampledLot(observer);
        expect(await detailOf(lot)).toMatchObject({ stock_place: "QC_WAREHOUSE", total_box_count: null, quality_status: null });
        const count = await prisma.qCCount.findFirstOrThrow({ where: { lot_id: lot.lot_ids[0]! } });
        await seedCountBoxes(count.id);
        const { _sum } = await prisma.qCCountBoxLine.aggregate({ where: { count_id: count.id }, _sum: { box_count: true } });
        expect(_sum.box_count).toBeGreaterThan(0);
        expect((await detailOf(lot)).total_box_count).toBe(_sum.box_count);
        await prisma.qCLot.update({ where: { id: lot.lot_ids[0]! }, data: { stock_place: "DESTINATION" } });
        expect(await detailOf(lot)).toMatchObject({ stock_place: "DESTINATION", available_qty: 0 });
    });
});

test("a Cek ulang keeps the live plan with its key, so the next check is a first one", async () => {
    const lot = await seedSampledLot(observer);
    await save(lot, { result: "RECHECK", defects: THREE, deviation_reason: "Sampel salah ambil" });
    const view = await detailOf(lot);
    expect(view.decisions).toMatchObject([{ result: "RECHECK", sample_defect_qty: 3, recommendation: "ACCEPT" }]);
    expect(view.sampling_plan).toHaveProperty("plan_key");
    const { slug } = await prisma.qCSamplingStandard.findFirstOrThrow({ where: { is_default: true } });
    expect((await incomingDecisionService.samplingPlans(lot.slug, { standard: slug }, SYSTEM_ACTOR)).lots.map((row) => row.lot_slug)).toEqual([lot.lot_slugs[0]!]);
});

describe("GET /qc/incoming/:slug/defect-photos/:photoSlug", () => {
    const read = (accessToken: string, path: string) => app.request(`${BASE}/${path}`, { headers: auth(accessToken) });
    const READ = [PERMISSIONS.qc.incomingRead, ...LOCAL_PURCHASE_KEYS];

    test("a reader gets a short-lived link, also for the photo of a corrected decision", async () => {
        const lot = await seedSampledLot(observer);
        await save(lot, { defects: [defectItem(1)] });
        const [decision] = await decisionsOf(lot.lot_ids[0]!);
        const photo = decision!.defects[0]!.photos[0]!;
        await correctDecisionOf(lot, decision!.slug);

        const res = await read(await token(READ), `${lot.slug}/defect-photos/${photo.slug}`);

        expect(res.status).toBe(200);
        const link = ResponseQCDefectPhotoLinkSchema.parse(((await res.json()) as { data: unknown }).data);
        expect(link.url).toBe(`https://s3.test/${photo.file_key}`);
        expect(new Date(link.expires_at).getTime()).toBeGreaterThan(Date.now());
        expect(presign).toHaveBeenLastCalledWith(photo.file_key, expect.any(Number), { contentDisposition: "inline; filename*=UTF-8''foto-1.jpg" });
    });

    test("AB12: 401 without a token, 403 without a key, 404 for a photo of another Incoming or an unknown one", async () => {
        const lot = await seedSampledLot(observer);
        await save(lot, { defects: [defectItem(1)] });
        const slug = (await decisionsOf(lot.lot_ids[0]!))[0]!.defects[0]!.photos[0]!.slug;
        const other = { incoming: await seedPlanIncoming([pcsItem(countedLot("10"))]) };
        presign.mockClear();

        expect((await app.request(`${BASE}/${lot.slug}/defect-photos/${slug}`)).status).toBe(401);
        expect((await read(await token(LOCAL_PURCHASE_KEYS), `${lot.slug}/defect-photos/${slug}`)).status).toBe(403);
        expect((await read(await token([PERMISSIONS.qc.incomingRead]), `${lot.slug}/defect-photos/${slug}`)).status).toBe(403);
        const reader = await token(READ);
        expect((await read(reader, `${lot.slug}/defect-photos/qdp-unknown`)).status).toBe(404);
        expect((await read(reader, `qci-unknown/defect-photos/${slug}`)).status).toBe(404);
        expect((await read(reader, `${other.incoming.slug}/defect-photos/${slug}`)).status).toBe(404);
        expect(presign).not.toHaveBeenCalled();
    });
});

// ─── T12 (plan 2026-12-21-qc-special-test): the special tests in the decision view ────────────────────────────
// docs/modules/qc/special-test/api.md → Stored result and read model; README BR2, BR11, BR13, BR17, BR20, BR22; plan N10.
// The save of special tests is T13, so these cases write the rows as that save will: three tests of one decision on
// "Uji Khusus AQL 1,0" (Level S2: n 13, Ac 0 / Re 1 for the counted lot of 1.000), test 1 with one baris issue, tests 2
// and 3 destructive with their Goods Issue of 13 from HOLD; the Goods Issue of test 3 is reversed. The deferred triggers
// of data.md check every row at the commit.

const SPECIAL_ACTOR = { created_by: "qc-special-view@test.local", created_by_id: "qc-special-view" };

/** The three special tests of `decision` and the line of test 1, then the reversal of the Goods Issue of test 3. */
const seedSpecialTests = async (lot: Lot & { qc_warehouse_id: string }, decision: { id: string }, standardId: string) => {
    const tag = crypto.randomUUID().slice(0, 8);
    const testIds = [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()] as const;
    const issueIds = [crypto.randomUUID(), crypto.randomUUID()] as const;
    const plan = {
        standard_id: standardId, level: "S2" as const, lot_min: 501, lot_max: 1200, lot_qty: 1000,
        cell_sample_size: 13, cell_ac: 0, sample_size: 13, ac: 0, was_default: true, decision_id: decision.id,
    };
    await prisma.$transaction(async (tx) => {
        const visualLines = await tx.qCDecisionDefect.count({ where: { decision_id: decision.id } });
        await tx.qCDecisionSpecialTest.createMany({
            data: [
                { ...plan, id: testIds[0], position: 1, name: "Uji Bocor", destructive: false, defect_qty: 1, recommendation: "HOLD" },
                { ...plan, id: testIds[1], position: 2, name: "Uji bakar", destructive: true, defect_qty: 0, recommendation: "ACCEPT" },
                { ...plan, id: testIds[2], position: 3, name: "Uji tekan", destructive: true, defect_qty: 0, recommendation: "ACCEPT" },
            ],
        });
        // N2: one numbering per decision, the visual lines first.
        await tx.qCDecisionDefect.create({
            data: { decision_id: decision.id, position: visualLines + 1, source: "SAMPLE", defect_qty: 1, reason: "Bocor di tutup", special_test_id: testIds[0] },
        });
        await tx.qCIssue.createMany({
            data: issueIds.map((id, index) => ({
                id, slug: `qcg-sv-${tag}-${index + 1}`, issue_number: `QCG-SV-${tag}-${index + 1}`, type: "CONSUMPTION" as const, purpose: "SAMPLING" as const,
                qc_warehouse_id: lot.qc_warehouse_id, occurred_on: new Date(), recipient_name: "QC", reason: "Uji khusus merusak",
                purpose_detail: `Uji khusus merusak: ${index === 0 ? "Uji bakar" : "Uji tekan"}`, decision_id: decision.id, special_test_id: testIds[index + 1], ...SPECIAL_ACTOR,
            })),
        });
        await tx.qCIssueItem.createMany({
            data: issueIds.map((issue_id, index) => ({
                slug: `qcgi-sv-${tag}-${index + 1}`, issue_id, lot_id: lot.lot_ids[0]!, qc_warehouse_id: lot.qc_warehouse_id, source_condition: "HOLD" as const, issued_qty: 13,
            })),
        });
        await tx.qCLot.update({ where: { id: lot.lot_ids[0]! }, data: { special_sample_qty: 26 } });
    });
    await prisma.$transaction(async (tx) => {
        await tx.qCIssue.update({
            where: { id: issueIds[1] },
            data: { status: "REVERSED", reversed_by: SPECIAL_ACTOR.created_by, reversed_at: new Date(), reverse_reason: "Salah input", version: { increment: 1 } },
        });
        await tx.qCLot.update({ where: { id: lot.lot_ids[0]! }, data: { special_sample_qty: 13 } });
    });
    return prisma.qCIssue.findMany({ where: { id: { in: [...issueIds] } }, orderBy: { issue_number: "asc" }, select: { slug: true, issue_number: true } });
};

/** A HOLD of the lot of 1.000 with one visual line of 9, and the three special tests of seedSpecialTests on it. */
const seedHoldWithSpecialTests = async () => {
    const lot = await seedSampledLot(observer, { place: "QC_WAREHOUSE" });
    const ujiKhusus = await publishNamedVersion(observer, 2, { name: "Uji Khusus AQL 1,0", aql: 1, default_level: "S2" });
    await save(lot, { result: "HOLD", defects: [defectItem(9, "Tutup bocor")] });
    const [hold] = await decisionsOf(lot.lot_ids[0]!);
    const issues = await seedSpecialTests(lot, hold!, ujiKhusus.id);
    return { lot, ujiKhusus, hold: hold!, issues };
};

/** The stored plan of every special test of seedSpecialTests (special-test BR20: the snapshot, never a live value). */
const storedSpecialPlan = (standard: { slug: string }): QCSamplingPlanStoredDTO => ({
    state: "APPLICABLE",
    standard: { slug: standard.slug, version_number: 2, document_code: "IK.QC.01.01", revision: "Rev 00", name: "Uji Khusus AQL 1,0" },
    level: "S2", lot_min: 501, lot_max: 1200, lot_qty: 1000, is_provisional: false,
    cell_sample_size: 13, cell_ac: 0, sample_size: 13, ac: 0, re: 1, full_inspection: null, was_default: true, chosen_reason: null,
});

/** The new fields of the special test, removed from a wire answer: the stored form of a result from before the change. */
const withoutSpecialFields = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(withoutSpecialFields);
    if (typeof value !== "object" || value === null) return value;
    const removed = new Set(["special_tests", "special_test_position", "special_plan", "special_test_blockers", "special_sample_qty"]);
    return Object.fromEntries(Object.entries(value).filter(([key]) => !removed.has(key)).map(([key, inner]) => [key, withoutSpecialFields(inner)]));
};

describe("T12 the special tests of a decision (BR2, BR13, BR17, BR20, BR22, N10)", () => {
    test("T12 the detail gives each special test by position with its stored plan, Jumlah cacat, recommendation, and Goods Issue; each line its special_test_position; the lot its special_sample_qty", async () => {
        const { lot, ujiKhusus, issues } = await seedHoldWithSpecialTests();

        const view = await detailOf(lot);
        const [decision] = view.decisions;

        expect(decision!.special_tests).toEqual([
            { position: 1, name: "Uji Bocor", destructive: false, sampling_plan: storedSpecialPlan(ujiKhusus), defect_qty: 1, recommendation: "HOLD", issue: null },
            {
                position: 2, name: "Uji bakar", destructive: true, sampling_plan: storedSpecialPlan(ujiKhusus), defect_qty: 0, recommendation: "ACCEPT",
                issue: { slug: issues[0]!.slug, issue_number: issues[0]!.issue_number, qty: 13, status: "POSTED" },
            },
            {
                position: 3, name: "Uji tekan", destructive: true, sampling_plan: storedSpecialPlan(ujiKhusus), defect_qty: 0, recommendation: "ACCEPT",
                issue: { slug: issues[1]!.slug, issue_number: issues[1]!.issue_number, qty: 13, status: "REVERSED" },
            },
        ]);
        expect(decision!.defects).toMatchObject([
            { position: 1, source: "SAMPLE", defect_qty: 9, reason: "Tutup bocor", special_test_position: null },
            { position: 2, source: "SAMPLE", defect_qty: 1, reason: "Bocor di tutup", special_test_position: 1, photos: [] },
        ]);
        // api.md → Stored result and read model: the Goods Issues of special tests show only under their test.
        expect(decision!.samples).toEqual([]);
        // BR22: the posted special-test Goods Issues of the lot; the reversed one does not count.
        expect(view.special_sample_qty).toBe(13);
    });

    test("T12 a decision without special tests gives an empty list, and its lines special_test_position null", async () => {
        const lot = await seedSampledLot(observer);
        await save(lot, { defects: THREE });

        const [decision] = (await detailOf(lot)).decisions;

        expect(decision!.special_tests).toEqual([]);
        expect(decision!.defects.map((defect) => defect.special_test_position)).toEqual([null, null]);
    });

    test("T12 the stored result of a later write holds the special tests and the line positions, and its replay gives them again", async () => {
        const { lot } = await seedHoldWithSpecialTests();
        const request = await requestOf(lot, { deviation_reason: "Sudah disortir" });

        const first = await decide(lot, request);
        const again = await decide(lot, request);

        expect([first.replayed, again.replayed]).toEqual([false, true]);
        for (const answer of [first, again]) {
            const [hold, release] = answer.incoming.items![0]!.lots[0]!.decisions;
            expect(hold!.special_tests?.map((test) => [test.position, test.destructive, test.issue?.status ?? null])).toEqual([[1, false, null], [2, true, "POSTED"], [3, true, "REVERSED"]]);
            expect(hold!.defects.map((defect) => defect.special_test_position)).toEqual([null, 1]);
            expect(hold!.samples).toEqual([]);
            expect(release).toMatchObject({ result: "RELEASED", special_tests: [], samples: [] });
            expect(answer.incoming.items![0]!.lots[0]!.special_sample_qty).toBe(13);
        }
        expect(wireOf(again.incoming.items![0]!.lots[0]!.decisions)).toEqual(wireOf(first.incoming.items![0]!.lots[0]!.decisions));
    });

    test("T12 H06: a stored result from before the change still parses at its replay, without any special-test field", async () => {
        const { lot } = await seedHoldWithSpecialTests();
        const { incoming } = await decide(lot, await requestOf(lot, { deviation_reason: "Sudah disortir" }));

        const old = withoutSpecialFields(wireOf(incoming));
        const replayed = parseStoredIncoming(old);

        const replayedLot = replayed.items![0]!.lots[0]!;
        expect(replayedLot).not.toHaveProperty("special_sample_qty");
        expect(replayedLot).not.toHaveProperty("special_plan");
        expect(replayedLot.decisions[0]).not.toHaveProperty("special_tests");
        expect(replayedLot.decisions[0]!.defects[0]).not.toHaveProperty("special_test_position");
        expect(replayedLot.decisions.map((decision) => decision.result)).toEqual(["HOLD", "RELEASED"]);
    });
});
