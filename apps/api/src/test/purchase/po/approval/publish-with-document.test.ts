import { describe, expect, test } from "bun:test";
import prisma from "../../../../config/prisma.js";
import { decisionRequestKey } from "../../../../modules/application/purchase/internal/purchase-request-replay.shared.js";
import { submitPurchaseOrder } from "../../../../modules/application/purchase/po/approval/approval.service.js";
import { fixtureSignedDocument } from "../po-gate.fixture.js";
import { useApproveWorld } from "./approve-with-document.fixture.js";

// T13: the setting-off submit service (AC9, AC37 submit, BR6, T08).
const world = useApproveWorld("PWDS");
const { putSpy, deleteSpy, draft, setFlag } = world;
const publisher = { id: "pwds", role: "staff", perms: ["purchase:po:local:order", "purchase:po:local:publish"], email: "pad-staff-a@test.local", is_system: false } as const;

describe("replay hash (T08)", () => {
    const actor = { ...publisher, perms: [...publisher.perms] };
    const base = { expected_version: 3, idempotency_key: "7d1f6b0a-33c9-4a43-9d56-0c8d8c3d1b11" };

    test("document_sha256 joins the hash only when a file is sent", () => {
        const without = decisionRequestKey("po1", "submit", actor, base);
        const withUndefined = decisionRequestKey("po1", "submit", actor, { ...base, document_sha256: undefined });
        const withFile = decisionRequestKey("po1", "submit", actor, { ...base, document_sha256: fixtureSignedDocument().sha256 });
        expect(withUndefined?.hash).toBe(without?.hash as string);
        expect(withFile?.hash).not.toBe(without?.hash as string);
    });
});

describe("submitPurchaseOrder with the signed document", () => {
    const actor = { ...publisher, perms: [...publisher.perms] };

    test("AC9: the setting off without a document gives 422 SIGNED_DOCUMENT_REQUIRED and no effect", async () => {
        setFlag(false);
        const po = await draft();
        await expect(submitPurchaseOrder(po.slug, { expected_version: po.version, idempotency_key: crypto.randomUUID() }, actor, actor.email))
            .rejects.toMatchObject({ statusCode: 422, code: "SIGNED_DOCUMENT_REQUIRED" });
        expect((await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: po.slug } })).status).toBe("DRAFT");
        expect(await prisma.purchaseApproval.count({ where: { purchase_order_id: po.id } })).toBe(0);
        expect(putSpy).not.toHaveBeenCalled();
    });

    test("AC9: the setting off with a document gives ORDERED, the active PUBLISH document, and the APPROVED row key", async () => {
        setFlag(false);
        const po = await draft();
        const { data, replayed } = await submitPurchaseOrder(po.slug, { expected_version: po.version, idempotency_key: crypto.randomUUID() }, actor, actor.email, fixtureSignedDocument());
        expect(replayed).toBe(false);
        expect(data.status).toBe("ORDERED");
        const rows = await prisma.purchaseOrderSignedDocument.findMany({ where: { po_id: po.id } });
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({ source: "PUBLISH", is_active: true, revision_no: 0, sha256: fixtureSignedDocument().sha256 });
        const change = await prisma.purchaseOrderChange.findFirstOrThrow({ where: { po_id: po.id, type: "APPROVED" } });
        expect(change.after).toMatchObject({ signed_document_slug: rows[0]?.slug });
    });

    test("the setting on with a document gives 400 SIGNED_DOCUMENT_NOT_EXPECTED before any put", async () => {
        setFlag(true);
        const po = await draft();
        await expect(submitPurchaseOrder(po.slug, { expected_version: po.version, idempotency_key: crypto.randomUUID() }, actor, actor.email, fixtureSignedDocument()))
            .rejects.toMatchObject({ statusCode: 400, code: "SIGNED_DOCUMENT_NOT_EXPECTED" });
        expect(putSpy).not.toHaveBeenCalled();
        expect((await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: po.slug } })).status).toBe("DRAFT");
    });

    test("a refusal after the put deletes the object (stale version)", async () => {
        setFlag(false);
        const po = await draft();
        await expect(submitPurchaseOrder(po.slug, { expected_version: po.version + 5, idempotency_key: crypto.randomUUID() }, actor, actor.email, fixtureSignedDocument()))
            .rejects.toMatchObject({ statusCode: 409 });
        expect(await prisma.purchaseOrderSignedDocument.count({ where: { po_id: po.id } })).toBe(0);
        expect(deleteSpy).toHaveBeenCalledTimes(putSpy.mock.calls.length);
    });
});
