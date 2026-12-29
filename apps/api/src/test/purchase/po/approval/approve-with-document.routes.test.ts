import { describe, expect, test } from "bun:test";
import { z } from "zod";
import prisma from "../../../../config/prisma.js";
import { ResponsePurchaseOrderSchema } from "@erp/shared/purchase/po/po.schema";
import { signedFile } from "../../../fixtures/signed-document.js";
import { actAsTokenFor, cleanupActAsPair, codeOf, createActAsPair, endActAs } from "../../../forecast/sign-off/sign-off.route-helpers.js";
import { APPROVER, SUBMITTER, useApproveWorld } from "./approve-with-document.fixture.js";

// T12: POST /:slug/approve with the signed document (AC1–AC4, AC11, AB1, AB2, AB3, AB8, AC37).
const world = useApproveWorld("PADR");
const { tokens, putSpy, deleteSpy, pending, approve } = world;
const envelope = z.object({ status: z.literal("success"), data: ResponsePurchaseOrderSchema });

const signedRows = (poId: string) => prisma.purchaseOrderSignedDocument.findMany({ where: { po_id: poId } });
const statusOf = async (slug: string) => (await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug }, select: { status: true } })).status;
const activityCount = () => prisma.loggingActivity.count({ where: { email: APPROVER } });

describe("401 and 403 first", () => {
    test("401 without a token: nothing stored", async () => {
        const po = await pending();
        expect((await approve(null, po.slug, { version: po.version })).status).toBe(401);
        expect(putSpy).not.toHaveBeenCalled();
    });

    test("403 for a read-only token, and for an approve key of another category (AB3)", async () => {
        const po = await pending();
        expect((await approve(tokens.read, po.slug, { version: po.version })).status).toBe(403);
        // The category key is checked in the service: the import key passes the route and fails there.
        const wrongCategory = await approve(tokens.importApprove, po.slug, { version: po.version });
        expect(wrongCategory.status).toBe(403);
        expect(await signedRows(po.id)).toHaveLength(0);
        expect(putSpy).not.toHaveBeenCalled();
        expect(await statusOf(po.slug)).toBe("PENDING_APPROVAL");
    });

    test("403 for the submitter who holds the approve key (AC2, AB1): no row, no object", async () => {
        const po = await pending();
        const res = await approve(tokens.submitter, po.slug, { version: po.version });
        expect(res.status).toBe(403);
        expect(await signedRows(po.id)).toHaveLength(0);
        expect(putSpy).not.toHaveBeenCalled();
        expect(await statusOf(po.slug)).toBe("PENDING_APPROVAL");
    });

    test("404 for an unknown slug", async () => {
        expect((await approve(tokens.approve, "missing-po", { version: 1 })).status).toBe(404);
    });

    test("AB5: an act-as session that holds the approve key answers 403 ACT_AS_BLOCKED: no row, no object, status unchanged", async () => {
        const po = await pending();
        const { actor, target } = await createActAsPair(["purchase:po:local:approve"]);
        try {
            const actAsToken = await actAsTokenFor(actor, target, ["purchase:po:local:approve"]);
            const res = await approve(actAsToken, po.slug, { version: po.version });
            expect([res.status, await codeOf(res)]).toEqual([403, "ACT_AS_BLOCKED"]);
            expect(await signedRows(po.id)).toHaveLength(0);
            expect(putSpy).not.toHaveBeenCalled();
            expect(await statusOf(po.slug)).toBe("PENDING_APPROVAL");
        } finally {
            await endActAs(actor);
            await cleanupActAsPair();
        }
    });
});

