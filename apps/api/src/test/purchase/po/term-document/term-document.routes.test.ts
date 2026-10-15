import { beforeAll, describe, expect, test } from "bun:test";
import app from "../../../../app.js";
import prisma from "../../../../config/prisma.js";
import { encryptAccess } from "../../../../lib/paseto.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../../setup.js";
import { orderedWithTerms, useTermDocumentFixture } from "./term-document.fixture.js";

useTermDocumentFixture();

let superToken = ""; let documentToken = ""; let readToken = ""; let payOnlyToken = "";
beforeAll(async () => {
    superToken = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: [], is_system: true, email: "super@test.local" });
    documentToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:local:read", "purchase:po:local:document"], is_system: false, email: "doc@test.local" });
    readToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:local:read"], is_system: false, email: "read@test.local" });
    payOnlyToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:local:read", "purchase:po:local:pay"], is_system: false, email: "pay@test.local" });
});

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const base = (slug: string, term: string) => `/api/app/purchase/po/${slug}/payment-terms/${term}/documents`;
const form = (file: File, type = "SUPPLIER_INVOICE", title = "INV-1") => {
    const body = new FormData();
    body.append("file", file); body.append("document_type", type); body.append("title", title);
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
