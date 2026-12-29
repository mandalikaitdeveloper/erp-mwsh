import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { env } from "../../../config/env.js";
import { submitPurchaseOrder } from "../../../modules/application/purchase/po/approval/approval.service.js";
import type { RequestUser } from "../../../types/index.js";
import { useApprovalRelease } from "../../fixtures/recommendation-release.js";
import { createSigner, type SignerFixture } from "../../forecast/sign-off/sign-off.fixtures.js";
import { discontinueUnit } from "../../forecast/sign-off/recommendation-flow.fixtures.js";
import { postJson, tokenFor } from "../../forecast/sign-off/sign-off.route-helpers.js";
import { approveWithFixtureDocument as approvePurchaseOrder, completeDraftForGate } from "./po-gate.fixture.js";
import { createSupplier } from "./candidates/prodev-source.fixture.js";
import { APPROVE_URL, cleanupDeleteFlow } from "./recommendation-approval/recommendation-approval.delete.fixtures.js";
import { only, waitingUnit } from "./recommendation-approval/recommendation-approval.fixtures.js";

// T39 (be-approve): the commercial approval of a Recommendation Draft PO writes the `PO_ALLOCATED` rows (BR22, BR25, A29,
// docs/modules/forecast/recommendation-approval/flow.md step 6.3): one `rm_work_order_changes` row per allocation with the unit
// identity, and one `PO_ALLOCATED` unit event per PO and unit. Both publish paths call `publishLockedPurchaseOrder`: the approve
// (flag on) and the submit with the flag off. Units are Discontinue units of 2086, far from the periods of the other files.
const YEAR = 2086;

const originalFlag = env.PURCHASE_PO_APPROVAL_ENABLED;
const setFlag = (enabled: boolean): void => {
    (env as { PURCHASE_PO_APPROVAL_ENABLED: boolean }).PURCHASE_PO_APPROVAL_ENABLED = enabled;
};
const buyer = (email: string): RequestUser => ({ id: crypto.randomUUID(), role: "staff", perms: ["purchase:po:local:order", "purchase:po:local:publish"], email, is_system: false });
const approverOf = (email: string): RequestUser => ({ id: crypto.randomUUID(), role: "staff", perms: ["purchase:po:local:approve"], email, is_system: false });
const BUYER = buyer("t39-buyer@test.local");
const APPROVER = approverOf("t39-approver@test.local");

let manager: SignerFixture;
let approveToken: string;

async function cleanup() {
    await prisma.purchaseOrderDecisionRequest.deleteMany({ where: { po: { supplier: { slug: { startsWith: "prdv-t15-" } } } } });
    await prisma.rMWorkOrderChange.deleteMany({ where: { type: "PO_ALLOCATED", created_by: BUYER.email } });
    await prisma.rMWorkOrderChange.deleteMany({ where: { type: "PO_ALLOCATED", created_by: APPROVER.email } });
    await prisma.recommendationUnitEvent.deleteMany({ where: { event_type: "PO_ALLOCATED", actor_email: { in: [BUYER.email, APPROVER.email] } } });
    await cleanupDeleteFlow();
}
// The cleanup removes every "@wosg.test" account, so the signer is made again after it for each test.
beforeEach(async () => {
    await cleanup();
    setFlag(true);
    manager = await createSigner("pr-manager");
    approveToken = await tokenFor(manager, ["forecast:rm:approve"]);
});
afterAll(async () => {
    setFlag(originalFlag);
    await cleanup();
});

type ItemsOfUnit = number;
/** A Draft PO that a real approve made: one Discontinue unit per entry of `units` (month, number of items), one supplier. */
async function recommendationDraft(units: ReadonlyArray<{ month: number; items: ItemsOfUnit }>) {
    const supplier = await createSupplier("p", "LOCAL");
    const entries = [];
    for (const unit of units) {
        const ready = await waitingUnit(discontinueUnit(unit.month, YEAR), Array.from({ length: unit.items }, (_, index) => ({ suffix: `P${unit.month}${index}`, quantity: 5, supplierId: supplier.id })));
        entries.push(ready.entry);
    }
    // One request: the units of one supplier merge into one Draft PO.
    const res = await postJson(APPROVE_URL, { idempotency_key: crypto.randomUUID(), grouping: "MERGE", units: entries }, approveToken);
    if (res.status !== 200) throw new Error(`The approve answered ${res.status}`);
    const pos = await prisma.purchaseOrder.findMany({ where: { supplier_id: supplier.id }, orderBy: { created_at: "asc" } });
    return { supplier, pos };
}

type PublishPath = "approve" | "flag-off submit";
/** Publishes a Draft PO through the path and returns the key of the last decision (for a replay). */
async function publish(slug: string, path: PublishPath, key: string = crypto.randomUUID()) {
    await completeDraftForGate(slug);
    const version = (await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug }, select: { version: true } })).version;
    if (path === "flag-off submit") {
        setFlag(false);
        const done = await submitPurchaseOrder(slug, { expected_version: version, idempotency_key: key }, BUYER, BUYER.email);
        return { key, actor: BUYER, version, done };
    }
    const submitted = await submitPurchaseOrder(slug, { expected_version: version, idempotency_key: crypto.randomUUID() }, BUYER, BUYER.email);
    const done = await approvePurchaseOrder(slug, { expected_version: submitted.data.version, idempotency_key: key }, APPROVER, APPROVER.email);
    return { key, actor: APPROVER, version: submitted.data.version, done };
}

