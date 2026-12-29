import { describe, expect, test } from "bun:test";
import { z } from "zod";
import app from "../../../../app.js";
import prisma from "../../../../config/prisma.js";
import { ResponsePurchaseOrderSchema } from "@erp/shared/purchase/po/po.schema";
import { signedFile } from "../../../fixtures/signed-document.js";
import { actAsTokenFor, cleanupActAsPair, codeOf, createActAsPair, endActAs } from "../../../forecast/sign-off/sign-off.route-helpers.js";
import { SUBMITTER, useApproveWorld } from "./approve-with-document.fixture.js";

// T13: POST /:slug/submit with the setting off takes the signed document (AC9, AC37 submit, BR6, BR27).
const world = useApproveWorld("PWDR");
const { tokens, putSpy, deleteSpy, draft, setFlag } = world;
const envelope = z.object({ status: z.literal("success"), data: ResponsePurchaseOrderSchema });

const url = (slug: string) => `/api/app/purchase/po/${slug}/submit`;
const signedRows = (poId: string) => prisma.purchaseOrderSignedDocument.findMany({ where: { po_id: poId } });
const statusOf = async (slug: string) => (await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug }, select: { status: true } })).status;
const activityRows = () => prisma.loggingActivity.findMany({ where: { email: SUBMITTER, description: { contains: "Purchase Order" } }, select: { description: true } });

function submitJson(token: string | null, slug: string, body: Record<string, unknown>) {
    return app.request(url(slug), { method: "POST", headers: { "Content-Type": "application/json", ...(token === null ? {} : { Authorization: `Bearer ${token}` }) }, body: JSON.stringify(body) });
}

function submitForm(token: string | null, slug: string, fields: { version: number; key?: string; file?: File | null; extra?: Record<string, string> }) {
    const form = new FormData();
    form.append("expected_version", String(fields.version));
    form.append("idempotency_key", fields.key ?? crypto.randomUUID());
    if (fields.file !== null) form.append("document", fields.file ?? signedFile("pdf", { name: "po-signed.pdf", size: 2048 }));
    for (const [name, value] of Object.entries(fields.extra ?? {})) form.append(name, value);
    return app.request(url(slug), { method: "POST", headers: token === null ? {} : { Authorization: `Bearer ${token}` }, body: form });
}

describe("401 and 403 first", () => {
    test("401 without a token: nothing stored", async () => {
        setFlag(false);
        const po = await draft();
        expect((await submitForm(null, po.slug, { version: po.version })).status).toBe(401);
        expect(putSpy).not.toHaveBeenCalled();
    });

    test("403 for an order key without the publish key, with the setting off: no object, the PO stays DRAFT", async () => {
        setFlag(false);
        const po = await draft();
        expect((await submitForm(tokens.orderOnly, po.slug, { version: po.version })).status).toBe(403);
        expect(putSpy).not.toHaveBeenCalled();
        expect(await signedRows(po.id)).toHaveLength(0);
        expect(await statusOf(po.slug)).toBe("DRAFT");
    });

    test("403 for a read-only token", async () => {
        setFlag(false);
        const po = await draft();
        expect((await submitForm(tokens.read, po.slug, { version: po.version })).status).toBe(403);
        expect(putSpy).not.toHaveBeenCalled();
    });

    test("AB5: an act-as session that holds the order and publish keys answers 403 ACT_AS_BLOCKED: no row, no object, the PO stays DRAFT", async () => {
        setFlag(false);
        const po = await draft();
        const perms = ["purchase:po:local:order", "purchase:po:local:publish"];
        const { actor, target } = await createActAsPair(perms);
        try {
            const actAsToken = await actAsTokenFor(actor, target, perms);
            const res = await submitForm(actAsToken, po.slug, { version: po.version });
            expect([res.status, await codeOf(res)]).toEqual([403, "ACT_AS_BLOCKED"]);
            expect(putSpy).not.toHaveBeenCalled();
            expect(await signedRows(po.id)).toHaveLength(0);
            expect(await statusOf(po.slug)).toBe("DRAFT");
        } finally {
            await endActAs(actor);
            await cleanupActAsPair();
        }
    });
});

