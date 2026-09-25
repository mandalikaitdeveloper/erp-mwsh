import { AlertTriangle } from "lucide-react";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

const formatCorrectionValue = (value: unknown): string => {
    if (value === null || value === undefined) return "—";
    if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return String(value);
    return JSON.stringify(value);
};

const SCOPE_LABELS = {
    PO_HEADER: "Header PO",
    PO_ITEM: "Baris PO",
    PAYMENT_TERM: "Termin Pembayaran",
    CHARGE: "Biaya PO",
} as const;

const FIELD_LABELS: Record<string, string> = {
    ordered_qty: "Qty Order",
    unit_price: "Harga Satuan",
    expected_delivery_date: "Estimasi Tiba",
    notes: "Catatan",
};

export function PurchaseOrderCorrectionsTable({ po }: { po: ResponsePurchaseOrderDTO }) {
    const rows = (po.approvals ?? []).flatMap((approval) =>
        approval.corrections.map((correction) => ({
            ...correction,
            submissionNo: approval.submission_no,
        })),
    );
    if (rows.length === 0) return null;
    const openCount = rows.filter((row) => row.status === "OPEN").length;

    return (
        <Card className="overflow-hidden rounded-md border-warning/40 shadow-none">
            <CardHeader className="flex flex-row items-center justify-between gap-3 border-b border-warning/25 bg-warning/10 px-4 py-3">
                <CardTitle className="flex min-w-0 items-center gap-2 text-sm font-bold">
                    <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-warning text-warning-foreground">
                        <AlertTriangle className="size-4" aria-hidden />
                    </span>
                    <span>Koreksi PO</span>
                </CardTitle>
                <Badge
                    aria-label={`${openCount} koreksi terbuka`}
                    className="shrink-0 border-warning bg-warning px-2.5 py-1 text-[10px] font-black uppercase tracking-wide text-warning-foreground"
                >
                    {openCount} terbuka
                </Badge>
            </CardHeader>
            <CardContent className="divide-y divide-border p-0">
                {rows.map((row) => (
                    <article
                        key={row.id}
                        className="grid grid-cols-1 items-start gap-4 px-4 py-4 lg:grid-cols-[minmax(11rem,15rem)_minmax(0,1fr)_auto]"
                    >
                        <div>
                            <p className="text-[10px] font-black uppercase tracking-wider text-muted-foreground">Bagian / Target</p>
                            <div className="mt-1 flex flex-wrap items-center gap-2">
                                <span className="font-mono text-[10px] font-bold text-muted-foreground">#{row.submissionNo}</span>
                                <span className="text-sm font-bold text-foreground">{SCOPE_LABELS[row.scope]}</span>
                            </div>
                            <p className="mt-0.5 break-all text-xs text-muted-foreground">
                                {row.field ? (FIELD_LABELS[row.field] ?? row.field) : "Seluruh bagian"}
                                {row.target_id ? ` · ${row.target_id}` : ""}
                            </p>
                        </div>
                        <div>
                            <p className="text-[10px] font-black uppercase tracking-wider text-muted-foreground">Instruksi Koreksi</p>
                            <p className="mt-1 text-sm font-semibold leading-relaxed text-foreground">{row.reason}</p>
                            {(row.previous_value !== null || row.suggested_value !== null) && (
                                <p className="mt-2 inline-flex rounded-md border border-border bg-muted/50 px-2 py-1 font-mono text-[10px] text-muted-foreground">
                                    {formatCorrectionValue(row.previous_value)} → {formatCorrectionValue(row.suggested_value)}
                                </p>
                            )}
                        </div>
                        <div className="lg:justify-self-end">
                            <p className="text-[10px] font-black uppercase tracking-wider text-muted-foreground">Status</p>
                            <Badge
                                className={`mt-1 whitespace-nowrap px-2.5 py-1 text-[10px] font-black ${row.status === "OPEN"
                                    ? "border-warning bg-warning text-warning-foreground"
                                    : "border-success bg-success text-success-foreground"}`}
                            >
                                {row.status === "OPEN" ? "Perlu Ditindaklanjuti" : "Sudah Ditindaklanjuti"}
                            </Badge>
                        </div>
                    </article>
                ))}
            </CardContent>
        </Card>
    );
}
