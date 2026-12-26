import { Prisma, type RecommendationSignOffScope, type RmPlanningGroup } from "@prisma/client";
import { randomUUID } from "node:crypto";
import type { ItemType } from "@prisma/client";
import { addToPoDefaultDate } from "@erp/shared/purchase/po/po-date-rule";
import { currentPeriodMonth } from "@erp/shared/lib/period-month";
import { ConflictError, NotFoundError } from "../../../../../lib/errors.js";
import { chunk } from "../../../../../lib/utils/chunk.js";
import { changeRowUnitIdentityOf } from "../../../forecast/internal/sign-off/recommendation-unit-identity.shared.js";
import { stageMessages } from "../../../forecast/internal/sign-off/recommendation-gate.shared.js";
import type { SignOffUnit } from "../../../forecast/internal/sign-off/sign-off-content.shared.js";
import { unitKeyOf } from "../../../forecast/internal/sign-off/recommendation-stage.shared.js";
import { workOrderMonthKey, type LockedWorkOrderRow } from "../../internal/purchase-order.shared.js";
import type { DraftCoreBody, DraftPoRequest } from "../po.service.js";
import type { RateSnapshot } from "./recommendation-approval.classify.shared.js";
import type { DraftPoSlot, PlanLine } from "./recommendation-approval.plan.shared.js";

/**
 * The write steps of the approve (docs/modules/forecast/recommendation-approval/flow.md → Approve algorithm, step 6). Each
 * step takes the transaction of the approve and runs one statement per chunk of at most 1000 rows, so the number of queries
 * depends on the row count only, never on the number of units or Draft POs (R18, D09). The caller holds the locks.
 */
const CHUNK = 1000;

/** The `created_by` of a Draft PO that the approve makes. The Manager SC is on the APPROVER row and in the activity log (Q34). */
export const RECOMMENDATION_SYSTEM_ACTOR = "system@system.local";

export type ApproveActor = { id: string; email: string };
export type ApproverSnapshot = { name: string; signatureId: string | null };

const unitColumns = (unit: SignOffUnit): { scope: RecommendationSignOffScope; planning_group: RmPlanningGroup | null; prodev_projection_id: string | null; month: number; year: number } => ({
    scope: unit.scope,
    month: unit.month,
    year: unit.year,
    planning_group: unit.scope === "RM_GROUP" ? unit.group : null,
    prodev_projection_id: unit.scope === "PRODEV" ? unit.projectionId : null,
});

/**
 * Lock 2b of the global order (A1-R1-F1): the Projection rows of the Prodev units, `FOR KEY SHARE` in id order, one statement per
 * chunk. An APPROVER row of a Prodev unit has a foreign key to its Projection, so its insert takes this lock anyway. The Prodev
 * writers take the Projection `FOR UPDATE` first and the item after it; the approve takes the items `FOR UPDATE`. Taking the
 * Projection here, before any item, keeps both on one order. A Projection that does not exist answers 404 (api.md → errors).
 */
export const lockApproveProjections = async (tx: Prisma.TransactionClient, units: readonly SignOffUnit[]): Promise<void> => {
    const ids = [...new Set(units.flatMap((unit) => (unit.scope === "PRODEV" ? [unit.projectionId] : [])))].sort();
    for (const part of chunk(ids, CHUNK)) {
        const rows = await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`
            SELECT id FROM "prodev_projections" WHERE id IN (${Prisma.join(part)}) ORDER BY id FOR KEY SHARE
        `);
        if (rows.length !== part.length) throw new NotFoundError("Proyeksi tidak ditemukan");
    }
};

/** One APPROVER row to write: a level-2 sign-off of a SIGNED unit, or an empty confirmation. */
export type ApproverRowInput =
    | { unit: SignOffUnit; kind: "SIGNED"; makerSignOffId: string; fingerprint: string }
    | { unit: SignOffUnit; kind: "EMPTY"; fingerprint: string };

/**
 * The APPROVER rows, one `createMany` per chunk (at most 200 rows, so one chunk). The ids are made here, because the
 * allocations and the unit events need them. A SIGNED row names its MAKER row and stores the maker fingerprint (BR7, BR12);
 * an empty confirmation names none and stores the empty fingerprint (BR14). Returns the row id of each unit, keyed by `unitKeyOf`.
 */
export const writeApproverRows = async (
    tx: Prisma.TransactionClient,
    rows: readonly ApproverRowInput[],
    actor: ApproveActor,
    approver: ApproverSnapshot,
): Promise<Map<string, string>> => {
    const ids = new Map<string, string>();
    const data = rows.map((row) => {
        const id = randomUUID();
        ids.set(unitKeyOf(row.unit), id);
        return {
            id, ...unitColumns(row.unit), role: "APPROVER" as const, fingerprint: row.fingerprint,
            signer_account_id: actor.id, signer_email: actor.email, signer_name: approver.name, user_signature_id: approver.signatureId,
            ...(row.kind === "SIGNED" ? { maker_sign_off_id: row.makerSignOffId } : { is_empty_confirmation: true }),
        };
    });
    for (const part of chunk(data, CHUNK)) await tx.recommendationSignOff.createMany({ data: part });
    return ids;
};