describe("AC1: approve with a signed document", () => {
    test("200: ORDERED with POL number, ordered_by B, the first ETA row, the active document, and the APPROVED row key", async () => {
        const po = await pending();
        const res = await approve(tokens.approve, po.slug, { version: po.version, file: signedFile("pdf", { name: "po-signed.pdf", size: 2048 }) });
        expect(res.status).toBe(200);
        const detail = envelope.parse(await res.json()).data;
        expect(detail.status).toBe("ORDERED");
        const stored = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: po.slug } });
        expect(stored.po_number).toMatch(/^POL\d{8}\d{3}$/);
        expect(stored.ordered_by).toBe(APPROVER);
        expect(await prisma.purchaseTrackingPoEta.count({ where: { po_id: po.id } })).toBe(1);
        const rows = await signedRows(po.id);
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({ is_active: true, revision_no: 0, source: "APPROVE", original_name: "po-signed.pdf", mime_type: "application/pdf", size_bytes: 2048, uploaded_by: APPROVER });
        const approved = await prisma.purchaseOrderChange.findFirstOrThrow({ where: { po_id: po.id, type: "APPROVED" } });
        expect((approved.after as { signed_document_slug?: string }).signed_document_slug).toBe(rows[0]!.slug);
        expect(putSpy).toHaveBeenCalledTimes(1);
        expect(deleteSpy).not.toHaveBeenCalled();
        expect(putSpy.mock.calls[0]![0]).toBe(rows[0]!.file_key);
        expect(await activityCount()).toBe(1);
        const log = await prisma.loggingActivity.findFirstOrThrow({ where: { email: APPROVER } });
        expect(log.description).toBe(`Purchase Order disetujui ${po.slug} dengan dokumen TTD CSCO`);
    });

    test("AB8: the stored key is server generated; a path in the name never reaches it", async () => {
        const po = await pending();
        const res = await approve(tokens.approve, po.slug, { version: po.version, file: signedFile("pdf", { name: "../../etc/passwd.pdf" }) });
        expect(res.status).toBe(200);
        const [row] = await signedRows(po.id);
        expect(row!.file_key).toMatch(new RegExp(`^purchase-signed-documents/${po.id}/[0-9a-f-]{36}\\.pdf$`));
        expect(row!.file_key).not.toContain("passwd");
    });
});

describe("AC3, AC4, AC11, AB8: the document check", () => {
    test("AC3 and AC11: no document part gives 422 SIGNED_DOCUMENT_REQUIRED; the PO stays pending", async () => {
        const po = await pending();
        const res = await approve(tokens.approve, po.slug, { version: po.version, file: null });
        expect(res.status).toBe(422);
        expect(await res.json()).toMatchObject({ code: "SIGNED_DOCUMENT_REQUIRED" });
        expect(await statusOf(po.slug)).toBe("PENDING_APPROVAL");
        expect(await signedRows(po.id)).toHaveLength(0);
        expect(putSpy).not.toHaveBeenCalled();
    });

    test("AC4: a .exe file gives 422 SIGNED_DOCUMENT_INVALID, no row, no object", async () => {
        const po = await pending();
        const exe = new File([Buffer.from("MZ\x90\x00\x03")], "setup.exe", { type: "application/x-msdownload" });
        const res = await approve(tokens.approve, po.slug, { version: po.version, file: exe });
        expect(res.status).toBe(422);
        expect(await res.json()).toMatchObject({ code: "SIGNED_DOCUMENT_INVALID" });
        expect(await signedRows(po.id)).toHaveLength(0);
        expect(putSpy).not.toHaveBeenCalled();
    });

    test("AB8: PNG bytes under a PDF name and type give 422", async () => {
        const po = await pending();
        const res = await approve(tokens.approve, po.slug, { version: po.version, file: signedFile("png", { name: "po.pdf", type: "application/pdf" }) });
        expect(res.status).toBe(422);
        expect(await res.json()).toMatchObject({ code: "SIGNED_DOCUMENT_INVALID" });
    });

    test("AC4: a file above 50 MB gives 413 FILE_TOO_LARGE (service check), no row, no object", async () => {
        const po = await pending();
        const res = await approve(tokens.approve, po.slug, { version: po.version, file: signedFile("pdf", { size: 50 * 1024 * 1024 + 1 }) });
        expect(res.status).toBe(413);
        expect(await res.json()).toMatchObject({ code: "FILE_TOO_LARGE" });
        expect(await signedRows(po.id)).toHaveLength(0);
        expect(putSpy).not.toHaveBeenCalled();
    });

    test("AC4: a body above 50 MB + 1 MB gives 413 FILE_TOO_LARGE before the parse", async () => {
        const po = await pending();
        const res = await approve(tokens.approve, po.slug, { version: po.version, file: signedFile("pdf", { size: 52 * 1024 * 1024 }) });
        expect(res.status).toBe(413);
        expect(await res.json()).toMatchObject({ code: "FILE_TOO_LARGE" });
        expect(await signedRows(po.id)).toHaveLength(0);
        expect(putSpy).not.toHaveBeenCalled();
    });

    test("two document parts give 422 SIGNED_DOCUMENT_INVALID", async () => {
        const po = await pending();
        const form = new FormData();
        form.append("expected_version", String(po.version));
        form.append("idempotency_key", crypto.randomUUID());
        form.append("document", signedFile("pdf"));
        form.append("document", signedFile("pdf"));
        const res = await world.approveForm(tokens.approve, po.slug, form);
        expect(res.status).toBe(422);
        expect(await res.json()).toMatchObject({ code: "SIGNED_DOCUMENT_INVALID" });
    });
});

