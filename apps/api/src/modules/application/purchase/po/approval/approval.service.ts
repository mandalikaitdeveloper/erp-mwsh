import { prisma } from "../../../../../config/prisma.js";
import { Prisma, type RecommendationSignOffScope, type RmPlanningGroup } from "@prisma/client";
import { changeRowUnitIdentityOf, resolveChangeRowUnits, type ChangeRowUnitIdentity, type ChangeRowUnitSource } from "../../../forecast/internal/sign-off/recommendation-unit-identity.shared.js";
import { unitKeyOfShape } from "../../../forecast/internal/sign-off/sign-off-content.shared.js";
import type { RequestPurchaseOrderApproveDTO, RequestPurchaseOrderCorrectionDTO, RequestPurchaseOrderSubmitDTO } from "@erp/shared/purchase/approval/approval.schema";
import { correctionRequestKey, decisionRequestKey, findDecisionReplay, storeDecisionRequest, type DecisionRequestKey, type DecisionResult } from "../../internal/purchase-request-replay.shared.js";
import { ResponsePurchaseOrderApprovalPreviewSchema, type PurchaseOrderCorrectionInputDTO, type ResponsePurchaseOrderApprovalPreviewDTO } from "@erp/shared/purchase/approval/approval.schema";
import { correctionValuesEqual, resolveCorrectionOutcome, toCorrectionDay, type CorrectionRowsSnapshot, type CorrectionTarget } from "@erp/shared/purchase/approval/correction-outcome";
import type { RequestUser } from "../../../../../types/index.js";
import { AppError, BadRequestError, ConflictError, ForbiddenError, NotFoundError, ValidationError } from "../../../../../lib/errors.js";
import { PURCHASE_ORDER_BULK_CODE, type PurchaseOrderBulkCodeDTO, type RequestPurchaseOrderBulkSubmitDTO, type ResponsePurchaseOrderBulkSubmitDTO } from "@erp/shared/purchase/po/po-draft.schema";
import { bulkRequestHash, bulkRequestScope, claimBulkRequest, storeBulkResponse, type StoredBulkResponse } from "./bulk-submit.shared.js";
import { stalePurchaseOrder, assertPurchaseOrderPermission, supplierFromLockedPo, derivePurchaseOrderSource, calculatePurchaseOrderTotals, lineSnapshot, chargeInputsFromRows, calculatePurchaseOrderPaymentTerms, assertPurchaseTotalsWithinBounds, assertPurchaseExchangeRate, isNumberTakenError, lockPurchaseOrder, lockPurchaseOrderItems, toNumber, toMoneyNumber, toUnitPriceNumber, createChargesAndPaymentTerms, assertPurchaseOrderDateAllowed, workOrderMonthKey } from "../../internal/purchase-order.shared.js";
import { allocatePurchaseOrderNumber, automaticNumberTakenError, purchaseOrderNumberSeries } from "../../internal/purchase-order-number.shared.js";
import { resolveDetail, lockPublishResources, readCompletenessInput, woOpenQtyByItem, assertWorkOrderCommitment, type PublishLockState } from "../po.service.js";
import { findMissingFields } from "./completeness.utils.js";
import { PURCHASE_ORDER_ERROR_CODE } from "@erp/shared/purchase/po/po.schema";
import type { LockedPurchaseOrderRow, LockedPurchaseOrderItemRow } from "../../internal/purchase-order.shared.js";
import { assertPolicyRevision, readEffectiveApprovalPolicy, takeSharedPolicyLock } from "../../internal/purchase-approval-policy.shared.js";
import { findMasterRate } from "../../internal/purchase-order.shared.js";
import { insertInitialPoEta } from "../../internal/purchase-order-eta.shared.js";
import { isPrismaUniqueError } from "../../../../../lib/prisma-errors.js";
import { insertSignedDocument, withSignedDocumentObject } from "../signed-document/signed-document.store.shared.js";
import type { ParsedSignedDocument } from "../signed-document/signed-document.upload.shared.js";

// D12: submit and approve answer a wrong status with 409; preview and correction keep 422.
const invalidStatus = (message: string): ConflictError => new ConflictError(message, PURCHASE_ORDER_ERROR_CODE.PURCHASE_ORDER_INVALID_STATUS);

/**
 * Submit and approve, after the status and version checks (flow.md → Completeness gate):
 * lock step → gate (422 PO_INCOMPLETE) → commitment check. One function, so the
 * flag-on submit, the flag-off submit, and approve cannot drift.
 */
async function runPublishChecks(
    tx: Prisma.TransactionClient,
    po: LockedPurchaseOrderRow,
    items: readonly LockedPurchaseOrderItemRow[],
): Promise<PublishLockState> {
    const state = await lockPublishResources(tx, po, items);
    const woOpenQty = woOpenQtyByItem(state.allocations, state.lockedWorkOrders, state.reserved);
    const missing = findMissingFields(await readCompletenessInput(tx, po, items, { activeRmIds: state.activeRmIds, woOpenQty }));
    if (missing.length > 0) {
        throw new ValidationError("Purchase Order belum lengkap", { missing }, 422, PURCHASE_ORDER_ERROR_CODE.PO_INCOMPLETE);
    }
    assertWorkOrderCommitment(state);
    return state;
}

/**
 * The approve steps after the gate (BR3, N5): line snapshots and charges at the locked draft rate,
 * PO number, `ORDERED`, the `APPROVED` change row, and the WO allocation rows. Approve and the
 * flag-off submit call it, so their steps cannot drift. `fromVersion` is the PENDING_APPROVAL version.
 */
