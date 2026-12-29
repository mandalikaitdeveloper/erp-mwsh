import { Prisma, type PurchaseChargeBilledBy, type PurchaseChargeTreatment } from "@prisma/client";
import { UNIT_PRICE_DECIMALS } from "@erp/shared/lib/unit-price";
import { zDate } from "@erp/shared/lib/boundary";
import { buildPurchaseOrderNumber, isConformingPurchaseOrderNumber, parsePurchaseOrderNumber, type RequestPurchaseOrderNumberChangeDTO } from "@erp/shared/purchase/po/po-number-series";
import { prisma } from "../../../../../config/prisma.js";
import { auditIdentityOf, logActivityForTransaction } from "../../../../../lib/activity-logger.js";
import { BadRequestError, ConflictError, NotFoundError, ValidationError } from "../../../../../lib/errors.js";
import type { RequestUser } from "../../../../../types/index.js";
import type { ResponsePurchaseOrderDTO } from "../po.schema.js";
import type { RequestPurchaseOrderAmendDTO } from "./amend.schema.js";
import { jakartaDay, findMasterRate, resolveApprovalRate } from "../../internal/purchase-order.shared.js";
import { makeSlug } from "../../internal/purchase-order.shared.js";
import { resolveDetail, storedChargeChoices } from "../po.service.js";
import { assertChargeChoices, resolveChargeChoices, type ChargeChoices } from "../../internal/purchase-order.shared.js";
import { assertPurchaseOrderPermission, assertPurchaseTotalsWithinBounds, calculatePurchaseOrderTotals, chargeInputsFromRows, isNumberTakenError, isPurchaseOrderNumberHeld, lineSnapshot, lockPurchaseOrder, lockPurchaseOrderItems, lockPurchaseOrderNumberSequence, manualNumberTakenError, reallocatePurchaseOrderTerms, resolveChargeCategories, stalePurchaseOrder, supplierFromLockedPo, type ChargeInput, type LockedPurchaseOrderRow } from "../../internal/purchase-order.shared.js";
import { planAmendLineQuantity, resolveAmendPaymentTerms, type AmendQtyPlan, type AmendTermInput, type ResolvedAmendTerm } from "./amend.utils.js";
import { loadSupplierCoverageForItems, purchasePeriodKey } from "../../../../../lib/purchase-coverage/coverage.js";
import { derivePurchaseOrderStatusFromDb, lockAllocatedWorkOrders, assertPurchaseOrderDateAllowed, findNumberChangeBlock, NUMBER_CHANGE_BLOCK_MESSAGE, workOrderMonthKey } from "../../internal/purchase-order.shared.js";
import { allocatePurchaseOrderNumber, automaticNumberTakenError, purchaseOrderNumberSeries } from "../../internal/purchase-order-number.shared.js";
import { amendRequestKey, storeDecisionRequest, type DecisionRequestKey } from "../../internal/purchase-request-replay.shared.js";
import { assertSameRequest } from "../../../../../lib/idempotency.js";
import { PurchaseOrderRevisionOutcomeSchema, type PurchaseOrderRevisionOutcomeDTO } from "@erp/shared/purchase/po/revision/revision.schema";
import { PURCHASE_ORDER_ERROR_CODE, ResponsePurchaseOrderSchema } from "@erp/shared/purchase/po/po.schema";
import { lockOrderedPurchaseOrders, writePendingRevision } from "../../internal/purchase-order-revision.shared.js";
import { buildAmendRequest, classifyAmend, type StoredAmendLine } from "../revision/revision.classify.shared.js";
import { planSplitRequest } from "../revision/split-ab.request.shared.js";
import { assertRevisionCapacity, readPurchaseOrderSnapshot, type PurchaseOrderSnapshot } from "../revision/revision.snapshot.shared.js";
import { assertNoActivePoLineForItem, lockItemRowsInOrder } from "../po.service.js";
import { itemUnitQuantity } from "../../../../../lib/item-unit-quantity.js";
import { findUnitLockedLineIds, purchasableItemSelect, resolveLineRatio, toPurchasableItem, type PurchasableItem } from "../../internal/purchase-order.shared.js";
import type { RatioText } from "@erp/shared/lib/unit-ratio";
import { upsertPoEta } from "../../internal/purchase-order-eta.shared.js";

/** BR6, BR8: the unit a line has after the amend, with its frozen ratio. `changed`: the amend moves the line to it (BR24). */
type LineUnitPlan = { unitId: number; unitName: string; ratio: RatioText; changed: boolean };

/**
 * `replayed`: the stored first response of the key (BR17). `auditLogged`: the service wrote the activity log. The detail carries the
 * `revision_outcome` of the request (api.md → Revision classification); a replay of a key stored before PU3 has none.
 */
export type AmendPurchaseOrderResult = {
    data: ResponsePurchaseOrderDTO & { revision_outcome?: PurchaseOrderRevisionOutcomeDTO };
    activity: string;
    replayed: boolean;
    auditLogged: boolean;
};

const CHOICE_LABELS = { no_additional_charges: "Tanpa biaya tambahan", vat_exempt: "Non-PPN" } as const;
const iso = (value: Date | null): string | null => value?.toISOString() ?? null;
// CODE be r1 BC-1: `zDate` accepts a timestamp, and `@db.Date` stores its UTC day. A request date is read as that
// day, so a timestamp on the stored day is the same date; the number and the series period come from the day.
// CODE be r2 R2B-1: a copy with the UTC time cleared keeps the years 0 to 99, which `Date.UTC` maps to 1900 to 1999.
const utcDay = (value: Date): Date => {
    const day = new Date(value.getTime());
    day.setUTCHours(0, 0, 0, 0);
    return day;
};
const sameDay = (left: Date | null, right: Date | null): boolean =>
    (left === null ? null : utcDay(left).getTime()) === (right === null ? null : utcDay(right).getTime());
// CODE be r2 R2B-1: a timestamp can pass the wire check of its local calendar day while its UTC day cannot be read
// back by the shared wire date (`zDate`, for example the year 99). The change row and the replay would then fail to
// parse, so the amend refuses such a day on its field before any write.
const DATE_NOT_HOLDABLE_MESSAGE = "Tanggal tidak valid";
const requestDay = (field: "po_date" | "expected_delivery_date", value: Date | string): Date => {
    const day = utcDay(new Date(value));
    if (!zDate.safeParse(day.toISOString().slice(0, 10)).success) {
        throw new ValidationError(DATE_NOT_HOLDABLE_MESSAGE, [{ path: [field], message: DATE_NOT_HOLDABLE_MESSAGE }]);
    }
    return day;
};
/** After the BR3 check every line of the PO is an item line. */
const itemIdOf = (line: { item_id: string | null; slug: string }): string => {
    if (line.item_id === null) throw new Error(`PO line ${line.slug} has no item`);
    return line.item_id;
};
/** README Defaults, flow.md → Split numbering: a PO of a split family keeps its number (422 `PO_SPLIT_NUMBER_LOCKED`). */
const assertSplitNumberUnlocked = async (tx: Prisma.TransactionClient, poId: string): Promise<void> => {
    const own = await tx.purchaseOrder.findUniqueOrThrow({ where: { id: poId }, select: { split_base_number: true } });
    if (own.split_base_number === null) return;
    throw new ValidationError("Nomor PO hasil split tidak dapat diubah", [{ path: ["po_number_change"], message: "Nomor PO hasil split tidak dapat diubah" }], 422, PURCHASE_ORDER_ERROR_CODE.PO_SPLIT_NUMBER_LOCKED);
};
const numberChangeError = (message: string): ValidationError => new ValidationError(message, [{ path: ["po_number_change"], message }]);

/** `MANUAL`: the user gave the sequence value (BR13). `SERVER`: the server chose the number. `NONE`: no change. */
type AmendNumber = { poNumber: string | null; source: "NONE" | "MANUAL" | "SERVER" };

/** The series of a number that the server built, read back with the shared grammar (data.md → Number grammar). */
function seriesOfBuiltNumber(poNumber: string): { seriesKey: string; sequenceValue: number } {
    const parsed = parsePurchaseOrderNumber(poNumber);
    // A built number always follows the grammar; the check only narrows the type.
    if (parsed === null) throw new ValidationError("Nomor PO tidak valid");
    return parsed;
}

/**
 * flow.md → Change action, number step (BR9–BR14). The caller runs it after every other lock of the amend,
 * so the sequence row is the last row lock (D14, AB10). The target series is the series of the PO with the
 * period of the new PO date. A PO without a series (BR8) gets 409 in every branch that changes the number.
 */
