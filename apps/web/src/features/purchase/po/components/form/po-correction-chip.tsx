import type { ResponsePurchaseApprovalCorrectionDTO } from "@erp/shared/purchase/approval/approval.schema";
import { Button } from "@/components/ui/button";
import { readCurrentCorrectionValue } from "@erp/shared/purchase/approval/correction-outcome";
import {
    applyCorrectionPatch,
    formatCorrectionValue,
    liveCorrectionState,
    toCorrectionTargetFromResponse,
} from "@/features/purchase/po/po-corrections";
import { usePoCorrections } from "./po-correction-context";

/** True while a matching correction is not yet applied — callers use it to flag the input. */
export function usePendingCorrection(match: (c: ResponsePurchaseApprovalCorrectionDTO) => boolean): boolean {
    const context = usePoCorrections();
    if (!context) return false;
    return context.active.corrections.some((c) => {
        if (!match(c)) return false;
        const state = liveCorrectionState(c, context.rows);
        return state !== null && state !== "APPLIED" && state !== "REMOVED";
    });
}

/** Approver suggestion shown under the input it targets. */
export function PoCorrectionChip({ match }: { match: (c: ResponsePurchaseApprovalCorrectionDTO) => boolean }) {
    const context = usePoCorrections();
    if (!context) return null;
    const { active, po, rows, slice, onApply } = context;
    const matches = active.corrections.filter((c) => !c.is_legacy && match(c));
    if (matches.length === 0) return null;
    return (
        <div className="flex flex-col gap-1.5">
            {matches.map((c) => {
                const state = liveCorrectionState(c, rows);
                if (state === "APPLIED") {
                    return <p key={c.id} className="rounded-md border border-success/25 bg-success/10 px-2 py-1 text-[11px] font-semibold text-success">Sesuai usulan approver</p>;
                }
                const patch = applyCorrectionPatch(c, slice, active.submissionNo);
                const target = toCorrectionTargetFromResponse(c);
                const blocked = patch.length === 0 && target !== null && readCurrentCorrectionValue(target, rows).kind === "not_applicable";
                return (
                    <div key={c.id} className="flex flex-wrap items-center gap-2 rounded-md border border-warning/25 bg-warning/10 px-2 py-1 text-[11px] font-semibold text-warning">
                        <span>
                            Usulan approver: {formatCorrectionValue(c.field, c.suggested_value, po.currency)} (sebelumnya {formatCorrectionValue(c.field, c.previous_value, po.currency)})
                            {c.reason ? ` · ${c.reason}` : ""}
                        </span>
                        {blocked && <span className="font-bold">· tidak bisa diterapkan</span>}
                        {patch.length > 0 && (
                            <Button type="button" size="sm" variant="outline" className="h-6 border-warning/40 px-2 text-[11px] text-warning hover:bg-warning/10" onClick={() => patch.forEach(onApply)}>
                                Terapkan
                            </Button>
                        )}
                    </div>
                );
            })}
        </div>
    );
}