async function publishLockedPurchaseOrder(
    tx: Prisma.TransactionClient,
    po: LockedPurchaseOrderRow,
    fromVersion: number,
    actorEmail: string,
    // PU3 BR2: the slug of the signed document that this publish stored. Undefined writes no key (the setting-off submit of T13 passes its own).
    signedDocumentSlug?: string,
): Promise<void> {
    // Lock currency, price and the negotiated draft rate (2026-10-23). The latest master snapshot is
    // stored for comparison only; body.expected_exchange_rate_history_id from older builds is ignored.
    assertPurchaseExchangeRate(po.exchange_rate);
    const master = await findMasterRate(tx, po.currency);
    const masterSnapshotId = master?.snapshotId ?? null;
    const locked = await computeLockedAmounts(tx, po.id, po.exchange_rate);
    await writeLineSnapshots(tx, locked.items, po.exchange_rate);
    // Terms are all UNPAID before ORDERED, so replacing them is safe.
    await tx.purchaseOrderCharge.deleteMany({ where: { po_id: po.id } });
    await tx.purchaseOrderPaymentTerm.deleteMany({ where: { po_id: po.id } });
    await createChargesAndPaymentTerms(tx, po.id, locked.totals.resolvedCharges, locked.terms);
    const supplier = await tx.supplier.findUniqueOrThrow({ where: { id: po.supplier_id }, select: { slug: true, name: true } });
    const allocations = await tx.pOWorkOrderAllocation.findMany({
        where: { po_item: { po_id: po.id } },
        include: {
            work_order: true,
            po_item: { select: { item_id: true, rm: { select: { slug: true } } } },
            // BR22: the APPROVER row of a Recommendation allocation names its unit for the `PO_ALLOCATED` event.
            recommendation_sign_off: { select: { id: true, seq: true, scope: true, planning_group: true, prodev_projection_id: true, month: true, year: true } },
        },
    });
    // BR2, BR3 (T7): approve and the flag-off submit check the date rule before the number is allocated.
    assertPurchaseOrderDateAllowed(allocations.map((allocation) => workOrderMonthKey(allocation.work_order.month, allocation.work_order.year)), po.po_date);
    // po-number-format BR1–BR6, BR8 (flow.md → Allocation): the number of the PO series on the PO date.
    // The sequence row is the last row lock of the approve and the flag-off submit (D14).
    const poNumber = await allocatePurchaseOrderNumber(tx, purchaseOrderNumberSeries(supplierFromLockedPo(po)), po.po_date);
    // D13: the registry primary key, the unique PO number, and the guard triggers are the last guards of
    // the number. Only a direct SQL writer that skips the sequence lock reaches them: 409 without a field.
    try {
        await tx.purchaseOrder.update({ where: { id: po.id }, data: {
            status: "ORDERED", po_number: poNumber, ordered_by: actorEmail, ordered_at: new Date(), version: fromVersion + 1, updated_by: actorEmail,
            exchange_rate_history_id: masterSnapshotId,
            subtotal_amount: locked.totals.subtotalAmount, subtotal_amount_idr: locked.totals.subtotalAmountIdr,
            total_amount: locked.totals.totalAmount, total_amount_idr: locked.totals.totalAmountIdr,
            supplier_payable_amount: locked.totals.supplierPayableAmount, supplier_payable_amount_idr: locked.totals.supplierPayableAmountIdr,
        } });
    } catch (error) {
        if (isNumberTakenError(error)) throw automaticNumberTakenError();
        throw error;
    }
    await tx.purchaseOrderChange.create({ data: { po_id: po.id, type: "APPROVED", reason: null, before: { status: "PENDING_APPROVAL", version: fromVersion }, after: { status: "ORDERED", version: fromVersion + 1, po_number: poNumber, exchange_rate: po.exchange_rate.toNumber(), exchange_rate_history_id: masterSnapshotId, ...(signedDocumentSlug === undefined ? {} : { signed_document_slug: signedDocumentSlug }) }, created_by: actorEmail } });
    // PU4 BR19: the ORDERED transition sets the first and latest PO ETA (a null ETA writes nothing).
    await insertInitialPoEta(tx, po.id, po.expected_delivery_date, actorEmail);
    if (allocations.length > 0) {
        // BR22, A29 (flow.md step 6.3): each change row stores the unit identity at the time of the change. One batched read for all rows (D09).
        const identityOf = await changeRowIdentitiesOf(tx, allocations);
        await tx.rMWorkOrderChange.createMany({
            data: allocations.map((allocation) => ({
                ...(identityOf.get(allocation.id) ?? changeRowUnitIdentityOf(null)),
                // An item Work Order keys its history by item (BR3); an old row keeps `rm_id` (N4).
                ...(allocation.work_order.item_id !== null
                    ? { item_id: allocation.work_order.item_id, item_type: allocation.work_order.item_type }
                    : { rm_id: allocation.work_order.rm_id }),
                month: allocation.work_order.month,
                year: allocation.work_order.year,
                work_order_id: allocation.work_order_id,
                type: "PO_ALLOCATED" as const,
                before: Prisma.DbNull,
                after: {
                    po_slug: po.slug,
                    supplier_slug: supplier.slug,
                    ...(allocation.po_item.item_id !== null ? { item_id: allocation.po_item.item_id } : { rm_slug: allocation.po_item.rm?.slug ?? null }),
                    allocated_qty: allocation.allocated_qty.toNumber(),
                },
                created_by: actorEmail,
            })),
        });
        await writeAllocatedEvents(tx, allocations, { slug: po.slug, number: poNumber, supplierName: supplier.name }, actorEmail);
    }
}

type AllocationWithWorkOrder = { id: string; work_order: { item_id: string | null; month: number; year: number; source: "GENERAL" | "PRODEV" | "DISCONTINUE"; prodev_projection_id: string | null } };

/** The input of the unit identity helper for one WO; null for an old row (`rm_id`) or a Prodev WO without a Projection, which has no unit. */
const allocationUnitSource = (workOrder: AllocationWithWorkOrder["work_order"]): ChangeRowUnitSource | null => {
    if (workOrder.item_id === null) return null;
    const { month, year } = workOrder;
    if (workOrder.source === "PRODEV") return workOrder.prodev_projection_id ? { source: "PRODEV", itemId: workOrder.item_id, projectionId: workOrder.prodev_projection_id, month, year } : null;
    return { source: workOrder.source, itemId: workOrder.item_id, month, year };
};

