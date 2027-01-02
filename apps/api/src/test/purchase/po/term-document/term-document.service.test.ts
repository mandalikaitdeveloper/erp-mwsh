import { createHash, randomUUID } from "node:crypto";
import { describe, expect, test } from "bun:test";
import { jakartaDay } from "../../../../lib/business-day.js";
import prisma from "../../../../config/prisma.js";
import { detail } from "../../../../modules/application/purchase/po/po.service.js";
import { assertPurchaseOrderPermission } from "../../../../modules/application/purchase/internal/purchase-order.shared.js";
import { getTermDocumentDownload, removeTermDocument, uploadTermDocument } from "../../../../modules/application/purchase/po/term-document/term-document.service.js";
import type { RequestUser } from "../../../../types/index.js";
import { ACTOR, orderedWithTerms, system, useTermDocumentFixture } from "./term-document.fixture.js";

const { putSpy, deleteSpy, presignSpy } = useTermDocumentFixture();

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

import { cancelPurchaseOrderPayment, recordPurchaseOrderPayment } from "../../../../modules/application/purchase/po/payment-term/payment-term.service.js";
import { todayFixture } from "../payment/payment.fixture.js";

const pdf = (name = "inv.pdf", size?: number) => {
    const body = Buffer.concat([Buffer.from("%PDF-1.7\n"), Buffer.alloc(Math.max((size ?? 32) - 9, 0))]);
    return new File([body], name, { type: "application/pdf" });
};
const staff = (perms: string[]): RequestUser => ({ id: "staff-td", role: "staff", perms, is_system: false, email: "staff@x.id" });

