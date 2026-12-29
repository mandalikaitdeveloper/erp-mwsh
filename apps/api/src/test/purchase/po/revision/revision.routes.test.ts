import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import app from "../../../../app.js";
import prisma from "../../../../config/prisma.js";
import { encryptAccess } from "../../../../lib/paseto.js";
import * as s3Lib from "../../../../lib/s3.js";
import { amendPurchaseOrder } from "../../../../modules/application/purchase/po/amend/amend.service.js";
import { cleanupUnitFixtures } from "../../../forecast/sign-off/sign-off.fixtures.js";
import { actAsTokenFor, cleanupActAsPair, codeOf, createActAsPair, endActAs } from "../../../forecast/sign-off/sign-off.route-helpers.js";
import { signedFile } from "../../../fixtures/signed-document.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../../setup.js";
import { poItemFixture } from "../po-item.fixture.js";
import { cleanupItemQcPos, ITEM_QC_ACTOR, seedItemOrderedPo, type ItemQcPo } from "../po-item-qc.fixture.js";
import type { RequestUser } from "../../../../types/index.js";

// T36 (be-revision, BR21, BR27, BR29; AC29 route, AC37 revision writes, AC42 403, AB1, AB2, AB5): the revision routes under
// `/:slug/revisions`: the two reads, approve (multipart), return, and withdraw. The service rules have their own tests
// (`revision.decide.test.ts`); this file proves the middleware order, the keys, the body limits, the strict bodies, and the logs.
// bun test --serial src/test/purchase/po/revision/revision.routes.test.ts

const REQUESTER = "revrt-requester@test.local";
const APPROVER = "revrt-approver@test.local";
const OTHER = "revrt-other@test.local";
const fixture = poItemFixture("PIQC-");
const requester: RequestUser = { id: "revrt-requester", role: "staff", perms: [], email: REQUESTER, is_system: true };
const putSpy = spyOn(s3Lib, "putObject").mockImplementation(async () => {});
const deleteSpy = spyOn(s3Lib, "deleteObject").mockImplementation(async () => {});
afterAll(() => { putSpy.mockRestore(); deleteSpy.mockRestore(); });

const tokens = { read: "", approve: "", requesterAmend: "", amendOnly: "", orderOnly: "", noKeys: "", importApprove: "", importRead: "" };
const staff = (perms: string[], email: string) => encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email });
beforeAll(async () => {
    tokens.read = await staff(["purchase:po:local:read"], OTHER);
    tokens.approve = await staff(["purchase:po:local:approve", "purchase:po:local:read"], APPROVER);
    tokens.requesterAmend = await staff(["purchase:po:local:amend", "purchase:po:local:read"], REQUESTER);
    tokens.amendOnly = await staff(["purchase:po:local:amend"], OTHER);
    tokens.orderOnly = await staff(["purchase:po:local:order"], OTHER);
    tokens.noKeys = await staff([], OTHER);
    tokens.importApprove = await staff(["purchase:po:import:approve"], APPROVER);
    tokens.importRead = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "staff", perms: ["purchase:po:import:read"], is_system: false, email: OTHER });
});

const mine = { po: { supplier: { code: { startsWith: "PIQC-S-" } } } };
async function cleanup(): Promise<void> {
    await prisma.purchaseOrderDecisionRequest.deleteMany({ where: mine });
    await prisma.purchaseOrderSignedDocument.deleteMany({ where: mine });
    await prisma.purchaseTrackingPoEta.deleteMany({ where: mine });
    await prisma.purchaseOrderChange.deleteMany({ where: mine });
    await prisma.purchaseOrderRevision.deleteMany({ where: mine });
    await prisma.pOWorkOrderAllocation.deleteMany({ where: { po_item: mine } });
    await prisma.purchaseOrderCharge.deleteMany({ where: mine });
    await prisma.purchaseOrderPaymentTerm.deleteMany({ where: mine });
    await cleanupItemQcPos();
    await cleanupUnitFixtures();
    await prisma.loggingActivity.deleteMany({ where: { email: { in: [REQUESTER, APPROVER, OTHER, ITEM_QC_ACTOR] } } });
}
beforeEach(async () => {
    await cleanup();
    putSpy.mockClear();
    deleteSpy.mockClear();
});
afterEach(cleanup);
afterAll(cleanup);