/** A WO row as the approve locks it: the columns of the approval, the change row, and the draft core. */
export type LockedApproveWorkOrder = LockedWorkOrderRow & { item_type: ItemType | null; version: number; priority: PlanLine["priority"] };

/** Lock 7: the WO rows `FOR UPDATE`, ascending id, one statement per chunk. A WO that does not exist any more is a stale unit. */
export const lockApproveWorkOrders = async (tx: Prisma.TransactionClient, ids: readonly number[]): Promise<LockedApproveWorkOrder[]> => {
    const sorted = [...new Set(ids)].sort((left, right) => left - right);
    const rows: LockedApproveWorkOrder[] = [];
    for (const part of chunk(sorted, CHUNK)) {
        rows.push(...await tx.$queryRaw<LockedApproveWorkOrder[]>(Prisma.sql`
            SELECT id, rm_id, item_id, item_type::text AS item_type, month, year, quantity, status::text AS status, version, priority::text AS priority
            FROM "rm_work_orders" WHERE id IN (${Prisma.join(part)}) ORDER BY id FOR UPDATE
        `));
    }
    if (rows.length !== sorted.length) throw new ConflictError(stageMessages.changed, "STALE_RM_WORK_ORDER");
    return rows;
};

export type ApprovalSnapshotInput = {
    actor: ApproveActor;
    approver: ApproverSnapshot;
    rate: RateSnapshot | null;
};

/**
 * The batch WO approval (step 6.2). It approves the WOs above 0 of the passing `SIGNED` units; a WO of quantity 0 stays DRAFT
 * and gets no change row (BR7, AC7b). The WO must be DRAFT under the lock (409 STALE_RM_WORK_ORDER otherwise). The update sets
 * the same snapshot on every WO, as the old primitive does (`approveWorkOrderWithClient`): status, the approval columns, the
 * rate snapshot, `version + 1`, and `updated_by`. The Prodev self-approval guard of that primitive is skipped (BR21b).
 * One `APPROVED` change row per WO carries the same `before` and `after` fields and the unit identity of the WO (A29).
 * Returns the locked rows with the new status, for the draft core.
 */
export const approveLockedWorkOrders = async (
    tx: Prisma.TransactionClient,
    locked: readonly LockedApproveWorkOrder[],
    targetIds: ReadonlySet<number>,
    unitOfWorkOrder: ReadonlyMap<number, SignOffUnit>,
    snapshot: ApprovalSnapshotInput,
): Promise<LockedApproveWorkOrder[]> => {
    const targets = locked.filter((row) => targetIds.has(row.id) && row.quantity.gt(0));
    if (targets.some((row) => row.status !== "DRAFT")) throw new ConflictError(stageMessages.changed, "STALE_RM_WORK_ORDER");
    const approvedAt = new Date();
    const { actor, approver, rate } = snapshot;
    for (const part of chunk(targets, CHUNK)) {
        const updated = await tx.rMWorkOrder.updateMany({
            where: { id: { in: part.map((row) => row.id) }, status: "DRAFT" },
            data: {
                status: "APPROVED", approved_by: actor.email, approved_at: approvedAt,
                approved_by_name: approver.name, approved_signature_id: approver.signatureId,
                exchange_rate_history_id: rate?.id ?? null, version: { increment: 1 }, updated_by: actor.email,
            },
        });
        if (updated.count !== part.length) throw new ConflictError(stageMessages.changed, "STALE_RM_WORK_ORDER");
        await tx.rMWorkOrderChange.createMany({
            data: part.map((row) => ({
                item_id: row.item_id, item_type: row.item_type, rm_id: row.rm_id, month: row.month, year: row.year, work_order_id: row.id,
                type: "APPROVED" as const,
                before: { quantity: row.quantity.toNumber(), status: row.status, version: row.version },
                after: {
                    quantity: row.quantity.toNumber(), status: "APPROVED", version: row.version + 1,
                    approved_by: actor.email, approved_at: approvedAt.toISOString(), approved_signature_id: approver.signatureId,
                    exchange_rate_history_id: rate?.id ?? null, exchange_rate_fetched_at: rate?.fetched_at.toISOString() ?? null,
                },
                created_by: actor.email,
                ...changeRowUnitIdentityOf(unitOfWorkOrder.get(row.id) ?? null),
            })),
        });
    }
    const approvedIds = new Set(targets.map((row) => row.id));
    return locked.map((row) => (approvedIds.has(row.id) ? { ...row, status: "APPROVED" as const, version: row.version + 1 } : row));
};