/** The unit identity of the change row of each allocation (BR22, A29), keyed by the allocation id. One batched read (D09). */
const changeRowIdentitiesOf = async (tx: Prisma.TransactionClient, allocations: readonly AllocationWithWorkOrder[]): Promise<Map<string, ChangeRowUnitIdentity>> => {
    const sources = allocations.flatMap((allocation) => {
        const source = allocationUnitSource(allocation.work_order);
        return source === null ? [] : [{ id: allocation.id, source }];
    });
    const identities = await resolveChangeRowUnits(tx, sources.map((entry) => entry.source));
    return new Map(sources.flatMap((entry, index) => (identities[index] ? [[entry.id, identities[index] as ChangeRowUnitIdentity] as const] : [])));
};

/**
 * One `PO_ALLOCATED` unit event per PO and unit (flow.md step 6.3, A25). The unit is the one of the APPROVER row that the
 * allocation carries, as in the draft delete; a unit that holds several APPROVER rows takes the first by `seq`. An allocation
 * without a Recommendation link (a legacy or manual WO) has no unit and writes no event.
 */
async function writeAllocatedEvents(
    tx: Prisma.TransactionClient,
    allocations: ReadonlyArray<{ recommendation_sign_off: { id: string; seq: bigint; scope: RecommendationSignOffScope; planning_group: RmPlanningGroup | null; prodev_projection_id: string | null; month: number; year: number } | null }>,
    po: { slug: string; number: string; supplierName: string },
    actorEmail: string,
): Promise<void> {
    const firstOfUnit = new Map<string, NonNullable<(typeof allocations)[number]["recommendation_sign_off"]>>();
    for (const signOff of allocations.flatMap((allocation) => (allocation.recommendation_sign_off ? [allocation.recommendation_sign_off] : []))) {
        const key = unitKeyOfShape(signOff);
        const current = firstOfUnit.get(key);
        if (!current || signOff.seq < current.seq) firstOfUnit.set(key, signOff);
    }
    if (firstOfUnit.size === 0) return;
    // The unit key order (scope, group, period) makes the order of the rows stable.
    await tx.recommendationUnitEvent.createMany({
        data: [...firstOfUnit.entries()].sort(([left], [right]) => left.localeCompare(right)).map(([, signOff]) => ({
            scope: signOff.scope, planning_group: signOff.planning_group, prodev_projection_id: signOff.prodev_projection_id,
            month: signOff.month, year: signOff.year, event_type: "PO_ALLOCATED" as const, actor_email: actorEmail,
            sign_off_id: signOff.id, po_slug: po.slug, po_number: po.number, supplier_name: po.supplierName.slice(0, 100),
        })),
    });
}

/** Builds the response in the transaction, stores it with the key, and returns it (BR13, data.md). */
async function finishDecision(tx: Prisma.TransactionClient, po: LockedPurchaseOrderRow, key: DecisionRequestKey | null, actor: RequestUser): Promise<DecisionResult> {
    const data = await resolveDetail(po.slug, actor, false, tx);
    await storeDecisionRequest(tx, key, po.id, data);
    return { data, replayed: false };
}

const documentRequired = (): ValidationError =>
    new ValidationError("Dokumen PO bertanda tangan wajib dilampirkan", [{ path: ["document"], message: "Dokumen PO bertanda tangan wajib dilampirkan" }], 422, PURCHASE_ORDER_ERROR_CODE.SIGNED_DOCUMENT_REQUIRED);
const documentNotExpected = (): ValidationError =>
    new ValidationError("Dokumen TTD hanya dilampirkan saat persetujuan PO nonaktif", [{ path: ["document"], message: "Dokumen TTD tidak diharapkan" }], 400, PURCHASE_ORDER_ERROR_CODE.SIGNED_DOCUMENT_NOT_EXPECTED);

/**
 * Submit (PU3 BR6, api.md → Approve with document). With the approval setting off, the submit publishes and needs the signed
 * document; with it on, a document is refused (400, nothing stored). `document` is undefined for a JSON submit and for the
 * bulk submit. A document request puts the S3 object after the cheap refusals, runs the same transaction, and deletes the
 * object on a refusal, a replay, or a P2002 (L232, L233, L393).
 */
export const submitPurchaseOrder = async (
    slug: string,
    body: RequestPurchaseOrderSubmitDTO,
    actor: RequestUser,
    actorEmail: string,
    document?: ParsedSignedDocument,
): Promise<DecisionResult> => {
    if (document === undefined) return submitInTransaction(slug, body, actor, actorEmail, undefined, undefined);
    const found = await prisma.purchaseOrder.findUnique({ where: { slug }, include: { supplier: { select: { source: true, is_fragrance: true } } } });
    if (!found) throw new NotFoundError("Purchase Order tidak ditemukan");
    assertPurchaseOrderPermission(actor, found.supplier, "order");
    const outsideKey = decisionRequestKey(found.id, "submit", actor, { expected_version: Number(body.expected_version), idempotency_key: body.idempotency_key, expected_policy_revision: body.expected_policy_revision, document_sha256: document.sha256 });
    const earlyReplay = await findDecisionReplay(prisma, outsideKey);
    if (earlyReplay) return { data: earlyReplay, replayed: true };
    // No S3 put for a request that the setting refuses; the transaction checks the setting again under the lock.
    if ((await readEffectiveApprovalPolicy(prisma)).po_approval_enabled) throw documentNotExpected();
    // BR16: the setting off publishes, so the publish key is needed; a refusal costs no put.
    assertPurchaseOrderPermission(actor, found.supplier, "publish");
    try {
        return await withSignedDocumentObject<DecisionResult>(found.id, document, async (objectKey) => {
            const result = await submitInTransaction(slug, body, actor, actorEmail, document, objectKey);
            return { keep: !result.replayed, result };
        });
    } catch (error) {
        // L393: a parallel first request with the same key rolled back on the decision row; return the stored first result.
        if (isPrismaUniqueError(error)) {
            const replay = await findDecisionReplay(prisma, outsideKey);
            if (replay) return { data: replay, replayed: true };
        }
        throw error;
    }
};

