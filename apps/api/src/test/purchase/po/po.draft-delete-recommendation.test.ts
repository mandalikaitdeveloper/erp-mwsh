import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { ResponseRecommendationApproveSchema } from "@erp/shared/forecast/recommendation/recommendation-approval.schema";
import prisma from "../../../config/prisma.js";
import { useApprovalRelease } from "../../fixtures/recommendation-release.js";
import { discontinueUnit } from "../../forecast/sign-off/recommendation-flow.fixtures.js";
import { dataOf, postJson, tokenFor } from "../../forecast/sign-off/sign-off.route-helpers.js";
import { createSigner, type SignerFixture } from "../../forecast/sign-off/sign-off.fixtures.js";
import { createSupplier } from "./candidates/prodev-source.fixture.js";
import { APPROVE_URL, cleanupDeleteFlow, deleteDraftRequest, makeRecommendationDraft } from "./recommendation-approval/recommendation-approval.delete.fixtures.js";
import { only, waitingUnit } from "./recommendation-approval/recommendation-approval.fixtures.js";

// T38 (be-approve): the draft delete of a Draft PO that the approve made (BR17, BR22, BR25): the reason rule, the
// `DRAFT_PO_DELETED` rows, and the activity log per unit (docs/modules/forecast/recommendation-approval/flow.md → Lock order).
// The lock order and the race are in `recommendation-approval/recommendation-approval.delete.lock.test.ts`.
// Units are Discontinue units of 2085, far from the periods of the other files.
const YEAR = 2085;

let manager: SignerFixture;
let purchaser: SignerFixture;
let approveToken: string;
let deleteToken: string;

// The cleanup removes every "@wosg.test" account, so the signers are made again after it for each test.
beforeEach(async () => {
    await cleanupDeleteFlow();
    manager = await createSigner("rd-manager");
    purchaser = await createSigner("rd-purchaser");
    approveToken = await tokenFor(manager, ["forecast:rm:approve"]);
    deleteToken = await tokenFor(purchaser, ["purchase:po:local:delete"]);
});
afterAll(cleanupDeleteFlow);

const deleteDraft = (slug: string, body: Record<string, unknown>) => deleteDraftRequest(slug, body, deleteToken);
const recommendationDraft = (months: number[]) => makeRecommendationDraft({ year: YEAR, months, approveToken });

const deletedEvents = () => prisma.recommendationUnitEvent.findMany({
    where: { event_type: "DRAFT_PO_DELETED", actor_email: { endsWith: "@wosg.test" } },
    orderBy: [{ month: "asc" }, { id: "asc" }],
});
const logsOf = (signer: SignerFixture) => prisma.loggingActivity.findMany({ where: { email: signer.email }, orderBy: { id: "asc" } });

describe("the reason rule (BR17, AC24, AB6)", () => {
    useApprovalRelease();

    test("AC24, AB6: Given a Draft PO that holds a Recommendation line, when Purchase deletes it without a reason or with a null reason, then 400 and the draft, its allocations, and the log stay as they were", async () => {
        const { po } = await recommendationDraft([1]);
        const logsBefore = (await logsOf(purchaser)).length;

        const missing = await deleteDraft(po.slug, { expected_version: po.version });
        const nullReason = await deleteDraft(po.slug, { expected_version: po.version, reason: null });

        expect(missing.status).toBe(400);
        expect(nullReason.status).toBe(400);
        expect(await prisma.purchaseOrder.count({ where: { id: po.id } })).toBe(1);
        expect(await prisma.pOWorkOrderAllocation.count({ where: { po_item: { po_id: po.id } } })).toBe(1);
        expect(await prisma.purchaseOrderDeletionAudit.count({ where: { purchase_order_id: po.id } })).toBe(0);
        expect(await deletedEvents()).toHaveLength(0);
        expect(await logsOf(purchaser)).toHaveLength(logsBefore);
    });

    test("AC41, AC47: Given the same Draft PO, when Purchase deletes it with a reason, then 200, the draft is gone, and the audit row keeps the reason", async () => {
        const { po } = await recommendationDraft([1]);

        const res = await deleteDraft(po.slug, { expected_version: po.version, reason: "Harga berubah" });

        expect(res.status).toBe(200);
        expect(await dataOf(res)).toEqual({ deleted_slug: po.slug, matched_version: po.version });
        expect(await prisma.purchaseOrder.count({ where: { id: po.id } })).toBe(0);
        expect(await prisma.pOWorkOrderAllocation.count({ where: { po_item: { po_id: po.id } } })).toBe(0);
        expect(await prisma.purchaseOrderDeletionAudit.findFirstOrThrow({ where: { po_slug: po.slug } })).toMatchObject({ reason: "Harga berubah", actor_email: purchaser.email });
        expect(await deletedEvents()).toMatchObject([{ po_slug: po.slug, note: "Harga berubah", actor_email: purchaser.email }]);
    });

    test("AC36: Given a PO that went back from PENDING_APPROVAL to DRAFT, then a delete in PENDING_APPROVAL answers 422 (only a draft is deleted) and the delete of the draft with a reason works", async () => {
        const { po } = await recommendationDraft([1]);
        await prisma.purchaseOrder.update({ where: { id: po.id }, data: { status: "PENDING_APPROVAL" } });

        const pending = await deleteDraft(po.slug, { expected_version: po.version, reason: "Salah supplier" });

        expect(pending.status).toBe(422);
        expect(await prisma.purchaseOrder.count({ where: { id: po.id } })).toBe(1);
        expect(await deletedEvents()).toHaveLength(0);
        await prisma.purchaseOrder.update({ where: { id: po.id }, data: { status: "DRAFT" } });
        const released = await deleteDraft(po.slug, { expected_version: po.version, reason: "Salah supplier" });

        expect(released.status).toBe(200);
        expect(await deletedEvents()).toHaveLength(1);
    });
});

