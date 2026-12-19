import { afterAll, afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { ResponseQCDecisionPhotoLinksSchema } from "@erp/shared/qc/incoming/incoming-decision.schema";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import * as s3Lib from "../../../lib/s3.js";
import { seedCountedLot } from "../qc-flow.fixture.js";
import { connectTestClient } from "../sampling-standard/sampling-standard.fixture.js";
import { defectItem } from "./incoming.decision-body.fixture.js";
import { decide, decisionsOf, requestOf, seedSampledLot } from "./incoming.decision-lot.fixture.js";
import { seedHold, seedLaterDecision } from "./incoming.decision-place.fixture.js";
import { LOCAL_PURCHASE_KEYS } from "./incoming.fixture.js";
import { auth, BASE, token } from "./incoming.routes.fixture.js";
import { cleanupPlanIncoming } from "./incoming.sampling-plan.fixture.js";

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

const READ = [PERMISSIONS.qc.incomingRead, ...LOCAL_PURCHASE_KEYS];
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

    test("an older decision with 30 photos gives 30 links", async () => {
        const lot = await seedSampledLot(observer);
        const hold = await seedHold(lot.lot_ids[0]!);
        await prisma.qCDecisionDefect.create({
            data: {
                decision_id: hold.id, position: 1, source: "SAMPLE", defect_qty: 9, reason: "Tutup bocor",
                photos: {
                    create: Array.from({ length: 30 }, (_value, index) => ({
                        slug: `qdp-${crypto.randomUUID()}`, position: index + 1, file_key: `qc-fixture/defect-${index}.jpg`, original_name: `foto-${index}.jpg`,
                        mime_type: "image/jpeg", size_bytes: 1024, sha256: "a".repeat(64),
                    })),
                },
            },
        });

        const links = await linksOf(await read(pathOf(lot.slug, hold.slug)));

        expect(links.map(({ url }) => url)).toEqual(Array.from({ length: 30 }, (_value, index) => `https://s3.test/qc-fixture/defect-${index}.jpg`));
    });

    test("AC70, AB24: 401 without a token, 403 without the read key or the PO category key, 404 for a decision of another Incoming or an unknown slug", async () => {
        const lot = await seedSampledLot(observer);
        await decide(lot, await requestOf(lot, { result: "HOLD", defects: [defectItem(9)] }));
        const [decision] = await decisionsOf(lot.lot_ids[0]!);
        const other = await seedCountedLot({ qty: 10 });
        presign.mockClear();

        expect((await app.request(pathOf(lot.slug, decision!.slug))).status).toBe(401);
        expect((await read(pathOf(lot.slug, decision!.slug), LOCAL_PURCHASE_KEYS)).status).toBe(403);
        expect((await read(pathOf(lot.slug, decision!.slug), [PERMISSIONS.qc.incomingRead])).status).toBe(403);
        expect((await read(pathOf(other.incoming.slug, decision!.slug))).status).toBe(404);
        expect((await read(pathOf(lot.slug, "qcd-unknown"))).status).toBe(404);
        expect((await read(pathOf("qci-unknown", decision!.slug))).status).toBe(404);
        // BE-SEC-01: an encoded NUL is refused by the param schema, not by the database.
        expect((await read(pathOf(lot.slug, "qcd-a%00"))).status).toBe(422);
        expect((await read(pathOf("qci-a%00", decision!.slug))).status).toBe(422);
        expect(presign).not.toHaveBeenCalled();
    });
});
