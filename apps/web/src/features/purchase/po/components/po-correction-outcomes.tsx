import type { PurchaseApprovalCorrectionOutcomeDTO } from "@erp/shared/enums";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { cn } from "@/lib/utils";
import {
    CORRECTION_OUTCOME_LABELS,
    correctionFieldLabel,
    formatCorrectionValue,
    type ActiveCorrections,
} from "../po-corrections";

const OUTCOME_TONE: Record<PurchaseApprovalCorrectionOutcomeDTO, string> = {
    APPLIED: "border-success/25 bg-success/10 text-success",
    CHANGED: "border-warning/25 bg-warning/10 text-warning",
    UNCHANGED: "border-warning/25 bg-warning/10 text-warning",
    REMOVED: "border-border bg-muted text-muted-foreground",
};

export function PoCorrectionOutcomeBadge({ outcome }: { outcome: PurchaseApprovalCorrectionOutcomeDTO }) {
    return (
        <span className={cn("shrink-0 rounded-full border px-2 py-0.5 text-[9px] font-black uppercase tracking-widest", OUTCOME_TONE[outcome])}>
            {CORRECTION_OUTCOME_LABELS[outcome]}
        </span>
    );
}

/** Frozen outcomes of one correction round, shown to approvers before they decide again. */
export function PoCorrectionOutcomes({
    outcomes,
    currency,
    title,
}: {
    outcomes: ActiveCorrections | null;
    currency: ResponsePurchaseOrderDTO["currency"];
    title?: string;
}) {
    if (!outcomes) return null;
    const structured = outcomes.corrections.filter((row) => row.outcome != null);
    const legacy = outcomes.corrections.filter((row) => row.is_legacy);
    if (structured.length === 0 && legacy.length === 0) return null;
    const ignored = structured.filter((row) => row.outcome === "UNCHANGED" || row.outcome === "CHANGED").length;

    return (
        <section aria-label={title ?? `Hasil koreksi pengajuan #${outcomes.submissionNo}`} className="flex flex-col gap-2 rounded-md border border-warning/25 bg-warning/5 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[10px] font-black uppercase tracking-widest text-foreground">{title ?? `Hasil koreksi pengajuan #${outcomes.submissionNo}`}</p>
                {ignored > 0 && <span className="text-[11px] font-bold text-warning">{ignored} usulan tidak diikuti</span>}
            </div>
            <ul className="flex flex-col divide-y divide-border">
                {structured.map((row) => (
                    <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs">
                        <div className="min-w-0">
                            <p className="font-bold text-foreground">{row.anchor_label}</p>
                            <p className="text-[11px] text-muted-foreground">{correctionFieldLabel(row.field)}</p>
                        </div>
                        <p className="tabular-nums text-foreground">
                            usulan {formatCorrectionValue(row.field, row.suggested_value, currency)} → sekarang {formatCorrectionValue(row.field, row.outcome_value, currency)}
                        </p>
                        {row.outcome && <PoCorrectionOutcomeBadge outcome={row.outcome} />}
                    </li>
                ))}
                {legacy.map((row) => (
                    <li key={row.id} className="py-2 text-xs">
                        <p className="text-[10px] font-extrabold uppercase text-muted-foreground">Koreksi (format lama)</p>
                        <p className="text-foreground">{row.reason ?? "—"}</p>
                    </li>
                ))}
            </ul>
        </section>
    );
}