async function submitInTransaction(
    slug: string,
    body: RequestPurchaseOrderSubmitDTO,
    actor: RequestUser,
    actorEmail: string,
    document: ParsedSignedDocument | undefined,
    objectKey: string | undefined,
): Promise<DecisionResult> {
    const expectedVersion = Number(body.expected_version);
    return prisma.$transaction(async (tx) => {
        // D12, D14: the policy lock comes before the PO lock. A policy write in flight blocks the read below.
        await takeSharedPolicyLock(tx);
        const po = await lockPurchaseOrder(tx, slug);
        assertPurchaseOrderPermission(actor, supplierFromLockedPo(po), "order");
        const key = decisionRequestKey(po.id, "submit", actor, { expected_version: expectedVersion, idempotency_key: body.idempotency_key, expected_policy_revision: body.expected_policy_revision, ...(document === undefined ? {} : { document_sha256: document.sha256 }) });
        const replay = await findDecisionReplay(tx, key);
        if (replay) return { data: replay, replayed: true };
        // BR18, BR19: read the mode after the lock. A stale or missing revision stops before any new effect.
        const policy = await readEffectiveApprovalPolicy(tx);
        assertPolicyRevision(policy, body.expected_policy_revision);
        if (po.status !== "DRAFT") throw invalidStatus("Hanya draft yang dapat dipublikasikan");
        if (po.version !== expectedVersion) {
            stalePurchaseOrder();
        }

        // Hotfix 2026-11-04 (user decision): the closed-month PO date rule is temporarily off.
        // Call assertPoDateIsNotInClosedMonth(po.po_date) here to restore it.
        // BR16: with the PO approval off, submit publishes and needs the publish key too.
        const publishNow = !policy.po_approval_enabled;
        if (publishNow) assertPurchaseOrderPermission(actor, supplierFromLockedPo(po), "publish");
        // BR6: the setting off needs the document; the setting on refuses one. Both come before any effect.
        if (publishNow && document === undefined) throw documentRequired();
        if (!publishNow && document !== undefined) throw documentNotExpected();

        const items = await lockPurchaseOrderItems(tx, po.id);
        const { allocations, lockedWorkOrders } = await runPublishChecks(tx, po, items);
        // BR2, BR3 (T7): the stored date must still fit the WO months, after the gate (AC29).
        assertPurchaseOrderDateAllowed(lockedWorkOrders.map((row) => workOrderMonthKey(row.month, row.year)), po.po_date);

        const allocatedByItem = new Map<string, Prisma.Decimal>();
        for (const allocation of allocations) {
            allocatedByItem.set(
                allocation.po_item_id,
                (
                    allocatedByItem.get(allocation.po_item_id) ??
                    new Prisma.Decimal(0)
                ).plus(allocation.allocated_qty),
            );
        }
        const source = derivePurchaseOrderSource(
            items.map((item) => ({
                ordered: item.ordered_qty.toFixed(),
                allocated: (
                    allocatedByItem.get(item.id) ?? new Prisma.Decimal(0)
                ).toFixed(),
            })),
        );

        const totals = calculatePurchaseOrderTotals(
            items.map((item) => ({
                orderedQty: item.ordered_qty,
                unitPrice: item.unit_price,
            })),
            po.exchange_rate,
            chargeInputsFromRows(await tx.purchaseOrderCharge.findMany({ where: { po_id: po.id }, orderBy: { sort_order: "asc" } })),
        );
        assertPurchaseExchangeRate(po.exchange_rate);
        assertPurchaseTotalsWithinBounds(totals);
        const updated = await tx.purchaseOrder.updateMany({
            where: { id: po.id, version: po.version, status: "DRAFT" },
            data: {
                status: "PENDING_APPROVAL",
                version: po.version + 1,
                source,
                total_amount: totals.totalAmount,
                total_amount_idr: totals.totalAmountIdr,
                supplier_payable_amount: totals.supplierPayableAmount,
                supplier_payable_amount_idr: totals.supplierPayableAmountIdr,
                subtotal_amount: totals.subtotalAmount,
                subtotal_amount_idr: totals.subtotalAmountIdr,
                updated_by: actorEmail,
            },
        });
        if (updated.count !== 1) {
            stalePurchaseOrder();
        }

        const submissionNo = ((await tx.purchaseApproval.findFirst({ where: { purchase_order_id: po.id }, orderBy: { submission_no: "desc" }, select: { submission_no: true } }))?.submission_no ?? 0) + 1;
        await freezeCorrectionOutcomes(tx, po.id);
        const now = new Date();
        // BR3: a flag-off submit writes its approval row decided by the submitter at the same time.
        await tx.purchaseApproval.create({
            data: {
                purchase_order_id: po.id,
                submission_no: submissionNo,
                po_version: po.version + 1,
                submitted_by: actorEmail,
                submitted_at: now,
                ...(publishNow ? { decision: "APPROVED" as const, decided_by: actorEmail, decided_at: now, auto_published: true } : {}),
            },
        });
        await tx.purchaseOrderChange.create({
            data: {
                po_id: po.id,
                type: "SUBMITTED",
                reason: null,
                before: { status: "DRAFT", version: po.version },
                after: { status: "PENDING_APPROVAL", version: po.version + 1 },
                created_by: actorEmail,
            },
        });
        if (publishNow) {
            // BR6: the document row is part of the publish; the APPROVED row names it.
            const stored = document !== undefined && objectKey !== undefined
                ? await insertSignedDocument(tx, { po_id: po.id, key: objectKey, parsed: document, source: "PUBLISH", revision_no: 0, uploaded_by: actorEmail })
                : undefined;
            await publishLockedPurchaseOrder(tx, po, po.version + 1, actorEmail, stored?.slug);
        }

        return finishDecision(tx, po, key, actor);
    });
}

type BulkResultRow = StoredBulkResponse["results"][number];
// The codes that an AppError of the submit path can carry itself; SUBMIT_REJECTED is the catch-all that the loop assigns.
const BULK_CODES: ReadonlySet<string> = new Set(PURCHASE_ORDER_BULK_CODE.filter((code) => code !== "SUBMIT_REJECTED"));

