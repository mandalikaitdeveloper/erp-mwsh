import type { PurchaseOrderCategoryDTO } from "@erp/shared";
import type {
    RequestPurchaseRmCandidateBulkApproveDTO,
    ResponsePurchaseRmCandidateBulkApproveDTO,
    ResponsePurchaseRmCandidateBucketDTO,
} from "@erp/shared/purchase/po/candidates/candidates.schema";

/** API limit of one bulk approve call (AC24). The UI never splits a selection into batches. */
export const BULK_APPROVE_MAX_ROWS = 100;

/**
 * The row id of the screen. One RM can have a General and a Prodev Work Order in the same month, so the
 * RM slug is not unique per row: the Work Order id is.
 */
export const candidateRowKey = (row: Pick<ResponsePurchaseRmCandidateBucketDTO, "work_order_id">): string =>
    String(row.work_order_id);

/** A Work Order row that may join a bulk approve. `key` is the row id of the screen (`candidateRowKey`). */
export type BulkApproveCandidate = {
    key: string;
    workOrderId: number;
    version: number;
    category: PurchaseOrderCategoryDTO;
};

/** Selected rows by `key`, in selection order. The Map is never mutated; every change returns a new one. */
export type BulkSelection = ReadonlyMap<string, BulkApproveCandidate>;

export const EMPTY_BULK_SELECTION: BulkSelection = new Map();

/** What a screen passes to its table columns to draw the bulk approve checkboxes. */
export type BulkApproveColumnState = {
    selection: BulkSelection;
    /** Failure note of the last call by Work Order id (AC25). */
    failures: ReadonlyMap<number, string>;
    /** Eligible rows of the current view, in view order; "Pilih semua" takes the first 100. */
    viewCandidates: readonly BulkApproveCandidate[];
    /** True while a bulk call is in flight: the checkboxes freeze (s2-F2). */
    isPending: boolean;
    onToggle: (candidate: BulkApproveCandidate) => void;
    onSelectAll: (candidates: readonly BulkApproveCandidate[]) => void;
    onDeselect: (candidates: readonly BulkApproveCandidate[]) => void;
};

export type BulkRowState = "selected" | "selectable" | "other-category" | "limit";

export const bulkSelectionCategory = (selection: BulkSelection): PurchaseOrderCategoryDTO | null =>
    selection.values().next().value?.category ?? null;

/** Why a row can or cannot be ticked now: one category per selection and at most 100 rows (AC24). */
export function bulkRowState(selection: BulkSelection, candidate: BulkApproveCandidate): BulkRowState {
    if (selection.has(candidate.key)) return "selected";
    const category = bulkSelectionCategory(selection);
    if (category !== null && category !== candidate.category) return "other-category";
    if (selection.size >= BULK_APPROVE_MAX_ROWS) return "limit";
    return "selectable";
}

export function toggleBulkRow(selection: BulkSelection, candidate: BulkApproveCandidate): BulkSelection {
    const state = bulkRowState(selection, candidate);
    if (state === "other-category" || state === "limit") return selection;
    const next = new Map(selection);
    if (state === "selected") next.delete(candidate.key);
    else next.set(candidate.key, candidate);
    return next;
}

/** "Pilih semua": the first eligible rows of the current view, up to the cap. No automatic batch split. */
export function selectEligibleRows(selection: BulkSelection, candidates: readonly BulkApproveCandidate[]): BulkSelection {
    const next = new Map(selection);
    for (const candidate of candidates) {
        if (bulkRowState(next, candidate) === "selectable") next.set(candidate.key, candidate);
    }
    return next;
}

export function deselectRows(selection: BulkSelection, candidates: readonly BulkApproveCandidate[]): BulkSelection {
    const next = new Map(selection);
    for (const candidate of candidates) next.delete(candidate.key);
    return next;
}

/** True when "Pilih semua" would add nothing: every row that can be selected from the view already is. */
export function allEligibleSelected(selection: BulkSelection, candidates: readonly BulkApproveCandidate[]): boolean {
    return candidates.some((candidate) => selection.has(candidate.key))
        && selectEligibleRows(selection, candidates).size === selection.size;
}

export function toBulkRequest(selection: BulkSelection): RequestPurchaseRmCandidateBulkApproveDTO {
    return { rows: [...selection.values()].map((row) => ({ work_order_id: row.workOrderId, expected_version: row.version })) };
}

/** After a call: approved rows leave the selection, failed rows keep their checkbox (AC25). */
export function retainFailedRows(selection: BulkSelection, failedWorkOrderIds: readonly number[]): BulkSelection {
    const failed = new Set(failedWorkOrderIds);
    return new Map([...selection].filter(([, row]) => failed.has(row.workOrderId)));
}

/** Note on a row that left the selection because its Work Order changed (fe r2 F1). */
export const BULK_VERSION_CHANGED_NOTE = "Work Order berubah. Pilih lagi untuk approve";