describe("uploadTermDocument", () => {
    test("stores S3 first, then the row and an ADDED timeline entry without bumping the PO version", async () => {
        const po = await orderedWithTerms();
        const { document: doc, replayed } = await uploadTermDocument(po.slug, po.terms[0]!.slug, { document_type: "SUPPLIER_INVOICE", title: " INV-1 ", idempotency_key: randomUUID(), invoice_number: "INV/1", invoice_date: "2026-12-01" }, pdf(), system, ACTOR);
        expect(replayed).toBe(false);
        expect(doc).toMatchObject({ term_slug: po.terms[0]!.slug, document_type: "SUPPLIER_INVOICE", title: "INV-1", original_name: "inv.pdf", mime_type: "application/pdf" });
        expect(putSpy).toHaveBeenCalledTimes(1);
        const [key] = putSpy.mock.calls[0]!;
        expect(key).toMatch(new RegExp(`^purchase-term-documents/${po.id}/[0-9a-f-]{36}\\.pdf$`));
        const row = await prisma.purchaseOrderPaymentTermDocument.findUniqueOrThrow({ where: { slug: doc.slug } });
        expect(row.file_key).toBe(key);
        expect((await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: po.slug } })).version).toBe(po.version);
        const change = await prisma.purchaseOrderChange.findFirstOrThrow({ where: { po_id: po.id, type: "PAYMENT_TERM_DOCUMENT_ADDED" } });
        expect(change.after).toMatchObject({ version: po.version, term_slug: po.terms[0]!.slug, document_slug: doc.slug, title: "INV-1" });
    });

    test("rejects without S3 writes: missing term, wrong status, missing permission, limit", async () => {
        const po = await orderedWithTerms();
        await expect(uploadTermDocument(po.slug, "pot-missing", { document_type: "OTHER", title: "x", idempotency_key: randomUUID() }, pdf(), system, ACTOR)).rejects.toMatchObject({ statusCode: 404 });
        await expect(uploadTermDocument(po.slug, po.terms[0]!.slug, { document_type: "OTHER", title: "x", idempotency_key: randomUUID() }, pdf(), staff(["purchase:po:local:pay"]), ACTOR)).rejects.toMatchObject({ statusCode: 403 });
        await prisma.purchaseOrderPaymentTermDocument.createMany({ data: Array.from({ length: 30 }, (_, i) => ({
            slug: `potd-fill-${i}`, po_id: po.id, term_slug: po.terms[0]!.slug, document_type: "OTHER" as const, title: `F${i}`,
            file_key: `k/${i}.pdf`, original_name: `${i}.pdf`, mime_type: "application/pdf", size_bytes: 10, uploaded_by: ACTOR,
        })) });
        await expect(uploadTermDocument(po.slug, po.terms[0]!.slug, { document_type: "OTHER", title: "x", idempotency_key: randomUUID() }, pdf(), system, ACTOR)).rejects.toMatchObject({ statusCode: 400, code: "PAYMENT_TERM_DOCUMENT_LIMIT" });
        await prisma.purchaseOrder.update({ where: { id: po.id }, data: { status: "CANCELLED" } });
        await expect(uploadTermDocument(po.slug, po.terms[1]!.slug, { document_type: "OTHER", title: "x", idempotency_key: randomUUID() }, pdf(), system, ACTOR)).rejects.toMatchObject({ statusCode: 422 });
        expect(putSpy).not.toHaveBeenCalled();
    });

    test("rejects empty, oversize and disguised files before S3", async () => {
        const po = await orderedWithTerms();
        const term = po.terms[0]!.slug;
        await expect(uploadTermDocument(po.slug, term, { document_type: "OTHER", title: "x", idempotency_key: randomUUID() }, new File([], "e.pdf", { type: "application/pdf" }), system, ACTOR)).rejects.toMatchObject({ statusCode: 422 });
        await expect(uploadTermDocument(po.slug, term, { document_type: "OTHER", title: "x", idempotency_key: randomUUID() }, pdf("big.pdf", 50 * 1024 * 1024 + 1), system, ACTOR)).rejects.toMatchObject({ statusCode: 413, code: "FILE_TOO_LARGE" });
        const disguised = new File([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0])], "fake.pdf", { type: "application/pdf" });
        await expect(uploadTermDocument(po.slug, term, { document_type: "OTHER", title: "x", idempotency_key: randomUUID() }, disguised, system, ACTOR)).rejects.toMatchObject({ statusCode: 422 });
        expect(putSpy).not.toHaveBeenCalled();
    });

    test("deletes the S3 object when the transaction fails after the upload", async () => {
        const po = await orderedWithTerms();
        const term = po.terms[0]!.slug;
        putSpy.mockImplementationOnce(async () => { await prisma.purchaseOrderPaymentTerm.deleteMany({ where: { slug: term } }); });
        await expect(uploadTermDocument(po.slug, term, { document_type: "OTHER", title: "x", idempotency_key: randomUUID() }, pdf(), system, ACTOR)).rejects.toMatchObject({ statusCode: 404 });
        expect(deleteSpy).toHaveBeenCalledWith(putSpy.mock.calls[0]![0]);
    });

    test("keeps the original error when cleaning up the S3 object also fails", async () => {
        const po = await orderedWithTerms();
        const term = po.terms[0]!.slug;
        putSpy.mockImplementationOnce(async () => { await prisma.purchaseOrderPaymentTerm.deleteMany({ where: { slug: term } }); });
        deleteSpy.mockImplementationOnce(async () => { throw new Error("s3 unavailable"); });
        await expect(uploadTermDocument(po.slug, term, { document_type: "OTHER", title: "x", idempotency_key: randomUUID() }, pdf(), system, ACTOR)).rejects.toMatchObject({ statusCode: 404 });
        expect(deleteSpy).toHaveBeenCalledTimes(1);
    });

    test("two concurrent uploads at document 30 → one succeeds, one hits the limit", async () => {
        const po = await orderedWithTerms();
        await prisma.purchaseOrderPaymentTermDocument.createMany({ data: Array.from({ length: 29 }, (_, i) => ({
            slug: `potd-r-${i}`, po_id: po.id, term_slug: po.terms[0]!.slug, document_type: "OTHER" as const, title: `R${i}`,
            file_key: `k/r${i}.pdf`, original_name: `${i}.pdf`, mime_type: "application/pdf", size_bytes: 10, uploaded_by: ACTOR,
        })) });
        const results = await Promise.allSettled([1, 2].map((n) => uploadTermDocument(po.slug, po.terms[0]!.slug, { document_type: "OTHER", title: `N${n}`, idempotency_key: randomUUID() }, pdf(), system, ACTOR)));
        expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
        const rejected = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
        expect(rejected).toHaveLength(1);
        expect(rejected[0]!.reason).toMatchObject({ code: "PAYMENT_TERM_DOCUMENT_LIMIT" });
    });
});

