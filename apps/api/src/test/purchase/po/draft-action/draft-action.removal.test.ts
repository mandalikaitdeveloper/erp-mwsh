import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import type { Prisma } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import {
    collectDeletedDraftSnapshot,
    removeDraftInTransaction,
} from "../../../../modules/application/purchase/po/deleted-draft/deleted-draft.service.js";
import type { RequestUser } from "../../../../types/index.js";
import { cleanupUnitFixtures } from "../../../forecast/sign-off/sign-off.fixtures.js";
import { poItemFixture } from "../po-item.fixture.js";

// T12 (be-basis, N7, BR8, D7): `removeDraftInTransaction`, the body of the draft delete, with the merge option. The merge option writes
// the deletion audit with "Digabung ke <main label>" and `snapshot.merged_into`, writes no `DRAFT_PO_DELETED` event, and needs no
// Recommendation reason. The delete option keeps the present behavior (the existing delete tests prove the rest).

const PREFIX = "DAR-";
const ACTOR = "draft-action-removal@test.local";
const SIGNER = "draft-action-removal-signer@test.local";
const SYSTEM_ACTOR: RequestUser = { id: "system", role: "staff", perms: [], email: ACTOR, is_system: true };
const fixture = poItemFixture(PREFIX);
// The sign-offs and Work Orders of this file sit in 2075, far from the periods of the other files.
const YEAR = 2075;

async function cleanup(): Promise<void> {
    await prisma.recommendationUnitEvent.deleteMany({ where: { sign_off: { signer_email: SIGNER } } });
    await prisma.purchaseOrderDeletionAudit.deleteMany({ where: { actor_email: ACTOR } });
    await fixture.cleanup();
    await prisma.recommendationSignOff.deleteMany({ where: { signer_email: SIGNER } });
    await prisma.rMWorkOrder.deleteMany({ where: { created_by: ACTOR } });
    await prisma.supplier.deleteMany({ where: { code: { startsWith: `${PREFIX}S-` } } });
    await cleanupUnitFixtures();
}
beforeAll(cleanup);
afterEach(cleanup);
afterAll(cleanup);

const inTransaction = <T>(work: (tx: Prisma.TransactionClient) => Promise<T>) => prisma.$transaction(work, { timeout: 30_000, maxWait: 10_000 });

let month = 0;
async function createSignOff(): Promise<string> {
    month = (month % 12) + 1;
    const row = await prisma.recommendationSignOff.create({
        data: {
            scope: "RM_GROUP", planning_group: "FFO", month, year: YEAR, fingerprint: "f".repeat(64), signer_account_id: "dar-signer",
            signer_email: SIGNER, signer_name: "DAR signer", role: "APPROVER",
        },
    });
    return row.id;
}

type Seeded = { poId: string; slug: string; poNumber: string | null; lineId: string };

/** A Draft PO of one line with one allocation. `recommendation` gives the allocation a sign-off; the draft has one change row. */
async function seedDraft(options: { recommendation?: boolean; supplierId?: number } = {}): Promise<Seeded> {
    const tag = crypto.randomUUID().slice(0, 8);
    const supplierId = options.supplierId ?? (await fixture.createSupplier(tag)).id;
    const item = await fixture.createItem(`${PREFIX}${tag}`);
    const po = await prisma.purchaseOrder.create({
        data: {
            slug: `${PREFIX}po-${tag}`.toLowerCase(), supplier_id: supplierId, source: "MANUAL", status: "DRAFT", currency: "IDR", exchange_rate: 1, version: 1,
            po_date: new Date(), total_amount: 10_000, total_amount_idr: 10_000, supplier_payable_amount: 10_000, supplier_payable_amount_idr: 10_000,
            created_by: ACTOR, updated_by: ACTOR,
            items: { create: [{
                slug: `${PREFIX}line-${tag}`.toLowerCase(), item_id: item.id, item_type: "RM", unit_id: item.unitId, item_unit_ratio_n: 1, item_unit_ratio_d: 1,
                rm_code_snapshot: item.sku, rm_name_snapshot: `${PREFIX}${tag}`, rm_uom_snapshot: "KG", ordered_qty: 10, cancelled_qty: 0, manual_qty: 0, unit_price: 1000,
            }] },
        },
        include: { items: { select: { id: true } } },
    });
    const lineId = po.items[0]!.id;
    const wo = await prisma.rMWorkOrder.create({
        data: { item_id: item.id, item_type: "RM", month: ((month + 1) % 12) + 1, year: YEAR, quantity: 100, status: "APPROVED", approved_by: ACTOR, approved_at: new Date(), created_by: ACTOR },
    });
    await prisma.pOWorkOrderAllocation.create({
        data: {
            work_order_id: wo.id, po_item_id: lineId, allocated_qty: 10, created_by: ACTOR,
            ...(options.recommendation ? { recommendation_sign_off_id: await createSignOff(), work_order_priority: "PRIORITY" as const } : {}),
        },
    });
    await prisma.purchaseOrderChange.create({ data: { po_id: po.id, type: "SUBMITTED", before: { status: "DRAFT" }, after: { status: "PENDING_APPROVAL" }, created_by: ACTOR } });
    return { poId: po.id, slug: po.slug, poNumber: po.po_number, lineId };
}

const MAIN = { po_id: "main-po-id", slug: "main-slug", label: "DPO-001" };
const removeInput = (seeded: Seeded, extra: { reason?: string | null } = {}) =>
    ({ slug: seeded.slug, expectedVersion: 1, reason: extra.reason ?? null, actor: SYSTEM_ACTOR, actorEmail: ACTOR });