const key = () => crypto.randomUUID();
/** An ORDERED item PO of one line: 1,000 at 10,000. */
async function seed(): Promise<ItemQcPo> {
    const po = await seedItemOrderedPo([1000]);
    await prisma.purchaseOrderItem.update({ where: { id: po.po_item_ids[0]! }, data: { unit_price: 10000, unit_price_idr: 10000, line_total: 10_000_000, line_total_idr: 10_000_000 } });
    await prisma.purchaseOrder.update({
        where: { id: po.po_id },
        data: { subtotal_amount: 10_000_000, subtotal_amount_idr: 10_000_000, total_amount: 10_000_000, total_amount_idr: 10_000_000, supplier_payable_amount: 10_000_000, supplier_payable_amount_idr: 10_000_000 },
    });
    return po;
}
const priceBody = (po: ItemQcPo, price: number) => ({ expected_version: 1, reason: "Harga turun", idempotency_key: key(), items: [{ item_slug: po.po_item_slugs[0]!, unit_price: price }] }) as Parameters<typeof amendPurchaseOrder>[1];
/** A waiting `AMEND` revision of the requester; returns the revision slug. */
async function waiting(po: ItemQcPo, price = 9000): Promise<string> {
    const result = await amendPurchaseOrder(po.po_slug, priceBody(po, price), requester, REQUESTER);
    expect(result.data.revision_outcome?.status).toBe("PENDING");
    return result.data.revision_outcome!.revision_slug;
}

const base = (po: ItemQcPo) => `/api/app/purchase/po/${po.po_slug}/revisions`;
const auth = (token: string | null): Record<string, string> => (token === null ? {} : { Authorization: `Bearer ${token}` });
const get = (token: string | null, path: string) => app.request(path, { headers: auth(token) });
const postJson = (token: string | null, path: string, body: unknown) =>
    app.request(path, { method: "POST", headers: { "content-type": "application/json", ...auth(token) }, body: JSON.stringify(body) });
const postForm = (token: string | null, path: string, build: (form: FormData) => void) => {
    const form = new FormData();
    build(form);
    return app.request(path, { method: "POST", headers: auth(token), body: form });
};
const approveForm = (token: string | null, path: string, extra: { file?: File | null; fileB?: File | null; key?: string; parts?: Record<string, string> } = {}) =>
    postForm(token, `${path}/approve`, (form) => {
        form.append("idempotency_key", extra.key ?? key());
        if (extra.file !== null) form.append("document", extra.file ?? signedFile("pdf", { size: 200 }));
        if (extra.fileB) form.append("document_b", extra.fileB);
        for (const [name, value] of Object.entries(extra.parts ?? {})) form.append(name, value);
    });
const revisionRow = (slug: string) => prisma.purchaseOrderRevision.findUniqueOrThrow({ where: { slug } });
const logs = (email: string) => prisma.loggingActivity.count({ where: { email } });
const poVersion = async (po: ItemQcPo) => (await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.po_id }, select: { version: true } })).version;

