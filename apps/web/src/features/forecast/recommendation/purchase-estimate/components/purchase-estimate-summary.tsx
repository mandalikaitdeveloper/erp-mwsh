import type { ResponseRecommendationPurchaseEstimateDTO } from "@erp/shared/forecast/recommendation/recommendation.schema";
import { APPROVAL_STAGE_LABELS } from "@/components/signature/unit-stage";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusPill } from "@/components/ui/status-pill";
import { cn, formatIdr, formatWib } from "@/lib/utils";
import type { PrintSignatureBox } from "@/lib/utils/print-signature";
import {
    PURCHASE_ESTIMATE_NOTE,
    formatEstimateRateLabel,
    money,
    purchaseEstimateMissingRateText,
    purchaseEstimateSignatureBoxes,
    purchaseEstimateTotalCounts,
    purchaseEstimateTotalTitle,
} from "../purchase-estimate-print";
import { purchaseEstimateBlockedReason } from "../purchase-estimate.state";

// The summary card between the filter row and the table (ui.md U6, U7). It formats the server totals and adds nothing (FD09).

type Estimate = ResponseRecommendationPurchaseEstimateDTO;

const STAGE_TONE: Partial<Record<NonNullable<Estimate["stage"]>, string>> = {
    APPROVED: "border-success/25 bg-success/10 text-success",
    WAITING_APPROVAL: "border-warning/25 bg-warning/10 text-warning",
    REVISION_REQUIRED: "border-destructive/25 bg-destructive/10 text-destructive",
};
const NEUTRAL_TONE = "border-border bg-muted text-muted-foreground";

function TotalBlock({ totals }: { totals: Estimate["totals"] }) {
    const hasForeign = totals.by_currency.some((bucket) => bucket.currency !== "IDR");
    return (
        <div className="flex min-w-0 flex-col gap-1">
            <p className="text-xs font-bold uppercase tracking-wide text-foreground">{purchaseEstimateTotalTitle(totals)}</p>
            <p className="text-[11px] text-muted-foreground">{purchaseEstimateTotalCounts(totals)}</p>
            {totals.by_currency.map((bucket) => (
                <p key={bucket.currency} className="flex justify-between gap-4 text-xs font-semibold tabular-nums">
                    <span className="text-[10px] uppercase tracking-wide">Total {bucket.currency}</span>
                    <span>{money(bucket.amount, bucket.currency)}</span>
                </p>
            ))}
            {hasForeign && (totals.idr_total !== null
                ? <p className="border-t border-border pt-1 text-xs font-bold tabular-nums">{`Setara IDR ≈ ${formatIdr(totals.idr_total)}`}</p>
                : <p className="text-[11px] text-warning">{purchaseEstimateMissingRateText(totals.missing_rate_currencies)}</p>)}
            {totals.rate_sources.map((rate) => (
                <p key={`${rate.currency}-${rate.source}`} className="text-[11px] text-muted-foreground">{`${rate.currency} 1 = ${formatIdr(rate.value)} · ${formatEstimateRateLabel(rate)}`}</p>
            ))}
            <p className="text-[11px] text-muted-foreground">{PURCHASE_ESTIMATE_NOTE}</p>
        </div>
    );
}

/** A compact box: the title, then the name and time, or the caption of an empty box (no image). */
function SignatureBox({ box }: { box: PrintSignatureBox }) {
    return (
        <div className="flex min-w-28 flex-col gap-0.5 rounded-md border border-border px-3 py-2">
            <p className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground">{box.title}</p>
            {box.name ? (
                <>
                    <p className="text-xs font-semibold text-foreground">{box.name}</p>
                    {box.at && <p className="text-[11px] tabular-nums text-muted-foreground">{formatWib(box.at)}</p>}
                </>
            ) : (
                <p className="text-[11px] text-muted-foreground">{box.note ?? ""}</p>
            )}
        </div>
    );
}

export function PurchaseEstimateSummarySkeleton() {
    return (
        <Card role="status" aria-label="Memuat Estimasi Pembelian">
            <CardContent className="grid gap-4 p-4 md:grid-cols-3">
                <Skeleton className="h-16 w-full" />
                <Skeleton className="h-24 w-full" />
                <Skeleton className="h-16 w-full" />
            </CardContent>
        </Card>
    );
}

export function PurchaseEstimateSummary({ data }: { data: Estimate }) {
    // The card shows the reason of a unit that is not approved (BR9); the empty text of an approved unit lives in the table.
    const reason = data.rows_state === "AVAILABLE" ? null : purchaseEstimateBlockedReason(data);
    const showTotals = data.rows_state === "AVAILABLE" && data.rows.length > 0;
    const showSignatures = data.rows_state === "AVAILABLE";
    return (
        <Card>
            <CardContent className="grid gap-4 p-4 md:grid-cols-[1fr_1.4fr_auto] md:items-start">
                <div className="flex min-w-0 flex-col gap-2">
                    <p className="text-sm font-bold text-foreground">{data.label}</p>
                    <div className="flex flex-wrap items-center gap-2">
                        {data.stage && <StatusPill className={cn(STAGE_TONE[data.stage] ?? NEUTRAL_TONE)}>{APPROVAL_STAGE_LABELS[data.stage]}</StatusPill>}
                        {data.flow === "LEGACY" && <StatusPill className={NEUTRAL_TONE}>Alur lama</StatusPill>}
                    </div>
                    {reason && <p className="text-xs text-muted-foreground">{reason}</p>}
                </div>
                <div>{showTotals && <TotalBlock totals={data.totals} />}</div>
                <div className="flex flex-wrap gap-2">
                    {showSignatures && purchaseEstimateSignatureBoxes(data).map((box) => <SignatureBox key={box.title} box={box} />)}
                </div>
            </CardContent>
        </Card>
    );
}