const failedBulkRow = (slug: string, status: BulkResultRow["status"], code: PurchaseOrderBulkCodeDTO, missing: string[] = [], message: string | null = null): BulkResultRow =>
    ({ slug, po_number: null, outcome: "FAILED", status, code, missing, message });

/** The `missing[]` keys of a `PO_INCOMPLETE` error (`ValidationError.details`, `runPublishChecks`). */
const missingKeysOf = (error: AppError): string[] => {
    const details = (error as { details?: unknown }).details;
    const missing = typeof details === "object" && details !== null ? (details as { missing?: unknown }).missing : undefined;
    return Array.isArray(missing) ? missing.filter((key): key is string => typeof key === "string") : [];
};

/** S05: a PO outside every read category of the actor is `NOT_FOUND`, never `FORBIDDEN`; the category never changes, so the read is safe outside the lock. */
const canReadPurchaseOrder = (actor: RequestUser, supplier: { is_fragrance: boolean; source: "LOCAL" | "IMPORT" }): boolean => {
    try {
        assertPurchaseOrderPermission(actor, supplier, "read");
        return true;
    } catch (error) {
        if (error instanceof ForbiddenError) return false;
        throw error;
    }
};

/**
 * One draft of a bulk submit: the single submit path in its own transaction (lock, `:order`, gate, policy, decision row
 * with the bulk key). Every AppError becomes a result row of its draft: a code of the list as is, any other as
 * SUBMIT_REJECTED with its message. A non-AppError stops the request, so a resend with the same key replays the
 * finished drafts through their decision rows (flow.md → Bulk submit).
 */
async function bulkSubmitOneDraft(
    item: RequestPurchaseOrderBulkSubmitDTO["items"][number],
    body: RequestPurchaseOrderBulkSubmitDTO,
    actor: RequestUser,
    actorEmail: string,
): Promise<BulkResultRow> {
    const found = await prisma.purchaseOrder.findUnique({ where: { slug: item.slug }, select: { supplier: { select: { is_fragrance: true, source: true } } } });
    if (!found || !canReadPurchaseOrder(actor, found.supplier)) return failedBulkRow(item.slug, null, "NOT_FOUND");
    try {
        const { data } = await submitPurchaseOrder(
            item.slug,
            { expected_version: item.expected_version, idempotency_key: body.idempotency_key, expected_policy_revision: body.expected_policy_revision },
            actor,
            actorEmail,
        );
        return { slug: item.slug, po_number: data.po_number, outcome: data.status === "ORDERED" ? "PUBLISHED" : "SUBMITTED", status: data.status, code: null, missing: [], message: null };
    } catch (error) {
        // A non-AppError and a server failure (5xx) stop the request: they are no verdict of the draft, and the stored result
        // would freeze them for every replay. Every other AppError becomes a result row of its draft (BR12).
        if (!(error instanceof AppError) || error.statusCode >= 500) throw error;
        const code: PurchaseOrderBulkCodeDTO = BULK_CODES.has(error.code) ? (error.code as PurchaseOrderBulkCodeDTO) : "SUBMIT_REJECTED";
        if (code === "NOT_FOUND") return failedBulkRow(item.slug, null, code);
        // The status after the run: another request may have changed the draft while this one waited on its lock.
        const current = await prisma.purchaseOrder.findUnique({ where: { slug: item.slug }, select: { status: true } });
        return failedBulkRow(item.slug, current?.status ?? null, code, code === "PO_INCOMPLETE" ? missingKeysOf(error) : [], code === "SUBMIT_REJECTED" ? error.message : null);
    }
}

/**
 * Bulk "Ajukan Persetujuan" (BR12, plan N12). The key is claimed first, in its own short statement; each draft then runs the
 * single submit on its own, one at a time; one conditional write stores the result. A parallel identical request or a resend
 * after a crash runs the loop again: the decision rows keep one effect per draft, and the first stored result wins.
 */
export const bulkSubmitPurchaseOrders = async (
    body: RequestPurchaseOrderBulkSubmitDTO,
    actor: RequestUser,
    actorEmail: string,
): Promise<ResponsePurchaseOrderBulkSubmitDTO> => {
    // E03: Postgres stores no NUL character in a query value or in the jsonb result, so a slug with one is a 400 before the claim, never a 500 after it.
    if (body.items.some((item) => item.slug.includes("\u0000"))) throw new BadRequestError("Slug Purchase Order tidak valid", "VALIDATION_ERROR");
    const claim = await claimBulkRequest(prisma, bulkRequestScope(actor), body.idempotency_key, bulkRequestHash(body));
    if (claim.row.response !== null) return { ...claim.row.response, replayed: true };
    const results: BulkResultRow[] = [];
    // One at a time on purpose (C05, D14): a draft is one transaction, and the lock order and the pool use stay bounded.
    for (const item of body.items) results.push(await bulkSubmitOneDraft(item, body, actor, actorEmail));
    const count = (outcome: BulkResultRow["outcome"]): number => results.filter((row) => row.outcome === outcome).length;
    const stored = await storeBulkResponse(prisma, claim.row, { results, submitted_count: count("SUBMITTED"), published_count: count("PUBLISHED"), failed_count: count("FAILED") });
    return { ...stored.response, replayed: !stored.wrote };
};

