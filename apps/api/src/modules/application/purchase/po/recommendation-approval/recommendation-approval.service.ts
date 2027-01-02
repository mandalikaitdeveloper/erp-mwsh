import { Prisma } from "@prisma/client";
import prisma from "../../../../../config/prisma.js";
import {
    ResponseRecommendationApprovePreviewSchema,
    ResponseRecommendationApproveSchema,
    type RecommendationApproveGroupingDTO,
    type RequestRecommendationApproveDTO,
    type RequestRecommendationApprovePreviewDTO,
    type ResponseRecommendationApproveDTO,
    type ResponseRecommendationApprovePreviewDTO,
} from "@erp/shared/forecast/recommendation/recommendation-approval.schema";
import { RECOMMENDATION_APPROVAL_ERROR_CODE } from "@erp/shared/forecast/recommendation/recommendation.schema";
import { AppError, ConflictError, ValidationError } from "../../../../../lib/errors.js";
import { chunk } from "../../../../../lib/utils/chunk.js";
import { actionRequestKey, runRecommendationAction } from "../../../forecast/internal/sign-off/recommendation-action-request.shared.js";
import { assertApprovalReleased, stageMessages } from "../../../forecast/internal/sign-off/recommendation-gate.shared.js";
import { findApproverSnapshot } from "../../../forecast/internal/sign-off/sign-off.shared.js";
import type { SignOffUnit } from "../../../forecast/internal/sign-off/sign-off-content.shared.js";
import {
    computeRecommendationStates, endStaleEmptyConfirmations, unitKeyOf,
} from "../../../forecast/internal/sign-off/recommendation-stage.shared.js";
import { lockRecommendationActionUnits } from "../../../forecast/internal/sign-off/recommendation-unit-lock.shared.js";
import { findApprovalRateSnapshot, lockFinalizedItemPeriods } from "../../../forecast/rm/internal/rm-work-order.shared.js";
import { derivePurchaseOrderCategory, makeSlug } from "../../internal/purchase-order.shared.js";
import { loadProdevProjectionLabels } from "../../internal/prodev-projection.shared.js";
import { lockDraftResourceSet, prepareDraftPos, writeDraftGeneratedHistory, writeDraftPos, type DraftGeneratedOrigin, type PreparedDraftPo } from "../po.service.js";
import { applyDraftAdjustments, lockDraftPurchaseOrders, type AdjustUnit } from "./recommendation-approval.draft-adjust.shared.js";
import {
    assertBatchWorkOrderBound, classifyEntries, normalizeApproveEntry, readApproveLockScope, toSignOffUnit, type ApproveEntry, type ClassifiedEntry,
} from "./recommendation-approval.classify.shared.js";
import { recommendationUnitLabel } from "./recommendation-approval.label.shared.js";
import { countDraftPos, minBuyNotesOf, planDraftPos, type PlanLine } from "./recommendation-approval.plan.shared.js";
import {
    approveLockedWorkOrders, draftPoRequestsOf, lockApproveProjections, lockApproveWorkOrders, snapshotRateOf, writeApproverRows, writeDraftPoCreatedEvents,
    type ApproveActor, type ApproverRowInput,
} from "./recommendation-approval.write.shared.js";

/** The name of a unit for the dialog: the group, the Projection name, or Discontinue, and the period as a month name. */
export const unitLabelOf = (unit: SignOffUnit, prodevNames: ReadonlyMap<string, string>): string => recommendationUnitLabel({
    scope: unit.scope,
    group: unit.scope === "RM_GROUP" ? unit.group : null,
    projectionName: unit.scope === "PRODEV" ? prodevNames.get(unit.projectionId) ?? null : null,
    month: unit.month,
    year: unit.year,
}, "NAME");

/** The 503 check of the release (BR20, N9) with the client of the service layer: the route middleware calls it and imports no client. */
export const assertReleased = (): Promise<void> => assertApprovalReleased(prisma);