/**
 * After a refetch: a row that is no longer eligible (approved elsewhere, a correction opened, another Work Order id)
 * leaves the selection (s2-F3). A row whose Work Order has a new version leaves it too: the new version can carry
 * another quantity, so the user must tick it again (fe r2 F1). `changedIds` lists those Work Order ids for the note.
 * Returns the same Map when nothing changed, so React does not re-render.
 */
export function reconcileBulkSelection(
    selection: BulkSelection,
    eligible: readonly BulkApproveCandidate[],
): { selection: BulkSelection; changedIds: readonly number[] } {
    const current = new Map(eligible.map((candidate) => [candidate.key, candidate]));
    const changedIds: number[] = [];
    let changed = false;
    const next = new Map<string, BulkApproveCandidate>();
    for (const [key, row] of selection) {
        const fresh = current.get(key);
        if (fresh === undefined || fresh.workOrderId !== row.workOrderId || fresh.category !== row.category) changed = true;
        else if (fresh.version !== row.version) {
            changed = true;
            changedIds.push(row.workOrderId);
        } else next.set(key, row);
    }
    return { selection: changed ? next : selection, changedIds };
}

/** A WO in the bulk approve review dialog: the candidate plus what the dialog lists (AC24). */
export type BulkApproveReviewRow = BulkApproveCandidate & {
    name: string;
    code: string | null;
    quantity: number | null;
};

/** A selected row that the review leaves out, with the reason the dialog shows. */
export type BulkApproveSkippedRow = { key: string; name: string; reason: string };

/** Each purchase category of the eligible rows once, in first-seen order. */
export const bulkApproveCategories = (eligible: readonly BulkApproveReviewRow[]): PurchaseOrderCategoryDTO[] =>
    [...new Set(eligible.map((row) => row.category))];

/**
 * Toolbar label of the bulk approve action (AC24): "Setujui n WO" for 1–100 eligible WO of one category, else
 * "Tinjau persetujuan WO", where the dialog asks the category or cuts the list at 100. Null hides the action.
 */
export function bulkApproveActionLabel(eligible: readonly BulkApproveReviewRow[]): string | null {
    if (eligible.length === 0) return null;
    return bulkApproveCategories(eligible).length === 1 && eligible.length <= BULK_APPROVE_MAX_ROWS
        ? `Setujui ${eligible.length} WO`
        : "Tinjau persetujuan WO";
}

/** What the dialog sends for one category: the first 100 eligible WO in view order, and the counts it leaves out. */
export function confirmBulkApprove(
    eligible: readonly BulkApproveReviewRow[],
    category: PurchaseOrderCategoryDTO | null,
): { confirmed: BulkApproveReviewRow[]; overLimitCount: number; otherCategoryCount: number } {
    const inCategory = category === null ? [] : eligible.filter((row) => row.category === category);
    const confirmed = inCategory.slice(0, BULK_APPROVE_MAX_ROWS);
    return { confirmed, overLimitCount: inCategory.length - confirmed.length, otherCategoryCount: eligible.length - inCategory.length };
}

/** False when a confirmed WO left the eligible rows or got a new version while the dialog was open (AB8). */
export function isBulkReviewCurrent(confirmed: readonly BulkApproveReviewRow[], eligible: readonly BulkApproveCandidate[]): boolean {
    const selection: BulkSelection = new Map(confirmed.map((row) => [row.key, row]));
    return reconcileBulkSelection(selection, eligible).selection === selection;
}

/** Purchase Draft row: eligible while the Work Order is DRAFT with no open correction (same rule as Recommendation). */
export function candidateBulkCandidate(
    row: Pick<ResponsePurchaseRmCandidateBucketDTO, "work_order_id" | "work_order_version" | "work_order_status" | "correction">,
    category: PurchaseOrderCategoryDTO,
): BulkApproveCandidate | null {
    if (row.work_order_status !== "DRAFT" || row.correction?.quantity != null) return null;
    return { key: candidateRowKey(row), workOrderId: row.work_order_id, version: row.work_order_version, category };
}

export type BulkApproveSummary = {
    approvedIds: number[];
    failedIds: number[];
    /** Failed work order id → UI message, shown inline on the row that keeps its checkbox. */
    failureById: Map<number, string>;
};

export function summarizeBulkApprove(response: ResponsePurchaseRmCandidateBulkApproveDTO): BulkApproveSummary {
    const summary: BulkApproveSummary = { approvedIds: [], failedIds: [], failureById: new Map() };
    for (const row of response.results) {
        if (row.status === "APPROVED") summary.approvedIds.push(row.work_order_id);
        else {
            summary.failedIds.push(row.work_order_id);
            summary.failureById.set(row.work_order_id, row.message);
        }
    }
    return summary;
}

export const bulkApproveToast = (response: ResponsePurchaseRmCandidateBulkApproveDTO): string =>
    `${response.approved_count} disetujui, ${response.failed_count} gagal`;
