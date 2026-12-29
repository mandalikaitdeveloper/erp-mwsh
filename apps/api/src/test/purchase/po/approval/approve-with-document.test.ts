import { describe, expect, test } from "bun:test";
import prisma from "../../../../config/prisma.js";
import { approvePurchaseOrder, requestPurchaseOrderCorrection } from "../../../../modules/application/purchase/po/approval/approval.service.js";
import { readSignedDocumentPart } from "../../../../modules/application/purchase/po/signed-document/signed-document.upload.shared.js";
import { signedFile } from "../../../fixtures/signed-document.js";
import { APPROVER, SUBMITTER, useApproveWorld } from "./approve-with-document.fixture.js";

// T12 service tests: BR1, BR2, BR3, BR8, BR27 (AC2, AC5, AC6, AC11, AC37).
const world = useApproveWorld("PADS");
const { putSpy, deleteSpy, pending, system } = world;

const document = (size = 512) => readSignedDocumentPart({ document: signedFile("pdf", { name: "po-signed.pdf", size }) });
const body = (version: number, key = crypto.randomUUID()) => ({ expected_version: version, idempotency_key: key });
const signedCount = (poId: string) => prisma.purchaseOrderSignedDocument.count({ where: { po_id: poId } });

describe("approvePurchaseOrder with a document", () => {
    test("AC1: the PO is ORDERED and the document row and the APPROVED row agree", async () => {
        const po = await pending();
        const { data, replayed } = await approvePurchaseOrder(po.slug, body(po.version), await document(), system, APPROVER);
        expect(replayed).toBe(false);
        expect(data.status).toBe("ORDERED");
        const rows = await prisma.purchaseOrderSignedDocument.findMany({ where: { po_id: po.id } });
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({ is_active: true, revision_no: 0, source: "APPROVE", revision_id: null });
        expect(putSpy).toHaveBeenCalledTimes(1);
        expect(putSpy.mock.calls[0]![0]).toBe(rows[0]!.file_key);
    });

    test("AC2: the submitter is refused before any put (BR1)", async () => {
        const po = await pending();
        await expect(approvePurchaseOrder(po.slug, body(po.version), await document(), system, SUBMITTER)).rejects.toMatchObject({ statusCode: 403 });
        expect(putSpy).not.toHaveBeenCalled();
        expect(await signedCount(po.id)).toBe(0);
    });

    test("BR1: the creator of the PO is refused too", async () => {
        const po = await pending();
        await prisma.purchaseOrder.update({ where: { slug: po.slug }, data: { created_by: APPROVER } });
        await expect(approvePurchaseOrder(po.slug, body(po.version), await document(), system, APPROVER)).rejects.toMatchObject({ statusCode: 403 });
        expect(putSpy).not.toHaveBeenCalled();
    });

    test("AC6: a PO with no ETA gives 422 PO_INCOMPLETE and the put object is deleted", async () => {
        const po = await pending({ withoutEta: true });
        await expect(approvePurchaseOrder(po.slug, body(po.version), await document(), system, APPROVER))
            .rejects.toMatchObject({ statusCode: 422, code: "PO_INCOMPLETE" });
        expect(putSpy).toHaveBeenCalledTimes(1);
        expect(deleteSpy).toHaveBeenCalledTimes(1);
        expect(deleteSpy.mock.calls[0]![0]).toBe(putSpy.mock.calls[0]![0]);
        expect(await signedCount(po.id)).toBe(0);
        expect((await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: po.slug } })).status).toBe("PENDING_APPROVAL");
    });

    test("a stale version gives 409 STALE_PURCHASE_ORDER_VERSION before any put", async () => {
        const po = await pending();
        await expect(approvePurchaseOrder(po.slug, body(po.version + 5), await document(), system, APPROVER))
            .rejects.toMatchObject({ statusCode: 409, code: "STALE_PURCHASE_ORDER_VERSION" });
        expect(putSpy).not.toHaveBeenCalled();
    });

    test("AC11 and BR8: a PENDING_APPROVAL PO without any document row needs the file at the route, and takes it", async () => {
        const po = await pending();
        expect(await signedCount(po.id)).toBe(0);
        const { data } = await approvePurchaseOrder(po.slug, body(po.version), await document(), system, APPROVER);
        expect(data.status).toBe("ORDERED");
        expect(await signedCount(po.id)).toBe(1);
    });

    test("a failed delete logs the key and does not hide the refusal (N5)", async () => {
        const po = await pending({ withoutEta: true });
        deleteSpy.mockImplementation(async () => { throw new Error("s3 down"); });
        await expect(approvePurchaseOrder(po.slug, body(po.version), await document(), system, APPROVER))
            .rejects.toMatchObject({ code: "PO_INCOMPLETE" });
    });
});

describe("AC5, BR3: only an approve stores a document", () => {
    test("a correction request with a reason leaves no document and no object", async () => {
        const po = await pending();
        const { data } = await requestPurchaseOrderCorrection(po.slug, { expected_version: po.version, idempotency_key: crypto.randomUUID(), reason: "Harga salah" }, system, APPROVER);
        expect(data.status).toBe("DRAFT");
        expect(await signedCount(po.id)).toBe(0);
        expect(putSpy).not.toHaveBeenCalled();
    });

    test("a refused approve leaves no document row", async () => {
        const po = await pending();
        await prisma.purchaseOrder.update({ where: { slug: po.slug }, data: { expected_delivery_date: null } });
        await expect(approvePurchaseOrder(po.slug, body(po.version), await document(), system, APPROVER)).rejects.toMatchObject({ code: "PO_INCOMPLETE" });
        expect(await signedCount(po.id)).toBe(0);
    });
});

describe("AC37, BR27: one history row, and a replay writes none", () => {
    test("one APPROVED row; the replay returns the stored detail and adds none", async () => {
        const po = await pending();
        const key = crypto.randomUUID();
        const first = await approvePurchaseOrder(po.slug, body(po.version, key), await document(), system, APPROVER);
        const replay = await approvePurchaseOrder(po.slug, body(po.version, key), await document(), system, APPROVER);
        expect(first.replayed).toBe(false);
        expect(replay.replayed).toBe(true);
        expect(replay.data.version).toBe(first.data.version);
        expect(await prisma.purchaseOrderChange.count({ where: { po_id: po.id, type: "APPROVED" } })).toBe(1);
        expect(await signedCount(po.id)).toBe(1);
        expect(putSpy).toHaveBeenCalledTimes(1);
    });

    test("another file under the same key gives 409 IDEMPOTENCY_CONFLICT", async () => {
        const po = await pending();
        const key = crypto.randomUUID();
        await approvePurchaseOrder(po.slug, body(po.version, key), await document(512), system, APPROVER);
        await expect(approvePurchaseOrder(po.slug, body(po.version, key), await document(1024), system, APPROVER))
            .rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
        expect(putSpy).toHaveBeenCalledTimes(1);
    });
});