const allocatedRows = (poSlug: string) => prisma.rMWorkOrderChange.findMany({ where: { type: "PO_ALLOCATED", after: { path: ["po_slug"], equals: poSlug } }, orderBy: { work_order_id: "asc" } });
const allocatedEvents = (poSlug: string) => prisma.recommendationUnitEvent.findMany({ where: { event_type: "PO_ALLOCATED", po_slug: poSlug }, orderBy: [{ month: "asc" }, { id: "asc" }] });

for (const path of ["approve", "flag-off submit"] as const) {
    describe(`the PO_ALLOCATED rows of the ${path} (BR22, BR25, A29)`, () => {
        useApprovalRelease();

        // AC32 (the activity log) belongs to the route tests that read the log: `recommendation-approval.approve.route.test.ts` and
        // `po.draft-delete-recommendation.test.ts`. This test reads the stored rows only (A3-R1-F8).
        test("P3-R3-F12: Given a PO with two allocations of one unit, when it is published, then two WO change rows with the unit identity and one PO_ALLOCATED unit event", async () => {
            const { pos, supplier } = await recommendationDraft([{ month: 1, items: 2 }]);
            const po = only(pos);
            const allocations = await prisma.pOWorkOrderAllocation.findMany({ where: { po_item: { po_id: po.id } }, include: { work_order: true, po_item: { select: { item_id: true } } }, orderBy: { work_order_id: "asc" } });
            expect(allocations).toHaveLength(2);
            const approverRow = await prisma.recommendationSignOff.findFirstOrThrow({ where: { role: "APPROVER", signer_email: manager.email } });

            const { actor } = await publish(po.slug, path);

            const published = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.id } });
            expect(published.status).toBe("ORDERED");
            const rows = await allocatedRows(po.slug);
            expect(rows).toHaveLength(2);
            for (const [index, row] of rows.entries()) {
                const allocation = allocations[index]!;
                expect(row).toMatchObject({
                    work_order_id: allocation.work_order_id, item_id: allocation.work_order.item_id, month: 1, year: YEAR, created_by: actor.email,
                    unit_scope: "DISCONTINUE", unit_planning_group: null, unit_prodev_projection_id: null,
                });
                expect(row.after).toMatchObject({ po_slug: po.slug, supplier_slug: supplier.slug, item_id: allocation.po_item.item_id, allocated_qty: 5 });
            }
            const events = await allocatedEvents(po.slug);
            expect(events).toHaveLength(1);
            expect(events[0]).toMatchObject({
                scope: "DISCONTINUE", planning_group: null, prodev_projection_id: null, month: 1, year: YEAR, actor_email: actor.email,
                sign_off_id: approverRow.id, po_slug: po.slug, po_number: published.po_number, supplier_name: supplier.name, work_order_id: null, note: null,
            });
            expect(published.po_number).not.toBeNull();
        });

        test("P3-R3-F12: Given a PO with allocations of two units, when it is published, then one PO_ALLOCATED event per unit, each with its own APPROVER row", async () => {
            const { pos } = await recommendationDraft([{ month: 1, items: 1 }, { month: 2, items: 1 }]);
            const po = only(pos);
            const approvers = await prisma.recommendationSignOff.findMany({ where: { role: "APPROVER", signer_email: manager.email }, orderBy: { month: "asc" } });

            await publish(po.slug, path);

            const events = await allocatedEvents(po.slug);
            expect(events.map((event) => [event.scope, event.month, event.year, event.sign_off_id])).toEqual([
                ["DISCONTINUE", 1, YEAR, approvers[0]!.id],
                ["DISCONTINUE", 2, YEAR, approvers[1]!.id],
            ]);
            expect(await allocatedRows(po.slug)).toHaveLength(2);
        });

        test("A29: Given an allocation without a Recommendation link, when the PO is published, then its WO change row keeps the unit identity and no unit event exists", async () => {
            const { pos } = await recommendationDraft([{ month: 1, items: 1 }]);
            const po = only(pos);
            await prisma.pOWorkOrderAllocation.updateMany({ where: { po_item: { po_id: po.id } }, data: { recommendation_sign_off_id: null, work_order_priority: null } });

            await publish(po.slug, path);

            const rows = await allocatedRows(po.slug);
            expect(rows).toHaveLength(1);
            expect(rows[0]).toMatchObject({ unit_scope: "DISCONTINUE", unit_planning_group: null, unit_prodev_projection_id: null, month: 1, year: YEAR });
            expect(await allocatedEvents(po.slug)).toHaveLength(0);
        });

        test("T08: Given a published PO, when the same decision is sent again or the PO is decided a second time, then no row is added", async () => {
            const { pos } = await recommendationDraft([{ month: 1, items: 2 }]);
            const po = only(pos);
            const first = await publish(po.slug, path);
            const rowsBefore = [(await allocatedRows(po.slug)).length, (await allocatedEvents(po.slug)).length];
            expect(rowsBefore).toEqual([2, 1]);
            const published = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.id } });

            const replay = path === "approve"
                ? await approvePurchaseOrder(po.slug, { expected_version: first.version, idempotency_key: first.key }, APPROVER, APPROVER.email)
                : await submitPurchaseOrder(po.slug, { expected_version: first.version, idempotency_key: first.key }, BUYER, BUYER.email);
            const secondCall = path === "approve"
                ? approvePurchaseOrder(po.slug, { expected_version: published.version, idempotency_key: crypto.randomUUID() }, APPROVER, APPROVER.email)
                : submitPurchaseOrder(po.slug, { expected_version: published.version, idempotency_key: crypto.randomUUID() }, BUYER, BUYER.email);

            expect(replay.replayed).toBe(true);
            await expect(secondCall).rejects.toMatchObject({ statusCode: 409 });
            expect([(await allocatedRows(po.slug)).length, (await allocatedEvents(po.slug)).length]).toEqual(rowsBefore);
        });
    });
}