type PreviewSkip = ResponseRecommendationApprovePreviewDTO["skipped"][number];

const skipOf = (item: ClassifiedEntry, label: string): PreviewSkip | null => {
    const { outcome } = item;
    if (outcome.type !== "SKIPPED") return null;
    const base = { unit: item.entry.unit, label, current_stage: outcome.currentStage };
    const [first, ...rest] = outcome.rows;
    // SUPPLIER_MISSING always carries at least one item row (the contract requires it); a refusal without rows cannot occur.
    if (outcome.cause === "SUPPLIER_MISSING") return first ? { ...base, cause: "SUPPLIER_MISSING", rows: [first, ...rest] } : null;
    return { ...base, cause: outcome.cause, ...(outcome.rows.length > 0 ? { rows: outcome.rows } : {}) };
};

/**
 * The read-only plan of an approve (api.md → `POST preview`, flow.md → Approve algorithm). It takes no lock and writes
 * nothing. The stage, the WO bound, the content, and the reserved quantities all come from one read-only `RepeatableRead`
 * transaction, so the preview never mixes an old stage with a new allocation (A1-R1-F6). The classification is the code of the
 * approve, and the Draft PO counts come from the grouping plan for both groupings. The approve decides again under its locks,
 * the 2000-WO bound included.
 */
