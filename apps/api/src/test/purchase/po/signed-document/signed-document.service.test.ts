import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { Client } from "pg";
import prisma from "../../../../config/prisma.js";
import { insertSignedDocument } from "../../../../modules/application/purchase/po/signed-document/signed-document.store.shared.js";
import { getSignedDocumentDownload, listSignedDocuments } from "../../../../modules/application/purchase/po/signed-document/signed-document.service.js";
import type { RequestUser } from "../../../../types/index.js";
import { signedFile, useSignedDocumentFixture } from "../../../fixtures/signed-document.js";
import { ACTOR, orderedWithTerms as seedOrderedWithTerms, system } from "../term-document/term-document.fixture.js";
import { readSignedDocumentPart } from "../../../../modules/application/purchase/po/signed-document/signed-document.upload.shared.js";

// Registered before the fixture, so it runs first: the revision rows restrict the PO delete (D11) and the documents restrict the revisions.
afterEach(async () => {
    await prisma.purchaseOrderSignedDocument.deleteMany({ where: { revision_id: { not: null } } });
    await prisma.purchaseOrderRevision.deleteMany({ where: { po: { supplier: { code: "PO-TDOC-SUP" } } } });
});
const { presignSpy } = useSignedDocumentFixture();

const reader: RequestUser = { id: "sd-reader", role: "staff", perms: ["purchase:po:local:read"], is_system: false, email: "sd-reader@test.local" };
const otherCategory: RequestUser = { id: "sd-other", role: "staff", perms: ["purchase:po:import:read"], is_system: false, email: "sd-other@test.local" };

// The seed approve stores document D0 at revision 0 (T12). `addRevision` stores D1 at revision 1, as a price revision approve does.
async function addRevision(poId: string, name: string, revisionNo: number, uploadedBy = ACTOR) {
    const parsed = await readSignedDocumentPart({ document: signedFile("pdf", { name, size: 100 + revisionNo }) });
    const revision = await prisma.purchaseOrderRevision.create({ data: {
        slug: `po-sd-rev-${revisionNo}-${Date.now()}`, po_id: poId, type: "AMEND", status: "APPLIED", needs_approval: true, revision_no: revisionNo,
        reason: "test", request: {}, before_snapshot: {}, after_snapshot: {}, po_version_at_request: 1, requested_by: uploadedBy,
        decided_by: uploadedBy, decided_at: new Date(),
    } });
    return prisma.$transaction((tx) => insertSignedDocument(tx, {
        po_id: poId, revision_id: revision.id, key: `purchase-signed-documents/${poId}/${name}`, parsed, source: "REVISION",
        revision_no: revisionNo, uploaded_by: uploadedBy,
    }));
}

describe("listSignedDocuments (BR4, AC7)", () => {
    test("returns every document newest first with one active row and no storage fields", async () => {
        const po = await seedOrderedWithTerms();
        await addRevision(po.id, "d1.pdf", 1);
        const { items } = await listSignedDocuments(po.slug, reader);
        expect(items).toHaveLength(2);
        expect(items.map((row) => row.revision_no)).toEqual([1, 0]);
        expect(items.map((row) => row.is_active)).toEqual([true, false]);
        expect(items[0]).toMatchObject({ source: "REVISION", original_name: "d1.pdf", mime_type: "application/pdf", size_bytes: 101, uploaded_by: ACTOR });
        expect(items[1]!.source).toBe("APPROVE");
        expect(items[0]).toHaveProperty("uploaded_at");
        for (const row of items) {
            expect(row).not.toHaveProperty("file_key");
            expect(row).not.toHaveProperty("sha256");
            expect(row).not.toHaveProperty("id");
        }
    });

    test("uploader name comes from the account; unknown email gives null", async () => {
        const po = await seedOrderedWithTerms();
        const { items } = await listSignedDocuments(po.slug, system);
        expect(items[0]!.uploaded_by_name).toBeNull();
    });

    test("another category without a read key gets 403 and the PO slug unknown gives 404", async () => {
        const po = await seedOrderedWithTerms();
        await expect(listSignedDocuments(po.slug, otherCategory)).rejects.toMatchObject({ statusCode: 403 });
        await expect(listSignedDocuments("po-none", reader)).rejects.toMatchObject({ statusCode: 404 });
    });
});

describe("listSignedDocuments hard take (S22, D10; T29 F1)", () => {
    test("the row read sends LIMIT 202 (2 per revision of the bound of 100, plus the first two)", async () => {
        const po = await seedOrderedWithTerms();
        const spy = spyOn(Client.prototype, "query");
        try {
            await listSignedDocuments(po.slug, reader);
            const limited = spy.mock.calls.filter(([query]) => {
                const config: unknown = query;
                if (typeof config !== "object" || config === null || !("text" in config) || !("values" in config)) return false;
                return typeof config.text === "string" && config.text.includes("purchase_order_signed_documents") && Array.isArray(config.values) && config.values.map(Number).includes(202);
            });
            expect(limited).toHaveLength(1);
        } finally {
            spy.mockRestore();
        }
    });
});

describe("getSignedDocumentDownload (BR4, AB4)", () => {
    test("returns a presigned URL of an inactive document too, with an inline disposition", async () => {
        const po = await seedOrderedWithTerms();
        await addRevision(po.id, "d1.pdf", 1);
        const old = await prisma.purchaseOrderSignedDocument.findFirstOrThrow({ where: { po_id: po.id, revision_no: 0 } });
        const result = await getSignedDocumentDownload(po.slug, old.slug, reader);
        expect(result.url).toBe(`https://s3.test/${old.file_key}`);
        expect(result.expires_at).toBeInstanceOf(Date);
        const options = presignSpy.mock.calls[0]![2] as { contentDisposition: string };
        expect(options.contentDisposition.startsWith("inline;")).toBe(true);
    });

    test("AB4: no read key of the category gives 403 and no presign call", async () => {
        const po = await seedOrderedWithTerms();
        const doc = await prisma.purchaseOrderSignedDocument.findFirstOrThrow({ where: { po_id: po.id } });
        await expect(getSignedDocumentDownload(po.slug, doc.slug, otherCategory)).rejects.toMatchObject({ statusCode: 403 });
        await expect(getSignedDocumentDownload(po.slug, "posd-none", otherCategory)).rejects.toMatchObject({ statusCode: 403 });
        expect(presignSpy).not.toHaveBeenCalled();
    });

    test("an unknown document and a document of another PO give 404", async () => {
        const po = await seedOrderedWithTerms();
        await expect(getSignedDocumentDownload(po.slug, "posd-none", reader)).rejects.toMatchObject({ statusCode: 404 });
        const other = await prisma.purchaseOrder.create({ data: await otherPoData(po.id) });
        const foreign = await prisma.purchaseOrderSignedDocument.findFirstOrThrow({ where: { po_id: po.id } });
        await expect(getSignedDocumentDownload(other.slug, foreign.slug, reader)).rejects.toMatchObject({ statusCode: 404 });
        expect(presignSpy).not.toHaveBeenCalled();
    });
});

/** A second PO of the same supplier, copied from the first row: only its slug and numbers differ. */
async function otherPoData(poId: string) {
    const { id: _id, slug: _slug, po_number: _number, po_number_sort: _sort, ...rest } = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: poId } });
    return { ...rest, slug: `po-sd-other-${Date.now()}` };
}
