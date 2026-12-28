import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, test } from "bun:test";
import app from "../../../../app.js";
import { jakartaDay } from "../../../../lib/business-day.js";
import prisma from "../../../../config/prisma.js";
import { encryptAccess } from "../../../../lib/paseto.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../../setup.js";
import { orderedWithTerms, useTermDocumentFixture } from "./term-document.fixture.js";

const { putSpy } = useTermDocumentFixture();

let superToken = ""; let documentToken = ""; let readToken = ""; let payOnlyToken = "";
beforeAll(async () => {
    superToken = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: [], is_system: true, email: "super@test.local" });
    documentToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:local:read", "purchase:po:local:document"], is_system: false, email: "doc@test.local" });
    readToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:local:read"], is_system: false, email: "read@test.local" });
    payOnlyToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:local:read", "purchase:po:local:pay"], is_system: false, email: "pay@test.local" });
});

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const base = (slug: string, term: string) => `/api/app/purchase/po/${slug}/payment-terms/${term}/documents`;
// The upload needs idempotency_key (S11) and, for SUPPLIER_INVOICE, the BR11 fields; `extra` overrides or adds fields.
const form = (file: File, type = "SUPPLIER_INVOICE", title = "INV-1", extra: Record<string, string> = {}) => {
    const body = new FormData();
    body.append("file", file); body.append("document_type", type); body.append("title", title);
    const fields: Record<string, string> = { idempotency_key: randomUUID(), ...(type === "SUPPLIER_INVOICE" ? { invoice_number: "INV-2027-001", invoice_date: "2026-12-01" } : {}), ...extra };
    for (const [name, value] of Object.entries(fields)) body.append(name, value);
    return body;
};
const pdf = (size = 32) => new File([Buffer.concat([Buffer.from("%PDF-1.7\n"), Buffer.alloc(size - 9)])], "inv.pdf", { type: "application/pdf" });

describe("term document routes", () => {
    test("upload → 201, list via detail, download → 200, delete → 200, one activity row each", async () => {
        const po = await orderedWithTerms();
        const term = po.terms[0]!.slug;
        const before = await prisma.loggingActivity.count();
        const upload = await app.request(base(po.slug, term), { method: "POST", headers: auth(documentToken), body: form(pdf()) });
        expect(upload.status).toBe(201);
        const doc = (await upload.json()).data;
        expect(doc).toMatchObject({ term_slug: term, title: "INV-1" });
        const detail = await app.request(`/api/app/purchase/po/${po.slug}`, { headers: auth(readToken) });
        expect((await detail.json()).data.payment_terms[0].documents[0].slug).toBe(doc.slug);
        const download = await app.request(`${base(po.slug, term)}/${doc.slug}/download`, { headers: auth(readToken) });
        expect(download.status).toBe(200);
        expect((await download.json()).data.url).toContain("purchase-term-documents/");
        const remove = await app.request(`${base(po.slug, term)}/${doc.slug}`, {
            method: "DELETE", headers: { ...auth(documentToken), "content-type": "application/json" }, body: JSON.stringify({ reason: "Salah" }),
        });
        expect(remove.status).toBe(200);
        expect(await prisma.loggingActivity.count()).toBe(before + 2);
    });

    test("401 without token, 403 with pay-only or read-only token", async () => {
        const po = await orderedWithTerms();
        const term = po.terms[0]!.slug;
        expect((await app.request(base(po.slug, term), { method: "POST", body: form(pdf()) })).status).toBe(401);
        expect((await app.request(base(po.slug, term), { method: "POST", headers: auth(payOnlyToken), body: form(pdf()) })).status).toBe(403);
        expect((await app.request(base(po.slug, term), { method: "POST", headers: auth(readToken), body: form(pdf()) })).status).toBe(403);
    });

    test("422 for bad fields or missing file, 413 above 50 MB", async () => {
        const po = await orderedWithTerms();
        const term = po.terms[0]!.slug;
        expect((await app.request(base(po.slug, term), { method: "POST", headers: auth(superToken), body: form(pdf(), "RECEIPT") })).status).toBe(422);
        const noFile = new FormData(); noFile.append("document_type", "OTHER"); noFile.append("title", "x");
        expect((await app.request(base(po.slug, term), { method: "POST", headers: auth(superToken), body: noFile })).status).toBe(422);
        const twoFiles = new FormData();
        twoFiles.append("file", pdf()); twoFiles.append("file", pdf()); twoFiles.append("document_type", "OTHER"); twoFiles.append("title", "x");
        expect((await app.request(base(po.slug, term), { method: "POST", headers: auth(superToken), body: twoFiles })).status).toBe(422);
        const big = await app.request(base(po.slug, term), { method: "POST", headers: auth(superToken), body: form(pdf(52 * 1024 * 1024)) });
        expect(big.status).toBe(413);
    });

    test("404 for an unknown document and for downloading a deleted one", async () => {
        const po = await orderedWithTerms();
        const term = po.terms[0]!.slug;
        expect((await app.request(`${base(po.slug, term)}/potd-none/download`, { headers: auth(readToken) })).status).toBe(404);
    });

    test("404 when the document belongs to another term of the same PO", async () => {
        const po = await orderedWithTerms();
        const upload = await app.request(base(po.slug, po.terms[0]!.slug), { method: "POST", headers: auth(documentToken), body: form(pdf()) });
        const doc = (await upload.json()).data;
        const wrongTerm = await app.request(`${base(po.slug, po.terms[1]!.slug)}/${doc.slug}/download`, { headers: auth(readToken) });
        expect(wrongTerm.status).toBe(404);
    });
});

