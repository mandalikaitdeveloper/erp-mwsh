import { beforeAll, describe, expect, test } from "bun:test";
import app from "../../../../app.js";
import prisma from "../../../../config/prisma.js";
import { encryptAccess } from "../../../../lib/paseto.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../../setup.js";
import { useSignedDocumentFixture } from "../../../fixtures/signed-document.js";
import { orderedWithTerms } from "../term-document/term-document.fixture.js";

const { presignSpy } = useSignedDocumentFixture();

let superToken = ""; let readToken = ""; let importReadToken = ""; let payOnlyToken = "";
beforeAll(async () => {
    superToken = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: [], is_system: true, email: "super@test.local" });
    readToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:local:read"], is_system: false, email: "read@test.local" });
    importReadToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:import:read"], is_system: false, email: "import@test.local" });
    payOnlyToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:local:pay"], is_system: false, email: "pay@test.local" });
});

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const base = (slug: string) => `/api/app/purchase/po/${slug}/signed-documents`;

describe("signed document routes", () => {
    test("list → 200 with the active document; download → 200 with an inline presigned URL", async () => {
        const po = await orderedWithTerms();
        const list = await app.request(base(po.slug), { headers: auth(readToken) });
        expect(list.status).toBe(200);
        const { items } = (await list.json()).data;
        expect(items).toHaveLength(1);
        expect(items[0]).toMatchObject({ revision_no: 0, is_active: true, source: "APPROVE" });
        expect(items[0]).not.toHaveProperty("file_key");
        const download = await app.request(`${base(po.slug)}/${items[0].slug}/download`, { headers: auth(readToken) });
        expect(download.status).toBe(200);
        expect((await download.json()).data.url).toContain("purchase-signed-documents/");
        expect((presignSpy.mock.calls[0]![2] as { contentDisposition: string }).contentDisposition.startsWith("inline;")).toBe(true);
    });

    test("the literal path resolves before /:slug (the list is not the PO detail)", async () => {
        const po = await orderedWithTerms();
        const body = await (await app.request(base(po.slug), { headers: auth(superToken) })).json();
        expect(body.data).toHaveProperty("items");
        expect(body.data).not.toHaveProperty("po_number");
    });

    test("401 without a token", async () => {
        const po = await orderedWithTerms();
        expect((await app.request(base(po.slug))).status).toBe(401);
        expect((await app.request(`${base(po.slug)}/posd-x/download`)).status).toBe(401);
    });

    test("403 without any read key", async () => {
        const po = await orderedWithTerms();
        expect((await app.request(base(po.slug), { headers: auth(payOnlyToken) })).status).toBe(403);
        expect((await app.request(`${base(po.slug)}/posd-x/download`, { headers: auth(payOnlyToken) })).status).toBe(403);
    });

    test("AB4: a read key of another category gets 403 on the list and the download, with no presign call", async () => {
        const po = await orderedWithTerms();
        const doc = await prisma.purchaseOrderSignedDocument.findFirstOrThrow({ where: { po_id: po.id } });
        expect((await app.request(base(po.slug), { headers: auth(importReadToken) })).status).toBe(403);
        expect((await app.request(`${base(po.slug)}/${doc.slug}/download`, { headers: auth(importReadToken) })).status).toBe(403);
        expect((await app.request(`${base(po.slug)}/posd-none/download`, { headers: auth(importReadToken) })).status).toBe(403);
        expect(presignSpy).not.toHaveBeenCalled();
    });

    test("404 for an unknown PO and an unknown document", async () => {
        const po = await orderedWithTerms();
        expect((await app.request(base("po-none"), { headers: auth(readToken) })).status).toBe(404);
        expect((await app.request(`${base(po.slug)}/posd-none/download`, { headers: auth(readToken) })).status).toBe(404);
    });
});