describe("removeTermDocument and download", () => {
    test("soft-deletes with a reason, records the timeline, keeps the S3 object and blocks download", async () => {
        const po = await orderedWithTerms();
        const term = po.terms[1]!.slug;
        const { document: doc } = await uploadTermDocument(po.slug, term, { document_type: "PAYMENT_PROOF", title: "Bukti", idempotency_key: randomUUID() }, pdf(), system, ACTOR);
        const url = await getTermDocumentDownload(po.slug, term, doc.slug, system);
        expect(url.url).toContain("purchase-term-documents/");
        expect(url.expires_at.getTime()).toBeGreaterThan(Date.now());
        await removeTermDocument(po.slug, term, doc.slug, { reason: "Salah unggah" }, system, ACTOR);
        const row = await prisma.purchaseOrderPaymentTermDocument.findUniqueOrThrow({ where: { slug: doc.slug } });
        expect(row).toMatchObject({ deleted_by: ACTOR, delete_reason: "Salah unggah" });
        expect(deleteSpy).not.toHaveBeenCalled();
        expect(await prisma.purchaseOrderChange.count({ where: { po_id: po.id, type: "PAYMENT_TERM_DOCUMENT_REMOVED", reason: "Salah unggah" } })).toBe(1);
        await expect(getTermDocumentDownload(po.slug, term, doc.slug, system)).rejects.toMatchObject({ statusCode: 404 });
        await expect(removeTermDocument(po.slug, term, doc.slug, { reason: "Lagi" }, system, ACTOR)).rejects.toMatchObject({ statusCode: 404 });
    });

    test("download requires the category read permission", async () => {
        const po = await orderedWithTerms();
        const { document: doc } = await uploadTermDocument(po.slug, po.terms[0]!.slug, { document_type: "OTHER", title: "x", idempotency_key: randomUUID() }, pdf(), system, ACTOR);
        await expect(getTermDocumentDownload(po.slug, po.terms[0]!.slug, doc.slug, staff(["purchase:po:import:read"]))).rejects.toMatchObject({ statusCode: 403 });
        expect((await getTermDocumentDownload(po.slug, po.terms[0]!.slug, doc.slug, staff(["purchase:po:local:read"]))).url).toContain(".pdf");
        expect(presignSpy.mock.calls.at(-1)?.[2]).toEqual({ contentDisposition: "inline; filename*=UTF-8''inv.pdf" });
    });

    test("download and delete reject a document slug used under another term or another PO", async () => {
        const po = await orderedWithTerms();
        const other = await orderedWithTerms();
        const { document: doc } = await uploadTermDocument(po.slug, po.terms[0]!.slug, { document_type: "OTHER", title: "x", idempotency_key: randomUUID() }, pdf(), system, ACTOR);
        await expect(getTermDocumentDownload(po.slug, po.terms[1]!.slug, doc.slug, system)).rejects.toMatchObject({ statusCode: 404 });
        await expect(getTermDocumentDownload(other.slug, other.terms[0]!.slug, doc.slug, system)).rejects.toMatchObject({ statusCode: 404 });
        await expect(removeTermDocument(po.slug, po.terms[1]!.slug, doc.slug, { reason: "Salah" }, system, ACTOR)).rejects.toMatchObject({ statusCode: 404 });
        await expect(removeTermDocument(other.slug, other.terms[0]!.slug, doc.slug, { reason: "Salah" }, system, ACTOR)).rejects.toMatchObject({ statusCode: 404 });
        expect((await prisma.purchaseOrderPaymentTermDocument.findUniqueOrThrow({ where: { slug: doc.slug } })).deleted_at).toBeNull();
    });

    test("PO cancelled between the S3 write and the locked insert → 422, S3 object removed, no row", async () => {
        const po = await orderedWithTerms();
        putSpy.mockImplementationOnce(async () => {
            await prisma.purchaseOrder.update({ where: { id: po.id }, data: { status: "CANCELLED" } });
        });
        await expect(uploadTermDocument(po.slug, po.terms[0]!.slug, { document_type: "OTHER", title: "x", idempotency_key: randomUUID() }, pdf(), system, ACTOR)).rejects.toMatchObject({ statusCode: 422 });
        expect(putSpy).toHaveBeenCalledTimes(1);
        expect(deleteSpy).toHaveBeenCalledTimes(1);
        expect(await prisma.purchaseOrderPaymentTermDocument.count({ where: { po_id: po.id } })).toBe(0);
    });

    test("a payment and its cancel leave documents untouched", async () => {
        const po = await orderedWithTerms();
        const term = po.terms[0]!.slug;
        await uploadTermDocument(po.slug, term, { document_type: "PAYMENT_PROOF", title: "Bukti", idempotency_key: randomUUID() }, pdf(), system, ACTOR);
        const amount = (await prisma.purchaseOrderPaymentTerm.findFirstOrThrow({ where: { po_id: po.id, slug: term } })).amount.toFixed(2);
        const paid = await recordPurchaseOrderPayment(po.slug, { amount, paid_on: todayFixture(), term_slug: term, expected_version: po.version, idempotency_key: crypto.randomUUID() }, system, ACTOR);
        const payment = await prisma.purchaseOrderPayment.findFirstOrThrow({ where: { po_id: po.id } });
        await cancelPurchaseOrderPayment(po.slug, payment.slug, { note: "Salah", expected_version: paid.data.version, idempotency_key: crypto.randomUUID() }, system, ACTOR);
        expect(await prisma.purchaseOrderPaymentTermDocument.count({ where: { po_id: po.id, deleted_at: null } })).toBe(1);
    });
});