describe("401 and 403 first", () => {
    test("401 on every route without a token", async () => {
        const po = await seed();
        const slug = await waiting(po);
        const path = `${base(po)}/${slug}`;
        expect((await get(null, base(po))).status).toBe(401);
        expect((await get(null, path)).status).toBe(401);
        expect((await approveForm(null, path)).status).toBe(401);
        expect((await postJson(null, `${path}/return`, { reason: "x", idempotency_key: key() })).status).toBe(401);
        expect((await postJson(null, `${path}/withdraw`, { reason: "x", idempotency_key: key() })).status).toBe(401);
        expect(putSpy).not.toHaveBeenCalled();
        expect((await revisionRow(slug)).status).toBe("PENDING");
    });

    test("403 on the reads without a read key, and for the read key of another category", async () => {
        const po = await seed();
        const slug = await waiting(po);
        const path = `${base(po)}/${slug}`;
        for (const token of [tokens.noKeys, tokens.amendOnly, tokens.importRead]) {
            expect((await get(token, base(po))).status).toBe(403);
            expect((await get(token, path)).status).toBe(403);
        }
    });

    test("403 on approve, return, and withdraw for a token without the keys: nothing changes", async () => {
        const po = await seed();
        const slug = await waiting(po);
        const path = `${base(po)}/${slug}`;
        expect((await approveForm(tokens.read, path)).status).toBe(403);
        expect((await approveForm(tokens.importApprove, path)).status).toBe(403);
        expect((await postJson(tokens.read, `${path}/return`, { reason: "x", idempotency_key: key() })).status).toBe(403);
        expect((await postJson(tokens.noKeys, `${path}/withdraw`, { reason: "x", idempotency_key: key() })).status).toBe(403);
        expect((await postJson(tokens.approve, `${path}/withdraw`, { reason: "x", idempotency_key: key() })).status).toBe(403);
        expect(putSpy).not.toHaveBeenCalled();
        expect((await revisionRow(slug)).status).toBe("PENDING");
        expect(await logs(APPROVER)).toBe(0);
    });

    test("AC42: a user without the amend key of the category gets 403 on an AMEND row; the order key does not replace it", async () => {
        const po = await seed();
        const slug = await waiting(po);
        const res = await postJson(tokens.orderOnly, `${base(po)}/${slug}/withdraw`, { reason: "Tarik", idempotency_key: key() });
        expect(res.status).toBe(403);
        expect((await revisionRow(slug)).status).toBe("PENDING");
    });

    test("AB5: an act-as session that holds the approve key gets 403 ACT_AS_BLOCKED on approve and return", async () => {
        const po = await seed();
        const slug = await waiting(po);
        const { actor, target } = await createActAsPair(["purchase:po:local:approve"]);
        try {
            const actAsToken = await actAsTokenFor(actor, target, ["purchase:po:local:approve"]);
            const approved = await approveForm(actAsToken, `${base(po)}/${slug}`);
            expect([approved.status, await codeOf(approved)]).toEqual([403, "ACT_AS_BLOCKED"]);
            const returned = await postJson(actAsToken, `${base(po)}/${slug}/return`, { reason: "x", idempotency_key: key() });
            expect([returned.status, await codeOf(returned)]).toEqual([403, "ACT_AS_BLOCKED"]);
            expect(putSpy).not.toHaveBeenCalled();
            expect((await revisionRow(slug)).status).toBe("PENDING");
        } finally {
            await endActAs(actor);
            await cleanupActAsPair();
        }
    });

    test("AB1: the requester who holds the approve key gets 403 on approve and return: nothing changes", async () => {
        const po = await seed();
        const slug = await waiting(po);
        const both = await staff(["purchase:po:local:approve", "purchase:po:local:amend"], REQUESTER);
        const loggedBefore = await logs(REQUESTER);
        expect((await approveForm(both, `${base(po)}/${slug}`)).status).toBe(403);
        expect((await postJson(both, `${base(po)}/${slug}/return`, { reason: "x", idempotency_key: key() })).status).toBe(403);
        expect(putSpy).not.toHaveBeenCalled();
        expect((await revisionRow(slug)).status).toBe("PENDING");
        expect(await logs(REQUESTER)).toBe(loggedBefore);
    });
});

describe("reads", () => {
    test("the list and the one-row read answer 200 under /:slug/revisions, not the PO detail", async () => {
        const po = await seed();
        const slug = await waiting(po);
        const list = await get(tokens.read, base(po));
        expect(list.status).toBe(200);
        const listBody = (await list.json()) as { data: { items: Array<{ slug: string; status: string }> } };
        expect(listBody.data.items.map((row) => [row.slug, row.status])).toEqual([[slug, "PENDING"]]);
        const one = await get(tokens.read, `${base(po)}/${slug}`);
        expect(one.status).toBe(200);
        const oneBody = (await one.json()) as { data: { slug: string; changes: unknown[]; viewer_can_decide: boolean } };
        expect(oneBody.data.slug).toBe(slug);
        expect(oneBody.data.changes.length).toBeGreaterThan(0);
        expect(await logs(OTHER)).toBe(0);
    });

    test("404 for an unknown PO and an unknown revision", async () => {
        const po = await seed();
        expect((await get(tokens.read, "/api/app/purchase/po/missing-po/revisions")).status).toBe(404);
        expect((await get(tokens.read, `${base(po)}/missing-revision`)).status).toBe(404);
    });
});