async function resolveAmendNumber(
    tx: Prisma.TransactionClient,
    po: LockedPurchaseOrderRow,
    nextPoDate: Date,
    poDateChanged: boolean,
    change: RequestPurchaseOrderNumberChangeDTO | undefined,
): Promise<AmendNumber> {
    // BR11: no number choice and no move to another day keep the number.
    if (change === undefined && !poDateChanged) return { poNumber: po.po_number, source: "NONE" };
    const series = purchaseOrderNumberSeries(supplierFromLockedPo(po));
    // BR8: the allocation answers 409 PURCHASE_FRAGRANCE_PREFIX_NOT_SET before any read.
    if (series === null) return { poNumber: await allocatePurchaseOrderNumber(tx, series, nextPoDate), source: "SERVER" };
    if (change?.mode === "MANUAL") {
        // BR13, S10: the server builds the number from the PO prefix, the new PO date, and the 3 digits.
        const built = buildPurchaseOrderNumber(series, nextPoDate, Number(change.sequence));
        if (built === po.po_number) return { poNumber: po.po_number, source: "NONE" };
        const { seriesKey, sequenceValue } = seriesOfBuiltNumber(built);
        await lockPurchaseOrderNumberSequence(tx, seriesKey);
        // BR14: another PO holds the value, or the text is a retired number of this PO. last_value stays (BR5).
        if (await isPurchaseOrderNumberHeld(tx, { seriesKey, sequenceValue, poNumber: built, poId: po.id })) throw manualNumberTakenError();
        return { poNumber: built, source: "MANUAL" };
    }
    if (change?.mode === "AUTOMATIC") {
        // BR12: the stored number against the stored PO date; AUTOMATIC never moves the date (AC41).
        if (isConformingPurchaseOrderNumber(po.po_number, series, po.po_date)) throw numberChangeError("Nomor PO sudah sesuai format");
        return { poNumber: await allocatePurchaseOrderNumber(tx, series, po.po_date), source: "SERVER" };
    }
    // BR10: a fragrance number in the format of its prefix keeps its value inside the year, unless another
    // PO holds that value in the year or the new text is a retired number of this PO.
    const stored = po.po_number === null ? null : parsePurchaseOrderNumber(po.po_number);
    if (series.format === "FRAGRANCE" && stored?.format === "FRAGRANCE") {
        const kept = buildPurchaseOrderNumber(series, nextPoDate, stored.sequenceValue);
        const { seriesKey } = seriesOfBuiltNumber(kept);
        if (seriesKey === stored.seriesKey) {
            await lockPurchaseOrderNumberSequence(tx, seriesKey);
            if (!(await isPurchaseOrderNumberHeld(tx, { seriesKey, sequenceValue: stored.sequenceValue, poNumber: kept, poId: po.id }))) {
                return { poNumber: kept, source: "SERVER" };
            }
        }
    }
    // BR9, BR10: the next automatic number of the prefix on the new PO date; last_value moves.
    return { poNumber: await allocatePurchaseOrderNumber(tx, series, nextPoDate), source: "SERVER" };
}

/** The stored first response of the key (the detail and its `revision_outcome`), or `null`; the same key with another body is 409. */
const findAmendReplay = async (tx: Prisma.TransactionClient, key: DecisionRequestKey): Promise<AmendPurchaseOrderResult["data"] | null> => {
    const row = await tx.purchaseOrderDecisionRequest.findUnique({
        where: { idempotency_scope_idempotency_key: { idempotency_scope: key.scope, idempotency_key: key.key } },
        select: { request_hash: true, response: true },
    });
    if (!row) return null;
    assertSameRequest(row.request_hash, key.hash, "IDEMPOTENCY_CONFLICT");
    const detail = ResponsePurchaseOrderSchema.parse(row.response);
    const stored = row.response as { revision_outcome?: unknown };
    return stored.revision_outcome === undefined ? detail : { ...detail, revision_outcome: PurchaseOrderRevisionOutcomeSchema.parse(stored.revision_outcome) };
};

/**
 * The checks that come before any state change, after the PO row lock and the category permission: BR3 (an old RM line is 404),
 * the replay lookup (BR17, S11, flow.md step 2), the status, and the version. Returns the stored first response of a replay.
 */
const gateAmend = async (
    tx: Prisma.TransactionClient,
    po: LockedPurchaseOrderRow,
    body: RequestPurchaseOrderAmendDTO,
    key: DecisionRequestKey,
): Promise<AmendPurchaseOrderResult["data"] | null> => {
    // BR3 (AC4, N9): a PO with an old RM line is not found, like a PO that does not exist.
    if ((await tx.purchaseOrderItem.count({ where: { po_id: po.id, item_id: null } })) > 0) throw new NotFoundError("Purchase Order tidak ditemukan");
    const replay = await findAmendReplay(tx, key);
    if (replay) return replay;
    const numberChange = body.po_number_change;
    if (po.status !== "ORDERED" && po.status !== "PARTIALLY_RECEIVED") {
        // BR15: a date or number change on a PO outside the amendable statuses reports the
        // number-change block on its field (AC15), not the general amend gate.
        if (body.po_date !== undefined || numberChange !== undefined) {
            const path = numberChange !== undefined ? "po_number_change" : "po_date";
            const message = NUMBER_CHANGE_BLOCK_MESSAGE.STATUS;
            throw new ValidationError(message, [{ path: [path], message }]);
        }
        throw new ValidationError("Purchase Order tidak dapat di-amend pada status ini");
    }
    if (po.version !== body.expected_version) stalePurchaseOrder();
    return null;
};

/** A revision of the amend that applies: its slug and number, and the slug of the signed document of an approve (null at once). */
export type AmendRevisionRef = { slug: string; no: number; signedDocumentSlug: string | null };

type AmendCoreInput = {
    po: LockedPurchaseOrderRow;
    body: RequestPurchaseOrderAmendDTO;
    actor: RequestUser;
    actorEmail: string;
    /**
     * `null`: a request. The core classifies it (BR20) and a request of the approval group returns without a write, so no
     * allocation, line, or term changes. A revision ref: the core applies, whatever the classification (the approve, BR21).
     */
    apply: AmendRevisionRef | null;
    /** The approve only: re-plan the unpaid terms for a changed payable when the request holds no terms (AC43). */
    replanUnpaidTerms?: boolean;
};

/** The canonical request of the changed fields (data.md → Request shape): `after` values and the `before` value of each. */
type AmendCanonicalRequest = ReturnType<typeof buildAmendRequest>;

type AmendCoreResult =
    | { kind: "PENDING"; request: AmendCanonicalRequest; approvalFields: string[]; activity: string }
    | { kind: "APPLIED"; request: AmendCanonicalRequest; activity: string; before: PurchaseOrderSnapshot; after: PurchaseOrderSnapshot };

/** The PO and item locks of the amend (N6), the permission, and the checks of `gateAmend`; the replay returns the first response. */
const lockAmendTarget = async (
    tx: Prisma.TransactionClient,
    slug: string,
    body: RequestPurchaseOrderAmendDTO,
    actor: RequestUser,
): Promise<{ po: LockedPurchaseOrderRow; key: DecisionRequestKey; replay: AmendPurchaseOrderResult["data"] | null }> => {
    let po: LockedPurchaseOrderRow;
    try {
        // The version is not passed: the replay lookup comes before the version check (BR17).
        po = (await lockOrderedPurchaseOrders(tx, { actor, action: "amend", purchaseOrders: [{ slug }] })).purchaseOrders[0]!;
    } catch (error) {
        // The PO left the amendable statuses (the helper refuses them after the category permission): a replay of the first attempt
        // still answers, then the old order gives its refusal.
        if (!(error instanceof ValidationError)) throw error;
        const locked = await lockPurchaseOrder(tx, slug);
        const replay = await gateAmend(tx, locked, body, amendRequestKey(locked.id, actor, body));
        if (replay) return { po: locked, key: amendRequestKey(locked.id, actor, body), replay };
        throw error;
    }
    const key = amendRequestKey(po.id, actor, body);
    return { po, key, replay: await gateAmend(tx, po, body, key) };
};

/**
 * BR19, BR20, BR21 (flow.md → Request): the amend is a request. A change of the approval group (price, quantity, unit, currency,
 * rate, charges, VAT, PO date, PO number, payable-changing terms) stores a `PENDING` `AMEND` revision and changes nothing else.
 * A change of only the ETA or same-payable terms applies at once as the next revision. Every existing guard refuses at request
 * time with its code; the approve runs them again on the current data (BR22).
 */
