import { afterAll, afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { ResponseQCDefectPhotoLinkSchema } from "@erp/shared/qc/incoming/incoming-decision.schema";
import { ResponseQCIncomingSchema } from "@erp/shared/qc/incoming/incoming.schema";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import * as s3Lib from "../../../lib/s3.js";
import * as incomingDecisionService from "../../../modules/application/qc/incoming/incoming.decision.service.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import { seedCountBoxes } from "../qc.fixture.js";
import { connectTestClient } from "../sampling-standard/sampling-standard.fixture.js";
import { defectItem } from "./incoming.decision-body.fixture.js";
import { correctDecisionOf, decide, decisionsOf, finalRequestOf, finish, requestOf, seedSampledLot, THREE, type Entry } from "./incoming.decision-lot.fixture.js";
import { seedBaFiles } from "./incoming.decision-place.fixture.js";
import { LOCAL_PURCHASE_KEYS, SYSTEM_ACTOR } from "./incoming.fixture.js";
import { auth, BASE, token } from "./incoming.routes.fixture.js";
import { cleanupPlanIncoming, countedLot, pcsItem, planKeysOf, publishNamedVersion, seedPlanIncoming } from "./incoming.sampling-plan.fixture.js";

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
    await save(lot, { result: "RECHECK", defects: THREE });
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