// Recomputes every amount with the locked rate using the same calculators as draft save.
async function computeLockedAmounts(tx: Prisma.TransactionClient, poId: string, rate: Prisma.Decimal) {
    const [items, chargeRows, termRows] = await Promise.all([
        tx.purchaseOrderItem.findMany({ where: { po_id: poId }, select: { id: true, ordered_qty: true, unit_price: true } }),
        tx.purchaseOrderCharge.findMany({ where: { po_id: poId }, orderBy: { sort_order: "asc" } }),
        tx.purchaseOrderPaymentTerm.findMany({ where: { po_id: poId }, orderBy: { sort_order: "asc" } }),
    ]);
    const totals = calculatePurchaseOrderTotals(items.map((item) => ({ orderedQty: item.ordered_qty, unitPrice: item.unit_price })), rate, chargeInputsFromRows(chargeRows));
    assertPurchaseTotalsWithinBounds(totals);
    const terms = calculatePurchaseOrderPaymentTerms({ amount: totals.supplierPayableAmount, amountIdr: totals.supplierPayableAmountIdr }, termRows.map((term) => ({ percent_of_total: term.percent_of_total.toNumber(), due_date: term.due_date })));
    return { items, totals, terms };
}
export const previewPurchaseOrderApproval = async (slug: string, actor: RequestUser): Promise<ResponsePurchaseOrderApprovalPreviewDTO> =>
    prisma.$transaction(async (tx) => {
        const po = await tx.purchaseOrder.findUnique({ where: { slug }, include: { supplier: { select: { source: true, is_fragrance: true } } } });
        if (!po) throw new NotFoundError("Purchase Order tidak ditemukan");
        assertPurchaseOrderPermission(actor, po.supplier, "approve");
        if (po.status !== "PENDING_APPROVAL") throw new ValidationError("Hanya PO pending approval yang dapat dipratinjau");
        // Approve locks the negotiated draft rate; the master snapshot is only shown for comparison.
        const master = await findMasterRate(tx, po.currency);
        const { totals } = await computeLockedAmounts(tx, po.id, po.exchange_rate);
        return ResponsePurchaseOrderApprovalPreviewSchema.parse({
            version: po.version,
            currency: po.currency,
            exchange_rate: toNumber(po.exchange_rate),
            exchange_rate_history_id: master?.snapshotId ?? null,
            fetched_at: master?.fetchedAt ?? null,
            stale: master?.stale ?? false,
            subtotal_amount: toMoneyNumber(totals.subtotalAmount),
            subtotal_amount_idr: toMoneyNumber(totals.subtotalAmountIdr),
            total_amount: toMoneyNumber(totals.totalAmount),
            total_amount_idr: toMoneyNumber(totals.totalAmountIdr),
            draft_total_amount_idr: toMoneyNumber(po.total_amount_idr),
            supplier_payable_amount: toMoneyNumber(totals.supplierPayableAmount),
            supplier_payable_amount_idr: toMoneyNumber(totals.supplierPayableAmountIdr),
            third_party_amount: toMoneyNumber(totals.thirdPartyAmount),
            third_party_amount_idr: toMoneyNumber(totals.thirdPartyAmountIdr),
        });
    });
const APPROVE_SELF_MESSAGE = "Pembuat atau pengaju PO tidak dapat menyetujui PO yang sama";

/** BR1: the submitter of the pending approval and the creator of the PO cannot approve (S14). */
const isSubmitterOrCreator = (po: { created_by: string }, approval: { submitted_by: string }, actorEmail: string): boolean => {
    const actorKey = actorEmail.trim().toLowerCase();
    return approval.submitted_by.trim().toLowerCase() === actorKey || po.created_by.trim().toLowerCase() === actorKey;
};

/**
 * Approve with the signed document (PU3 BR1–BR3, flow.md → Approve with document, plan N5). `document` is a checked file
 * from `readSignedDocumentPart`. Outside the lock the PO is read for 404, the category key, the replay, and the cheap
 * status, version, and self-approval checks, so a refusal costs no S3 put. The object is put, then the transaction runs every
 * check again under the PO row lock (L233). A refusal, a replay found under the lock, or a P2002 deletes the object.
 */