const auditOf = (seeded: Seeded) => prisma.purchaseOrderDeletionAudit.findFirstOrThrow({ where: { po_slug: seeded.slug } });
const deletedEvents = () => prisma.recommendationUnitEvent.findMany({ where: { event_type: "DRAFT_PO_DELETED", actor_email: ACTOR } });
const draftRows = async (seeded: Seeded) => ({
    po: await prisma.purchaseOrder.count({ where: { id: seeded.poId } }),
    items: await prisma.purchaseOrderItem.count({ where: { po_id: seeded.poId } }),
    allocations: await prisma.pOWorkOrderAllocation.count({ where: { po_item: { po_id: seeded.poId } } }),
    changes: await prisma.purchaseOrderChange.count({ where: { po_id: seeded.poId } }),
});

describe("the merge option (BR8, D7)", () => {
    test("writes the audit with the merge reason and merged_into, copies the change rows into the snapshot, and deletes the draft", async () => {
        const seeded = await seedDraft();

        const result = await inTransaction((tx) => removeDraftInTransaction(tx, removeInput(seeded), { mode: "MERGE", main: MAIN }));

        const audit = await auditOf(seeded);
        expect(audit).toMatchObject({ reason: "Digabung ke DPO-001", actor_email: ACTOR, purchase_order_id: seeded.poId, po_version: 1 });
        const snapshot = audit.snapshot as { merged_into: unknown; changes: Array<{ type: string; created_by: string }>; items: unknown[] };
        expect(snapshot.merged_into).toEqual({ po_id: "main-po-id", slug: "main-slug" });
        expect(snapshot.changes).toHaveLength(1);
        expect(snapshot.changes[0]).toMatchObject({ type: "SUBMITTED", created_by: ACTOR });
        expect(snapshot.items).toHaveLength(1);
        expect(await draftRows(seeded)).toEqual({ po: 0, items: 0, allocations: 0, changes: 0 });
        expect(result).toMatchObject({ reason: "Digabung ke DPO-001", units: [] });
    });

    test("a draft with a Recommendation line needs no reason and writes no DRAFT_PO_DELETED event (D7)", async () => {
        const seeded = await seedDraft({ recommendation: true });

        const result = await inTransaction((tx) => removeDraftInTransaction(tx, removeInput(seeded, { reason: null }), { mode: "MERGE", main: MAIN }));

        expect(await auditOf(seeded)).toMatchObject({ reason: "Digabung ke DPO-001" });
        expect(await deletedEvents()).toEqual([]);
        expect(result.units).toHaveLength(1);
        expect(await draftRows(seeded)).toEqual({ po: 0, items: 0, allocations: 0, changes: 0 });
    });

    test("a snapshot that the caller collected before it moved the lines keeps those lines in the audit", async () => {
        const seeded = await seedDraft();
        const other = await seedDraft({ supplierId: (await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: seeded.poId } })).supplier_id });

        await inTransaction(async (tx) => {
            const snapshot = await collectDeletedDraftSnapshot(tx, seeded.poId);
            // The line moves to another draft (the merge does this before the removal); the allocation row goes with it.
            await tx.purchaseOrderItem.update({ where: { id: seeded.lineId }, data: { po_id: other.poId } });
            await removeDraftInTransaction(tx, removeInput(seeded), { mode: "MERGE", main: MAIN, snapshot });
        });

        expect((await auditOf(seeded)).snapshot).toMatchObject({ items: [{ id: seeded.lineId }] });
        expect(await prisma.purchaseOrderItem.count({ where: { id: seeded.lineId } })).toBe(1);
        expect(await prisma.pOWorkOrderAllocation.count({ where: { po_item_id: seeded.lineId } })).toBe(1);
    });

    test("a stale expected version answers 409 and writes nothing", async () => {
        const seeded = await seedDraft();

        await expect(inTransaction((tx) => removeDraftInTransaction(tx, { ...removeInput(seeded), expectedVersion: 7 }, { mode: "MERGE", main: MAIN })))
            .rejects.toMatchObject({ statusCode: 409 });
        expect(await prisma.purchaseOrderDeletionAudit.count({ where: { po_slug: seeded.slug } })).toBe(0);
        expect((await draftRows(seeded)).po).toBe(1);
    });
});

describe("the delete option (present behavior)", () => {
    test("a Recommendation draft without a reason answers 400 and writes nothing", async () => {
        const seeded = await seedDraft({ recommendation: true });

        await expect(inTransaction((tx) => removeDraftInTransaction(tx, removeInput(seeded, { reason: null }), { mode: "DELETE" })))
            .rejects.toMatchObject({ statusCode: 400 });
        expect(await prisma.purchaseOrderDeletionAudit.count({ where: { po_slug: seeded.slug } })).toBe(0);
        expect(await deletedEvents()).toEqual([]);
        expect((await draftRows(seeded)).po).toBe(1);
    });

    test("with a reason it writes the reason, one DRAFT_PO_DELETED event per unit, and no merged_into", async () => {
        const seeded = await seedDraft({ recommendation: true });

        await inTransaction((tx) => removeDraftInTransaction(tx, removeInput(seeded, { reason: "Harga berubah" }), { mode: "DELETE" }));

        const audit = await auditOf(seeded);
        expect(audit.reason).toBe("Harga berubah");
        expect(audit.snapshot).not.toHaveProperty("merged_into");
        expect(await deletedEvents()).toMatchObject([{ po_slug: seeded.slug, note: "Harga berubah" }]);
        expect(await draftRows(seeded)).toEqual({ po: 0, items: 0, allocations: 0, changes: 0 });
    });
});
