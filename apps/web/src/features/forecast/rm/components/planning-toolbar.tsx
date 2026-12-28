import { Can } from "@/components/auth/can";
import { Button } from "@/components/ui/button";
import { PERMISSIONS } from "@/shared/permissions";
import type { ReactNode } from "react";

export function PlanningToolbar({ selectedCount, actionCount = selectedCount, reportActions, approvalAction, priorityAction, hideCount, unhideCount, onHorizon, onVisibility, onClear, onReset, resetLocked = false, isPending = false, planningActions = true }: {
  selectedCount: number; hideCount: number; unhideCount: number;
  actionCount?: number; reportActions?: ReactNode;
  /** Bulk WO approval of the selection (wo-single-approval AC24); the action gates itself by permission. */
  approvalAction?: ReactNode;
  /** The selection menu "Aksi" with "Atur Priority" (recommendation-approval AC3); it gates itself by permission. */
  priorityAction?: ReactNode;
  onHorizon: () => void; onVisibility: (hidden: boolean) => void; onClear: () => void; onReset?: () => void; /** The unit is submitted: the server refuses a reset (BR22). */ resetLocked?: boolean; isPending?: boolean; planningActions?: boolean;
}) {
  if (!selectedCount) return null;
  return <div aria-label="Aksi RM terpilih" className="flex flex-wrap items-center gap-2 rounded-md border border-primary/20 bg-primary/5 p-3">
    <span className="mr-auto text-xs font-bold text-primary">{selectedCount} RM dipilih</span>
    {reportActions}
    <Can perm={PERMISSIONS.forecastRm.adjust}>
      {planningActions && <Button size="sm" variant="outline" disabled={isPending || !actionCount || actionCount > 500} onClick={onHorizon}>Atur horizon</Button>}
      {planningActions && <Button size="sm" variant="outline" disabled={isPending || !hideCount || hideCount > 500} onClick={() => onVisibility(true)}>Hide RM ({hideCount})</Button>}
      {planningActions && unhideCount > 0 && <Button size="sm" variant="outline" disabled={isPending || unhideCount > 500} onClick={() => onVisibility(false)}>Tampilkan RM ({unhideCount})</Button>}
      {onReset && <Button size="sm" variant="ghost" className="text-destructive hover:bg-destructive/10" disabled={resetLocked || isPending || !actionCount} onClick={onReset}>Bulk Reset</Button>}
    </Can>
    {approvalAction}
    {priorityAction}
    <Button size="sm" variant="ghost" onClick={onClear}>Batal pilih</Button>
  </div>;
}
