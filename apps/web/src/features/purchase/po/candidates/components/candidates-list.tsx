import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, PackageSearch } from "lucide-react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { usePermissions } from "@/features/auth/use.permissions";
import { cn, formatIdr } from "@/lib/utils";
import { exchangeRateQueries } from "@/features/master/exchange-rate/exchange-rate.queries";
import type { PermissionKey } from "@/shared/permissions";
import type { PurchaseOrderCategoryDTO } from "@erp/shared";
import type { ResponsePurchaseRmCandidateBucketDTO } from "@erp/shared/purchase/po/candidates/candidates.schema";
import { candidateLineTotal, candidatesNeedLiveRate, formatCandidateAmount, formatRateSourceLabel, lockStatusLabel, rateForRow, summarizeCandidateTotals } from "../candidates.totals";
import { RmSupplierCompareDialog } from "./rm-supplier-compare-dialog";

export type RmCandidateRow = ResponsePurchaseRmCandidateBucketDTO;

export type RmCandidatesListProps = {
    scope?: PurchaseOrderCategoryDTO;
    title: string;
    subtitle: string;
    data: RmCandidateRow[] | undefined;
    isLoading: boolean;
    isError: boolean;
    refetch: () => void;
    readPerm: PermissionKey;
    createPerm: PermissionKey;
    detailPerm?: PermissionKey;
    /** Right-aligned control rendered next to the title, e.g. a period filter. */
    headerAction?: ReactNode;
};