describe("AC9: the setting off needs the signed document", () => {
    test("a JSON submit gives 422 SIGNED_DOCUMENT_REQUIRED; the PO stays DRAFT", async () => {
        setFlag(false);
        const po = await draft();
        const res = await submitJson(tokens.publisher, po.slug, { expected_version: po.version, idempotency_key: crypto.randomUUID() });
        expect(res.status).toBe(422);
        expect(await res.json()).toMatchObject({ code: "SIGNED_DOCUMENT_REQUIRED" });
        expect(await statusOf(po.slug)).toBe("DRAFT");
        expect(putSpy).not.toHaveBeenCalled();
    });

    test("a multipart submit without a document gives 422 SIGNED_DOCUMENT_REQUIRED", async () => {
        setFlag(false);
        const po = await draft();
        const res = await submitForm(tokens.publisher, po.slug, { version: po.version, file: null });
        expect(res.status).toBe(422);
        expect(await res.json()).toMatchObject({ code: "SIGNED_DOCUMENT_REQUIRED" });
        expect(await statusOf(po.slug)).toBe("DRAFT");
        expect(putSpy).not.toHaveBeenCalled();
    });

    test("a multipart submit with a document: ORDERED with its number and the active PUBLISH document; one activity row", async () => {
        setFlag(false);
        const po = await draft();
        const res = await submitForm(tokens.publisher, po.slug, { version: po.version });
        expect(res.status).toBe(200);
        expect(envelope.parse(await res.json()).data.status).toBe("ORDERED");
        const stored = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: po.slug } });
        expect(stored.po_number).toMatch(/^POL\d{8}\d{3}$/);
        const rows = await signedRows(po.id);
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({ source: "PUBLISH", is_active: true, revision_no: 0 });
        expect(putSpy).toHaveBeenCalledTimes(1);
        const change = await prisma.purchaseOrderChange.findFirstOrThrow({ where: { po_id: po.id, type: "APPROVED" } });
        expect(change.after).toMatchObject({ signed_document_slug: rows[0]?.slug });
        const logs = await activityRows();
        expect(logs).toHaveLength(1);
        expect(logs[0]?.description).toContain("dengan dokumen TTD CSCO");
    });

    test("S11: the same key and file replays the stored detail with no second row, object, or log; another file gives 409", async () => {
        setFlag(false);
        const po = await draft();
        const key = crypto.randomUUID();
        expect((await submitForm(tokens.publisher, po.slug, { version: po.version, key })).status).toBe(200);
        const replay = await submitForm(tokens.publisher, po.slug, { version: po.version, key });
        expect(replay.status).toBe(200);
        expect(envelope.parse(await replay.json()).data.status).toBe("ORDERED");
        expect(await signedRows(po.id)).toHaveLength(1);
        expect(await prisma.purchaseOrderChange.count({ where: { po_id: po.id, type: "APPROVED" } })).toBe(1);
        expect(await activityRows()).toHaveLength(1);
        const other = await submitForm(tokens.publisher, po.slug, { version: po.version, key, file: signedFile("png", { size: 512 }) });
        expect(other.status).toBe(409);
        expect(await other.json()).toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });
        expect(await signedRows(po.id)).toHaveLength(1);
    });

    test("a wrong file type gives 422 SIGNED_DOCUMENT_INVALID: no object, the PO stays DRAFT", async () => {
        setFlag(false);
        const po = await draft();
        const res = await submitForm(tokens.publisher, po.slug, { version: po.version, file: signedFile("webp") });
        expect(res.status).toBe(422);
        expect(await res.json()).toMatchObject({ code: "SIGNED_DOCUMENT_INVALID" });
        expect(putSpy).not.toHaveBeenCalled();
        expect(await statusOf(po.slug)).toBe("DRAFT");
    });

    test("a gate refusal after the put deletes the object and stores no row", async () => {
        setFlag(false);
        const po = await draft();
        await prisma.purchaseOrder.update({ where: { slug: po.slug }, data: { expected_delivery_date: null } });
        const res = await submitForm(tokens.publisher, po.slug, { version: po.version });
        expect(res.status).toBe(422);
        expect(await res.json()).toMatchObject({ code: "PO_INCOMPLETE" });
        expect(await signedRows(po.id)).toHaveLength(0);
        expect(deleteSpy).toHaveBeenCalledTimes(putSpy.mock.calls.length);
        expect(await statusOf(po.slug)).toBe("DRAFT");
    });

    test("a text part named document gives 400", async () => {
        setFlag(false);
        const po = await draft();
        const form = new FormData();
        form.append("expected_version", String(po.version));
        form.append("idempotency_key", crypto.randomUUID());
        form.append("document", "not a file");
        const res = await app.request(url(po.slug), { method: "POST", headers: { Authorization: `Bearer ${tokens.publisher}` }, body: form });
        expect(res.status).toBe(400);
        expect(putSpy).not.toHaveBeenCalled();
    });

    test("a body above 50 MB + 1 MB gives 413 FILE_TOO_LARGE: no object, the PO stays DRAFT", async () => {
        setFlag(false);
        const po = await draft();
        const res = await submitForm(tokens.publisher, po.slug, { version: po.version, file: signedFile("pdf", { size: 51 * 1024 * 1024 + 1024 }) });
        expect(res.status).toBe(413);
        expect(await res.json()).toMatchObject({ code: "FILE_TOO_LARGE" });
        expect(putSpy).not.toHaveBeenCalled();
        expect(await statusOf(po.slug)).toBe("DRAFT");
    });
});

