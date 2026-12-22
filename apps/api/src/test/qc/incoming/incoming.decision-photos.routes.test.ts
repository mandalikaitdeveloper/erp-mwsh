import { afterAll, afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { ResponseQCDecisionPhotoLinksSchema } from "@erp/shared/qc/incoming/incoming-decision.schema";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import * as s3Lib from "../../../lib/s3.js";
import { statementsOf } from "../../fixtures/statements.js";
import { connectTestClient } from "../sampling-standard/sampling-standard.fixture.js";
import { defectItem } from "./incoming.decision-body.fixture.js";
import { decide, decisionsOf, requestOf, seedSampledLot } from "./incoming.decision-lot.fixture.js";
import { seedHold, seedLaterDecision } from "./incoming.decision-place.fixture.js";
import { LOCAL_PURCHASE_KEYS } from "./incoming.fixture.js";
import { StorageError } from "../../../lib/errors.js";
import { auth, BASE, token } from "./incoming.routes.fixture.js";
import { cleanupPlanIncoming, countedLot, pcsItem, seedPlanIncoming } from "./incoming.sampling-plan.fixture.js";

// GET /qc/incoming/:slug/decisions/:decisionSlug/defect-photos: the links of every photo of one decision for the BA print
// (final-decision BR52, AC69, AC70, AC73, AB24).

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

// Exactly the two keys that the route and the service ask: the read key and the PO category read key.
const READ = [PERMISSIONS.qc.incomingRead, PERMISSIONS.qc.categoryLocalRead];
const pathOf = (incomingSlug: string, decisionSlug: string) => `${BASE}/${incomingSlug}/decisions/${decisionSlug}/defect-photos`;
const read = async (path: string, keys: string[] = READ) => app.request(path, { headers: auth(await token(keys)) });
const linksOf = async (res: Response) => {
    expect(res.status).toBe(200);
    return ResponseQCDecisionPhotoLinksSchema.parse(((await res.json()) as { data: unknown }).data).photos;
};
/** The photos of the decision in line order, then photo order. */
const storedPhotos = async (lotId: string, index = 0) =>
    (await decisionsOf(lotId))[index]!.defects.flatMap((defect) => defect.photos.map((photo) => ({ slug: photo.slug, url: `https://s3.test/${photo.file_key}` })));

describe("GET /qc/incoming/:slug/decisions/:decisionSlug/defect-photos", () => {
    test("AC69: one request gives the 3 photos of a decision in line and photo order, each with its end time", async () => {
        const lot = await seedSampledLot(observer);
        await decide(lot, await requestOf(lot, { result: "HOLD", defects: [defectItem(5, "Tutup bocor", [1, 2]), defectItem(4, "Penyok", [3])] }));
        const [decision] = await decisionsOf(lot.lot_ids[0]!);

        const links = await linksOf(await read(pathOf(lot.slug, decision!.slug)));

        expect(links.map(({ slug, url }) => ({ slug, url }))).toEqual(await storedPhotos(lot.lot_ids[0]!));
        expect(links).toHaveLength(3);
        for (const link of links) expect(new Date(link.expires_at).getTime()).toBeGreaterThan(Date.now());
    });

    test("a decision without photos gives an empty list", async () => {
        const lot = await seedSampledLot(observer);
        await decide(lot, await requestOf(lot, {}));
        const [decision] = await decisionsOf(lot.lot_ids[0]!);

        expect(await linksOf(await read(pathOf(lot.slug, decision!.slug)))).toEqual([]);
    });

    test("AC73: the first decision of a held rest gives its photos, the later decision gives none", async () => {
        const lot = await seedSampledLot(observer);
        await decide(lot, await requestOf(lot, { result: "HOLD", defects: [defectItem(9, "Tutup bocor", [1, 2])] }));
        const [first] = await decisionsOf(lot.lot_ids[0]!);
        const later = await seedLaterDecision(lot.lot_ids[0]!, first!, { good: 900, reject: 50 });

        expect((await linksOf(await read(pathOf(lot.slug, first!.slug)))).map(({ slug }) => slug)).toEqual((await storedPhotos(lot.lot_ids[0]!)).map(({ slug }) => slug));
        expect(await linksOf(await read(pathOf(lot.slug, later.slug)))).toEqual([]);
    });

    /** An older Hold with `count` photos spread over `lines` lines, written directly (the save allows 5 since BR53). */
    const seedOlderHold = async (count: number, lines = 1, seeded?: { lot: Awaited<ReturnType<typeof seedSampledLot>>; index: number }) => {
        // seedSampledLot publishes its sampling standard, so a second Incoming of one test is a second lot of the first one.
        const lot = seeded?.lot ?? await seedSampledLot(observer);
        const hold = await seedHold(lot.lot_ids[seeded?.index ?? 0]!);
        const perLine = Math.ceil(count / lines);
        for (let line = 0; line < lines; line += 1) {
            const positions = Array.from({ length: Math.min(perLine, count - line * perLine) }, (_value, index) => line * perLine + index);
            await prisma.qCDecisionDefect.create({
                data: {
                    decision_id: hold.id, position: line + 1, source: "SAMPLE", defect_qty: 1, reason: `Cacat ${line + 1}`,
                    photos: {
                        create: positions.map((photo, index) => ({
                            slug: `qdp-${crypto.randomUUID()}`, position: index + 1, file_key: `qc-fixture/defect-${photo}.jpg`, original_name: `foto-${photo}.jpg`,
                            mime_type: "image/jpeg", size_bytes: 1024, sha256: "a".repeat(64),
                        })),
                    },
                },
            });
        }
        return { lot, hold };
    };

    // An older decision had at most 5 photos per line (QC_DECISION_MAX_PHOTOS_PER_DEFECT), so 30 photos fill 6 lines.
    test("an older decision with 30 photos over 6 lines gives 30 links in line and photo order", async () => {
        const { lot, hold } = await seedOlderHold(30, 6);

        const links = await linksOf(await read(pathOf(lot.slug, hold.slug)));

        expect(links.map(({ url }) => url)).toEqual(Array.from({ length: 30 }, (_value, index) => `https://s3.test/qc-fixture/defect-${index}.jpg`));
    });

    test("S22: a decision with more than 30 photos is refused before any presign", async () => {
        const { lot, hold } = await seedOlderHold(31);
        presign.mockClear();

        const res = await read(pathOf(lot.slug, hold.slug));

        expect(res.status).toBe(400);
        expect(((await res.json()) as { code: string }).code).toBe("QC_STATE_INVALID");
        expect(presign).not.toHaveBeenCalled();
    });

    test("D09, T09: one photo and 30 photos over 6 lines read with the same number of statements", async () => {
        const lot = await seedSampledLot(observer, { lots: 2 });
        const one = await seedOlderHold(1, 1, { lot, index: 0 });
        const many = await seedOlderHold(30, 6, { lot, index: 1 });
        const reader = await token(READ);
        const statements = (seeded: typeof one) => statementsOf(async () => {
            expect((await app.request(pathOf(seeded.lot.slug, seeded.hold.slug), { headers: auth(reader) })).status).toBe(200);
        });

        expect(await statements(many)).toBe(await statements(one));
    });

    test("a failed presign answers 502 S3_PRESIGN_ERROR without a partial list", async () => {
        const { lot, hold } = await seedOlderHold(3);
        presign.mockImplementationOnce((key: string) => `https://s3.test/${key}`).mockImplementationOnce(() => {
            throw new StorageError("Gagal membuat tautan file. Coba lagi.", "S3_PRESIGN_ERROR");
        });

        const res = await read(pathOf(lot.slug, hold.slug));

        expect(res.status).toBe(502);
        const body = (await res.json()) as { code: string; data?: unknown };
        expect(body.code).toBe("S3_PRESIGN_ERROR");
        expect(body.data).toBeUndefined();
    });

    test("AC70, AB24: 401 without a token, 403 without the read key or the PO category key, 404 for a decision of another Incoming or an unknown slug", async () => {
        const lot = await seedSampledLot(observer);
        await decide(lot, await requestOf(lot, { result: "HOLD", defects: [defectItem(9)] }));
        const [decision] = await decisionsOf(lot.lot_ids[0]!);
        const other = { incoming: await seedPlanIncoming([pcsItem(countedLot("10"))]) };
        presign.mockClear();

        // T01: the status and the code of each refusal.
        const refusal = async (res: Response) => ({ status: res.status, code: ((await res.json()) as { code: string }).code });
        const forbidden = { status: 403, code: "FORBIDDEN" };
        const notFound = { status: 404, code: "QC_DOCUMENT_NOT_FOUND" };
        expect((await app.request(pathOf(lot.slug, decision!.slug))).status).toBe(401);
        expect(await refusal(await read(pathOf(lot.slug, decision!.slug), LOCAL_PURCHASE_KEYS))).toEqual(forbidden);
        expect(await refusal(await read(pathOf(lot.slug, decision!.slug), [PERMISSIONS.qc.incomingRead]))).toEqual(forbidden);
        expect(await refusal(await read(pathOf(lot.slug, decision!.slug), [PERMISSIONS.qc.categoryLocalRead]))).toEqual(forbidden);
        expect(await refusal(await read(pathOf(other.incoming.slug, decision!.slug)))).toEqual(notFound);
        expect(await refusal(await read(pathOf(lot.slug, "qcd-unknown")))).toEqual(notFound);
        expect(await refusal(await read(pathOf("qci-unknown", decision!.slug)))).toEqual(notFound);
        // BE-SEC-01: an encoded NUL is refused by the param schema, not by the database.
        expect((await read(pathOf(lot.slug, "qcd-a%00"))).status).toBe(422);
        expect((await read(pathOf("qci-a%00", decision!.slug))).status).toBe(422);
        expect(presign).not.toHaveBeenCalled();
    });
});