describe("400 for a bad form", () => {
    test("an unknown part gives 400", async () => {
        const po = await pending();
        const res = await approve(tokens.approve, po.slug, { version: po.version, extra: { reason: "x" } });
        expect(res.status).toBe(400);
        expect(await signedRows(po.id)).toHaveLength(0);
        expect(putSpy).not.toHaveBeenCalled();
    });

    test("a text part named document gives 400", async () => {
        const po = await pending();
        const res = await approve(tokens.approve, po.slug, { version: po.version, file: null, extra: { document: "text" } });
        expect(res.status).toBe(400);
    });

    test("a missing key or a bad version gives 400", async () => {
        const po = await pending();
        const noKey = new FormData();
        noKey.append("expected_version", String(po.version));
        noKey.append("document", signedFile("pdf"));
        expect((await world.approveForm(tokens.approve, po.slug, noKey)).status).toBe(400);
        const badVersion = new FormData();
        badVersion.append("expected_version", "abc");
        badVersion.append("idempotency_key", crypto.randomUUID());
        badVersion.append("document", signedFile("pdf"));
        expect((await world.approveForm(tokens.approve, po.slug, badVersion)).status).toBe(400);
    });
});

describe("AB2, AC37: replay", () => {
    test("the same key and file returns the stored detail: no second row, no second object, no second log", async () => {
        const po = await pending();
        const key = crypto.randomUUID();
        const first = await approve(tokens.approve, po.slug, { version: po.version, key });
        const replay = await approve(tokens.approve, po.slug, { version: po.version, key });
        expect(first.status).toBe(200);
        expect(replay.status).toBe(200);
        expect(envelope.parse(await replay.json()).data.version).toBe(envelope.parse(await first.json()).data.version);
        expect(await signedRows(po.id)).toHaveLength(1);
        expect(await prisma.purchaseOrderChange.count({ where: { po_id: po.id, type: "APPROVED" } })).toBe(1);
        expect(putSpy).toHaveBeenCalledTimes(1);
        expect(await activityCount()).toBe(1);
    });

    test("an uppercase key is the same key as its lowercase form (L469)", async () => {
        const po = await pending();
        const key = crypto.randomUUID();
        expect((await approve(tokens.approve, po.slug, { version: po.version, key })).status).toBe(200);
        expect((await approve(tokens.approve, po.slug, { version: po.version, key: key.toUpperCase() })).status).toBe(200);
        expect(await signedRows(po.id)).toHaveLength(1);
        expect(putSpy).toHaveBeenCalledTimes(1);
    });

    test("the same key with another file gives 409 IDEMPOTENCY_CONFLICT and stores nothing new", async () => {
        const po = await pending();
        const key = crypto.randomUUID();
        await approve(tokens.approve, po.slug, { version: po.version, key, file: signedFile("pdf", { size: 100 }) });
        const conflict = await approve(tokens.approve, po.slug, { version: po.version, key, file: signedFile("pdf", { size: 200 }) });
        expect(conflict.status).toBe(409);
        expect(await conflict.json()).toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });
        expect(await signedRows(po.id)).toHaveLength(1);
        expect(putSpy).toHaveBeenCalledTimes(1);
    });

    test("another key on an ORDERED PO gives 409 PURCHASE_ORDER_INVALID_STATUS and deletes nothing it did not put", async () => {
        const po = await pending();
        await approve(tokens.approve, po.slug, { version: po.version });
        const second = await approve(tokens.approve, po.slug, { version: po.version });
        expect(second.status).toBe(409);
        expect(await second.json()).toMatchObject({ code: "PURCHASE_ORDER_INVALID_STATUS" });
        expect(await signedRows(po.id)).toHaveLength(1);
    });
});
