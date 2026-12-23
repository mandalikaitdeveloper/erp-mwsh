import { afterAll, afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { PERMISSIONS, type PermissionKey } from "@erp/shared/rbac/permissions";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import * as s3Lib from "../../../lib/s3.js";
import * as attachmentService from "../../../modules/application/qc/attachment/attachment.service.js";
import { LOCAL_PURCHASE_KEYS, pdfFile, SYSTEM_ACTOR } from "../incoming/incoming.fixture.js";
import { change, FOUR_TEXTS, HOLD_KINDS, lotVersion, NO_TEXTS, removeFile, rowsOf, seedHeldLot, type HeldLot } from "../incoming/incoming.hold-action.fixture.js";
import { auth, token } from "../incoming/incoming.routes.fixture.js";
import { cleanupItemAndPlanIncoming } from "../incoming/incoming.item-cleanup.fixture.js";

// A signed BA from a tab of before the Berita Acara texts (form-templates AB7, BR6, D14; CODE branch review B1). Such a tab raises its
// version by itself after a refresh, so its request can carry the present version although the user signed the older texts.

const put = spyOn(s3Lib, "putObject").mockImplementation(async () => {});
const del = spyOn(s3Lib, "deleteObject").mockImplementation(async () => {});
afterAll(() => {
    put.mockRestore();
    del.mockRestore();
});
beforeEach(async () => {
    await cleanupItemAndPlanIncoming();
    put.mockClear();
    del.mockClear();
});
afterEach(cleanupItemAndPlanIncoming);

const TYPES = { decision: "DECISION", count: "COUNT" } as const;
const KEYS: Record<HeldLot["kind"], PermissionKey[]> = { decision: [PERMISSIONS.qc.incomingDecide], count: [PERMISSIONS.qc.incomingCount] };
const RELOAD = "Halaman ini versi lama. Muat ulang halaman, lalu cocokkan BA terbaru sebelum mengunggah.";

/** The request of the old bundle, with the version of now. */
const oldInput = async (lot: HeldLot): Promise<attachmentService.UploadAttachmentInput> =>
    ({ document_type: "BERITA_ACARA", title: "BA", expected_version: await lotVersion(lot), idempotency_key: crypto.randomUUID() });
const upload = (lot: HeldLot, input: attachmentService.UploadAttachmentInput) =>
    attachmentService.upload(TYPES[lot.kind], lot.hold.slug, input, pdfFile("ba.pdf"), SYSTEM_ACTOR);
/** Each object that the refused uploads stored is removed again. */
const expectNoObjectLeft = () => expect(del.mock.calls.map(([key]) => key)).toEqual(put.mock.calls.map(([key]) => key));

describe.each([...HOLD_KINDS])("an upload without the marker of the opening version on a %s HOLD", (kind) => {
    test.each([["with texts", FOUR_TEXTS], ["whose texts were all cleared", NO_TEXTS]])("%s: 409 also with the present version; no file, no version change, no object left", async (_case, last) => {
        const lot = await seedHeldLot(kind);
        await change(lot, FOUR_TEXTS);
        if (last !== FOUR_TEXTS) await change(lot, last);
        const before = await rowsOf(lot);
        put.mockClear();

        await expect(upload(lot, await oldInput(lot))).rejects.toMatchObject({ statusCode: 409, code: "STALE_VERSION", message: RELOAD });
        await expect(upload(lot, { ...await oldInput(lot), keeps_opening_version: false })).rejects.toMatchObject({ code: "STALE_VERSION", message: RELOAD });

        expect(await rowsOf(lot)).toEqual(before);
        expect(put).toHaveBeenCalledTimes(2);
        expectNoObjectLeft();
    });

    test("without texts: stored as before", async () => {
        const lot = await seedHeldLot(kind);
        const input = await oldInput(lot);

        const result = await upload(lot, input);

        expect(result).toMatchObject({ replayed: false, attachment: { document_type: "BERITA_ACARA", owner_version: input.expected_version + 1 } });
        expect((await rowsOf(lot)).files).toBe(1);
        expect(del).not.toHaveBeenCalled();
    });

    test("a resend of a stored old upload gets its first result after a change of the texts, with or without the marker", async () => {
        const lot = await seedHeldLot(kind);
        const input = await oldInput(lot);
        const first = await upload(lot, input);
        await removeFile(lot, first.attachment.slug);
        await change(lot, FOUR_TEXTS);

        expect(await upload(lot, input)).toEqual({ attachment: first.attachment, replayed: true });
        // The marker is no part of the request hash.
        expect(await upload(lot, { ...input, keeps_opening_version: true })).toEqual({ attachment: first.attachment, replayed: true });
    });

    test("the marker stores the file on the present version, and an older version stays refused", async () => {
        const lot = await seedHeldLot(kind);
        const stale = { ...await oldInput(lot), keeps_opening_version: true };
        await change(lot, FOUR_TEXTS);
        // The fixture of a quality HOLD stores its own photos.
        put.mockClear();

        await expect(upload(lot, stale)).rejects.toMatchObject({ statusCode: 409, code: "STALE_VERSION", message: "Versi dokumen sudah berubah, muat ulang data" });
        expectNoObjectLeft();
        expect((await upload(lot, { ...await oldInput(lot), keeps_opening_version: true })).replayed).toBe(false);
        expect((await rowsOf(lot)).files).toBe(1);
    });

    test("route: the multipart request of the old bundle gets 409, and the one with the marker gets 201", async () => {
        const lot = await seedHeldLot(kind);
        await change(lot, FOUR_TEXTS);
        const officer = await token([PERMISSIONS.qc.incomingRead, ...KEYS[kind], ...LOCAL_PURCHASE_KEYS]);
        const post = async (over: Record<string, string>) => {
            const body = new FormData();
            for (const [key, value] of Object.entries({ ...await oldInput(lot), ...over })) body.append(key, String(value));
            body.append("file", pdfFile("ba.pdf"));
            const response = await app.request(`/api/app/qc/attachment/${TYPES[kind]}/${lot.hold.slug}`, { method: "POST", headers: auth(officer), body });
            return { status: response.status, body: await response.json() as { code?: string; message?: string } };
        };

        expect(await post({})).toMatchObject({ status: 409, body: { code: "STALE_VERSION", message: RELOAD } });
        expect((await post({ keeps_opening_version: "ya" })).status).toBe(422);
        expect((await post({ keeps_opening_version: "true" })).status).toBe(201);
    });
});

test("another owner type ignores the marker", async () => {
    const lot = await seedHeldLot("decision");
    const version = async () => (await prisma.qCIncoming.findUniqueOrThrow({ where: { slug: lot.slug }, select: { version: true } })).version;
    for (const marker of [undefined, true]) {
        const input = { document_type: "OTHER" as const, title: "Foto", expected_version: await version(), idempotency_key: crypto.randomUUID(), keeps_opening_version: marker };
        expect((await attachmentService.upload("INCOMING", lot.slug, input, pdfFile("foto.pdf"), SYSTEM_ACTOR)).replayed).toBe(false);
    }
});