describe("approve", () => {
    test("200 with one document: the revision is APPLIED, one log row, the object stored once (AC37)", async () => {
        const po = await seed();
        const slug = await waiting(po);
        const res = await approveForm(tokens.approve, `${base(po)}/${slug}`);
        expect(res.status).toBe(200);
        expect((await revisionRow(slug)).status).toBe("APPLIED");
        expect(putSpy).toHaveBeenCalledTimes(1);
        expect(await logs(APPROVER)).toBe(1);
        const log = await prisma.loggingActivity.findFirstOrThrow({ where: { email: APPROVER } });
        expect(log.description).toBe(`Revisi PO ${po.po_slug} disetujui Rev 1`);
    });

    test("AB2: the same key again returns the stored first result: no second object, no second log, one effect", async () => {
        const po = await seed();
        const slug = await waiting(po);
        const k = key();
        const first = await approveForm(tokens.approve, `${base(po)}/${slug}`, { key: k });
        const second = await approveForm(tokens.approve, `${base(po)}/${slug}`, { key: k });
        expect([first.status, second.status]).toEqual([200, 200]);
        expect(putSpy).toHaveBeenCalledTimes(1);
        expect(await logs(APPROVER)).toBe(1);
        expect(await prisma.purchaseOrderChange.count({ where: { po_id: po.po_id, type: "AMENDED" } })).toBe(1);
    });

    test("400 on an unknown text part and on a malformed key; 422 without the document", async () => {
        const po = await seed();
        const slug = await waiting(po);
        const path = `${base(po)}/${slug}`;
        expect((await approveForm(tokens.approve, path, { parts: { extra: "1" } })).status).toBe(400);
        expect((await approveForm(tokens.approve, path, { key: "not-a-uuid" })).status).toBe(400);
        expect((await approveForm(tokens.approve, path, { file: null })).status).toBe(422);
        expect(putSpy).not.toHaveBeenCalled();
        expect((await revisionRow(slug)).status).toBe("PENDING");
    });

    test("a text part named document gives 400, as in the PO approve", async () => {
        const po = await seed();
        const slug = await waiting(po);
        const res = await postForm(tokens.approve, `${base(po)}/${slug}/approve`, (form) => {
            form.append("idempotency_key", key());
            form.append("document", "text");
        });
        expect(res.status).toBe(400);
    });

    test("413 FILE_TOO_LARGE for one file above 50 MB; 413 for a body above 2 x 50 MB + 1 MB", async () => {
        const po = await seed();
        const slug = await waiting(po);
        const path = `${base(po)}/${slug}`;
        const big = await approveForm(tokens.approve, path, { file: signedFile("pdf", { size: 50 * 1024 * 1024 + 1 }) });
        expect([big.status, await codeOf(big)]).toEqual([413, "FILE_TOO_LARGE"]);
        const huge = await approveForm(tokens.approve, path, { file: signedFile("pdf", { size: 51 * 1024 * 1024 }), fileB: signedFile("pdf", { size: 51 * 1024 * 1024 }) });
        expect(huge.status).toBe(413);
        expect(putSpy).not.toHaveBeenCalled();
        expect((await revisionRow(slug)).status).toBe("PENDING");
    });

    test("400 SIGNED_DOCUMENT_NOT_EXPECTED for document_b on an AMEND", async () => {
        const po = await seed();
        const slug = await waiting(po);
        const res = await approveForm(tokens.approve, `${base(po)}/${slug}`, { fileB: signedFile("pdf", { size: 100 }) });
        expect([res.status, await codeOf(res)]).toEqual([400, "SIGNED_DOCUMENT_NOT_EXPECTED"]);
        expect(putSpy).not.toHaveBeenCalled();
    });

    test("404 for an unknown revision", async () => {
        const po = await seed();
        expect((await approveForm(tokens.approve, `${base(po)}/missing`)).status).toBe(404);
    });
});

