import { AlertTriangle } from "lucide-react";
import type { ResponsePurchaseApprovalCorrectionDTO } from "@erp/shared/purchase/approval/approval.schema";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CORRECTION_SCOPE_LABELS, correctionFieldLabel, formatCorrectionValue, getActiveCorrections } from "../po-corrections";

/** Suggestion rows as the approver wrote them (no live state); legacy rows show their text only. */
export function PoCorrectionList({ corrections, currency }: {
    corrections: ResponsePurchaseApprovalCorrectionDTO[];
    currency: ResponsePurchaseOrderDTO["currency"];
}) {
    return (
        <ul className="flex flex-col divide-y divide-border">
            {corrections.map((row) => row.is_legacy ? (
                <li key={row.id} className="py-2.5 text-xs">
                    <p className="text-[10px] font-extrabold uppercase text-muted-foreground">Koreksi (format lama) · {CORRECTION_SCOPE_LABELS[row.scope]}</p>
                    <p className="text-foreground">{row.reason ?? "—"}</p>
                </li>
            ) : (
                <li key={row.id} className="grid grid-cols-1 gap-1 py-2.5 text-xs sm:grid-cols-[minmax(10rem,14rem)_minmax(0,1fr)] sm:gap-4">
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
                </li>
            ))}
        </ul>
    );
}

/** Active corrections on a DRAFT returned by the approver. */
export function PurchaseOrderCorrectionsTable({ po }: { po: ResponsePurchaseOrderDTO }) {
    const active = getActiveCorrections(po);
    if (!active) return null;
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
                    Perlu ditindaklanjuti
                </span>
            </CardHeader>
            <CardContent className="flex flex-col gap-3 p-4">
                <div>
                    <p className="text-[10px] font-extrabold uppercase text-muted-foreground">Alasan umum{active.decidedBy ? ` · ${active.decidedBy}` : ""}</p>
                    <p className="text-sm text-foreground">{active.reason ?? "—"}</p>
                </div>
                {active.corrections.length > 0
                    ? <PoCorrectionList corrections={active.corrections} currency={po.currency} />
                    : <p className="text-xs text-muted-foreground">Tidak ada usulan per baris, hanya alasan umum.</p>}
            </CardContent>
        </Card>
    );
}