export const approvePurchaseOrder = async (
    slug: string,
    body: RequestPurchaseOrderApproveDTO,
    document: ParsedSignedDocument,
    actor: RequestUser,
    actorEmail: string,
): Promise<DecisionResult> => {
    // L469: the key is lowercased before the lookup and the hash.
    const idempotencyKey = body.idempotency_key.toLowerCase();
    const keyOf = (poId: string): DecisionRequestKey | null =>
        decisionRequestKey(poId, "approve", actor, { expected_version: body.expected_version, idempotency_key: idempotencyKey, document_sha256: document.sha256 });
    const found = await prisma.purchaseOrder.findUnique({ where: { slug }, include: { supplier: { select: { source: true, is_fragrance: true } } } });
    if (!found) throw new NotFoundError("Purchase Order tidak ditemukan");
    assertPurchaseOrderPermission(actor, found.supplier, "approve");
    const outsideKey = keyOf(found.id);
    const earlyReplay = await findDecisionReplay(prisma, outsideKey);
    if (earlyReplay) return { data: earlyReplay, replayed: true };
    if (found.status !== "PENDING_APPROVAL") throw invalidStatus("Hanya PO pending approval yang dapat disetujui");
    if (found.version !== body.expected_version) stalePurchaseOrder();
    const pendingApproval = await prisma.purchaseApproval.findFirst({ where: { purchase_order_id: found.id, decision: "PENDING" }, orderBy: { submission_no: "desc" } });
    if (pendingApproval && isSubmitterOrCreator(found, pendingApproval, actorEmail)) throw new ForbiddenError(APPROVE_SELF_MESSAGE);
    try {
        return await withSignedDocumentObject<DecisionResult>(found.id, document, async (objectKey) => {
            const result = await prisma.$transaction(async (tx) => {
                const po = await lockPurchaseOrder(tx, slug);
                assertPurchaseOrderPermission(actor, supplierFromLockedPo(po), "approve");
                const key = keyOf(po.id);
                const replay = await findDecisionReplay(tx, key);
                if (replay) return { data: replay, replayed: true };
                if (po.status !== "PENDING_APPROVAL") throw invalidStatus("Hanya PO pending approval yang dapat disetujui");
                if (po.version !== body.expected_version) stalePurchaseOrder();
                const approval = await tx.purchaseApproval.findFirst({ where: { purchase_order_id: po.id, decision: "PENDING" }, orderBy: { submission_no: "desc" } });
                if (!approval) throw new ValidationError("Percobaan persetujuan tidak ditemukan");
                if (isSubmitterOrCreator(po, approval, actorEmail)) throw new ForbiddenError(APPROVE_SELF_MESSAGE);
                const items = await lockPurchaseOrderItems(tx, po.id);
                // The gate runs again at approve (BR6).
                await runPublishChecks(tx, po, items);
                await tx.purchaseApproval.update({ where: { id: approval.id }, data: { decision: "APPROVED", decided_by: actorEmail, decided_at: new Date() } });
                // BR2: the document row is part of the approve; the APPROVED row names it.
                const stored = await insertSignedDocument(tx, { po_id: po.id, key: objectKey, parsed: document, source: "APPROVE", revision_no: 0, uploaded_by: actorEmail });
                await publishLockedPurchaseOrder(tx, po, po.version, actorEmail, stored.slug);
                return finishDecision(tx, po, key, actor);
            });
            return { keep: !result.replayed, result };
        });
    } catch (error) {
        // L393: a parallel first request with the same key rolled back on the decision row; return the stored first result.
        if (isPrismaUniqueError(error)) {
            const replay = await findDecisionReplay(prisma, outsideKey);
            if (replay) return { data: replay, replayed: true };
        }
        throw error;
    }
};
export const requestPurchaseOrderCorrection = async (
    slug: string,
    body: RequestPurchaseOrderCorrectionDTO,
    actor: RequestUser,
    actorEmail: string,
): Promise<DecisionResult> =>
    prisma.$transaction(async (tx) => {
        const po = await lockPurchaseOrder(tx, slug);
        assertPurchaseOrderPermission(actor, supplierFromLockedPo(po), "approve");
        // S11: the replay check comes after the PO lock and the permission check, before any status rule.
        const key = correctionRequestKey(po.id, actor, body);
        const replay = await findDecisionReplay(tx, key);
        if (replay) return { data: replay, replayed: true };
        if (po.status !== "PENDING_APPROVAL") throw new ValidationError("Hanya PO pending approval yang dapat dikoreksi");
        if (po.version !== body.expected_version) stalePurchaseOrder();
        const approval = await tx.purchaseApproval.findFirst({ where: { purchase_order_id: po.id, decision: "PENDING" }, orderBy: { submission_no: "desc" } });
        if (!approval) throw new ValidationError("Percobaan persetujuan tidak ditemukan");
        const normalizedActorEmail = actorEmail.trim().toLowerCase();
        if (
            approval.submitted_by.trim().toLowerCase() === normalizedActorEmail
            || po.created_by.trim().toLowerCase() === normalizedActorEmail
        ) {
            throw new ForbiddenError("Pembuat atau pengaju PO tidak dapat meminta koreksi pada PO yang sama");
        }
        // Resolve anchors and snapshot previous values before any write so a rejected request changes nothing.
        const correctionRows = await buildCorrectionRows(tx, po.id, approval.id, body.corrections ?? []);
        await tx.purchaseApproval.update({ where: { id: approval.id }, data: { decision: "CORRECTION_REQUESTED", decided_by: actorEmail, decided_at: new Date(), reason: body.reason } });
        if (correctionRows.length > 0) await tx.purchaseApprovalCorrection.createMany({ data: correctionRows });
        await tx.purchaseOrder.update({ where: { id: po.id }, data: { status: "DRAFT", version: po.version + 1, updated_by: actorEmail } });
        await tx.purchaseOrderChange.create({ data: { po_id: po.id, type: "CORRECTION_REQUESTED", reason: body.reason, before: { status: "PENDING_APPROVAL", version: po.version }, after: { status: "DRAFT", version: po.version + 1 }, created_by: actorEmail } });
        return finishDecision(tx, po, key, actor);
    });
// Resubmit freezes what happened to each open correction; it never blocks the resubmit.
async function freezeCorrectionOutcomes(tx: Prisma.TransactionClient, poId: string): Promise<void> {
    const open = await tx.purchaseApprovalCorrection.findMany({
        where: { status: "OPEN", approval: { purchase_order_id: poId } },
    });
    if (open.length === 0) return;
    const [items, terms, charges] = await Promise.all([
        tx.purchaseOrderItem.findMany({ where: { po_id: poId }, select: { slug: true, ordered_qty: true, unit_price: true } }),
        tx.purchaseOrderPaymentTerm.findMany({ where: { po_id: poId }, orderBy: { sort_order: "asc" }, select: { percent_of_total: true, due_date: true } }),
        tx.purchaseOrderCharge.findMany({ where: { po_id: poId }, orderBy: { sort_order: "asc" }, select: { charge_type: true, percent_value: true, amount: true } }),
    ]);
    const rows: CorrectionRowsSnapshot = {
        items: items.map((item) => ({ po_item_slug: item.slug, ordered_qty: toMoneyNumber(item.ordered_qty), unit_price: toUnitPriceNumber(item.unit_price) })),
        payment_terms: terms.map((term) => ({ percent_of_total: toMoneyNumber(term.percent_of_total), due_date: toCorrectionDay(term.due_date) })),
        charges: charges.map((charge) => ({
            charge_type: charge.charge_type,
            percent_value: charge.percent_value === null ? null : toMoneyNumber(charge.percent_value),
            fixed_amount: charge.charge_type === "FIXED" ? toMoneyNumber(charge.amount) : null,
        })),
    };
    const outcomes = open.map((correction) => {
        const target = toCorrectionTarget(correction);
        const previous = correctionScalar(correction.previous_value);
        const suggested = correctionScalar(correction.suggested_value);
        const resolved = target && previous !== null && suggested !== null
            ? resolveCorrectionOutcome({ target, previous_value: previous, suggested_value: suggested }, rows)
            : null;
        return { id: correction.id, outcome: resolved?.outcome ?? null, outcome_value: resolved?.outcome_value ?? null };
    });
    // One statement for every open correction (D09); a null outcome_value stays SQL NULL, as Prisma.DbNull did.
    await tx.$executeRaw`
        UPDATE "purchase_approval_corrections" AS "c"
        SET "status" = 'ADDRESSED'::"PurchaseApprovalCorrectionStatus",
            "addressed_at" = NOW() AT TIME ZONE 'UTC',
            "outcome" = "v"."outcome"::"PurchaseApprovalCorrectionOutcome",
            "outcome_value" = "v"."outcome_value"::jsonb
        FROM unnest(
            ${outcomes.map((row) => row.id)}::text[],
            ${outcomes.map((row) => row.outcome)}::text[],
            ${outcomes.map((row) => (row.outcome_value === null ? null : JSON.stringify(row.outcome_value)))}::text[]
        ) AS "v"("id", "outcome", "outcome_value")
        WHERE "c"."id" = "v"."id"
    `;
}
// Approval locks each line's IDR snapshot at the approved rate in one statement (D09).
async function writeLineSnapshots(
    tx: Prisma.TransactionClient,
    items: Array<{ id: string; ordered_qty: Prisma.Decimal; unit_price: Prisma.Decimal }>,
    rate: Prisma.Decimal,
): Promise<void> {
    if (items.length === 0) return;
    const snapshots = items.map((item) => ({ id: item.id, ...lineSnapshot(item.ordered_qty, item.unit_price, rate) }));
    await tx.$executeRaw`
        UPDATE "purchase_order_items" AS "i"
        SET "unit_price_idr" = "v"."unit_price_idr",
            "line_total" = "v"."line_total",
            "line_total_idr" = "v"."line_total_idr",
            "updated_at" = NOW() AT TIME ZONE 'UTC'
        FROM unnest(
            ${snapshots.map((row) => row.id)}::text[],
            ${snapshots.map((row) => row.unit_price_idr.toString())}::numeric[],
            ${snapshots.map((row) => row.line_total.toString())}::numeric[],
            ${snapshots.map((row) => row.line_total_idr.toString())}::numeric[]
        ) AS "v"("id", "unit_price_idr", "line_total", "line_total_idr")
        WHERE "i"."id" = "v"."id"
    `;
}
const correctionScalar = (value: Prisma.JsonValue): number | string | null =>
    typeof value === "number" || typeof value === "string" ? value : null;