describe("return and withdraw", () => {
    test("return 200: the revision is RETURNED with the reason, the version stays, one log row; the same key replays without a log", async () => {
        const po = await seed();
        const slug = await waiting(po);
        const version = await poVersion(po);
        const k = key();
        const first = await postJson(tokens.approve, `${base(po)}/${slug}/return`, { reason: "Harga belum sesuai", idempotency_key: k });
        expect(first.status).toBe(200);
        const second = await postJson(tokens.approve, `${base(po)}/${slug}/return`, { reason: "Harga belum sesuai", idempotency_key: k });
        expect(second.status).toBe(200);
        const row = await revisionRow(slug);
        expect([row.status, row.close_reason]).toEqual(["RETURNED", "Harga belum sesuai"]);
        expect(await poVersion(po)).toBe(version);
        expect(await logs(APPROVER)).toBe(1);
        const log = await prisma.loggingActivity.findFirstOrThrow({ where: { email: APPROVER } });
        expect(log.description).toBe(`Revisi PO ${po.po_slug} dikembalikan`);
    });

    test("withdraw 200 by the requester: WITHDRAWN, one log row; a replay writes nothing more (AC37, AB2)", async () => {
        const po = await seed();
        const slug = await waiting(po);
        const k = key();
        const loggedBefore = await logs(REQUESTER);
        const first = await postJson(tokens.requesterAmend, `${base(po)}/${slug}/withdraw`, { reason: "Salah input", idempotency_key: k });
        const second = await postJson(tokens.requesterAmend, `${base(po)}/${slug}/withdraw`, { reason: "Salah input", idempotency_key: k });
        expect([first.status, second.status]).toEqual([200, 200]);
        const row = await revisionRow(slug);
        expect([row.status, row.close_reason]).toEqual(["WITHDRAWN", "Salah input"]);
        expect(await logs(REQUESTER)).toBe(loggedBefore + 1);
        const log = await prisma.loggingActivity.findFirstOrThrow({ where: { email: REQUESTER }, orderBy: { id: "desc" } });
        expect(log.description).toBe(`Revisi PO ${po.po_slug} ditarik (AMEND)`);
    });

    test("AC42: another holder of the amend key withdraws; an approved revision answers 409 PO_REVISION_NOT_PENDING", async () => {
        const po = await seed();
        const slug = await waiting(po);
        const other = await staff(["purchase:po:local:amend"], OTHER);
        expect((await postJson(other, `${base(po)}/${slug}/withdraw`, { reason: "Tarik", idempotency_key: key() })).status).toBe(200);
        const second = await waiting(po, 8000);
        expect((await approveForm(tokens.approve, `${base(po)}/${second}`)).status).toBe(200);
        const late = await postJson(tokens.requesterAmend, `${base(po)}/${second}/withdraw`, { reason: "Terlambat", idempotency_key: key() });
        expect([late.status, await codeOf(late)]).toEqual([409, "PO_REVISION_NOT_PENDING"]);
        expect((await revisionRow(second)).status).toBe("APPLIED");
    });

    test.each([
        ["a missing reason", { idempotency_key: key() }],
        ["a null reason", { reason: null, idempotency_key: key() }],
        ["a blank reason", { reason: "   ", idempotency_key: key() }],
        ["501 characters", { reason: "a".repeat(501), idempotency_key: key() }],
        ["an unknown key", { reason: "x", idempotency_key: key(), extra: 1 }],
        ["a malformed idempotency key", { reason: "x", idempotency_key: "nope" }],
    ])("400 on %s for return and withdraw: nothing changes", async (_name, body) => {
        const po = await seed();
        const slug = await waiting(po);
        const loggedBefore = await logs(REQUESTER);
        expect((await postJson(tokens.approve, `${base(po)}/${slug}/return`, body)).status).toBe(400);
        expect((await postJson(tokens.requesterAmend, `${base(po)}/${slug}/withdraw`, body)).status).toBe(400);
        expect((await revisionRow(slug)).status).toBe("PENDING");
        expect(await logs(APPROVER)).toBe(0);
        expect(await logs(REQUESTER)).toBe(loggedBefore);
    });

    test("the 500-character reason passes", async () => {
        const po = await seed();
        const slug = await waiting(po);
        const res = await postJson(tokens.approve, `${base(po)}/${slug}/return`, { reason: "a".repeat(500), idempotency_key: key() });
        expect(res.status).toBe(200);
    });
});

describe("amend route", () => {
    test("AC29: a second waiting amend through the route gives 409 PO_REVISION_PENDING: nothing changes", async () => {
        const po = await seed();
        const slug = await waiting(po);
        const res = await app.request(`/api/app/purchase/po/${po.po_slug}/amend`, {
            method: "PATCH",
            headers: { "content-type": "application/json", ...auth(tokens.requesterAmend) },
            body: JSON.stringify({ ...priceBody(po, 8000), expected_version: await poVersion(po) }),
        });
        expect([res.status, await codeOf(res)]).toEqual([409, "PO_REVISION_PENDING"]);
        expect(await prisma.purchaseOrderRevision.count({ where: { po_id: po.po_id } })).toBe(1);
        expect((await revisionRow(slug)).status).toBe("PENDING");
    });

    test("the amend route accepts split_lines, split_charges, and terms_b: the split request waits", async () => {
        const po = await seed();
        const res = await app.request(`/api/app/purchase/po/${po.po_slug}/amend`, {
            method: "PATCH",
            headers: { "content-type": "application/json", ...auth(tokens.requesterAmend) },
            body: JSON.stringify({
                expected_version: 1, reason: "Pisah kiriman", idempotency_key: key(),
                split_lines: [{ item_slug: po.po_item_slugs[0]!, quantity: 400 }],
                split_charges: [],
                terms_b: { mode: "COPY_PATTERN" },
            }),
        });
        expect(res.status).toBe(200);
        const row = await prisma.purchaseOrderRevision.findFirstOrThrow({ where: { po_id: po.po_id } });
        expect([row.type, row.status]).toEqual(["SPLIT", "PENDING"]);
    });
});