describe("the setting on", () => {
    test("a multipart submit with a document gives 400 SIGNED_DOCUMENT_NOT_EXPECTED and stores no object", async () => {
        setFlag(true);
        const po = await draft();
        const res = await submitForm(tokens.publisher, po.slug, { version: po.version });
        expect(res.status).toBe(400);
        expect(await res.json()).toMatchObject({ code: "SIGNED_DOCUMENT_NOT_EXPECTED" });
        expect(putSpy).not.toHaveBeenCalled();
        expect(await signedRows(po.id)).toHaveLength(0);
        expect(await statusOf(po.slug)).toBe("DRAFT");
    });

    test("a JSON submit works as today: PENDING_APPROVAL, no document, the log text without the document phrase", async () => {
        setFlag(true);
        const po = await draft();
        const res = await submitJson(tokens.publisher, po.slug, { expected_version: po.version, idempotency_key: crypto.randomUUID() });
        expect(res.status).toBe(200);
        expect(envelope.parse(await res.json()).data.status).toBe("PENDING_APPROVAL");
        expect(await signedRows(po.id)).toHaveLength(0);
        expect(putSpy).not.toHaveBeenCalled();
        const logs = await activityRows();
        expect(logs).toHaveLength(1);
        expect(logs[0]?.description).not.toContain("dengan dokumen");
    });

    test("a multipart submit without a document works as a JSON submit", async () => {
        setFlag(true);
        const po = await draft();
        const res = await submitForm(tokens.publisher, po.slug, { version: po.version, file: null });
        expect(res.status).toBe(200);
        expect(envelope.parse(await res.json()).data.status).toBe("PENDING_APPROVAL");
    });
});

describe("bulk submit with the setting off", () => {
    test("one failed row per draft, no effect on the drafts", async () => {
        setFlag(false);
        const po = await draft();
        const res = await app.request("/api/app/purchase/po/bulk-submit", {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${tokens.publisher}` },
            body: JSON.stringify({ items: [{ slug: po.slug, expected_version: po.version }], idempotency_key: crypto.randomUUID(), expected_policy_revision: "inherited:disabled" }),
        });
        expect(res.status).toBe(200);
        const body = (await res.json()) as { data: { failed_count: number; results: Array<{ slug: string; outcome: string; status: string; code: string; message: string | null }> } };
        expect(body.data.failed_count).toBe(1);
        expect(body.data.results[0]).toMatchObject({ slug: po.slug, outcome: "FAILED", status: "DRAFT", code: "SIGNED_DOCUMENT_REQUIRED", missing: [], message: null });
        expect(await statusOf(po.slug)).toBe("DRAFT");
        expect(putSpy).not.toHaveBeenCalled();
    });
});