describe("the DRAFT_PO_DELETED rows and the activity log (BR22, BR25, AC32, AB6)", () => {
    useApprovalRelease();

    test("AC32, AC41: Given a Draft PO that holds lines of two units, when Purchase deletes it with a reason, then two DRAFT_PO_DELETED rows and two activity log rows, one per unit, each with the actor, the reason, and the reference", async () => {
        const { po, supplier } = await recommendationDraft([1, 2]);
        const approvers = await prisma.recommendationSignOff.findMany({ where: { role: "APPROVER", signer_email: manager.email }, orderBy: { month: "asc" } });

        const res = await deleteDraft(po.slug, { expected_version: po.version, reason: "Pesanan dibatalkan" });

        expect(res.status).toBe(200);
        const events = await deletedEvents();
        expect(events).toHaveLength(2);
        expect(events.map((event) => [event.scope, event.month, event.year, event.sign_off_id])).toEqual([
            ["DISCONTINUE", 1, YEAR, approvers[0]!.id],
            ["DISCONTINUE", 2, YEAR, approvers[1]!.id],
        ]);
        for (const event of events) {
            expect(event).toMatchObject({ po_slug: po.slug, supplier_name: supplier.name, actor_email: purchaser.email, note: "Pesanan dibatalkan", work_order_id: null });
            expect(Date.now() - event.occurred_at.getTime()).toBeLessThan(60_000);
        }
        const logs = await logsOf(purchaser);
        expect(logs).toHaveLength(2);
        expect(logs.map((log) => log.activity)).toEqual(["DELETE", "DELETE"]);
        expect(logs[0]!.description).toContain("01/2085");
        expect(logs[1]!.description).toContain("02/2085");
        for (const log of logs) {
            expect(log.description).toContain(po.slug);
            expect(log.description).toContain("Pesanan dibatalkan");
            expect(log.email).toBe(purchaser.email);
            expect(Date.now() - log.created_at.getTime()).toBeLessThan(60_000);
        }
    });

    test("PW4: Given a draft with a legacy allocation or with no allocation, when Purchase deletes it, then exactly one DELETE log row names the PO slug and no DRAFT_PO_DELETED row exists", async () => {
        for (const variant of ["legacy allocation", "no allocation"] as const) {
            await cleanupDeleteFlow();
            manager = await createSigner("rd-manager");
            purchaser = await createSigner("rd-purchaser");
            approveToken = await tokenFor(manager, ["forecast:rm:approve"]);
            deleteToken = await tokenFor(purchaser, ["purchase:po:local:delete"]);
            const { po } = await recommendationDraft([1]);
            // An ordinary draft holds no Recommendation allocation: the link and the Priority snapshot are both null (pair CHECK).
            if (variant === "legacy allocation") {
                await prisma.pOWorkOrderAllocation.updateMany({ where: { po_item: { po_id: po.id } }, data: { recommendation_sign_off_id: null, work_order_priority: null } });
            } else {
                await prisma.pOWorkOrderAllocation.deleteMany({ where: { po_item: { po_id: po.id } } });
            }

            const res = await deleteDraft(po.slug, { expected_version: po.version });

            expect(res.status).toBe(200);
            expect(await deletedEvents()).toHaveLength(0);
            const logs = await logsOf(purchaser);
            expect(logs).toHaveLength(1);
            expect(logs[0]).toMatchObject({ activity: "DELETE" });
            expect(logs[0]!.description).toContain(po.slug);
        }
    });
});

describe("the idempotent approve after a delete (AC16c)", () => {
    useApprovalRelease();

    test("AC16c: Given an approve that committed and a delete of its Draft PO, when the same request is sent again, then 200 with replayed true and all the slugs, and nothing is created", async () => {
        const supplier = await createSupplier("d", "LOCAL");
        const ready = await waitingUnit(discontinueUnit(1, YEAR), [{ suffix: "K1", quantity: 5, supplierId: supplier.id }]);
        const body = { idempotency_key: crypto.randomUUID(), units: [ready.entry] };
        const first = ResponseRecommendationApproveSchema.parse(await dataOf(await postJson(APPROVE_URL, body, approveToken)));
        const po = only(await prisma.purchaseOrder.findMany({ where: { supplier_id: supplier.id } }));
        const deleted = await deleteDraft(po.slug, { expected_version: po.version, reason: "Salah input" });
        expect(deleted.status).toBe(200);
        const rowsBefore = {
            pos: await prisma.purchaseOrder.count(), events: await prisma.recommendationUnitEvent.count(),
            requests: await prisma.recommendationActionRequest.count({ where: { idempotency_scope: { startsWith: "recommendation:approve:" } } }),
        };

        const again = await postJson(APPROVE_URL, body, approveToken);

        expect(again.status).toBe(200);
        const replay = ResponseRecommendationApproveSchema.parse(await dataOf(again));
        expect(replay).toEqual({ ...first, replayed: true });
        expect(replay.results[0]!.draft_pos.map((row) => row.po_slug)).toEqual([po.slug]);
        expect({
            pos: await prisma.purchaseOrder.count(), events: await prisma.recommendationUnitEvent.count(),
            requests: await prisma.recommendationActionRequest.count({ where: { idempotency_scope: { startsWith: "recommendation:approve:" } } }),
        }).toEqual(rowsBefore);
    });
});