/** One `DRAFT_PO_CREATED` event: a Draft PO and one unit that has lines in it (BR22, A25). */
export type DraftPoCreatedEvent = { unit: SignOffUnit; signOffId: string; poSlug: string; supplierName: string };

/**
 * The `DRAFT_PO_CREATED` rows (step 6.3): one per Draft PO and unit, with the slug and the supplier name copied at the event,
 * so the history keeps them after a replace or a delete. `po_number` is null: a draft has no number. One `createMany` per chunk.
 */
export const writeDraftPoCreatedEvents = async (
    tx: Prisma.TransactionClient,
    events: readonly DraftPoCreatedEvent[],
    actor: ApproveActor,
): Promise<void> => {
    for (const part of chunk(events, CHUNK)) {
        await tx.recommendationUnitEvent.createMany({
            data: part.map((event) => ({
                ...unitColumns(event.unit), event_type: "DRAFT_PO_CREATED" as const, actor_email: actor.email,
                sign_off_id: event.signOffId, po_slug: event.poSlug, supplier_name: event.supplierName.slice(0, 100),
            })),
        });
    }
};

/** The rate of the snapshot for one currency, or null (JPY can be null). IDR needs none. */
export const snapshotRateOf = (
    snapshot: { usd_sell: Prisma.Decimal; cny_sell: Prisma.Decimal; eur_sell: Prisma.Decimal; jpy_sell: Prisma.Decimal | null },
    currency: string,
): Prisma.Decimal | null => ({ USD: snapshot.usd_sell, CNY: snapshot.cny_sell, EUR: snapshot.eur_sell, JPY: snapshot.jpy_sell } as Record<string, Prisma.Decimal | null>)[currency] ?? null;

/**
 * The PO date of a Draft PO (flow.md → Draft PO fields, A6): the default date of the WO month when every WO of the draft has
 * one month, otherwise the business today.
 */
export const draftPoDateOf = (lines: readonly PlanLine[], now: Date = new Date()): Date => {
    const months = [...new Set(lines.map((line) => workOrderMonthKey(line.month, line.year)))];
    return addToPoDefaultDate(months.length === 1 ? (months[0] as string) : currentPeriodMonth(now), now);
};

/** What the draft core needs about the locked rows of one request, read once. */
export type DraftPoBuildContext = {
    suppliers: ReadonlyMap<number, DraftPoRequest["supplier"]>;
    priceRowsBySupplier: ReadonlyMap<number, ReadonlyMap<string, { id: number; unitPrice: Prisma.Decimal }>>;
    unitIdOfItem: ReadonlyMap<string, number>;
    rateOf: (currency: string) => Prisma.Decimal | null;
    rateDate: Date | null;
};

/**
 * The prepare-step requests of the slots (step 6.3): one body per slot, with the item unit, the master price of the link,
 * one allocation per line, and the rate snapshot of the WO approval for a non-IDR draft. A slot whose supplier row or price
 * row is not in the locked set cannot happen here (the supplier check of the approve skipped such a unit), so it throws.
 */
export const draftPoRequestsOf = (slots: readonly DraftPoSlot[], context: DraftPoBuildContext, slugs: readonly string[], now: Date = new Date()): DraftPoRequest[] =>
    slots.map((slot, index): DraftPoRequest => {
        const supplier = context.suppliers.get(slot.supplierId);
        const prices = context.priceRowsBySupplier.get(slot.supplierId);
        if (!supplier || !prices) throw new ConflictError(stageMessages.changed, "RECOMMENDATION_SUPPLIER_CHANGED");
        const foreign = slot.currency !== "IDR";
        const body: DraftCoreBody = {
            supplier_slug: supplier.slug,
            po_date: draftPoDateOf(slot.lines, now),
            currency: slot.currency as DraftCoreBody["currency"],
            ...(foreign ? { exchange_rate: (context.rateOf(slot.currency) as Prisma.Decimal).toNumber(), exchange_rate_date: context.rateDate } : {}),
            items: slot.lines.map((line) => {
                const price = prices.get(line.itemId);
                const unitId = context.unitIdOfItem.get(line.itemId);
                if (!price || unitId === undefined) throw new ConflictError(stageMessages.changed, "RECOMMENDATION_SUPPLIER_CHANGED");
                // The quantity and the price travel as exact decimal text: a number would round a value above 2^53 / 100 (A1-R1-F5).
                return {
                    item_id: line.itemId,
                    unit_id: unitId,
                    ordered_qty: line.quantity.toFixed(),
                    manual_qty: 0,
                    unit_price: price.unitPrice.toFixed(),
                    allocations: [{ work_order_id: line.workOrderId, allocated_qty: line.quantity.toFixed() }],
                };
            }),
        };
        return { slug: slugs[index] as string, body, supplier, itemSuppliersByItemId: prices, createdBy: RECOMMENDATION_SYSTEM_ACTOR };
    });