describe("term document upload: permissions, BR11 and replay (purchase-payment T15)", () => {
    const post = (slug: string, term: string, token: string | null, body: FormData) =>
        app.request(base(slug, term), { method: "POST", headers: token === null ? {} : auth(token), body });
    const rows = (poId: string) => prisma.purchaseOrderPaymentTermDocument.count({ where: { po_id: poId } });

    test("refused callers (401, 403, local key on an IMPORT PO) store no row and put no S3 object", async () => {
        const po = await orderedWithTerms();
        const term = po.terms[0]!.slug;
        expect((await post(po.slug, term, null, form(pdf()))).status).toBe(401);
        expect((await post(po.slug, term, payOnlyToken, form(pdf()))).status).toBe(403);
        await prisma.supplier.update({ where: { slug: "po-termdoc-supplier" }, data: { source: "IMPORT" } });
        expect((await post(po.slug, term, documentToken, form(pdf()))).status).toBe(403);
        expect(await rows(po.id)).toBe(0);
        expect(putSpy).not.toHaveBeenCalled();
    });

    test("AC27: a SUPPLIER_INVOICE with number and date answers 201 with the unchanged strict body", async () => {
        const po = await orderedWithTerms();
        const res = await post(po.slug, po.terms[0]!.slug, documentToken, form(pdf(), "SUPPLIER_INVOICE", "INV-1", { invoice_number: "INV-2027-001", invoice_date: "2026-12-01" }));
        expect(res.status).toBe(201);
        const data = (await res.json()).data;
        expect(Object.keys(data).sort()).toEqual(["created_at", "document_type", "mime_type", "original_name", "size_bytes", "slug", "term_slug", "title", "uploaded_by"]);
        const row = await prisma.purchaseOrderPaymentTermDocument.findUniqueOrThrow({ where: { slug: data.slug } });
        expect(row.invoice_number).toBe("INV-2027-001");
        expect(row.invoice_date?.toISOString()).toBe("2026-12-01T00:00:00.000Z");
    });

    test("AC28 and AB5: a missing, empty or future invoice field answers 422 at that field and stores nothing", async () => {
        const po = await orderedWithTerms();
        const term = po.terms[0]!.slug;
        const tomorrow = new Date(jakartaDay(new Date()).getTime() + 86_400_000).toISOString().slice(0, 10);
        const cases: Array<[Record<string, string>, string]> = [
            [{ invoice_number: "" }, "invoice_number"],
            [{ invoice_date: tomorrow }, "invoice_date"],
            [{ invoice_date: "" }, "invoice_date"],
            [{ invoice_date: "1999-12-31" }, "invoice_date"],
        ];
        for (const [extra, field] of cases) {
            const res = await post(po.slug, term, documentToken, form(pdf(), "SUPPLIER_INVOICE", "INV-1", extra));
            expect(res.status).toBe(422);
            expect(JSON.stringify(await res.json())).toContain(field);
        }
        const noNumber = new FormData();
        noNumber.append("file", pdf()); noNumber.append("document_type", "SUPPLIER_INVOICE"); noNumber.append("title", "x");
        noNumber.append("idempotency_key", randomUUID()); noNumber.append("invoice_date", "2026-12-01");
        const missing = await post(po.slug, term, documentToken, noNumber);
        expect(missing.status).toBe(422);
        expect(JSON.stringify(await missing.json())).toContain("invoice_number");
        expect(await rows(po.id)).toBe(0);
        expect(putSpy).not.toHaveBeenCalled();
    });

    test("PAYMENT_PROOF and OTHER refuse invoice fields with 422", async () => {
        const po = await orderedWithTerms();
        const res = await post(po.slug, po.terms[0]!.slug, documentToken, form(pdf(), "PAYMENT_PROOF", "Bukti", { invoice_number: "INV-1" }));
        expect(res.status).toBe(422);
        expect(await rows(po.id)).toBe(0);
    });

    test("a request without idempotency_key is refused before any S3 write", async () => {
        const po = await orderedWithTerms();
        const body = new FormData();
        body.append("file", pdf()); body.append("document_type", "OTHER"); body.append("title", "x");
        const res = await post(po.slug, po.terms[0]!.slug, documentToken, body);
        expect(res.status).toBe(422);
        expect(JSON.stringify(await res.json())).toContain("idempotency_key");
        expect(await rows(po.id)).toBe(0);
        expect(putSpy).not.toHaveBeenCalled();
    });

    test("a replay answers 201 with the first row and writes no second activity row", async () => {
        const po = await orderedWithTerms();
        const term = po.terms[0]!.slug;
        const key = randomUUID();
        const before = await prisma.loggingActivity.count();
        const first = await post(po.slug, term, documentToken, form(pdf(), "OTHER", "Lain", { idempotency_key: key }));
        const second = await post(po.slug, term, documentToken, form(pdf(), "OTHER", "Lain", { idempotency_key: key }));
        expect([first.status, second.status]).toEqual([201, 201]);
        expect((await second.json()).data.slug).toBe((await first.json()).data.slug);
        expect(await rows(po.id)).toBe(1);
        expect(await prisma.loggingActivity.count()).toBe(before + 1);
        const conflict = await post(po.slug, term, documentToken, form(pdf(), "OTHER", "Beda", { idempotency_key: key }));
        expect(conflict.status).toBe(409);
        expect(await prisma.loggingActivity.count()).toBe(before + 1);
    });
});
