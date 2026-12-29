import type { Prisma, PurchaseOrderRevision } from "@prisma/client";
import { PURCHASE_ORDER_ERROR_CODE, type ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { RequestPurchaseOrderAmendSchema } from "@erp/shared/purchase/po/amend/amend.schema";
import { prisma } from "../../../../../config/prisma.js";
import { auditIdentityOf, logActivityForTransaction } from "../../../../../lib/activity-logger.js";
import { AppError, ConflictError, ForbiddenError, NotFoundError, ValidationError } from "../../../../../lib/errors.js";
import { hashRequest } from "../../../../../lib/idempotency.js";
import { isPrismaUniqueError } from "../../../../../lib/prisma-errors.js";
import type { RequestUser } from "../../../../../types/index.js";
import { lockOrderedPurchaseOrders, readSplitFamily, type RevisionLockStep } from "../../internal/purchase-order-revision.shared.js";
import type { WorkOrderSums } from "../../internal/work-order-sums.shared.js";
import { assertWorkOrderSumsUnchanged } from "../draft-action/draft-action.locks.shared.js";
import { findDecisionReplay, storeDecisionRequest, type DecisionRequestKey } from "../../internal/purchase-request-replay.shared.js";
import { assertPurchaseOrderPermission, lockPurchaseOrder, supplierFromLockedPo, type LockedPurchaseOrderRow, type PurchaseOrderAction } from "../../internal/purchase-order.shared.js";
import { runAmend, type AmendRevisionRef } from "../amend/amend.service.js";
import { applyCancelRemainder, resolveDetail } from "../po.service.js";
import { insertSignedDocument, withSignedDocumentObject } from "../signed-document/signed-document.store.shared.js";
import type { ParsedSignedDocument } from "../signed-document/signed-document.upload.shared.js";
import type { StoredSplitRequest } from "./revision.classify.shared.js";
import { listPurchaseOrderRevisions, readPurchaseOrderRevision } from "./revision.read.shared.js";
import { readPurchaseOrderSnapshot } from "./revision.snapshot.shared.js";
import { applySplit } from "./split-ab.apply.shared.js";

// T32 (transaction-control flow.md → Revision lifecycle → Approve, Return, Withdraw; BR4, BR21, BR22, BR23, BR27, BR29). The
// decisions on a waiting revision. The approve re-runs the amend core or the cancel core on the current data under the N6 locks
// (BR22); a guard that fails answers 409 `PO_REVISION_GUARD_FAILED` and the revision stays `PENDING`. T34 adds the split branch.

export type RevisionDecisionResult = {
    data: ResponsePurchaseOrderDTO;
    replayed: boolean;
    /** The text of the activity log row that the service wrote; empty on a replay. */
    activity: string;
    auditLogged: boolean;
};

export type RevisionApproveInput = {
    /** The signed PO document of an `AMEND`; `null` for a `CANCEL_REMAINDER`. */
    document: ParsedSignedDocument | null;
    /** The document of PO B of a split; `null` for the other types. */
    document_b: ParsedSignedDocument | null;
    idempotency_key: string;
};
export type RevisionReasonInput = { reason: string; idempotency_key: string };

type CancelCancellations = Parameters<typeof applyCancelRemainder>[1]["body"]["cancellations"];

const sameEmail = (left: string, right: string): boolean => left.trim().toLowerCase() === right.trim().toLowerCase();
const isoDay = (value: Date | null): string | null => value?.toISOString().slice(0, 10) ?? null;

const notPending = (): ConflictError => new ConflictError("Revisi sudah diputuskan atau ditarik", PURCHASE_ORDER_ERROR_CODE.PO_REVISION_NOT_PENDING);

/** S11: scope `po:<po id>:<action>:<actor id>`; the key is lowercased before the lookup and the hash (L469). */
const decisionKey = (poId: string, action: "revision_approve" | "revision_return" | "revision_withdraw", actor: RequestUser, key: string, hashed: Record<string, unknown>): DecisionRequestKey => ({
    scope: `po:${poId}:${action}:${actor.id}`,
    key: key.toLowerCase(),
    hash: hashRequest(hashed),
});

/**
 * The PO and the revision read without a lock (flow.md steps 2): 404 for an unknown PO or revision, and the category key of
 * the action before any other answer (S05). The transaction reads both again under the lock.
 */
const readHead = async (
    poSlug: string,
    revisionSlug: string,
    actor: RequestUser,
    action: (type: PurchaseOrderRevision["type"]) => PurchaseOrderAction,
): Promise<{ poId: string; type: PurchaseOrderRevision["type"]; requestedBy: string; poCreatedBy: string }> => {
    const po = await prisma.purchaseOrder.findUnique({ where: { slug: poSlug }, select: { id: true, created_by: true, supplier: { select: { source: true, is_fragrance: true } } } });
    if (!po) throw new NotFoundError("Purchase Order tidak ditemukan");
    const revision = await prisma.purchaseOrderRevision.findFirst({ where: { slug: revisionSlug, po_id: po.id }, select: { type: true, requested_by: true } });
    if (!revision) throw new NotFoundError("Revisi tidak ditemukan");
    assertPurchaseOrderPermission(actor, po.supplier, action(revision.type));
    return { poId: po.id, type: revision.type, requestedBy: revision.requested_by, poCreatedBy: po.created_by };
};

/** The revision row of this PO under the PO lock. */
const readRevisionLocked = async (tx: Prisma.TransactionClient, poId: string, revisionSlug: string): Promise<PurchaseOrderRevision> => {
    const revision = await tx.purchaseOrderRevision.findFirst({ where: { slug: revisionSlug, po_id: poId } });
    if (!revision) throw new NotFoundError("Revisi tidak ditemukan");
    return revision;
};

/** BR21, S14: the requester and the PO creator do not decide; an act-as session does not decide (AB1, AB5). */
const assertMayDecide = (actor: RequestUser, requestedBy: string, poCreatedBy: string): void => {
    if (actor.act !== undefined) throw new ForbiddenError("Persetujuan revisi tidak dapat dilakukan dalam sesi act-as");
    if (sameEmail(actor.email, requestedBy) || sameEmail(actor.email, poCreatedBy)) {
        throw new ForbiddenError("Pemohon revisi dan pembuat PO tidak dapat memutuskan revisi ini");
    }
};

/**
 * BR22: a guard of the amend or cancel core that fails at the approve answers 409 `PO_REVISION_GUARD_FAILED`. `details` carries
 * the code and the text of the guard. The caller's transaction rolls back and the revision stays `PENDING`.
 */
const asGuardFailure = async <T>(work: () => Promise<T>): Promise<T> => {
    try {
        return await work();
    } catch (error) {
        if (error instanceof AppError && [400, 404, 409, 422].includes(error.statusCode)) {
            throw new ConflictError("Revisi tidak dapat diterapkan pada data PO saat ini", PURCHASE_ORDER_ERROR_CODE.PO_REVISION_GUARD_FAILED, { code: error.code, message: error.message });
        }
        throw error;
    }
};

type StoredAmendRequest = { after: Record<string, unknown>; before: Record<string, unknown> };
type StoredTerm = { slug: string; amount: number; due_date: string };

/**
 * Newer wins (BR21, AC40, AC43): a field of the stored request whose current value differs from its stored `before` value was
 * changed by a later immediate revision. The re-run drops that field and keeps the current value. Only the ETA, the notes, and
 * same-payable terms can change during the wait, so a value field is never dropped. When the terms are dropped and the payable
 * changes, the amend core re-plans the unpaid terms (`replanUnpaidTerms`).
 */
const reconcileAmendRequest = (
    request: StoredAmendRequest,
    po: LockedPurchaseOrderRow,
    currentTerms: StoredTerm[],
): { fields: Record<string, unknown>; replanUnpaidTerms: boolean } => {
    const fields: Record<string, unknown> = { ...request.after };
    if ("expected_delivery_date" in fields && isoDay(po.expected_delivery_date) !== (request.before.expected_delivery_date ?? null)) delete fields.expected_delivery_date;
    // A rate-only request stores no terms (`[]`): the core re-resolves the stored terms itself.
    if (Array.isArray(fields.payment_terms) && fields.payment_terms.length === 0) delete fields.payment_terms;
    let replanUnpaidTerms = false;
    if ("payment_terms" in fields && JSON.stringify(currentTerms) !== JSON.stringify(request.before.payment_terms ?? [])) {
        delete fields.payment_terms;
        replanUnpaidTerms = true;
    }
    return { fields, replanUnpaidTerms: replanUnpaidTerms || !("payment_terms" in fields) };
};

/** The body of the amend core from the kept fields of the stored request (the wire schema checks the shape, S10). */
const amendBodyOf = (fields: Record<string, unknown>, po: LockedPurchaseOrderRow, reason: string): ReturnType<typeof RequestPurchaseOrderAmendSchema.parse> => {
    const lines = Array.isArray(fields.items) ? (fields.items as Array<Record<string, unknown>>) : undefined;
    return RequestPurchaseOrderAmendSchema.parse({
        expected_version: po.version,
        reason,
        idempotency_key: crypto.randomUUID(),
        ...(fields.expected_delivery_date === undefined ? {} : { expected_delivery_date: fields.expected_delivery_date }),
        ...(fields.po_date === undefined ? {} : { po_date: fields.po_date }),
        ...(fields.po_number_change === undefined ? {} : { po_number_change: fields.po_number_change }),
        ...(fields.currency === undefined ? {} : { currency: fields.currency }),
        ...(fields.exchange_rate === undefined ? {} : { exchange_rate: fields.exchange_rate }),
        ...(fields.expected_exchange_rate_history_id === undefined ? {} : { expected_exchange_rate_history_id: fields.expected_exchange_rate_history_id }),
        ...(lines === undefined ? {} : { items: lines.map(({ line_slug: itemSlug, ...rest }) => ({ item_slug: itemSlug, ...rest })) }),
        ...(fields.charges === undefined ? {} : { charges: fields.charges }),
        ...(fields.no_additional_charges === undefined ? {} : { no_additional_charges: fields.no_additional_charges }),
        ...(fields.vat_exempt === undefined ? {} : { vat_exempt: fields.vat_exempt }),
        ...(fields.payment_terms === undefined ? {} : { payment_terms: fields.payment_terms }),
    });
};

const documentError = (code: "SIGNED_DOCUMENT_REQUIRED" | "SIGNED_DOCUMENT_NOT_EXPECTED", part: string): ValidationError => {
    const message = code === "SIGNED_DOCUMENT_REQUIRED" ? "Dokumen PO bertanda tangan wajib dilampirkan" : "Revisi ini tidak memerlukan dokumen bertanda tangan";
    return new ValidationError(message, [{ path: [part], message }], code === "SIGNED_DOCUMENT_REQUIRED" ? 422 : 400, PURCHASE_ORDER_ERROR_CODE[code]);
};

/**
 * The PO under the N6 locks, or, when the PO left the revision statuses, the PO row alone with the status refusal. A split locks
 * every PO of its family (`family`, read before the lock); only the PO of the revision needs an open status.
 */
const lockApproveTarget = async (
    tx: Prisma.TransactionClient,
    poSlug: string,
    actor: RequestUser,
    family: readonly string[],
    onStep: ApproveOptions["onStep"],
): Promise<{ po: LockedPurchaseOrderRow; family: LockedPurchaseOrderRow[]; workOrderSums: WorkOrderSums | null; statusRefusal: ValidationError | null }> => {
    try {
        const locked = await lockOrderedPurchaseOrders(tx, {
            actor, action: "approve", purchaseOrders: family.map((slug) => ({ slug })), statusSlug: poSlug, ...(onStep === undefined ? {} : { onStep }),
        });
        const po = locked.purchaseOrders.find((row) => row.slug === poSlug);
        if (po === undefined) throw new Error(`The lock helper did not return PO ${poSlug}`);
        return { po, family: locked.purchaseOrders, workOrderSums: locked.workOrderSums, statusRefusal: null };
    } catch (error) {
        // The helper refuses the status after the category permission: a replay or a closed revision still answers first.
        if (!(error instanceof ValidationError) || error.statusCode !== 422) throw error;
        const po = await lockPurchaseOrder(tx, poSlug);
        return { po, family: [po], workOrderSums: null, statusRefusal: error };
    }
};

/** A split approve that locked a family which changed after its read: the caller runs the approve again with the new family. */
class SplitFamilyChanged extends Error {}
const FAMILY_ATTEMPTS = 3;

export type ApproveOptions = {
    /** Called after each lock step of N6; a test records the order with it. */
    onStep?: (step: RevisionLockStep) => Promise<void> | void;
};

/**
 * The approve of a waiting `AMEND` (with the signed document, BR4) or `CANCEL_REMAINDER` (no document, BR23). The document is put
 * to S3 before the transaction and deleted when the transaction does not keep it (flow.md → Approve, steps 3 to 6).
 */
export const approvePurchaseOrderRevision = async (
    poSlug: string,
    revisionSlug: string,
    input: RevisionApproveInput,
    actor: RequestUser,
    actorEmail: string,
    options: ApproveOptions = {},
): Promise<RevisionDecisionResult> => {
    const head = await readHead(poSlug, revisionSlug, actor, () => "approve");
    // The same refusal as under the lock, before any S3 put (AB1).
    assertMayDecide(actor, head.requestedBy, head.poCreatedBy);
    const isSplit = head.type === "SPLIT";
    const withDocument = head.type === "AMEND" || isSplit;
    if (!withDocument && (input.document !== null || input.document_b !== null)) throw documentError("SIGNED_DOCUMENT_NOT_EXPECTED", input.document !== null ? "document" : "document_b");
    if (!isSplit && input.document_b !== null) throw documentError("SIGNED_DOCUMENT_NOT_EXPECTED", "document_b");
    if (withDocument && input.document === null) throw documentError("SIGNED_DOCUMENT_REQUIRED", "document");
    // BR25 (AC36): a split needs a new signed document for PO A and one for PO B; one alone applies nothing.
    if (isSplit && input.document_b === null) throw documentError("SIGNED_DOCUMENT_REQUIRED", "document_b");
    // The family is read before the lock to name the POs to lock; the transaction reads it again under the locks.
    const familyAtRead = isSplit ? (await readSplitFamily(prisma, head.poId))?.family.map((row) => row.slug) ?? [poSlug] : [poSlug];
    const key = decisionKey(head.poId, "revision_approve", actor, input.idempotency_key, {
        revision_slug: revisionSlug, document_sha256: input.document?.sha256 ?? null, document_b_sha256: input.document_b?.sha256 ?? null,
    });
    const earlyReplay = await findDecisionReplay(prisma, key);
    if (earlyReplay) return { data: earlyReplay, replayed: true, activity: "", auditLogged: false };

    type ObjectKeys = { a: string | null; b: string | null; poBId: string };
    let family = familyAtRead;
    const decide = (keys: ObjectKeys) => prisma.$transaction(async (tx): Promise<RevisionDecisionResult> => {
        const { po, family: lockedFamily, workOrderSums, statusRefusal } = await lockApproveTarget(tx, poSlug, actor, family, options.onStep);
        const replay = await findDecisionReplay(tx, key);
        if (replay) return { data: replay, replayed: true, activity: "", auditLogged: false };
        const revision = await readRevisionLocked(tx, po.id, revisionSlug);
        if (revision.status !== "PENDING") throw notPending();
        assertMayDecide(actor, revision.requested_by, po.created_by);
        if (statusRefusal !== null) {
            throw new ConflictError("Revisi tidak dapat diterapkan pada data PO saat ini", PURCHASE_ORDER_ERROR_CODE.PO_REVISION_GUARD_FAILED, { code: statusRefusal.code, message: statusRefusal.message });
        }
        const revisionNo = (await tx.purchaseOrder.findUniqueOrThrow({ where: { id: po.id }, select: { revision_no: true } })).revision_no + 1;
        let applied: { before: Prisma.InputJsonObject; after: Prisma.InputJsonObject };
        let childPoId: string | null = null;
        if (revision.type === "SPLIT") {
            if (input.document === null || keys.a === null) throw documentError("SIGNED_DOCUMENT_REQUIRED", "document");
            if (input.document_b === null || keys.b === null) throw documentError("SIGNED_DOCUMENT_REQUIRED", "document_b");
            // The next letter is chosen under the locks of the whole family. A family that grew since the read (another split
            // approve committed first) has a PO that this transaction did not lock: roll back and lock the new family.
            const currentFamily = (await readSplitFamily(tx, po.id))?.family.map((row) => row.slug) ?? [po.slug];
            if (currentFamily.length !== lockedFamily.length || currentFamily.some((slug) => !lockedFamily.some((row) => row.slug === slug))) {
                family = currentFamily;
                throw new SplitFamilyChanged();
            }
            const split = await asGuardFailure(() => applySplit(tx, {
                po, revision: { id: revision.id, reason: revision.reason, requested_by: revision.requested_by, request: revision.request as StoredSplitRequest }, revisionNo, poBId: keys.poBId,
                documents: { a: { key: keys.a!, parsed: input.document! }, b: { key: keys.b!, parsed: input.document_b! } }, actor, actorEmail,
            }));
            // N16: the allocations moved between two POs, so the sum of every WO stays the same.
            if (workOrderSums !== null) await assertWorkOrderSumsUnchanged(tx, workOrderSums);
            await logActivityForTransaction(tx, auditIdentityOf(actor), "UPDATE", split.activity);
            applied = { before: split.before, after: split.after };
            childPoId = split.childId;
        } else if (revision.type === "AMEND") {
            if (input.document === null || keys.a === null) throw documentError("SIGNED_DOCUMENT_REQUIRED", "document");
            const objectKey = keys.a;
            const document = await insertSignedDocument(tx, { po_id: po.id, key: objectKey, parsed: input.document, source: "REVISION", revision_no: revisionNo, revision_id: revision.id, uploaded_by: actor.email });
            const ref: AmendRevisionRef = { slug: revision.slug, no: revisionNo, signedDocumentSlug: document.slug };
            const terms = (await tx.purchaseOrderPaymentTerm.findMany({ where: { po_id: po.id }, orderBy: { sort_order: "asc" }, select: { slug: true, amount: true, due_date: true } }))
                .map((term): StoredTerm => ({ slug: term.slug, amount: term.amount.toNumber(), due_date: isoDay(term.due_date) ?? "" }));
            const kept = reconcileAmendRequest(revision.request as StoredAmendRequest, po, terms);
            const run = await asGuardFailure(() => runAmend(tx, {
                po, body: amendBodyOf(kept.fields, po, revision.reason), actor, actorEmail, apply: ref, replanUnpaidTerms: kept.replanUnpaidTerms,
            }, ref));
            if (run.kind !== "APPLIED") throw new Error("The amend core did not apply");
            await logActivityForTransaction(tx, auditIdentityOf(actor), "UPDATE", `Revisi PO ${po.slug} disetujui Rev ${revisionNo}`);
            applied = { before: run.before, after: run.after };
        } else {
            const before = await readPurchaseOrderSnapshot(tx, po.id);
            const cancellations = (revision.request as { cancellations: CancelCancellations }).cancellations;
            await asGuardFailure(() => applyCancelRemainder(tx, { po, body: { expected_version: po.version, reason: revision.reason, cancellations }, actorEmail }));
            // The cancel core writes the PO row and the `REMAINDER_CANCELLED` row; this row and the PO carry the revision (data.md → History row shape).
            const row = await tx.purchaseOrderChange.findFirstOrThrow({ where: { po_id: po.id, type: "REMAINDER_CANCELLED" }, orderBy: { created_at: "desc" }, select: { id: true, after: true } });
            await tx.purchaseOrderChange.update({ where: { id: row.id }, data: { after: { ...(row.after as Prisma.InputJsonObject), revision_no: revisionNo, revision_slug: revision.slug, signed_document_slug: null } } });
            await tx.purchaseOrder.update({ where: { id: po.id }, data: { revision_no: revisionNo } });
            await logActivityForTransaction(tx, auditIdentityOf(actor), "UPDATE", `Revisi PO ${po.slug} disetujui Rev ${revisionNo}`);
            applied = { before, after: await readPurchaseOrderSnapshot(tx, po.id) };
        }
        // E03: the atomic guard; the row is `PENDING` under the PO lock, so a count of 0 is a defect or a direct write.
        const closed = await tx.purchaseOrderRevision.updateMany({
            where: { id: revision.id, status: "PENDING" },
            data: {
                status: "APPLIED", revision_no: revisionNo, before_snapshot: applied.before, after_snapshot: applied.after, decided_by: actor.email, decided_at: new Date(),
                ...(childPoId === null ? {} : { child_po_id: childPoId }),
            },
        });
        if (closed.count !== 1) throw notPending();
        const data = await resolveDetail(po.slug, actor, false, tx);
        await storeDecisionRequest(tx, key, po.id, data);
        return { data, replayed: false, activity: `Revisi PO ${po.slug} disetujui Rev ${revisionNo}`, auditLogged: true };
    });

    /** A split runs again with the new family when the family grew between the read and the locks (at most `FAMILY_ATTEMPTS` times). */
    const decideWithFamily = async (keys: ObjectKeys): Promise<RevisionDecisionResult> => {
        for (let attempt = 1; ; attempt += 1) {
            try {
                return await decide(keys);
            } catch (error) {
                if (!(error instanceof SplitFamilyChanged)) throw error;
                if (attempt >= FAMILY_ATTEMPTS) {
                    throw new ConflictError("Revisi tidak dapat diterapkan pada data PO saat ini", PURCHASE_ORDER_ERROR_CODE.PO_REVISION_GUARD_FAILED, { code: "PO_SPLIT_FAMILY_CHANGED", message: "Keluarga split PO berubah. Coba lagi." });
                }
            }
        }
    };

    try {
        const noKeys = { a: null, b: null, poBId: crypto.randomUUID() };
        if (!withDocument || input.document === null) return await decideWithFamily(noKeys);
        // The id of PO B comes first so that the object key of its document names it (AB8); a retry keeps it.
        const poBId = crypto.randomUUID();
        const documentB = input.document_b;
        return await withSignedDocumentObject<RevisionDecisionResult>(head.poId, input.document, async (keyA) => {
            const run = async (keyB: string | null): Promise<{ keep: boolean; result: RevisionDecisionResult }> => {
                const result = await decideWithFamily({ a: keyA, b: keyB, poBId });
                return { keep: !result.replayed, result };
            };
            if (documentB === null) return run(null);
            const result = await withSignedDocumentObject<RevisionDecisionResult>(poBId, documentB, run);
            return { keep: !result.replayed, result };
        });
    } catch (error) {
        // L393: a parallel first request with the same key rolled back on the decision row; return the stored first result.
        if (isPrismaUniqueError(error)) {
            const replay = await findDecisionReplay(prisma, key);
            if (replay) return { data: replay, replayed: true, activity: "", auditLogged: false };
        }
        throw error;
    }
};

/**
 * The close of a waiting revision without a change of the PO: a return by the approver (BR21) or a withdraw by a holder of the
 * request key (BR29). It locks the PO row only (flow.md → Lock order), checks the row, writes the history row and the log.
 */
const closeRevision = async (
    kind: "return" | "withdraw",
    poSlug: string,
    revisionSlug: string,
    input: RevisionReasonInput,
    actor: RequestUser,
    actorEmail: string,
): Promise<RevisionDecisionResult> => {
    const action = (type: PurchaseOrderRevision["type"]): PurchaseOrderAction => (kind === "return" ? "approve" : type === "CANCEL_REMAINDER" ? "order" : "amend");
    const head = await readHead(poSlug, revisionSlug, actor, action);
    const key = decisionKey(head.poId, kind === "return" ? "revision_return" : "revision_withdraw", actor, input.idempotency_key, { revision_slug: revisionSlug, reason: input.reason });
    const earlyReplay = await findDecisionReplay(prisma, key);
    if (earlyReplay) return { data: earlyReplay, replayed: true, activity: "", auditLogged: false };
    try {
        return await prisma.$transaction(async (tx): Promise<RevisionDecisionResult> => {
            const po = await lockPurchaseOrder(tx, poSlug);
            assertPurchaseOrderPermission(actor, supplierFromLockedPo(po), action(head.type));
            const replay = await findDecisionReplay(tx, key);
            if (replay) return { data: replay, replayed: true, activity: "", auditLogged: false };
            const revision = await readRevisionLocked(tx, po.id, revisionSlug);
            if (revision.status !== "PENDING") throw notPending();
            if (kind === "return") assertMayDecide(actor, revision.requested_by, po.created_by);
            const closed = await tx.purchaseOrderRevision.updateMany({
                where: { id: revision.id, status: "PENDING" },
                data: { status: kind === "return" ? "RETURNED" : "WITHDRAWN", close_reason: input.reason, decided_by: actor.email, decided_at: new Date() },
            });
            if (closed.count !== 1) throw notPending();
            await tx.purchaseOrderChange.create({
                data: {
                    po_id: po.id, po_item_id: null, type: kind === "return" ? "REVISION_RETURNED" : "REVISION_WITHDRAWN", reason: input.reason,
                    before: {}, after: { revision_slug: revision.slug, type: revision.type }, created_by: actorEmail,
                },
            });
            const activity = kind === "return" ? `Revisi PO ${po.slug} dikembalikan` : `Revisi PO ${po.slug} ditarik (${revision.type})`;
            await logActivityForTransaction(tx, auditIdentityOf(actor), "UPDATE", activity);
            const data = await resolveDetail(po.slug, actor, false, tx);
            await storeDecisionRequest(tx, key, po.id, data);
            return { data, replayed: false, activity, auditLogged: true };
        });
    } catch (error) {
        if (isPrismaUniqueError(error)) {
            const replay = await findDecisionReplay(prisma, key);
            if (replay) return { data: replay, replayed: true, activity: "", auditLogged: false };
        }
        throw error;
    }
};

/** BR21: the Approver PO returns a waiting revision with a reason; the PO stays unchanged. */
export const returnPurchaseOrderRevision = (poSlug: string, revisionSlug: string, input: RevisionReasonInput, actor: RequestUser, actorEmail: string): Promise<RevisionDecisionResult> =>
    closeRevision("return", poSlug, revisionSlug, input, actor, actorEmail);

/** BR29: a holder of the request key of the type in the PO category withdraws a waiting revision with a reason. */
export const withdrawPurchaseOrderRevision = (poSlug: string, revisionSlug: string, input: RevisionReasonInput, actor: RequestUser, actorEmail: string): Promise<RevisionDecisionResult> =>
    closeRevision("withdraw", poSlug, revisionSlug, input, actor, actorEmail);

/** `GET /:slug/revisions` (BR19): the controller never holds the database client (arch D1). */
export const listRevisions = (poSlug: string, actor: RequestUser) => listPurchaseOrderRevisions(prisma, poSlug, actor);

/** `GET /:slug/revisions/:revision_slug`: one row with the compare rows, the proposed state, and the split read. */
export const readRevision = (poSlug: string, revisionSlug: string, actor: RequestUser) => readPurchaseOrderRevision(prisma, poSlug, revisionSlug, actor);