export const previewApproval = async (body: RequestRecommendationApprovePreviewDTO): Promise<ResponseRecommendationApprovePreviewDTO> => {
    const entries = body.units.map(normalizeApproveEntry);
    const units = entries.map((entry) => toSignOffUnit(entry.unit));
    const { classified, skipped } = await prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SET TRANSACTION READ ONLY`;
        const states = await computeRecommendationStates(tx, units);
        assertBatchWorkOrderBound(entries, states);
        const decided = await classifyEntries(tx, entries, states);
        const projectionIds = decided.flatMap((item) => (item.outcome.type === "SKIPPED" && item.unit.scope === "PRODEV" ? [item.unit.projectionId] : []));
        const prodevNames = new Map([...await loadProdevProjectionLabels(tx, projectionIds)].map(([id, label]) => [id, label.name]));
        const skips = decided.flatMap((item) => { const skip = skipOf(item, unitLabelOf(item.unit, prodevNames)); return skip ? [skip] : []; });
        return { classified: decided, skipped: skips };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });

    const lines: PlanLine[] = classified.flatMap((item) => (item.outcome.type === "SIGNED" ? item.outcome.lines : []));
    const counts = countDraftPos(lines);
    const passing = classified.filter((item) => item.outcome.type !== "SKIPPED");
    return ResponseRecommendationApprovePreviewSchema.parse({
        unit_count: passing.length,
        work_order_count: classified.reduce((sum, item) => sum + (item.outcome.type === "SIGNED" ? item.outcome.workOrderCount : 0), 0),
        merge_po_count: counts.merge,
        separate_po_count: counts.separate,
        grouping_required: counts.merge !== counts.separate,
        empty_unit_count: classified.filter((item) => item.outcome.type === "EMPTY").length,
        skipped,
        min_buy_notes: minBuyNotesOf(lines),
    });
};

export type ApproveInput = {
    entries: readonly ApproveEntry[];
    /** Required only when the two Draft PO counts differ (409 RECOMMENDATION_GROUPING_REQUIRED, BR9). */
    grouping?: RecommendationApproveGroupingDTO;
    actor: ApproveActor;
};
/** The response of the approve without `replayed`: the key step of T37 adds it. */
export type ApproveOutcome = Omit<ResponseRecommendationApproveDTO, "replayed">;
type ApproveResultRow = ApproveOutcome["results"][number];
type DraftPoRef = ApproveResultRow["draft_pos"][number];

const CHUNK = 1000;
const unique = <T>(values: Iterable<T>): T[] => [...new Set(values)];

const signedOf = (classified: readonly ClassifiedEntry[]) =>
    classified.flatMap((item) => (item.outcome.type === "SIGNED" ? [{ ...item, outcome: item.outcome }] : []));

/** The unit of each WO that the approve signs, for the unit identity of the `APPROVED` change rows (A29). */
const unitOfWorkOrderMap = (signed: ReturnType<typeof signedOf>): Map<number, SignOffUnit> =>
    new Map(signed.flatMap((item) => item.outcome.workOrderIds.map((id): [number, SignOffUnit] => [id, item.unit])));

/** The Draft POs that carry the allocations of APPROVER rows, per row id: the slugs that exist now (AC16j, AC60). */
const loadDraftPosOfApprovers = async (tx: Prisma.TransactionClient, approverIds: readonly string[]): Promise<Map<string, DraftPoRef[]>> => {
    const found = new Map<string, Map<string, DraftPoRef>>();
    for (const part of chunk(approverIds, CHUNK)) {
        const rows = await tx.pOWorkOrderAllocation.findMany({
            where: { recommendation_sign_off_id: { in: part } },
            select: { recommendation_sign_off_id: true, po_item: { select: { po: { select: { slug: true, supplier: { select: { name: true, source: true, is_fragrance: true } } } } } } },
        });
        for (const row of rows) {
            if (row.recommendation_sign_off_id === null) continue;
            const { po } = row.po_item;
            const list = found.get(row.recommendation_sign_off_id) ?? new Map<string, DraftPoRef>();
            list.set(po.slug, { po_slug: po.slug, po_category: derivePurchaseOrderCategory(po.supplier), supplier_name: po.supplier.name });
            found.set(row.recommendation_sign_off_id, list);
        }
    }
    return new Map([...found].map(([id, list]) => [id, [...list.values()].sort((left, right) => left.po_slug.localeCompare(right.po_slug))]));
};

/**
 * The approve, inside the transaction of the caller (flow.md → Approve algorithm). The caller holds the locks 1 and 2 (the
 * shared supplier category lock and the EXCLUSIVE unit locks: `lockRecommendationActionUnits`). This function takes the locks
 * 3 to 7 in the global order, classifies the entries on the locked data with the code of the preview (T35), and writes only
 * the units that pass: APPROVER rows, the batch WO approval, the Draft POs with one allocation per line, the allocation
 * Priority snapshot, the `DRAFT_PO_CREATED` rows, and the empty confirmations. An unexpected error rolls back all of it. A unit
 * that fails a check is `SKIPPED` and nothing is written for it. T37 adds the key, the stage, the id, and the fingerprint
 * checks around this step and the route.
 *
 * Order of the locks: the Projection rows `FOR KEY SHARE` (A1-R1-F1), suppliers, items, the period rows `FOR SHARE`, then the WO
 * rows. The first read (`readApproveLockScope`) only finds the lock set: every item with a WO above 0 and every period, whatever
 * the later causes. The classification runs after every lock and decides, on one rate snapshot that it reads after the locks
 * (A1-R1-F4); a unit with an item whose preferred supplier differs from the first read is `SUPPLIER_CHANGED` and writes nothing,
 * also when the item has no line (A23, AC55; A1-R1-F2).
 */
export const approveInTransaction = async (tx: Prisma.TransactionClient, input: ApproveInput): Promise<ApproveOutcome> => {
    const entries = input.entries.map(normalizeApproveEntry);
    const { actor } = input;
    const units = entries.map((entry) => toSignOffUnit(entry.unit));
    await lockApproveProjections(tx, units);
    const states = await computeRecommendationStates(tx, units);

    const scope = await readApproveLockScope(tx, entries, states);
    // Lock order 3, 4, 5 (flow.md → Draft adjustment, step 2): the supplier rows, then the Draft POs of the adjustment, then the item rows.
    // `lockDraftResourceSet` takes suppliers and items in one call, so two calls keep the draft rows between them.
    const lockedSuppliers = await lockDraftResourceSet(tx, { supplierIds: scope.supplierIds, requestedItemIds: [], unitIds: [] });
    await lockDraftPurchaseOrders(tx, scope.draftPoIds, new Set(lockedSuppliers.suppliersById.keys()));
    const lockedItems = await lockDraftResourceSet(tx, { supplierIds: [], requestedItemIds: scope.itemIds, unitIds: [] });
    const locked = { ...lockedItems, suppliersById: lockedSuppliers.suppliersById };
    await lockFinalizedItemPeriods(tx, scope.periods);
    const lockedWorkOrders = await lockApproveWorkOrders(tx, scope.workOrderIds);

    // One rate snapshot per request (step 6.1), read after the locks: the check, the WO snapshot, and the Draft PO rate use the same row.
    const rate = await findApprovalRateSnapshot(tx);
    const rateRow = rate ? await tx.exchangeRateHistory.findUnique({ where: { id: rate.id }, select: { usd_sell: true, cny_sell: true, eur_sell: true, jpy_sell: true } }) : null;

    // The classification compares the item to supplier map with the first read before the remainder and the rate (flow.md step 3.5).
    const classified = await classifyEntries(tx, entries, states, { snapshot: rate, supplierBaseline: scope.supplierOfItem });
    const signed = signedOf(classified);
    const empties = classified.filter((item) => item.outcome.type === "EMPTY");
    // A draft allocation that the plan reads under the locks must sit on a draft that step 4 locked: a draft that came in after the first
    // read (a line move or a merge that committed first) leaves the lock set stale (409, the client retries).
    const lockedDraftPoIds = new Set(scope.draftPoIds);
    if (signed.some((item) => (item.outcome.adjustment?.changes ?? []).some((change) => !lockedDraftPoIds.has(change.allocation.poId)))) {
        throw new ConflictError(stageMessages.changed, "STALE_RM_WORK_ORDER");
    }

    const lines = signed.flatMap((item) => item.outcome.lines);
    const counts = countDraftPos(lines);
    if (input.grouping === undefined && counts.merge !== counts.separate) {
        throw new ConflictError(
            "Pilih pengelompokan Draft PO: gabung atau pisah",
            RECOMMENDATION_APPROVAL_ERROR_CODE.RECOMMENDATION_GROUPING_REQUIRED,
            { merge_po_count: counts.merge, separate_po_count: counts.separate },
        );
    }
    const slots = planDraftPos(lines, input.grouping ?? "MERGE");

    const approver = await findApproverSnapshot(tx, actor.email);
    const signedRows: ApproverRowInput[] = signed.flatMap((item): ApproverRowInput[] => {
        const state = states.get(unitKeyOf(item.unit));
        return item.entry.mode === "SIGNED" && state?.maker ? [{ unit: item.unit, kind: "SIGNED", makerSignOffId: item.entry.maker_sign_off_id, fingerprint: state.maker.fingerprint }] : [];
    });
    const approverIds = await writeApproverRows(tx, signedRows, actor, approver);
    const approvedWorkOrders = await approveLockedWorkOrders(
        tx, lockedWorkOrders, new Set(signed.flatMap((item) => item.outcome.workOrderIds)), unitOfWorkOrderMap(signed), { actor, approver, rate },
    );

    // Steps 3 to 6 of flow.md → Draft adjustment: the draft allocations of the revised WOs, before the remainder step makes new lines.
    const prodevIdsOfRequest = unique(classified.flatMap((item) => (item.unit.scope === "PRODEV" ? [item.unit.projectionId] : [])));
    const prodevNames = new Map([...await loadProdevProjectionLabels(tx, prodevIdsOfRequest)].map(([id, label]) => [id, label.name]));
    const adjusted = await applyDraftAdjustments(tx, signed.flatMap((item): AdjustUnit[] => (item.outcome.adjustment && item.outcome.adjustment.changes.length > 0
        ? [{ ...item.outcome.adjustment, unit: item.unit, label: unitLabelOf(item.unit, prodevNames), signOffId: approverIds.get(unitKeyOf(item.unit)) as string }]
        : [])), actor);

    // Step 6.3: the Draft POs. The prepare step reads once for all slots; the write step inserts once per table and chunk.
    const slugs = slots.map(() => makeSlug("po"));
    const priceRows = new Map<number, Map<string, { id: number; unitPrice: Prisma.Decimal }>>();
    for (const row of locked.itemSupplierRows) {
        const byItem = priceRows.get(row.supplier_id) ?? new Map();
        byItem.set(row.item_id, { id: row.id, unitPrice: row.unit_price });
        priceRows.set(row.supplier_id, byItem);
    }
    const itemsById = locked.itemsById;
    // po-date-lock BR1: one clock value for `created_at` and the PO date of every draft of the approve.
    const now = new Date();
    const requests = draftPoRequestsOf(slots, {
        suppliers: locked.suppliersById,
        priceRowsBySupplier: priceRows,
        unitIdOfItem: new Map([...itemsById].map(([id, item]) => [id, item.unit.id])),
        rateOf: (currency) => (rateRow ? snapshotRateOf(rateRow, currency) : null),
        rateDate: rate?.fetched_at ?? null,
    }, slugs, now);
    const prepared = await prepareDraftPos(
        tx, requests,
        { itemsById, unitNamesById: new Map([...itemsById.values()].map((item) => [item.unit.id, item.unit.name])), lockedWorkOrders: approvedWorkOrders, now },
        { checkActivePoLines: false },
    );
    // Each allocation links the APPROVER row of its unit and keeps the Priority of the WO at this moment (BR11, BR12).
    const linkOfWorkOrder = new Map(signed.flatMap((item) => item.outcome.lines.map((line): [number, { signOffId: string; priority: PlanLine["priority"] }] =>
        [line.workOrderId, { signOffId: approverIds.get(unitKeyOf(item.unit)) as string, priority: line.priority }])));
    const linked: PreparedDraftPo[] = prepared.map((po) => ({
        ...po,
        lines: po.lines.map((line) => ({
            ...line,
            allocations: line.allocations.map((allocation) => {
                const link = linkOfWorkOrder.get(allocation.work_order_id) as { signOffId: string; priority: PlanLine["priority"] };
                return { ...allocation, recommendation_sign_off_id: link.signOffId, work_order_priority: link.priority };
            }),
        })),
    }));
    await writeDraftPos(tx, linked);

    const supplierNames = new Map<number, string>();
    for (const part of chunk([...locked.suppliersById.keys()], CHUNK)) {
        for (const row of await tx.supplier.findMany({ where: { id: { in: part } }, select: { id: true, name: true } })) supplierNames.set(row.id, row.name);
    }
    const unitOfLine = new Map(signed.flatMap((item) => item.outcome.lines.map((line): [number, SignOffUnit] => [line.workOrderId, item.unit])));
    const draftPosOfUnit = new Map<string, DraftPoRef[]>();
    // BR20: the units of each slot, for the label and the sign-off link of its DRAFT_GENERATED row.
    const unitsOfSlot: Array<Array<[string, SignOffUnit]>> = [];
    const events = slots.flatMap((slot, index) => {
        const slotUnits = new Map(slot.lines.map((line) => [unitKeyOf(unitOfLine.get(line.workOrderId) as SignOffUnit), unitOfLine.get(line.workOrderId) as SignOffUnit]));
        unitsOfSlot[index] = [...slotUnits];
        const supplier = locked.suppliersById.get(slot.supplierId);
        const ref: DraftPoRef = {
            po_slug: slugs[index] as string,
            po_category: derivePurchaseOrderCategory(supplier as NonNullable<typeof supplier>),
            supplier_name: supplierNames.get(slot.supplierId) ?? "",
        };
        return [...slotUnits].map(([key, unit]) => {
            draftPosOfUnit.set(key, [...(draftPosOfUnit.get(key) ?? []), ref]);
            return { unit, signOffId: approverIds.get(key) as string, poSlug: ref.po_slug, supplierName: ref.supplier_name };
        });
    });
    await writeDraftPoCreatedEvents(tx, events, actor);

    // Step 6.4: the confirmed-empty rows of the EMPTY entries.
    await writeApproverRows(tx, empties.map((item): ApproverRowInput => ({
        unit: item.unit, kind: "EMPTY", fingerprint: (states.get(unitKeyOf(item.unit)) as NonNullable<ReturnType<typeof states.get>>).fingerprint,
    })), actor, approver);

    // The result of each unit, in the order of the request.
    const alreadyApprovedIds = classified.flatMap((item) => {
        const state = states.get(unitKeyOf(item.unit));
        return item.outcome.type === "SKIPPED" && item.outcome.cause === "ALREADY_APPROVED" && state?.approver ? [state.approver.id] : [];
    });
    const existingDraftPos = await loadDraftPosOfApprovers(tx, alreadyApprovedIds);
    // BR20, AC35: the first history row of each Draft PO. A merged PO lists every unit label; the link is the first unit's APPROVER row.
    await writeDraftGeneratedHistory(tx, linked.map((po, index): DraftGeneratedOrigin => ({
        poId: po.id,
        createdBy: po.createdBy,
        unitLabel: (unitsOfSlot[index] ?? []).map(([, unit]) => unitLabelOf(unit, prodevNames)).join(", "),
        recommendationSignOffId: approverIds.get((unitsOfSlot[index] ?? [])[0]?.[0] as string) as string,
        approver: { email: actor.email, name: approver.name },
    })));
    const results = classified.map((item): ApproveResultRow => {
        const base = { unit: item.entry.unit, label: unitLabelOf(item.unit, prodevNames) };
        const { outcome } = item;
        if (outcome.type === "SIGNED") {
            // BR16: the drafts that the approve adjusted or deleted for this unit; the keys stay absent when there are none.
            const touched = adjusted.get(unitKeyOf(item.unit));
            const adjustedRefs = (touched?.adjusted ?? []).map((one): DraftPoRef => {
                const supplier = locked.suppliersById.get(one.supplierId) as NonNullable<ReturnType<typeof locked.suppliersById.get>>;
                return { po_slug: one.poSlug, po_category: derivePurchaseOrderCategory(supplier), supplier_name: supplierNames.get(one.supplierId) ?? "" };
            }).sort((left, right) => left.po_slug.localeCompare(right.po_slug));
            return {
                ...base, result: "APPROVED", cause: null, draft_pos: draftPosOfUnit.get(unitKeyOf(item.unit)) ?? [],
                ...(adjustedRefs.length > 0 ? { adjusted_draft_pos: adjustedRefs } : {}),
                ...(touched && touched.deleted.length > 0 ? { deleted_draft_po_slugs: [...touched.deleted].sort() } : {}),
            };
        }
        if (outcome.type === "EMPTY") return { ...base, result: "CONFIRMED_EMPTY", cause: null, draft_pos: [] };
        if (outcome.cause === "ALREADY_APPROVED") {
            const approverId = states.get(unitKeyOf(item.unit))?.approver?.id;
            return { ...base, result: "ALREADY_APPROVED", cause: null, draft_pos: (approverId && existingDraftPos.get(approverId)) || [] };
        }
        return {
            ...base, result: "SKIPPED", cause: outcome.cause, current_stage: outcome.currentStage,
            ...(outcome.rows.length > 0 ? { rows: outcome.rows } : {}), draft_pos: [],
        };
    });
    return {
        results,
        approved_count: signed.length,
        already_approved_count: results.filter((row) => row.result === "ALREADY_APPROVED").length,
        confirmed_empty_count: empties.length,
        draft_po_count: slots.length,
        skipped_count: results.filter((row) => row.result === "SKIPPED").length,
    };
};

const ACTION_TRANSACTION = { maxWait: 10_000, timeout: 60_000 } as const;

/**
 * The approve as one transaction with its first locks (flow.md → Lock order, locks 1 and 2): the shared supplier category
 * lock, then the EXCLUSIVE unit locks of every unit in one ascending query, then the recovery of a stale empty confirmation.
 * The tests of T36 call this function; T37 puts the key checks and the route around `approveInTransaction`.
 */
export const approveRecommendation = async (input: ApproveInput): Promise<ApproveOutcome> => {
    const units = input.entries.map((entry) => toSignOffUnit(entry.unit));
    return prisma.$transaction(async (tx) => {
        await lockRecommendationActionUnits(tx, { units, supplierCategory: true });
        await endStaleEmptyConfirmations(tx, units, input.actor.email);
        return approveInTransaction(tx, input);
    }, ACTION_TRANSACTION);
};

/** The error of a refused single unit (api.md → Single-unit rule). `ALREADY_APPROVED` is a 200 result and never reaches this function. */
const refusalOf = (row: ApproveResultRow): AppError | null => {
    if (row.result !== "SKIPPED") return null;
    const code = RECOMMENDATION_APPROVAL_ERROR_CODE;
    switch (row.cause) {
        case "LEGACY": return new ConflictError("Unit masih memakai alur lama dan tidak dapat disetujui di sini", code.RECOMMENDATION_LEGACY_UNIT);
        case "WRONG_STAGE": return new ConflictError("Tahap unit tidak sesuai untuk persetujuan", code.RECOMMENDATION_WRONG_STAGE, { current_stage: row.current_stage });
        case "SIGN_OFF_STALE": return new ConflictError("Isi unit atau tanda tangan PPIC sudah berubah. Muat ulang lalu coba lagi", "SIGN_OFF_STALE");
        case "RM_PERIOD_FINALIZED": return new ConflictError("Periode sudah di-finalize, buka dulu sebelum menyetujui", "RM_PERIOD_FINALIZED");
        case "SUPPLIER_CHANGED": return new ConflictError("Supplier utama item berubah saat diproses. Coba lagi", code.RECOMMENDATION_SUPPLIER_CHANGED);
        case "SUPPLIER_MISSING": return new ValidationError("Ada item tanpa satu supplier utama yang aktif", { rows: row.rows ?? [] }, 422, code.RECOMMENDATION_SUPPLIER_MISSING);
        case "RATE_MISSING": return new ValidationError("Kurs belum tersedia untuk supplier non-IDR", { rows: row.rows ?? [] }, 422, code.RECOMMENDATION_RATE_MISSING);
        // BR16, flow.md → Failure paths: a batch skips the unit; a request of this one unit answers its own code (the dialog says "Ubah qty WO").
        case "DRAFT_ADJUSTMENT_NOT_EXACT": return new ConflictError("Penyesuaian Draft PO tidak bulat pada satuan baris. Ubah qty WO.", "DRAFT_ADJUSTMENT_NOT_EXACT");
        case "NOT_EMPTY": return new ValidationError("Unit masih punya Work Order di atas 0", undefined, 422, code.RECOMMENDATION_NOT_EMPTY);
        case "QUANTITY_OVER_LIMIT": {
            // BR28: the same 422 as the Discontinue save gives for a quantity above the bound of a PO line (field `work_order_quantity`, no new code).
            const message = "Kuantitas Work Order melebihi batas 1.000.000.000. Kurangi kuantitasnya";
            return new ValidationError(message, [{ code: "custom", path: ["work_order_quantity"], message }], 422);
        }
        default: throw new Error(`The approve cannot skip a unit with the cause ${row.cause}`);
    }
};

const StoredApproveOutcomeSchema = ResponseRecommendationApproveSchema.omit({ replayed: true });

/**
 * The request key of an approve: the body in a canonical form, so the same request always has the same hash (units sorted,
 * ids in lower case, `grouping` or null). The idempotency key is lower-cased by `actionRequestKey` (L469).
 */
const approveCanonicalRequest = (body: RequestRecommendationApproveDTO) => ({
    grouping: body.grouping ?? null,
    units: body.units
        .map((entry) => ({
            unit: unitKeyOf(toSignOffUnit(entry.unit)),
            mode: entry.mode,
            fingerprint: entry.fingerprint,
            id: (entry.mode === "SIGNED" ? entry.maker_sign_off_id : entry.lifecycle_id)?.toLowerCase() ?? null,
        }))
        .sort((left, right) => left.unit.localeCompare(right.unit)),
});

export type ApproveRequestInput = { body: RequestRecommendationApproveDTO; actor: ApproveActor };

/**
 * The response, and the names of the units whose stale empty confirmation the request ended (AC16l, AC32). The controller logs
 * one row for each of them. The names are empty on a replay, which changes nothing.
 */
export type ApproveRequestResult = { data: ResponseRecommendationApproveDTO; endedEmptyLabels: string[] };

/** The names of the units of the empty confirmations that the recovery ended, in the order of the rows (`seq`). */
const endedEmptyLabelsOf = async (tx: Prisma.TransactionClient, ids: readonly string[]): Promise<string[]> => {
    if (ids.length === 0) return [];
    const rows = await tx.recommendationSignOff.findMany({
        where: { id: { in: [...ids] } },
        select: { scope: true, planning_group: true, prodev_projection_id: true, month: true, year: true },
        orderBy: { seq: "asc" },
    });
    const names = await loadProdevProjectionLabels(tx, rows.flatMap((row) => (row.prodev_projection_id ? [row.prodev_projection_id] : [])));
    return rows.map((row) => recommendationUnitLabel({
        scope: row.scope, group: row.planning_group, projectionName: names.get(row.prodev_projection_id ?? "")?.name ?? null, month: row.month, year: row.year,
    }, "NAME"));
};

/**
 * `POST approve` (flow.md → Replay and idempotency, checks 1 to 7; Approve algorithm). `runRecommendationAction` runs the key
 * lookup (checks 1 and 2), the first locks, the key lookup again, and the 2000-WO bound on the locked data (checks 3 and 4),
 * the recovery of stale empty confirmations, and then `approveInTransaction` (checks 5 to 7 and the writes). The first result
 * is stored in the same transaction. A request of one refused unit answers the error of its cause inside the transaction, so
 * nothing is written and no key row is stored (the retry with the same key runs again).
 */
export const approveRecommendationRequest = async ({ body, actor }: ApproveRequestInput): Promise<ApproveRequestResult> => {
    const entries = body.units.map(normalizeApproveEntry);
    const units = entries.map((entry) => toSignOffUnit(entry.unit));
    let endedEmptyLabels: string[] = [];
    const { result, replayed } = await runRecommendationAction<ApproveOutcome>(prisma, {
        request: actionRequestKey({ action: "approve", actorId: actor.id, idempotencyKey: body.idempotency_key, canonicalRequest: approveCanonicalRequest(body) }),
        lock: { units, supplierCategory: true, actorEmail: actor.email },
        parse: (stored) => StoredApproveOutcomeSchema.parse(stored),
        assertBound: async (tx) => assertBatchWorkOrderBound(entries, await computeRecommendationStates(tx, units)),
        run: async (tx, context) => {
            endedEmptyLabels = await endedEmptyLabelsOf(tx, context.endedEmptyConfirmationIds);
            const outcome = await approveInTransaction(tx, { entries, ...(body.grouping ? { grouping: body.grouping } : {}), actor });
            const [single] = outcome.results;
            const refusal = entries.length === 1 && single ? refusalOf(single) : null;
            if (refusal) throw refusal;
            return outcome;
        },
    });
    // A replay writes nothing, and a parallel first request that won the key discards this run (its rows rolled back).
    return { data: { ...result, replayed }, endedEmptyLabels: replayed ? [] : endedEmptyLabels };
};
