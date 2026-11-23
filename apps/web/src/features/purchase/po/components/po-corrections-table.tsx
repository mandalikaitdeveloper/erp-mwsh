import { AlertTriangle } from "lucide-react";
import type { ResponsePurchaseApprovalCorrectionDTO } from "@erp/shared/purchase/approval/approval.schema";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { CorrectionRowsSnapshot } from "@erp/shared/purchase/approval/correction-outcome";
import {
    CORRECTION_SCOPE_LABELS,
    correctionFieldLabel,
    formatCorrectionValue,
    getActiveCorrections,
    liveCorrectionState,
    savedRowsSnapshot,
} from "../po-corrections";
import { PoCorrectionOutcomeBadge } from "./po-correction-outcomes";

/** Suggestion rows as the approver wrote them; with `rows`, each shows its state against those values. */
export function PoCorrectionList({ corrections, currency, rows }: {
    corrections: ResponsePurchaseApprovalCorrectionDTO[];
    currency: ResponsePurchaseOrderDTO["currency"];
    rows?: CorrectionRowsSnapshot;
}) {
    return (
        <ul className="flex flex-col divide-y divide-border">
            {corrections.map((row) => row.is_legacy ? (
                <li key={row.id} className="py-2.5 text-xs">
                    <p className="text-[10px] font-extrabold uppercase text-muted-foreground">Koreksi (format lama) · {CORRECTION_SCOPE_LABELS[row.scope]}</p>
                    <p className="text-foreground">{row.reason ?? "—"}</p>
                </li>
            ) : (
                <li key={row.id} className="grid grid-cols-1 gap-1 py-2.5 text-xs sm:grid-cols-[minmax(10rem,14rem)_minmax(0,1fr)_auto] sm:items-center sm:gap-4">
                    <div className="min-w-0">
                        <p className="font-bold text-foreground">{row.anchor_label}</p>
                        <p className="text-[11px] text-muted-foreground">{CORRECTION_SCOPE_LABELS[row.scope]} · {correctionFieldLabel(row.field)}</p>
                    </div>
                    <div className="min-w-0">
                        <p className="tabular-nums text-foreground">
                            <span className="text-muted-foreground line-through">{formatCorrectionValue(row.field, row.previous_value, currency)}</span> → <span className="font-bold">{formatCorrectionValue(row.field, row.suggested_value, currency)}</span>
                        </p>
                        {row.reason && <p className="text-[11px] text-muted-foreground">{row.reason}</p>}
                    </div>
                    {rows && <CorrectionStateBadge state={liveCorrectionState(row, rows)} />}
                </li>
            ))}
        </ul>
    );
}

const CorrectionStateBadge = ({ state }: { state: ReturnType<typeof liveCorrectionState> }) => {
    if (state === null) return null;
    if (state === "UNCHANGED") {
        return <span className="w-fit shrink-0 rounded-full border border-warning/25 bg-warning/10 px-2 py-0.5 text-[9px] font-black uppercase tracking-widest text-warning">Belum diterapkan</span>;
    }
    return <PoCorrectionOutcomeBadge outcome={state} />;
};

/** Active corrections on a DRAFT returned by the approver, with their state against the saved PO. */
export function PurchaseOrderCorrectionsTable({ po }: { po: ResponsePurchaseOrderDTO }) {
    const active = getActiveCorrections(po);
    if (!active) return null;
    const rows = savedRowsSnapshot(po);
    const pending = active.corrections.filter((c) => {
        const state = liveCorrectionState(c, rows);
        return state === "UNCHANGED" || state === "CHANGED";
    }).length;
    return (
        <Card className="overflow-hidden rounded-md border-warning/40 shadow-none">
            <CardHeader className="flex flex-row items-center justify-between gap-3 border-b border-warning/25 bg-warning/10 px-4 py-3">
                <CardTitle className="flex min-w-0 items-center gap-2 text-sm font-bold">
                    <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-warning text-warning-foreground">
                        <AlertTriangle className="size-4" aria-hidden />
                    </span>
                    <span>Koreksi PO · Pengajuan #{active.submissionNo}</span>
                </CardTitle>
                <span className="shrink-0 rounded-full border border-warning/25 bg-card px-2 py-0.5 text-[9px] font-black uppercase tracking-widest text-warning">
                    {pending > 0 ? `${pending} perlu ditindaklanjuti` : active.corrections.some((c) => !c.is_legacy) ? "Siap diajukan ulang" : "Perlu ditindaklanjuti"}
                </span>
            </CardHeader>
            <CardContent className="flex flex-col gap-3 p-4">
                <div>
                    <p className="text-[10px] font-extrabold uppercase text-muted-foreground">Catatan umum{active.decidedBy ? ` · ${active.decidedBy}` : ""}</p>
                    <p className="text-sm text-foreground">{active.reason ?? "—"}</p>
                </div>
                {active.corrections.length > 0
                    ? <PoCorrectionList corrections={active.corrections} currency={po.currency} rows={rows} />
                    : <p className="text-xs text-muted-foreground">Tidak ada usulan per baris, hanya catatan umum.</p>}
            </CardContent>
        </Card>
    );
}
