import { CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Can } from "@/components/auth/can";
import { poPermission } from "../../po-permissions";
import {
    BULK_APPROVE_MAX_ROWS,
    allEligibleSelected,
    bulkRowState,
    bulkSelectionCategory,
    type BulkApproveCandidate,
    type BulkSelection,
} from "../candidates.bulk";

/** What a screen passes to its table columns to draw the bulk approve checkboxes. */
export type BulkApproveColumnState = {
    selection: BulkSelection;
    /** Failure note of the last call by Work Order id (AC25). */
    failures: ReadonlyMap<number, string>;
    /** Eligible rows of the current view, in view order; "Pilih semua" takes the first 100. */
    viewCandidates: readonly BulkApproveCandidate[];
    onToggle: (candidate: BulkApproveCandidate) => void;
    onSelectAll: (candidates: readonly BulkApproveCandidate[]) => void;
    onDeselect: (candidates: readonly BulkApproveCandidate[]) => void;
};

/** Checkbox of one row. A row that is not eligible (no Pending Work Order) draws nothing. */
export function BulkApproveRowCheckbox({ candidate, rowLabel, state }: {
    candidate: BulkApproveCandidate | null;
    rowLabel: string;
    state: BulkApproveColumnState;
}) {
    if (candidate === null) return null;
    const rowState = bulkRowState(state.selection, candidate);
    const note = state.failures.get(candidate.workOrderId);
    return (
        <Can perm={poPermission(candidate.category, "candidate-approve")}>
            <div className="flex flex-col gap-1">
                <Checkbox
                    checked={rowState === "selected"}
                    disabled={rowState === "other-category" || rowState === "limit"}
                    onCheckedChange={() => state.onToggle(candidate)}
                    aria-label={`Pilih ${rowLabel} untuk approve`}
                />
                {note !== undefined && <p role="alert" className="max-w-40 whitespace-normal text-[9px] text-destructive">{note}</p>}
            </div>
        </Can>
    );
}

/** Header checkbox: "Pilih semua" takes the first 100 eligible rows of the view (AC24). */
export function BulkApproveSelectAll({ state }: { state: BulkApproveColumnState }) {
    const checked = allEligibleSelected(state.selection, state.viewCandidates);
    const category = state.viewCandidates[0]?.category;
    if (category === undefined) return null;
    return (
        <Can perm={poPermission(category, "candidate-approve")}>
            <Checkbox
                checked={checked}
                onCheckedChange={() => (checked ? state.onDeselect(state.viewCandidates) : state.onSelectAll(state.viewCandidates))}
                aria-label="Pilih semua Work Order untuk approve"
            />
        </Can>
    );
}

/** Toolbar action "Approve terpilih (n)", gated by `candidate-approve` of the selection's category. */
export function BulkApproveBar({ selection, isPending, onApprove, onClear }: {
    selection: BulkSelection;
    isPending: boolean;
    onApprove: () => void;
    onClear: () => void;
}) {
    const category = bulkSelectionCategory(selection);
    if (category === null) return null;
    return (
        <Can perm={poPermission(category, "candidate-approve")}>
            <div role="group" aria-label="Aksi approve Work Order" className="flex flex-wrap items-center gap-2 rounded-md border border-border bg-muted/50 p-2">
                <Button type="button" size="sm" className="h-8 text-xs font-bold" disabled={isPending} onClick={onApprove}>
                    <CheckCircle2 className="size-4" aria-hidden /> {isPending ? "Menyetujui..." : `Approve terpilih (${selection.size})`}
                </Button>
                <Button type="button" size="sm" variant="ghost" className="h-8 text-xs" disabled={isPending} onClick={onClear}>
                    Batal pilih
                </Button>
                {selection.size >= BULK_APPROVE_MAX_ROWS && (
                    <p className="text-[11px] font-semibold text-warning">Maksimal {BULK_APPROVE_MAX_ROWS} baris per approve</p>
                )}
            </div>
        </Can>
    );
}