export const amendPurchaseOrder = async (
    slug: string,
    body: RequestPurchaseOrderAmendDTO,
    actor: RequestUser,
    actorEmail: string,
): Promise<AmendPurchaseOrderResult> => {
    return prisma.$transaction(async (tx): Promise<AmendPurchaseOrderResult> => {
        const { po, key, replay } = await lockAmendTarget(tx, slug, body, actor);
        if (replay) return { data: replay, activity: "", replayed: true, auditLogged: false };
        if (body.split_lines !== undefined) {
            // T33 (BR24, BR28): a split is a request that always waits for approval; the amend core is not run.
            const plan = await planSplitRequest(tx, { po, body });
            const revision = await writePendingRevision(tx, { type: "SPLIT", po, actor, reason: body.reason, request: plan.request });
            await logActivityForTransaction(tx, auditIdentityOf(actor), "UPDATE", plan.activity);
            const data = { ...(await resolveDetail(po.slug, actor, false, tx)), revision_outcome: { revision_slug: revision.slug, type: "SPLIT" as const, status: "PENDING" as const, revision_no: null } };
            await storeDecisionRequest(tx, key, po.id, data);
            return { data, activity: plan.activity, replayed: false, auditLogged: true };
        }
        const revisionNo = (await tx.purchaseOrder.findUniqueOrThrow({ where: { id: po.id }, select: { revision_no: true } })).revision_no;
        const next: AmendRevisionRef = { slug: makeSlug("rev"), no: revisionNo + 1, signedDocumentSlug: null };
        const run = await runAmend(tx, { po, body, actor, actorEmail, apply: null }, next);
        let outcome: PurchaseOrderRevisionOutcomeDTO;
        if (run.kind === "PENDING") {
            const revision = await writePendingRevision(tx, { type: "AMEND", po, actor, reason: body.reason, after: run.request.after, before: run.request.before });
            outcome = { revision_slug: revision.slug, type: "AMEND", status: "PENDING", revision_no: null };
        } else {
            await recordAppliedAmend(tx, { po, actor, reason: body.reason, revision: next, run });
            outcome = { revision_slug: next.slug, type: "AMEND", status: "APPLIED", revision_no: next.no };
        }
        // flow.md step 8 (BR17, S02, BR27): the activity log, the response, and the replay row are written in the request
        // transaction, so a replay returns the first response and writes no second log.
        await logActivityForTransaction(tx, auditIdentityOf(actor), "UPDATE", run.activity);
        const data = { ...(await resolveDetail(po.slug, actor, false, tx)), revision_outcome: outcome };
        await storeDecisionRequest(tx, key, po.id, data);
        return { data, activity: run.activity, replayed: false, auditLogged: true };
    });
};

/**
 * The revision row of a request that applied at once (data.md → `purchase_order_revisions`): `APPLIED`, `needs_approval` false,
 * the snapshots before and after, and the requester as the decider. The PO `revision_no` moved in the amend core.
 */
export const recordAppliedAmend = async (
    tx: Prisma.TransactionClient,
    input: { po: LockedPurchaseOrderRow; actor: RequestUser; reason: string; revision: AmendRevisionRef; run: Extract<AmendCoreResult, { kind: "APPLIED" }> },
): Promise<void> => {
    const { po, actor, reason, revision, run } = input;
    await tx.purchaseOrderRevision.create({
        data: {
            slug: revision.slug, po_id: po.id, type: "AMEND", status: "APPLIED", needs_approval: false, revision_no: revision.no, reason,
            request: run.request, before_snapshot: run.before, after_snapshot: run.after, po_version_at_request: po.version,
            requested_by: actor.email, decided_by: actor.email, decided_at: new Date(),
        },
    });
};

/**
 * The amend core. A request (`apply` null) classifies and returns `PENDING` without a write, or applies at once with `next`. An
 * apply (the approve, T32) passes its revision ref and applies. It runs under the locks of `lockOrderedPurchaseOrders` and writes
 * the PO, the lines, the allocations, the terms, and the history rows; the caller writes the revision row.
 * The writes live in the private `writeAmend`; this entry owns no write and runs only in the transaction of its caller (R003).
 */
export const runAmend = (tx: Prisma.TransactionClient, input: AmendCoreInput, next: AmendRevisionRef): Promise<AmendCoreResult> =>
    writeAmend(tx, input, next);