function toCorrectionTarget(correction: {
    scope: "PO_HEADER" | "PO_ITEM" | "PAYMENT_TERM" | "CHARGE";
    field: string | null;
    target_id: string | null;
    anchor_sort_order: number | null;
}): CorrectionTarget | null {
    // BR21: an item line is named by its PO line slug in `target_id`; the row has no RM anchor.
    if (correction.scope === "PO_ITEM" && correction.target_id !== null && (correction.field === "ordered_qty" || correction.field === "unit_price")) {
        return { scope: "PO_ITEM", po_item_slug: correction.target_id, field: correction.field };
    }
    if (correction.anchor_sort_order === null) return null;
    if (correction.scope === "PAYMENT_TERM" && (correction.field === "percent_of_total" || correction.field === "due_date")) {
        return { scope: "PAYMENT_TERM", sort_order: correction.anchor_sort_order, field: correction.field };
    }
    if (correction.scope === "CHARGE" && (correction.field === "fixed_amount" || correction.field === "percent_value")) {
        return { scope: "CHARGE", sort_order: correction.anchor_sort_order, field: correction.field };
    }
    return null;
}
async function buildCorrectionRows(
    tx: Prisma.TransactionClient,
    poId: string,
    approvalId: string,
    corrections: readonly PurchaseOrderCorrectionInputDTO[],
): Promise<Prisma.PurchaseApprovalCorrectionCreateManyInput[]> {
    if (corrections.length === 0) return [];
    const [items, terms, charges] = await Promise.all([
        tx.purchaseOrderItem.findMany({ where: { po_id: poId }, select: { slug: true, ordered_qty: true, unit_price: true } }),
        tx.purchaseOrderPaymentTerm.findMany({ where: { po_id: poId }, select: { sort_order: true, percent_of_total: true, due_date: true } }),
        tx.purchaseOrderCharge.findMany({ where: { po_id: poId }, select: { sort_order: true, charge_type: true, percent_value: true, amount: true } }),
    ]);
    const anchorMissing = (): never => {
        throw new BadRequestError("Baris yang dikoreksi tidak ditemukan pada PO", "PURCHASE_CORRECTION_ANCHOR_NOT_FOUND");
    };
    return corrections.map((correction) => {
        let previous: number | string;
        let anchor: { target_id?: string; anchor_sort_order: number | null };
        if (correction.scope === "PO_ITEM") {
            const item = items.find((row) => row.slug === correction.po_item_slug) ?? anchorMissing();
            previous = correction.field === "ordered_qty" ? toMoneyNumber(item.ordered_qty) : toUnitPriceNumber(item.unit_price);
            // BR21 (AC22): the PO line slug is the anchor; `anchor_rm_id` stays empty.
            anchor = { target_id: item.slug, anchor_sort_order: null };
        } else if (correction.scope === "PAYMENT_TERM") {
            const term = terms.find((row) => row.sort_order === correction.sort_order) ?? anchorMissing();
            previous = correction.field === "due_date" ? toCorrectionDay(term.due_date) : toMoneyNumber(term.percent_of_total);
            anchor = { anchor_sort_order: term.sort_order };
        } else {
            const charge = charges.find((row) => row.sort_order === correction.sort_order) ?? anchorMissing();
            const fits = correction.field === "fixed_amount" ? charge.charge_type === "FIXED" : charge.charge_type === "PERCENT";
            if (!fits) throw new BadRequestError("Field koreksi tidak sesuai tipe biaya", "PURCHASE_CORRECTION_FIELD_MISMATCH");
            previous = toMoneyNumber(correction.field === "fixed_amount" ? charge.amount : (charge.percent_value ?? new Prisma.Decimal(0)));
            anchor = { anchor_sort_order: charge.sort_order };
        }
        if (correctionValuesEqual(correction.field, previous, correction.suggested_value)) {
            throw new BadRequestError("Usulan koreksi sama dengan nilai saat ini", "PURCHASE_CORRECTION_NO_CHANGE");
        }
        return {
            purchase_approval_id: approvalId, scope: correction.scope, field: correction.field,
            ...anchor, previous_value: previous, suggested_value: correction.suggested_value,
            reason: correction.reason ?? null,
        };
    });
}