describe("uploadTermDocument idempotency and BR11 (purchase-payment T14)", () => {
    const invoice = (key: string, extra: Partial<{ title: string; invoice_number: string; invoice_date: string }> = {}) =>
        ({ document_type: "SUPPLIER_INVOICE" as const, title: "INV", idempotency_key: key, invoice_number: "INV/9", invoice_date: "2026-12-01", ...extra });
    const sha = (file: File) => file.arrayBuffer().then((buf) => createHash("sha256").update(Buffer.from(buf)).digest("hex"));

    test("the same key and the same request replays the first document and keeps no second S3 object", async () => {
        const po = await orderedWithTerms();
        const term = po.terms[0]!.slug;
        const key = randomUUID();
        const first = await uploadTermDocument(po.slug, term, invoice(key), pdf(), system, ACTOR);
        const second = await uploadTermDocument(po.slug, term, invoice(key), pdf(), system, ACTOR);
        expect(first.replayed).toBe(false);
        expect(second).toMatchObject({ replayed: true, document: { slug: first.document.slug } });
        expect(putSpy).toHaveBeenCalledTimes(1);
        expect(await prisma.purchaseOrderPaymentTermDocument.count({ where: { po_id: po.id } })).toBe(1);
        expect(await prisma.purchaseOrderChange.count({ where: { po_id: po.id, type: "PAYMENT_TERM_DOCUMENT_ADDED" } })).toBe(1);
    });

    test("a replay answers the first row even at the document limit", async () => {
        const po = await orderedWithTerms();
        const term = po.terms[0]!.slug;
        const key = randomUUID();
        const first = await uploadTermDocument(po.slug, term, invoice(key), pdf(), system, ACTOR);
        await prisma.purchaseOrderPaymentTermDocument.createMany({ data: Array.from({ length: 29 }, (_, i) => ({
            slug: `potd-lim-${i}`, po_id: po.id, term_slug: term, document_type: "OTHER" as const, title: `L${i}`,
            file_key: `k/l${i}.pdf`, original_name: `${i}.pdf`, mime_type: "application/pdf", size_bytes: 10, uploaded_by: ACTOR,
        })) });
        const again = await uploadTermDocument(po.slug, term, invoice(key), pdf(), system, ACTOR);
        expect(again).toMatchObject({ replayed: true, document: { slug: first.document.slug } });
    });

    test("the same key with a changed tuple answers 409 IDEMPOTENCY_CONFLICT and stores nothing", async () => {
        const po = await orderedWithTerms();
        const term = po.terms[0]!.slug;
        const key = randomUUID();
        await uploadTermDocument(po.slug, term, invoice(key), pdf(), system, ACTOR);
        const changed = [
            () => uploadTermDocument(po.slug, term, invoice(key, { title: "Lain" }), pdf(), system, ACTOR),
            () => uploadTermDocument(po.slug, term, invoice(key, { invoice_number: "INV/10" }), pdf(), system, ACTOR),
            () => uploadTermDocument(po.slug, term, invoice(key, { invoice_date: "2026-12-02" }), pdf(), system, ACTOR),
            () => uploadTermDocument(po.slug, term, invoice(key), pdf("inv.pdf", 64), system, ACTOR),
            () => uploadTermDocument(po.slug, po.terms[1]!.slug, invoice(key), pdf(), system, ACTOR),
        ];
        for (const call of changed) await expect(call()).rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
        expect(putSpy).toHaveBeenCalledTimes(1);
        expect(await prisma.purchaseOrderPaymentTermDocument.count({ where: { po_id: po.id } })).toBe(1);
    });

    test("a key row that appears under the lock with another hash answers 409 and deletes the new object", async () => {
        const po = await orderedWithTerms();
        const term = po.terms[0]!.slug;
        const key = randomUUID();
        putSpy.mockImplementationOnce(async () => {
            await prisma.purchaseOrderPaymentTermDocument.create({ data: {
                slug: "potd-rival", po_id: po.id, term_slug: term, document_type: "OTHER", title: "Rival", file_key: "k/rival.pdf",
                original_name: "r.pdf", mime_type: "application/pdf", size_bytes: 10, uploaded_by: ACTOR, idempotency_key: key, request_hash: "0".repeat(64),
            } });
        });
        await expect(uploadTermDocument(po.slug, term, invoice(key), pdf(), system, ACTOR)).rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
        expect(deleteSpy).toHaveBeenCalledWith(putSpy.mock.calls[0]![0]);
        expect(await prisma.purchaseOrderPaymentTermDocument.count({ where: { po_id: po.id } })).toBe(1);
    });

    test("two parallel uploads with one key store one row and delete the losing object", async () => {
        const po = await orderedWithTerms();
        const term = po.terms[0]!.slug;
        const key = randomUUID();
        const results = await Promise.all([1, 2].map(() => uploadTermDocument(po.slug, term, invoice(key), pdf(), system, ACTOR)));
        expect(results.filter((r) => r.replayed)).toHaveLength(1);
        expect(results[0]!.document.slug).toBe(results[1]!.document.slug);
        expect(await prisma.purchaseOrderPaymentTermDocument.count({ where: { po_id: po.id } })).toBe(1);
        const stored = await prisma.purchaseOrderPaymentTermDocument.findFirstOrThrow({ where: { po_id: po.id } });
        const loser = putSpy.mock.calls.map((call) => call[0]).find((k) => k !== stored.file_key);
        expect(deleteSpy).toHaveBeenCalledTimes(1);
        expect(deleteSpy).toHaveBeenCalledWith(loser);
    });

    test("a unique violation (P2002) on the key leads to the replay path", async () => {
        const po = await orderedWithTerms();
        const term = po.terms[0]!.slug;
        const key = randomUUID();
        // spyOn(prisma, "$transaction") does not intercept the PrismaClient 7 proxy; replace the property in this test only.
        const original = prisma.$transaction;
        prisma.$transaction = (async () => {
            prisma.$transaction = original;
            // The rival commits, then this transaction reports the unique violation of the key.
            await uploadTermDocument(po.slug, term, invoice(key), pdf(), system, ACTOR);
            throw Object.assign(new Error("Unique constraint failed"), { code: "P2002" });
        }) as unknown as typeof prisma.$transaction;
        try {
            const result = await uploadTermDocument(po.slug, term, invoice(key), pdf(), system, ACTOR);
            expect(result.replayed).toBe(true);
            expect(await prisma.purchaseOrderPaymentTermDocument.count({ where: { po_id: po.id } })).toBe(1);
            expect(deleteSpy).toHaveBeenCalledTimes(1);
        } finally {
            prisma.$transaction = original;
        }
    });

    test("an invoice date after the Jakarta today answers 422 at invoice_date before S3", async () => {
        const po = await orderedWithTerms();
        const tomorrow = new Date(jakartaDay(new Date()).getTime() + 86_400_000).toISOString().slice(0, 10);
        await expect(uploadTermDocument(po.slug, po.terms[0]!.slug, invoice(randomUUID(), { invoice_date: tomorrow }), pdf(), system, ACTOR))
            .rejects.toMatchObject({ statusCode: 422, details: [{ path: ["invoice_date"] }] });
        expect(putSpy).not.toHaveBeenCalled();
        expect(await prisma.purchaseOrderPaymentTermDocument.count({ where: { po_id: po.id } })).toBe(0);
        const today = jakartaDay(new Date()).toISOString().slice(0, 10);
        await uploadTermDocument(po.slug, po.terms[0]!.slug, invoice(randomUUID(), { invoice_date: today }), pdf(), system, ACTOR);
        expect(putSpy).toHaveBeenCalledTimes(1);
    });

    test("a SUPPLIER_INVOICE without its number or date answers 422 and stores nothing", async () => {
        const po = await orderedWithTerms();
        const term = po.terms[0]!.slug;
        await expect(uploadTermDocument(po.slug, term, { document_type: "SUPPLIER_INVOICE", title: "x", idempotency_key: randomUUID(), invoice_date: "2026-12-01" }, pdf(), system, ACTOR))
            .rejects.toMatchObject({ statusCode: 422, details: [{ path: ["invoice_number"] }] });
        await expect(uploadTermDocument(po.slug, term, { document_type: "SUPPLIER_INVOICE", title: "x", idempotency_key: randomUUID(), invoice_number: "A" }, pdf(), system, ACTOR))
            .rejects.toMatchObject({ statusCode: 422, details: [{ path: ["invoice_date"] }] });
        expect(putSpy).not.toHaveBeenCalled();
    });

    test("the invoice fields and the hash are stored; PAYMENT_PROOF and OTHER store no invoice fields", async () => {
        const po = await orderedWithTerms();
        const term = po.terms[0]!.slug;
        const key = randomUUID();
        const file = pdf();
        const { document } = await uploadTermDocument(po.slug, term, invoice(key, { title: " INV ", invoice_number: " INV/9 " }), file, system, ACTOR);
        const row = await prisma.purchaseOrderPaymentTermDocument.findUniqueOrThrow({ where: { slug: document.slug } });
        expect(row).toMatchObject({ invoice_number: "INV/9", idempotency_key: key });
        expect(row.invoice_date?.toISOString()).toBe("2026-12-01T00:00:00.000Z");
        const tuple = [term, "SUPPLIER_INVOICE", "INV", "INV/9", "2026-12-01", await sha(file)];
        expect(row.request_hash).toBe(createHash("sha256").update(JSON.stringify(tuple)).digest("hex"));
        for (const type of ["PAYMENT_PROOF", "OTHER"] as const) {
            const { document: other } = await uploadTermDocument(po.slug, term, { document_type: type, title: type, idempotency_key: randomUUID() }, pdf(), system, ACTOR);
            const stored = await prisma.purchaseOrderPaymentTermDocument.findUniqueOrThrow({ where: { slug: other.slug } });
            expect(stored).toMatchObject({ invoice_number: null, invoice_date: null });
            const otherTuple = [term, type, type, null, null, await sha(pdf())];
            expect(stored.request_hash).toBe(createHash("sha256").update(JSON.stringify(otherTuple)).digest("hex"));
        }
    });

    test("F1: an invoice date that is not a real calendar day answers 422 at invoice_date before S3", async () => {
        const po = await orderedWithTerms();
        for (const invoice_date of ["2026-02-30", "garbage", "2026-13-01", "20261201"]) {
            await expect(uploadTermDocument(po.slug, po.terms[0]!.slug, invoice(randomUUID(), { invoice_date }), pdf(), system, ACTOR))
                .rejects.toMatchObject({ statusCode: 422, details: [{ path: ["invoice_date"] }] });
        }
        expect(putSpy).not.toHaveBeenCalled();
        expect(await prisma.purchaseOrderPaymentTermDocument.count({ where: { po_id: po.id } })).toBe(0);
    });

    test("F2: a replay after the first row was deleted answers that first row and stores nothing", async () => {
        const po = await orderedWithTerms();
        const term = po.terms[0]!.slug;
        const key = randomUUID();
        const first = await uploadTermDocument(po.slug, term, invoice(key), pdf(), system, ACTOR);
        await removeTermDocument(po.slug, term, first.document.slug, { reason: "Salah unggah" }, system, ACTOR);
        const again = await uploadTermDocument(po.slug, term, invoice(key), pdf(), system, ACTOR);
        expect(again).toMatchObject({ replayed: true, document: { slug: first.document.slug } });
        const rows = await prisma.purchaseOrderPaymentTermDocument.findMany({ where: { po_id: po.id } });
        expect(rows).toHaveLength(1);
        expect(rows[0]!.deleted_at).not.toBeNull();
        expect(putSpy).toHaveBeenCalledTimes(1);
        expect(await prisma.purchaseOrderChange.count({ where: { po_id: po.id, type: "PAYMENT_TERM_DOCUMENT_ADDED" } })).toBe(1);
    });

    test("the S3 object is deleted when the PO is locked out after the upload (term removed)", async () => {
        const po = await orderedWithTerms();
        const term = po.terms[0]!.slug;
        putSpy.mockImplementationOnce(async () => { await prisma.purchaseOrderPaymentTerm.deleteMany({ where: { slug: term } }); });
        await expect(uploadTermDocument(po.slug, term, invoice(randomUUID()), pdf(), system, ACTOR)).rejects.toMatchObject({ statusCode: 404 });
        expect(deleteSpy).toHaveBeenCalledWith(putSpy.mock.calls[0]![0]);
    });
});