/** The checks and the writes of the amend core, in the transaction of the caller (see `runAmend`). Private. */
const writeAmend = async (tx: Prisma.TransactionClient, input: AmendCoreInput, next: AmendRevisionRef): Promise<AmendCoreResult> => {
    {
        const { po, body, actor, actorEmail } = input;
        const request = input.apply === null;
        const revision = input.apply ?? next;
        const numberChange = body.po_number_change;
        const items = await lockPurchaseOrderItems(tx, po.id);
        // flow.md step 5 (BR15, BR2, BR3): the change block, AUTOMATIC without a date change, and the date rule.
        const requestedPoDate = body.po_date === undefined ? null : requestDay("po_date", body.po_date);
        const poDateChanged = requestedPoDate !== null && !sameDay(po.po_date, requestedPoDate);
        const nextPoDate = poDateChanged && requestedPoDate !== null ? requestedPoDate : po.po_date;
        let movesToAnotherMonth = false;
        if (poDateChanged || numberChange !== undefined) {
            // BR26: a PO of a split family refuses a number change before any other number rule answers.
            if (numberChange !== undefined) await assertSplitNumberUnlocked(tx, po.id);
            // BR15: only an ORDERED PO without a receipt or a QC incoming may change them.
            const block = await findNumberChangeBlock(tx, po);
            if (block !== null) {
                const message = NUMBER_CHANGE_BLOCK_MESSAGE[block];
                throw new ValidationError(message, [{ path: [poDateChanged ? "po_date" : "po_number_change"], message }]);
            }
            // AC41: "Format baru" replaces the number on the stored PO date only.
            if (numberChange?.mode === "AUTOMATIC" && poDateChanged) {
                throw numberChangeError("Format baru hanya bisa dipilih tanpa mengubah Tanggal PO");
            }
            // BR2, BR3: the date rule runs whenever this section runs, so a number-only change cannot
            // skip it on legacy data (CODE be r1 F3).
            const woMonths = (await tx.pOWorkOrderAllocation.findMany({
                where: { po_item: { po_id: po.id } },
                select: { work_order: { select: { month: true, year: true } } },
            })).map((row) => workOrderMonthKey(row.work_order.month, row.work_order.year));
            assertPurchaseOrderDateAllowed(woMonths, nextPoDate);
            if (purchasePeriodKey(nextPoDate) !== purchasePeriodKey(po.po_date) && po.source !== "MANUAL") {
                // BR11 (AC11): a moved free PO still passes the one-active-PO rule of the new month, per item. The check runs after the
                // quantity plan, on the allocations that stay (BR26, A3-R1-F2); the item rows are locked here already, before any WO row (D14).
                movesToAnotherMonth = true;
                await lockItemRowsInOrder(tx, items.flatMap((item) => (item.item_id === null ? [] : [item.item_id])));
            }
        }
        const existingTerms = await tx.purchaseOrderPaymentTerm.findMany({ where: { po_id: po.id }, orderBy: { sort_order: "asc" } });
        const nextCurrency = body.currency ?? po.currency;
        const currencyChanged = nextCurrency !== po.currency;

        let rate = po.exchange_rate;
        let rateDate = po.exchange_rate_date;
        let historyId = po.exchange_rate_history_id;
        if (nextCurrency === "IDR" && body.exchange_rate !== undefined && body.exchange_rate !== 1) {
            throw new ValidationError("Kurs PO IDR selalu 1", [{ path: ["exchange_rate"], message: "Kurs PO IDR selalu 1" }]);
        }
        if (currencyChanged) {
            if (existingTerms.some((term) => term.paid_amount.greaterThan(0))) {
                throw new BadRequestError("Mata uang tidak dapat diganti selama ada termin yang sudah dibayar", "AMEND_CURRENCY_PAID_TERM_EXISTS");
            }
            const priced = new Set((body.items ?? []).filter((item) => item.unit_price !== undefined).map((item) => item.item_slug));
            if (items.some((item) => !priced.has(item.slug))) {
                throw new BadRequestError("Ganti mata uang wajib menyertakan harga baru untuk semua item", "AMEND_CURRENCY_REQUIRES_ALL_PRICES");
            }
            if (body.charges === undefined) {
                throw new BadRequestError("Ganti mata uang wajib menyertakan biaya tambahan", "AMEND_CURRENCY_REQUIRES_CHARGES");
            }
            if (body.exchange_rate !== undefined && nextCurrency !== "IDR") {
                // Negotiated rate (2026-10-23): the master snapshot is kept for comparison only.
                const master = await findMasterRate(tx, nextCurrency);
                rate = new Prisma.Decimal(body.exchange_rate);
                rateDate = jakartaDay(new Date());
                historyId = master?.snapshotId ?? null;
            } else {
                const resolved = await resolveApprovalRate(tx, nextCurrency).catch((error: unknown) => {
                    if (error instanceof BadRequestError && error.code === "PURCHASE_EXCHANGE_RATE_UNAVAILABLE") {
                        throw new BadRequestError(`Kurs master ${nextCurrency} tidak tersedia, amend mata uang tidak bisa dilakukan`, error.code);
                    }
                    throw error;
                });
                if (resolved.snapshotId !== (body.expected_exchange_rate_history_id ?? null)) {
                    throw new ConflictError("Kurs master berubah sejak pratinjau. Muat ulang sebelum menyimpan amend", "PURCHASE_EXCHANGE_RATE_CHANGED");
                }
                rate = resolved.rate;
                rateDate = resolved.fetchedAt ? jakartaDay(resolved.fetchedAt) : null;
                historyId = resolved.snapshotId;
            }
        } else if (body.exchange_rate !== undefined && !rate.equals(body.exchange_rate)) {
            if (existingTerms.some((term) => term.paid_amount.greaterThan(0))) {
                throw new BadRequestError("Kurs tidak dapat diganti selama ada termin yang sudah dibayar", "AMEND_RATE_PAID_TERM_EXISTS");
            }
            rate = new Prisma.Decimal(body.exchange_rate);
            rateDate = jakartaDay(new Date());
        }
        const rateChanged = currencyChanged || !rate.equals(po.exchange_rate);

        const itemBySlug = new Map(items.map((item) => [item.slug, item]));
        const lineInputs = (body.items ?? []).map((input, index) => {
            const item = itemBySlug.get(input.item_slug);
            if (!item) throw new ValidationError("Item PO tidak ditemukan", [{ path: ["items", index, "item_slug"], message: "Item bukan milik Purchase Order ini" }]);
            return { item, index, input };
        });
        const priceInputs = lineInputs.flatMap(({ item, index, input }) => input.unit_price === undefined ? []
            : [{ item, index, unitPrice: new Prisma.Decimal(input.unit_price), sync: input.sync_master_price === true }]);

        // S4-1 (BR6, BR8, BR15, BR24): the unit, the frozen ratio, and the item-unit quantity of every line the amend names.
        const lineRows = new Map((await tx.purchaseOrderItem.findMany({
            where: { po_id: po.id },
            select: { id: true, item_unit_ratio_n: true, item_unit_ratio_d: true, rm_code_snapshot: true, rm_name_snapshot: true, rm_uom_snapshot: true },
        })).map((row) => [row.id, row] as const));
        const unitNames = new Map((await tx.unit.findMany({
            where: { id: { in: [...new Set([
                ...items.flatMap((item) => item.unit_id === null ? [] : [item.unit_id]),
                ...lineInputs.flatMap(({ input }) => input.unit_id === undefined ? [] : [input.unit_id]),
            ])] } },
            select: { id: true, name: true },
        })).map((unit) => [unit.id, unit.name] as const));
        const named = lineInputs.filter(({ input }) => input.ordered_qty !== undefined || input.unit_id !== undefined || input.sync_master_price === true);
        const purchasableById = new Map<string, PurchasableItem>((await tx.item.findMany({
            where: { id: { in: [...new Set(named.map(({ item }) => itemIdOf(item)))] } },
            select: purchasableItemSelect,
        })).map((row) => [row.id, toPurchasableItem(row)] as const));
        const unitChangeInputs = lineInputs.filter(({ item, input }) => input.unit_id !== undefined && input.unit_id !== item.unit_id);
        if (unitChangeInputs.length > 0) {
            // BR24, L381: the PO row is locked above; the shipment and receipt rows are read after that lock, in this transaction.
            const locked = await findUnitLockedLineIds(tx, unitChangeInputs.map(({ item }) => item.id));
            const hit = unitChangeInputs.find(({ item }) => locked.has(item.id));
            if (hit) {
                const message = "Satuan tidak dapat diganti: item PO sudah punya pengiriman atau penerimaan";
                throw new ConflictError(message, "PO_LINE_UNIT_LOCKED", [{ path: ["items", hit.index, "unit_id"], message }]);
            }
        }
        const unitPlans = new Map<string, LineUnitPlan>();
        for (const { item, index, input } of named) {
            const purchasable = purchasableById.get(itemIdOf(item));
            const row = lineRows.get(item.id);
            if (purchasable === undefined || row === undefined || item.unit_id === null || row.item_unit_ratio_n === null || row.item_unit_ratio_d === null) {
                throw new Error(`PO line ${item.slug} has no item identity`);
            }
            const refuse = (field: "unit_id" | "ordered_qty", message: string): never => {
                throw new ValidationError(message, [{ path: ["items", index, field], message }]);
            };
            let plan: LineUnitPlan = {
                unitId: item.unit_id, unitName: row.rm_uom_snapshot ?? unitNames.get(item.unit_id) ?? "",
                ratio: { n: row.item_unit_ratio_n.toFixed(), d: row.item_unit_ratio_d.toFixed() }, changed: false,
            };
            if (input.unit_id !== undefined && input.unit_id !== item.unit_id) {
                if (input.ordered_qty === undefined || input.unit_price === undefined) refuse("unit_id", "Qty dan harga wajib diisi saat satuan diganti");
                // The cancelled quantity of the line is in the old unit, so it would change its meaning.
                if (item.cancelled_qty.greaterThan(0)) refuse("unit_id", "Satuan tidak dapat diganti setelah qty item PO dibatalkan");
                // BR6, BR8: the new unit must be the item unit or a unit of its conversion; the ratio is read now and frozen.
                const ratio = resolveLineRatio(purchasable, input.unit_id);
                const unitName = unitNames.get(input.unit_id);
                if (ratio === null || unitName === undefined) refuse("unit_id", `Satuan bukan satuan item ${purchasable.sku} atau satuan konversinya`);
                plan = { unitId: input.unit_id, unitName: unitName ?? "", ratio: ratio ?? plan.ratio, changed: true };
            }
            // BR15: the item-unit quantity of an amended quantity is whole for FG and has at most 2 decimals for RM.
            if (input.ordered_qty !== undefined) itemUnitQuantity(purchasable, input.ordered_qty, plan.ratio, plan.unitName, ["items", index, "ordered_qty"]);
            unitPlans.set(item.id, plan);
        }
        for (const { item, index } of unitChangeInputs) {
            const plan = unitPlans.get(item.id);
            // BR7: one line per item and unit. The unique key stays the last guard.
            const clash = items.some((other) => other.id !== item.id && other.item_id === item.item_id && (unitPlans.get(other.id)?.unitId ?? other.unit_id) === plan?.unitId);
            if (clash) {
                const message = "Item dengan satuan yang sama tidak boleh duplikat dalam satu PO";
                throw new ValidationError(message, [{ path: ["items", index, "unit_id"], message }]);
            }
        }
        const unitLineIds = new Set(unitChangeInputs.map(({ item }) => item.id));

        // Hotfix 2026-11-04: a line quantity can change on an open PO. Lower bound: cancelled + received
        // + legacy missing + quantity still in Incoming documents. Work Order rows never change.
        // A unit change always restates the quantity, even to the same number.
        const qtyInputs = lineInputs.flatMap(({ item, index, input }) => input.ordered_qty === undefined || (item.ordered_qty.equals(input.ordered_qty) && !unitLineIds.has(item.id)) ? []
            : [{ item, index, orderedQty: new Prisma.Decimal(input.ordered_qty) }]);
        // The `item_suppliers` rows of a master price sync come before the WO rows: the approve takes the links of its items first, then
        // the WOs (flow.md → Lock order), so the two writers never wait for each other in a circle (A3-R1-F1).
        const syncInputs = priceInputs.filter((input) => input.sync);
        const syncWrites: Array<{ itemSupplierId: number; unitPrice: Prisma.Decimal }> = [];
        if (syncInputs.length > 0) {
            // BR12: only a line in the item unit has a master price, so a sync of another unit is refused (also after a unit change).
            for (const input of syncInputs) {
                const purchasable = purchasableById.get(itemIdOf(input.item));
                const unitId = unitPlans.get(input.item.id)?.unitId ?? input.item.unit_id;
                if (purchasable !== undefined && unitId !== purchasable.unit.id) {
                    const message = `Harga master hanya dapat disinkronkan untuk satuan item ${purchasable.unit.name}`;
                    throw new ValidationError(message, [{ path: ["items", input.index, "sync_master_price"], message }]);
                }
            }
            // The `item_suppliers` rows are locked in item order, like the draft save does (D14).
            const links = await tx.$queryRaw<Array<{ id: number; item_id: string }>>(Prisma.sql`
                SELECT id, item_id FROM "item_suppliers"
                WHERE supplier_id = ${po.supplier_id} AND item_id IN (${Prisma.join(syncInputs.map((input) => itemIdOf(input.item)))})
                ORDER BY item_id, id
                FOR UPDATE
            `);
            const linkByItem = new Map(links.map((row) => [row.item_id, row.id]));
            for (const input of syncInputs) {
                const itemSupplierId = linkByItem.get(itemIdOf(input.item));
                if (itemSupplierId === undefined) {
                    const message = "Supplier belum terdaftar untuk item ini";
                    throw new ValidationError(message, [{ path: ["items", input.index, "sync_master_price"], message }]);
                }
                syncWrites.push({ itemSupplierId, unitPrice: input.unitPrice });
            }
        }
        const qtyPlans = new Map<string, AmendQtyPlan>();
        if (qtyInputs.length > 0) {
            // BR12: a writer that moves a reservation holds the WO rows (same order as cancel: PO, items, WOs).
            await lockAllocatedWorkOrders(tx, po.id);
            const coverage = new Map((await loadSupplierCoverageForItems(tx, qtyInputs.map((row) => row.item.id))).map((row) => [row.po_item_id, row]));
            const allocationRows = await tx.pOWorkOrderAllocation.findMany({
                where: { po_item_id: { in: qtyInputs.map((row) => row.item.id) } },
                select: { id: true, po_item_id: true, work_order_id: true, allocated_qty: true, cancelled_qty: true, cancelled_line_qty: true, work_order: { select: { month: true, year: true } } },
            });
            for (const { item, index, orderedQty } of qtyInputs) {
                const unitPlan = unitPlans.get(item.id);
                if (unitPlan?.changed === true) {
                    // BR8, BR24: the line has no shipment, no receipt, and no cancelled quantity, so the lower bound is 0.
                    // The allocations stay in the item unit; the manual part is what the new quantity leaves.
                    const allocated = allocationRows.filter((row) => row.po_item_id === item.id).reduce((sum, row) => sum.plus(row.allocated_qty), new Prisma.Decimal(0));
                    const manualNext = orderedQty.minus(allocated.mul(unitPlan.ratio.d).div(unitPlan.ratio.n));
                    if (manualNext.lessThan(0) || !manualNext.equals(manualNext.toDecimalPlaces(2))) {
                        const message = "Qty tidak cukup untuk alokasi Work Order, atau sisa manual lebih dari 2 desimal dalam satuan baru";
                        throw new ValidationError(message, [{ path: ["items", index, "ordered_qty"], message }]);
                    }
                    qtyPlans.set(item.id, { manualQty: manualNext, allocations: [], removed: [] });
                    continue;
                }
                const line = coverage.get(item.id);
                const floor = item.cancelled_qty
                    .plus(line?.supplier_received_qty ?? 0)
                    .plus(line?.legacy_missing_qty ?? 0)
                    .plus(line?.active_incoming_qty ?? 0)
                    .plus(line?.uncounted_received_qty ?? 0);
                if (orderedQty.lessThan(floor)) {
                    const message = `Qty minimal ${floor.toFixed(2)} (sudah dibatalkan, diterima, atau sedang di Incoming)`;
                    throw new ValidationError(message, [{ path: ["items", index, "ordered_qty"], message }]);
                }
                const ratio = unitPlan === undefined ? undefined : { n: new Prisma.Decimal(unitPlan.ratio.n), d: new Prisma.Decimal(unitPlan.ratio.d) };
                const purchasable = purchasableById.get(itemIdOf(item));
                qtyPlans.set(item.id, planAmendLineQuantity({
                    ordered: item.ordered_qty, cancelled: item.cancelled_qty, manual: item.manual_qty, next: orderedQty, ...(ratio === undefined ? {} : { ratio }),
                    ...(purchasable === undefined ? {} : { precision: { itemType: purchasable.type, itemUnitName: purchasable.unit.name, path: ["items", index, "ordered_qty"] } }),
                    allocations: allocationRows.filter((row) => row.po_item_id === item.id).map((row) => ({
                        id: row.id, workOrderId: row.work_order_id, month: row.work_order.month, year: row.work_order.year,
                        allocated: row.allocated_qty, cancelled: row.cancelled_qty, cancelledLine: row.cancelled_line_qty,
                    })),
                }));
            }
        }
        const qtyBySlug = new Map(qtyInputs.map((input) => [input.item.slug, input.orderedQty]));

        // BR26 on the allocations that stay (A3-R1-F2): the quantity plan decides which Recommendation allocations the amend removes,
        // so the one-active-PO check of a moved date reads them after it. The item rows are locked since the date step.
        if (movesToAnotherMonth) {
            const removedAllocationIds = new Set([...qtyPlans.values()].flatMap((plan) => plan.removed));
            const recommendationLineIds = new Set((await tx.pOWorkOrderAllocation.findMany({
                where: { po_item: { po_id: po.id }, recommendation_sign_off_id: { not: null } },
                select: { id: true, po_item_id: true },
            })).filter((row) => !removedAllocationIds.has(row.id)).map((row) => row.po_item_id));
            try {
                await assertNoActivePoLineForItem(tx, items.flatMap((item) => item.item_id === null || recommendationLineIds.has(item.id) ? [] : [item.item_id]), nextPoDate, po.id);
            } catch (error) {
                if (error instanceof ValidationError) {
                    throw new ValidationError(error.message, [{ path: ["po_date"], message: error.message }]);
                }
                throw error;
            }
        }

        const priceBySlug = new Map(priceInputs.map((input) => [input.item.slug, input.unitPrice]));
        const nextLines = items.map((item) => ({ item, unitPrice: priceBySlug.get(item.slug) ?? item.unit_price, orderedQty: qtyBySlug.get(item.slug) ?? item.ordered_qty }));
        const pricedLines = currencyChanged ? nextLines : nextLines.filter((line) => !line.unitPrice.equals(line.item.unit_price));
        const qtyLines = nextLines.filter((line) => !line.orderedQty.equals(line.item.ordered_qty));
        const unitLines = nextLines.filter((line) => unitLineIds.has(line.item.id));
        // The audit lists re-priced, re-quantified, and re-united lines; a rate change moves every IDR line snapshot.
        const changedLines = nextLines.filter((line) => pricedLines.includes(line) || qtyLines.includes(line) || unitLines.includes(line));
        const snapshotLines = rateChanged ? nextLines : changedLines;

        const chargeRows = await tx.purchaseOrderCharge.findMany({ where: { po_id: po.id }, orderBy: { sort_order: "asc" } });
        const financialsTouched = rateChanged || body.items !== undefined || body.charges !== undefined || qtyLines.length > 0;
        const chargeInputs: ChargeInput[] = body.charges === undefined
            ? chargeInputsFromRows(chargeRows)
            : await resolveChargeCategories(tx, body.charges, po.id);
        // BR14: an omitted flag keeps its stored value; BR11 is checked on the result.
        const storedChoices = await storedChargeChoices(tx, po.id);
        const choices = resolveChargeChoices(storedChoices, body);
        assertChargeChoices(choices, chargeInputs);
        const choiceChanges = (["no_additional_charges", "vat_exempt"] as const).filter((field) => choices[field] !== storedChoices[field]);
        const computed = financialsTouched
            ? calculatePurchaseOrderTotals(nextLines.map((line) => ({ orderedQty: line.orderedQty.minus(line.item.cancelled_qty), unitPrice: line.unitPrice })), rate, chargeInputs)
            : null;
        if (computed) assertPurchaseTotalsWithinBounds(computed);
        const amounts = computed ?? {
            subtotalAmount: po.subtotal_amount, subtotalAmountIdr: po.subtotal_amount_idr, totalAmount: po.total_amount, totalAmountIdr: po.total_amount_idr,
            supplierPayableAmount: po.supplier_payable_amount, supplierPayableAmountIdr: po.supplier_payable_amount_idr, resolvedCharges: [],
        };
        const totalChanged = !amounts.totalAmount.equals(po.total_amount) || !amounts.totalAmountIdr.equals(po.total_amount_idr);
        // Payment terms are owed to the supplier, so only a supplier-payable change forces a new term schedule.
        const supplierPayableChanged = !amounts.supplierPayableAmount.equals(po.supplier_payable_amount) || !amounts.supplierPayableAmountIdr.equals(po.supplier_payable_amount_idr);
        const chargesChanged = computed !== null && (
            chargeRows.length !== computed.resolvedCharges.length
            || computed.resolvedCharges.some((charge, index) => {
                const old = chargeRows[index];
                return old === undefined || old.label !== charge.label || old.charge_type !== charge.chargeType
                    || (old.percent_value?.toFixed(2) ?? null) !== (charge.percentValue?.toFixed(2) ?? null)
                    || !old.amount.equals(charge.amount) || !old.amount_idr.equals(charge.amountIdr)
                    || old.category_id !== charge.categoryId || old.treatment !== charge.treatment || old.billed_by !== charge.billedBy;
            })
        );

        // T32 (BR21, AC43): the approve of a revision whose terms lost to a newer terms change passes `replanUnpaidTerms`. The unpaid
        // terms then keep their share of the unpaid part and take the new payable; the paid terms keep their amounts.
        const replan = input.replanUnpaidTerms === true && supplierPayableChanged && body.payment_terms === undefined && existingTerms.length > 0;
        if (supplierPayableChanged && body.payment_terms === undefined && existingTerms.length > 0 && !replan) {
            throw new BadRequestError("Tagihan supplier berubah; susunan termin pembayaran wajib dikirim", "AMEND_PAYMENT_TERMS_REQUIRED");
        }
        const replannedTerms = (): AmendTermInput[] => {
            const paidTotal = existingTerms.filter((term) => term.paid_amount.greaterThan(0)).reduce((sum, term) => sum.plus(term.amount), new Prisma.Decimal(0));
            const oldUnpaid = existingTerms.filter((term) => !term.paid_amount.greaterThan(0)).reduce((sum, term) => sum.plus(term.amount), new Prisma.Decimal(0));
            const newUnpaid = amounts.supplierPayableAmount.minus(paidTotal);
            return existingTerms.map((term) => ({
                slug: term.slug,
                amount: term.paid_amount.greaterThan(0) || oldUnpaid.isZero() ? term.amount.toNumber() : newUnpaid.mul(term.amount).div(oldUnpaid).toDecimalPlaces(2).toNumber(),
                due_date: term.due_date,
            }));
        };
        // A rate change moves every term's IDR split even when the IDR payable rounds to the same value, so the
        // stored terms are re-resolved at the new rate when the client does not resend them.
        const termInputs = body.payment_terms?.map((term) => ({ ...(term.slug === undefined ? {} : { slug: term.slug }), amount: term.amount, due_date: new Date(term.due_date) }))
            ?? (replan ? replannedTerms() : undefined)
            ?? (rateChanged && existingTerms.length > 0
                ? existingTerms.map((term) => ({ slug: term.slug, amount: term.amount.toNumber(), due_date: term.due_date }))
                : undefined);
        let resolvedTerms: ResolvedAmendTerm[] | null = null;
        if (termInputs !== undefined) {
            resolvedTerms = resolveAmendPaymentTerms({
                totalAmount: amounts.supplierPayableAmount, totalAmountIdr: amounts.supplierPayableAmountIdr, exchangeRate: rate,
                existing: existingTerms, newSlug: () => makeSlug("pot"), incoming: termInputs,
            });
        }
        const existingBySlug = new Map(existingTerms.map((term) => [term.slug, term]));
        const isUnchangedTerm = (term: ResolvedAmendTerm): boolean => {
            const old = existingBySlug.get(term.slug);
            return old !== undefined && old.sort_order === term.sortOrder && old.amount.equals(term.amount)
                && old.amount_idr.equals(term.amountIdr) && old.percent_of_total.equals(term.percentOfTotal)
                && old.due_date.getTime() === term.dueDate.getTime();
        };
        const termsChanged = resolvedTerms !== null
            && (resolvedTerms.length !== existingTerms.length || resolvedTerms.some((term) => !isUnchangedTerm(term)));

        const nextEta = body.expected_delivery_date === undefined ? po.expected_delivery_date
            : body.expected_delivery_date === null ? null : requestDay("expected_delivery_date", body.expected_delivery_date);
        const etaChanged = !sameDay(po.expected_delivery_date, nextEta);

        // flow.md step 7 (D14, AB10): the number step takes the sequence row, the last row lock of the amend.
        // A request runs the whole core, so every existing guard refuses at request time with its code (BR22). A request of the
        // approval group then rolls its writes back to this savepoint (the number allocation, the lines, the terms) and only
        // stores the revision row; a request that applies at once keeps them.
        if (request) await tx.$executeRaw`SAVEPOINT amend_request`;
        const nextNumber = await resolveAmendNumber(tx, po, nextPoDate, poDateChanged, numberChange);
        const nextPoNumber = nextNumber.poNumber;
        const poNumberChanged = nextPoNumber !== po.po_number;
        // BR26: a date change that would renumber a PO of a split family breaks the base number of the family.
        if (poNumberChanged) await assertSplitNumberUnlocked(tx, po.id);
        const poDateOrNumberChanged = poDateChanged || poNumberChanged;
        if (!etaChanged && !rateChanged && pricedLines.length === 0 && qtyLines.length === 0 && unitLines.length === 0 && !chargesChanged && !termsChanged
            && choiceChanges.length === 0 && !poDateOrNumberChanged) {
            throw new ValidationError("Tidak ada perubahan pada PO");
        }

        // BR20 (S10): the server classifies the request by the changes it found under the lock. The canonical request holds
        // only the changed fields, with the stored value of each (BR21, AC40).
        const classification = classifyAmend({
            unitPrice: pricedLines.length > 0, orderedQty: qtyLines.length > 0, unit: unitLines.length > 0, currency: currencyChanged,
            exchangeRate: rateChanged && !currencyChanged, charges: chargesChanged, noAdditionalCharges: choiceChanges.includes("no_additional_charges"),
            vatExempt: choiceChanges.includes("vat_exempt"), poDate: poDateChanged, poNumber: poNumberChanged,
            terms: termsChanged, supplierPayable: supplierPayableChanged,
        });
        const storedLines = new Map<string, StoredAmendLine>(items.map((item) => [item.slug, {
            line_slug: item.slug, unit_price: item.unit_price.toNumber(), ordered_qty: item.ordered_qty.toNumber(), unit_id: item.unit_id,
        }]));
        const syncSlugs = (body.items ?? []).filter((row) => row.sync_master_price === true).map((row) => row.item_slug);
        const canonicalRequest = buildAmendRequest({
            changed: {
                eta: etaChanged, poDate: poDateChanged, numberChange: numberChange !== undefined && poNumberChanged, currency: currencyChanged,
                exchangeRate: rateChanged && !currencyChanged, lineSlugs: new Set([...changedLines.map((line) => line.item.slug), ...syncSlugs]),
                charges: chargesChanged, choices: choiceChanges, terms: termsChanged && supplierPayableChanged,
            },
            after: {
                expectedDeliveryDate: nextEta?.toISOString().slice(0, 10) ?? null, poDate: nextPoDate.toISOString().slice(0, 10),
                numberChange: numberChange === undefined ? null : JSON.parse(JSON.stringify(numberChange)),
                currency: nextCurrency, exchangeRate: body.exchange_rate ?? null, exchangeRateHistoryId: body.expected_exchange_rate_history_id ?? null,
                items: body.items ?? [], charges: body.charges === undefined ? null : JSON.parse(JSON.stringify(body.charges)),
                choices: { no_additional_charges: choices.no_additional_charges, vat_exempt: choices.vat_exempt },
                paymentTerms: JSON.parse(JSON.stringify(body.payment_terms ?? [])),
            },
            before: {
                expectedDeliveryDate: po.expected_delivery_date?.toISOString().slice(0, 10) ?? null, poDate: po.po_date.toISOString().slice(0, 10),
                poNumber: po.po_number, currency: po.currency, exchangeRate: po.exchange_rate.toNumber(), exchangeRateHistoryId: po.exchange_rate_history_id,
                lines: storedLines,
                charges: chargeRows.map((row) => ({ label: row.label, charge_type: row.charge_type, percent_value: row.percent_value?.toNumber() ?? null, amount: row.amount.toNumber(), category_id: row.category_id })),
                choices: { no_additional_charges: storedChoices.no_additional_charges, vat_exempt: storedChoices.vat_exempt },
                paymentTerms: existingTerms.map((term) => ({ slug: term.slug, amount: term.amount.toNumber(), due_date: term.due_date.toISOString().slice(0, 10) })),
            },
        });
        const probe = request && classification.outcome === "PENDING";
        if (request && !probe) {
            await tx.$executeRaw`RELEASE SAVEPOINT amend_request`;
            // flow.md → Request, step 4: a revision that applies is one of the 100 rows of the PO.
            await assertRevisionCapacity(tx, po.id);
        }
        const beforeSnapshot = probe ? null : await readPurchaseOrderSnapshot(tx, po.id);

        if (snapshotLines.length > 0) {
            const rows = snapshotLines.map((line) => {
                const snap = lineSnapshot(line.orderedQty, line.unitPrice, rate);
                const manualQty = qtyPlans.get(line.item.id)?.manualQty ?? line.item.manual_qty;
                return Prisma.sql`(${line.item.id}, ${line.unitPrice.toFixed(UNIT_PRICE_DECIMALS)}::numeric, ${snap.unit_price_idr.toFixed(UNIT_PRICE_DECIMALS)}::numeric, ${snap.line_total.toFixed(2)}::numeric, ${snap.line_total_idr.toFixed(2)}::numeric, ${line.orderedQty.toFixed(2)}::numeric, ${manualQty.toFixed(2)}::numeric)`;
            });
            await tx.$executeRaw(Prisma.sql`
                UPDATE purchase_order_items AS i
                SET unit_price = v.unit_price, unit_price_idr = v.unit_price_idr, line_total = v.line_total, line_total_idr = v.line_total_idr,
                    ordered_qty = v.ordered_qty, manual_qty = v.manual_qty, updated_at = NOW() AT TIME ZONE 'UTC'
                FROM (VALUES ${Prisma.join(rows)}) AS v(id, unit_price, unit_price_idr, line_total, line_total_idr, ordered_qty, manual_qty)
                WHERE i.id = v.id
            `);
        }
        if (unitLines.length > 0) {
            // BR8, BR24: the new line unit, its ratio frozen now, and the unit name snapshot (one statement, no loop).
            const unitRows = unitLines.map((line) => {
                const plan = unitPlans.get(line.item.id);
                if (plan === undefined) throw new Error(`PO line ${line.item.slug} has no unit plan`);
                return Prisma.sql`(${line.item.id}::text, ${plan.unitId}::integer, ${plan.ratio.n}::numeric, ${plan.ratio.d}::numeric, ${plan.unitName}::text)`;
            });
            await tx.$executeRaw(Prisma.sql`
                UPDATE purchase_order_items AS i
                SET unit_id = v.unit_id, item_unit_ratio_n = v.ratio_n, item_unit_ratio_d = v.ratio_d, rm_uom_snapshot = v.unit_name, updated_at = NOW() AT TIME ZONE 'UTC'
                FROM (VALUES ${Prisma.join(unitRows)}) AS v(id, unit_id, ratio_n, ratio_d, unit_name)
                WHERE i.id = v.id
            `);
        }
        const allocationWrites = [...qtyPlans.values()].flatMap((plan) => plan.allocations);
        const allocationRemovals = [...qtyPlans.values()].flatMap((plan) => plan.removed);
        if (allocationWrites.length > 0) {
            await tx.$executeRaw(Prisma.sql`
                UPDATE po_work_order_allocations AS a
                SET allocated_qty = v.allocated_qty, updated_by = ${actorEmail}, updated_at = NOW() AT TIME ZONE 'UTC'
                FROM (VALUES ${Prisma.join(allocationWrites.map((row) => Prisma.sql`(${row.id}::text, ${row.allocated.toFixed(2)}::numeric)`))}) AS v(id, allocated_qty)
                WHERE a.id = v.id
            `);
        }
        if (allocationRemovals.length > 0) await tx.pOWorkOrderAllocation.deleteMany({ where: { id: { in: allocationRemovals } } });
        // A cut down to the received quantity can close a line, so the status follows the new coverage.
        const nextStatus = qtyLines.length > 0 ? await derivePurchaseOrderStatusFromDb(tx, po.id) : po.status;
        if (nextStatus === "CANCELLED") {
            throw new ValidationError("Qty baru membatalkan seluruh PO; gunakan Batalkan Sisa PO");
        }
        if (syncWrites.length > 0) {
            // BR12: the master price is the `item_suppliers` row of the PO supplier; the sync writes the PO currency with it.
            await tx.$executeRaw(Prisma.sql`
                UPDATE item_suppliers AS s
                SET unit_price = v.unit_price, currency = CAST(${nextCurrency} AS "SupplierCurrency"), updated_at = NOW() AT TIME ZONE 'UTC'
                FROM (VALUES ${Prisma.join(syncWrites.map((w) => Prisma.sql`(${w.itemSupplierId}::integer, ${w.unitPrice.toFixed(UNIT_PRICE_DECIMALS)}::numeric)`))}) AS v(id, unit_price)
                WHERE s.id = v.id
            `);
        }
        if (chargesChanged && computed) {
            await tx.purchaseOrderCharge.deleteMany({ where: { po_id: po.id } });
            if (computed.resolvedCharges.length > 0) {
                await tx.purchaseOrderCharge.createMany({ data: computed.resolvedCharges.map((charge) => ({
                    slug: makeSlug("poc"), po_id: po.id, label: charge.label, charge_type: charge.chargeType,
                    percent_value: charge.percentValue, amount: charge.amount, amount_idr: charge.amountIdr, sort_order: charge.sortOrder,
                    category_id: charge.categoryId, treatment: charge.treatment, billed_by: charge.billedBy,
                })) });
            }
        }
        let nextPaymentStatus = po.payment_status;
        if (termsChanged && resolvedTerms) {
            // BR13: a term with a payment (paid_amount > 0) is locked: amount, due date, and position stay, so it is
            // never deleted (a legacy payment pins it by FK Restrict). Only its display percent can differ, and the
            // allocation below rewrites that.
            const pinnedSlugs = new Set(existingTerms.filter((term) => term.paid_amount.greaterThan(0)).map((term) => term.slug));
            const keep = resolvedTerms.filter((term) => isUnchangedTerm(term) || pinnedSlugs.has(term.slug)).map((term) => term.slug);
            // A term that disappears must not take its documents with it: refuse until they are removed.
            const survivingSlugs = new Set(resolvedTerms.map((term) => term.slug));
            const removedSlugs = existingTerms.map((term) => term.slug).filter((termSlug) => !survivingSlugs.has(termSlug));
            if (removedSlugs.length > 0) {
                const withDocuments = await tx.purchaseOrderPaymentTermDocument.findMany({
                    where: { po_id: po.id, term_slug: { in: removedSlugs }, deleted_at: null },
                    select: { term_slug: true }, distinct: ["term_slug"],
                });
                if (withDocuments.length > 0) {
                    const positions = withDocuments
                        .map((row) => existingTerms.findIndex((term) => term.slug === row.term_slug) + 1)
                        .sort((left, right) => left - right);
                    throw new BadRequestError(`Termin ${positions.join(", ")} masih memiliki dokumen; hapus dokumennya terlebih dahulu`, "PAYMENT_TERM_HAS_DOCUMENTS");
                }
            }
            await tx.purchaseOrderPaymentTerm.deleteMany({ where: { po_id: po.id, slug: { notIn: keep } } });
            const create = resolvedTerms.filter((term) => !keep.includes(term.slug));
            if (create.length > 0) {
                await tx.purchaseOrderPaymentTerm.createMany({ data: create.map((term) => ({
                    slug: term.slug, po_id: po.id, percent_of_total: term.percentOfTotal, due_date: term.dueDate,
                    amount: term.amount, amount_idr: term.amountIdr, sort_order: term.sortOrder,
                    planned_amount: term.amount, planned_amount_idr: term.amountIdr,
                })) });
            }
            // Re-base the plan (flow.md#amend-interaction-br13): the amended amounts become the planned amounts, then the
            // allocation replays the active payments over them and sets amounts, paid state, and the payment status.
            await tx.$executeRaw(Prisma.sql`
                UPDATE purchase_order_payment_terms SET planned_amount = amount, planned_amount_idr = amount_idr WHERE po_id = ${po.id}
            `);
            nextPaymentStatus = (await reallocatePurchaseOrderTerms(tx, { id: po.id, exchange_rate: rate })).paymentStatus;
        }

        try {
            const updated = await tx.purchaseOrder.updateMany({
                where: { id: po.id, version: po.version },
                data: {
                    expected_delivery_date: nextEta, currency: nextCurrency, exchange_rate: rate,
                    exchange_rate_date: rateDate, exchange_rate_history_id: historyId,
                    subtotal_amount: amounts.subtotalAmount, subtotal_amount_idr: amounts.subtotalAmountIdr,
                    total_amount: amounts.totalAmount, total_amount_idr: amounts.totalAmountIdr,
                    supplier_payable_amount: amounts.supplierPayableAmount, supplier_payable_amount_idr: amounts.supplierPayableAmountIdr,
                    payment_status: nextPaymentStatus, status: nextStatus, version: po.version + 1, revision_no: revision.no, updated_by: actorEmail,
                    ...(poDateOrNumberChanged ? { po_date: nextPoDate, po_number: nextPoNumber } : {}),
                    ...choices,
                },
            });
            if (updated.count !== 1) stalePurchaseOrder();
            // PU4 BR21: a changed, non-null PO ETA becomes the latest PO ETA; the first ETA stays.
            if (etaChanged) await upsertPoEta(tx, po.id, nextEta, actorEmail);
        } catch (error) {
            // D13 (api.md → Error cases): the registry guards are the last guards. A manual value answers at its
            // field; a server-chosen number answers without a field, and a retry takes the next value.
            if (isNumberTakenError(error)) throw nextNumber.source === "MANUAL" ? manualNumberTakenError() : automaticNumberTakenError();
            throw error;
        }

        // BR19: an applied revision always writes its `AMENDED` row, which carries the revision number and slug, also for a
        // change of only the payment terms.
        // BR17: a changed flag goes into both sides of the AMENDED row; the detail reads it back.
        const choiceSide = (values: ChargeChoices) => Object.fromEntries(choiceChanges.map((field) => [field, values[field]]));
        const hasMoney = changedLines.length > 0 || chargesChanged || totalChanged || supplierPayableChanged;
        {
            const categoryIds = [...new Set([...chargeRows.map((row) => row.category_id), ...amounts.resolvedCharges.map((charge) => charge.categoryId)])];
            const categoryNames = new Map((await tx.purchaseChargeCategory.findMany({ where: { id: { in: categoryIds } }, select: { id: true, name: true } }))
                .map((row) => [row.id, row.name]));
            // BR18, N8: an audit line names the SKU, the item, and the line unit from the line snapshots.
            const beforeUnitName = (line: (typeof nextLines)[number]): string => lineRows.get(line.item.id)?.rm_uom_snapshot ?? unitNames.get(line.item.unit_id ?? 0) ?? "";
            const afterUnitName = (line: (typeof nextLines)[number]): string => unitPlans.get(line.item.id)?.unitName ?? beforeUnitName(line);
            // BR12: a side carries the PO date and number only when the amend changed them.
            const dateNumberSide = (poDate: Date, poNumber: string | null) => ({
                ...(poDateChanged ? { po_date: poDate.toISOString() } : {}),
                ...(poNumberChanged && poNumber !== null ? { po_number: poNumber } : {}),
            });
            const side = (version: number, eta: Date | null, currency: string, exchangeRate: Prisma.Decimal, snapshot: string | null,
                price: (line: (typeof nextLines)[number]) => Prisma.Decimal,
                qty: (line: (typeof nextLines)[number]) => Prisma.Decimal,
                unitName: (line: (typeof nextLines)[number]) => string,
                charges: Array<{ label: string; charge_type: "PERCENT" | "FIXED"; percent_value: number | null; amount: number; category_name: string; treatment: PurchaseChargeTreatment; billed_by: PurchaseChargeBilledBy }>,
                totals: { subtotal: Prisma.Decimal; total: Prisma.Decimal; totalIdr: Prisma.Decimal; supplierPayable: Prisma.Decimal; supplierPayableIdr: Prisma.Decimal }) => ({
                version, expected_delivery_date: iso(eta), ...choiceSide(version === po.version ? storedChoices : choices),
                // Money values are only meaningful with their currency, which may change in a later amend.
                ...(rateChanged ? { currency, exchange_rate: exchangeRate.toNumber(), exchange_rate_history_id: snapshot }
                    : hasMoney ? { currency } : {}),
                ...(changedLines.length > 0 ? { items: changedLines.map((line) => {
                    const row = lineRows.get(line.item.id);
                    return {
                        item_slug: line.item.slug,
                        // T34: sku, item_name, and unit_name are required on the audit line; the change history parses it strictly.
                        sku: row?.rm_code_snapshot ?? "",
                        item_name: row?.rm_name_snapshot ?? "", unit_name: unitName(line), unit_price: price(line).toNumber(),
                        // A unit change restates the quantity in the new unit, so both sides show it.
                        ...(qtyLines.includes(line) || unitLines.includes(line) ? { ordered_qty: qty(line).toNumber() } : {}),
                    };
                }) } : {}),
                ...(chargesChanged ? { charges } : {}),
                ...(totalChanged || supplierPayableChanged ? {
                    subtotal_amount: totals.subtotal.toNumber(), total_amount: totals.total.toNumber(), total_amount_idr: totals.totalIdr.toNumber(),
                    supplier_payable_amount: totals.supplierPayable.toNumber(), supplier_payable_amount_idr: totals.supplierPayableIdr.toNumber(),
                } : {}),
            });
            await tx.purchaseOrderChange.create({ data: {
                po_id: po.id, type: "AMENDED", reason: body.reason, created_by: actorEmail,
                before: {
                    ...side(po.version, po.expected_delivery_date, po.currency, po.exchange_rate, po.exchange_rate_history_id, (line) => line.item.unit_price, (line) => line.item.ordered_qty, beforeUnitName,
                        chargeRows.map((row) => ({ label: row.label, charge_type: row.charge_type, percent_value: row.percent_value?.toNumber() ?? null, amount: row.amount.toNumber(),
                            category_name: categoryNames.get(row.category_id) ?? "", treatment: row.treatment, billed_by: row.billed_by })),
                        { subtotal: po.subtotal_amount, total: po.total_amount, totalIdr: po.total_amount_idr, supplierPayable: po.supplier_payable_amount, supplierPayableIdr: po.supplier_payable_amount_idr }),
                    ...dateNumberSide(po.po_date, po.po_number),
                },
                after: {
                    ...side(po.version + 1, nextEta, nextCurrency, rate, historyId, (line) => line.unitPrice, (line) => line.orderedQty, afterUnitName,
                        amounts.resolvedCharges.map((charge) => ({ label: charge.label, charge_type: charge.chargeType, percent_value: charge.percentValue?.toNumber() ?? null, amount: charge.amount.toNumber(),
                            category_name: categoryNames.get(charge.categoryId) ?? "", treatment: charge.treatment, billed_by: charge.billedBy })),
                        { subtotal: amounts.subtotalAmount, total: amounts.totalAmount, totalIdr: amounts.totalAmountIdr, supplierPayable: amounts.supplierPayableAmount, supplierPayableIdr: amounts.supplierPayableAmountIdr }),
                    ...dateNumberSide(nextPoDate, nextPoNumber),
                    // data.md → History row shape: the revision that this row belongs to (null document at once).
                    revision_no: revision.no, revision_slug: revision.slug, signed_document_slug: revision.signedDocumentSlug,
                },
            } });
        }
        if (termsChanged && resolvedTerms) {
            const auditTerm = (term: { slug: string; percent_of_total: Prisma.Decimal; due_date: Date; amount: Prisma.Decimal; amount_idr: Prisma.Decimal; status: "PAID" | "UNPAID"; paid_at: Date | null; paid_by: string | null; sort_order: number }) => ({
                slug: term.slug, percent_of_total: term.percent_of_total.toNumber(), due_date: term.due_date.toISOString(),
                amount: term.amount.toNumber(), amount_idr: term.amount_idr.toNumber(), status: term.status,
                paid_at: term.paid_at?.toISOString() ?? null, paid_by: term.paid_by, sort_order: term.sort_order,
            });
            await tx.purchaseOrderChange.create({ data: {
                po_id: po.id, type: "PAYMENT_TERMS_AMENDED", reason: body.reason, created_by: actorEmail,
                before: { version: po.version, term_count: existingTerms.length, terms: existingTerms.map(auditTerm) },
                after: { version: po.version + 1, term_count: resolvedTerms.length, terms: resolvedTerms.map((term) => auditTerm({
                    slug: term.slug, percent_of_total: term.percentOfTotal, due_date: term.dueDate, amount: term.amount, amount_idr: term.amountIdr,
                    status: term.status, paid_at: term.paidAt, paid_by: term.paidBy, sort_order: term.sortOrder,
                })) },
            } });
        }

        const parts = [
            etaChanged ? "ETA" : null,
            poDateChanged ? `tanggal ${po.po_date.toISOString().slice(0, 10)}→${nextPoDate.toISOString().slice(0, 10)}` : null,
            poNumberChanged ? `nomor ${po.po_number ?? "-"}→${nextPoNumber ?? "-"}` : null,
            currencyChanged ? `mata uang ${po.currency}→${nextCurrency}` : null,
            !currencyChanged && rateChanged ? `kurs ${po.exchange_rate.toNumber()}→${rate.toNumber()}` : null,
            pricedLines.length > 0 ? `harga ${pricedLines.length} item` : null,
            qtyLines.length > 0 ? `qty ${qtyLines.length} item` : null,
            unitLines.length > 0 ? `satuan ${unitLines.length} item` : null,
            chargesChanged ? "biaya" : null,
            termsChanged ? "termin" : null,
            ...choiceChanges.map((field) => `${CHOICE_LABELS[field]} ${storedChoices[field]}→${choices[field]}`),
        ].filter((part): part is string => part !== null);
        if (beforeSnapshot === null) {
            // The guards have passed on the current data; the request stores a revision and changes nothing else (BR21).
            await tx.$executeRaw`ROLLBACK TO SAVEPOINT amend_request`;
            return { kind: "PENDING", request: canonicalRequest, approvalFields: classification.approvalFields, activity: `Revisi Purchase Order diajukan ${po.slug}: ${classification.approvalFields.join(", ")}` };
        }
        const activity = `Purchase Order di-amend ${po.slug}: ${parts.join(", ")}`;
        return { kind: "APPLIED", request: canonicalRequest, activity, before: beforeSnapshot, after: await readPurchaseOrderSnapshot(tx, po.id) };
    }
};
