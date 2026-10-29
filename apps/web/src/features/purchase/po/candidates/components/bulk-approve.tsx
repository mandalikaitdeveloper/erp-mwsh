import { CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Can } from "@/components/auth/can";
import { usePermissions } from "@/features/auth/use.permissions";
import { poPermission } from "@/features/purchase/po/po-permissions";
import {
    BULK_APPROVE_MAX_ROWS,
    allEligibleSelected,
    bulkRowState,
    bulkSelectionCategory,
    type BulkApproveCandidate,
    type BulkApproveColumnState,
    type BulkSelection,
} from "@/features/purchase/po/candidates/candidates.bulk";

type BulkApproveRowCheckboxProps = {
    candidate: BulkApproveCandidate | null;
    rowLabel: string;
    state: BulkApproveColumnState;
};

type BulkApproveSelectAllProps = { state: BulkApproveColumnState };

type BulkApproveBarProps = {
    selection: BulkSelection;
    isPending: boolean;
    onApprove: () => void;
    onClear: () => void;
};

/** Checkbox of one row. A row that is not eligible (no Pending Work Order) draws nothing. */
export function BulkApproveRowCheckbox({ candidate, rowLabel, state }: BulkApproveRowCheckboxProps) {
    if (candidate === null) return null;
    const rowState = bulkRowState(state.selection, candidate);
    const note = state.failures.get(candidate.workOrderId);
    return (
        <Can perm={poPermission(candidate.category, "candidate-approve")}>
            <div className="flex flex-col gap-1">
                <Checkbox
                    checked={rowState === "selected"}
                    disabled={state.isPending || rowState === "other-category" || rowState === "limit"}
                    onCheckedChange={() => state.onToggle(candidate)}
                    aria-label={`Pilih ${rowLabel} untuk approve`}
                />
                {note !== undefined && <p role="alert" className="max-w-40 whitespace-normal text-[9px] text-destructive">{note}</p>}
            </div>
        </Can>
    );
}

/** Header checkbox: "Pilih semua" takes the first 100 eligible rows of the view (AC24). */
export function BulkApproveSelectAll({ state }: BulkApproveSelectAllProps) {
    const { has } = usePermissions();
    // Only rows whose category the user may approve count. The category follows the selection, else the first permitted row (s2-F6).
    const permitted = state.viewCandidates.filter((candidate) => has(poPermission(candidate.category, "candidate-approve")));
    const category = bulkSelectionCategory(state.selection) ?? permitted[0]?.category;
    if (category === undefined || !has(poPermission(category, "candidate-approve"))) return null;
    const scoped = permitted.filter((candidate) => candidate.category === category);
    const checked = allEligibleSelected(state.selection, scoped);
    return (
        <Checkbox
            checked={checked}
            disabled={state.isPending}
            onCheckedChange={() => (checked ? state.onDeselect(scoped) : state.onSelectAll(scoped))}
            aria-label="Pilih semua Work Order untuk approve"
        />
    );
}

/** Toolbar action "Approve terpilih (n)", gated by `candidate-approve` of the selection's category. */
export function BulkApproveBar({ selection, isPending, onApprove, onClear }: BulkApproveBarProps) {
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