export function RmCandidatesList({
    scope = "LOCAL",
    title,
    subtitle,
    data,
    isLoading,
    isError,
    refetch,
    readPerm,
    createPerm,
    detailPerm,
    headerAction,
}: RmCandidatesListProps) {
    const { has } = usePermissions();
    const candidates = data ?? [];
    // Track the slug, not the row: approve/correction refetch the list and the
    // open detail sheet must follow the refreshed Work Order state.
    const [selectedSlug, setSelectedSlug] = useState<string | null>(null);
    const selectedCandidate = selectedSlug === null ? null : candidates.find((row) => row.rm_slug === selectedSlug) ?? null;
    // Only foreign-currency buckets need the rate snapshot for the IDR approximation.
    // Locked rows carry their own snapshot; the live rate is fetched only when an unlocked foreign row needs it.
    const needsLiveRate = candidatesNeedLiveRate(candidates);
    const rateQuery = useQuery({ ...exchangeRateQueries.rates(), enabled: needsLiveRate });
    const totals = summarizeCandidateTotals(candidates, rateQuery.data);

    if (!has(readPerm)) return null;

    return (
        <>
            <Card className="rounded-md border-border shadow-none">
                <CardHeader className="flex flex-col gap-3 p-4 md:flex-row md:items-center md:justify-between md:p-6">
                    <div className="space-y-1">
                        <h2 className="text-sm font-bold text-foreground">{title}</h2>
                        <p className="text-xs text-muted-foreground">{subtitle}</p>
                    </div>
                    {headerAction}
                </CardHeader>
                <CardContent className="border-t border-border p-4 md:p-6">
                    {isLoading ? (
                        <div className="flex flex-col gap-2"><Skeleton className="h-10 w-full" /><Skeleton className="h-10 w-full" /></div>
                    ) : isError ? (
                        <div className="flex flex-col items-center gap-2 py-6 text-center">
                            <AlertTriangle className="h-8 w-8 text-destructive" aria-hidden />
                            <p className="text-sm font-semibold">Gagal memuat RM candidates</p>
                            <Button variant="outline" size="sm" onClick={() => refetch()}>Coba lagi</Button>
                        </div>
                    ) : candidates.length === 0 ? (
                        <div className="flex flex-col items-center gap-2 py-6 text-center">
                            <PackageSearch className="h-8 w-8 text-muted-foreground" aria-hidden />
                            <p className="text-sm text-muted-foreground">Tidak ada RM yang perlu di-order bulan ini.</p>
                        </div>
                    ) : (
                        <div className="flex flex-col gap-2">
                            {candidates.map((row) => (
                                <div key={row.rm_slug} className="flex items-center justify-between gap-3 rounded-md border border-border p-3">
                                    <div className="space-y-1">
                                        <div className="flex items-center gap-2">
                                            <p className="text-sm font-semibold text-foreground">{row.rm_name}</p>
                                            {row.work_order_status && (
                                                <span
                                                    className={cn(
                                                        "rounded-full border px-2 py-0.5 text-[9px] font-black uppercase tracking-widest",
                                                        row.work_order_status === "APPROVED"
                                                            ? "border-success/25 bg-success/10 text-success"
                                                            : "border-warning/25 bg-warning/10 text-warning",
                                                    )}
                                                >
                                                    {row.work_order_status}
                                                </span>
                                            )}
                                        </div>
                                        <p className="text-xs text-muted-foreground">
                                            {row.rm_code ?? "-"} · Kuantitas WO: {row.work_order_quantity ?? row.approved_qty} {row.uom ?? ""}
                                        </p>
                                        {row.supplier_name != null && (
                                            <p className="text-[10px] text-muted-foreground">{row.supplier_name} · {row.source ?? "-"}</p>
                                        )}
                                        <p className="text-xs font-semibold text-foreground">
                                            Estimasi: {formatCandidateAmount(candidateLineTotal(row), row.currency)}
                                            {(() => {
                                                const rowRate = rateForRow(row, rateQuery.data);
                                                if (rowRate) return ` ≈ ${formatIdr(candidateLineTotal(row) * rowRate.rate)} · ${formatRateSourceLabel(rowRate)}`;
                                                // No rate number: still say whether the row is locked, so "belum terkunci" never disappears.
                                                const lock = lockStatusLabel(row);
                                                return lock ? ` · ${lock}` : "";
                                            })()}
                                        </p>
                                        {row.correction?.quantity != null && (
                                            <p className="text-[10px] font-semibold text-info">
                                                Usulan koreksi: {row.correction.quantity.toLocaleString("id-ID", { maximumFractionDigits: 2 })} {row.uom ?? ""}
                                            </p>
                                        )}
                                    </div>
                                    {(detailPerm === undefined || has(detailPerm)) && (
                                        <Button
                                            variant="outline"
                                            size="sm"
                                            aria-label={`Detail ${row.rm_name}`}
                                            onClick={() => setSelectedSlug(row.rm_slug)}
                                        >
                                            Detail
                                        </Button>
                                    )}
                                </div>
                            ))}
                            <div className="mt-1 flex flex-col gap-2 rounded-md border border-border bg-muted/40 p-3 md:flex-row md:items-end md:justify-between">
                                <div className="space-y-0.5">
                                    <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Estimasi Pembayaran</p>
                                    <p className="text-[10px] text-muted-foreground">
                                        Akumulasi {candidates.length} kandidat · harga supplier utama × kuantitas WO
                                    </p>
                                </div>
                                <dl className="flex flex-wrap gap-x-5 gap-y-2 md:justify-end">
                                    {totals.byCurrency.map((bucket) => (
                                        <div key={bucket.currency} className="flex flex-col md:items-end">
                                            <dt className="text-[10px] font-extrabold uppercase text-muted-foreground">Total {bucket.currency}</dt>
                                            <dd className="font-mono text-lg font-bold tabular-nums text-foreground">
                                                {formatCandidateAmount(bucket.amount, bucket.currency)}
                                            </dd>
                                        </div>
                                    ))}
                                    {totals.hasForeign && (
                                        <div className="flex flex-col border-l border-border pl-5 md:items-end">
                                            <dt className="text-[10px] font-extrabold uppercase text-muted-foreground">Setara IDR</dt>
                                            <dd className="font-mono text-lg font-bold tabular-nums text-foreground">
                                                {rateQuery.isLoading && totals.needsLiveRate ? (
                                                    <span className="text-xs font-semibold text-muted-foreground">Memuat kurs…</span>
                                                ) : totals.idrTotal !== null ? (
                                                    `≈ ${formatIdr(totals.idrTotal)}`
                                                ) : (
                                                    <span className="text-[10px] font-semibold text-warning">Kurs {totals.missingRates.join(", ")} belum tersedia</span>
                                                )}
                                            </dd>
                                            {totals.rateSources.length > 0 && (
                                                <p className="text-[10px] text-muted-foreground">
                                                    {totals.rateSources.map((s) => `${s.currency} 1 = ${formatIdr(s.rate)} · ${formatRateSourceLabel(s)}`).join(" · ")}
                                                </p>
                                            )}
                                        </div>
                                    )}
                                </dl>
                            </div>
                        </div>
                    )}
                </CardContent>
            </Card>
            <RmSupplierCompareDialog
                scope={scope}
                rmSlug={selectedCandidate?.rm_slug ?? null}
                defaultQty={selectedCandidate?.work_order_quantity ?? selectedCandidate?.approved_qty ?? 0}
                workOrderId={selectedCandidate?.work_order_id}
                workOrderVersion={selectedCandidate?.work_order_version}
                workOrderStatus={selectedCandidate?.work_order_status}
                workOrderQuantity={selectedCandidate?.work_order_quantity}
                correction={selectedCandidate?.correction ?? null}
                uom={selectedCandidate?.uom}
                month={selectedCandidate?.month}
                year={selectedCandidate?.year}
                createPerm={createPerm}
                estimate={selectedCandidate ? { unit_price: selectedCandidate.unit_price, currency: selectedCandidate.currency, supplier_name: selectedCandidate.supplier_name, lockedRate: selectedCandidate.locked_rate } : undefined}
                open={selectedCandidate !== null}
                onOpenChange={(open) => { if (!open) setSelectedSlug(null); }}
            />
        </>
    );
}
