import { describe, expect, test } from "bun:test";
import prisma from "../../../../config/prisma.js";
import { assertPurchaseOrderPermission, detail } from "../../../../modules/application/purchase/po/po.service.js";
import type { RequestUser } from "../../../../types/index.js";
import { ACTOR, orderedWithTerms, system, useTermDocumentFixture } from "./term-document.fixture.js";

const { putSpy, deleteSpy } = useTermDocumentFixture();

describe("PO detail with term documents", () => {
    test("detail groups active documents under their term and hides deleted ones", async () => {
        const po = await orderedWithTerms();
        await prisma.purchaseOrderPaymentTermDocument.createMany({ data: [
            { slug: "potd-a", po_id: po.id, term_slug: po.terms[0]!.slug, document_type: "SUPPLIER_INVOICE", title: "INV-1", file_key: "k/a.pdf", original_name: "a.pdf", mime_type: "application/pdf", size_bytes: 10, uploaded_by: ACTOR },
            { slug: "potd-b", po_id: po.id, term_slug: po.terms[0]!.slug, document_type: "OTHER", title: "Lama", file_key: "k/b.pdf", original_name: "b.pdf", mime_type: "application/pdf", size_bytes: 10, uploaded_by: ACTOR, deleted_at: new Date(), deleted_by: ACTOR, delete_reason: "Salah" },
        ] });
        const result = await detail(po.slug, system);
        expect(result.payment_terms?.[0]?.documents?.map((d) => d.slug)).toEqual(["potd-a"]);
        expect(result.payment_terms?.[1]?.documents).toEqual([]);
        expect(JSON.stringify(result)).not.toContain("k/a.pdf");
    });

    test("document timeline rows map to typed entries", async () => {
        const po = await orderedWithTerms();
        const after = { version: po.version, term_slug: po.terms[0]!.slug, document_slug: "potd-x", document_type: "PAYMENT_PROOF", title: "Bukti" };
        await prisma.purchaseOrderChange.createMany({ data: [
            { po_id: po.id, type: "PAYMENT_TERM_DOCUMENT_ADDED", reason: null, before: { version: po.version }, after, created_by: ACTOR },
            { po_id: po.id, type: "PAYMENT_TERM_DOCUMENT_REMOVED", reason: "Salah unggah", before: { version: po.version }, after, created_by: ACTOR },
        ] });
        const types = (await detail(po.slug, system)).timeline?.map((entry) => entry.type);
        expect(types).toContain("PAYMENT_TERM_DOCUMENT_ADDED");
        expect(types).toContain("PAYMENT_TERM_DOCUMENT_REMOVED");
    });

    test("the document action maps to the category key", () => {
        const staff = (perms: string[]): RequestUser => ({ id: "s", role: "staff", perms, is_system: false, email: "s@x.id" });
        expect(() => assertPurchaseOrderPermission(staff(["purchase:po:local:document"]), { source: "LOCAL", is_fragrance: false }, "document")).not.toThrow();
        expect(() => assertPurchaseOrderPermission(staff(["purchase:po:local:pay"]), { source: "LOCAL", is_fragrance: false }, "document")).toThrow();
    });
});
