import { useMemo, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, PackageSearch, Search } from "lucide-react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { DataTable } from "@/components/ui/table/data";
import { usePermissions } from "@/features/auth/use.permissions";
import { formatIdr } from "@/lib/utils";
import { exchangeRateQueries } from "@/features/master/exchange-rate/exchange-rate.queries";
import type { PermissionKey } from "@/shared/permissions";
import type { PurchaseOrderCategoryDTO } from "@erp/shared";
import type { ResponsePurchaseRmCandidateBucketDTO } from "@erp/shared/purchase/po/candidates/candidates.schema";
import { CANDIDATE_RATE_ESTIMATE_NOTE, candidatesNeedLiveRate, formatCandidateAmount, formatRateSourceLabel, summarizeCandidateTotals } from "../candidates.totals";
import { candidateBulkCandidate, candidateRowKey, type BulkApproveColumnState } from "../candidates.bulk";
import { candidateRowSourceLabel, isNonGeneralBucket, sourcedRmSlugs } from "../candidates.source";
import { useBulkApproveSelection } from "../use.candidates";
import { BulkApproveBar } from "./bulk-approve";
import { RmSupplierCompareDialog } from "./rm-supplier-compare-dialog";
import { RmCandidateColumns } from "./table/columns";

const PAGE_LENGTH = [10, 25, 50, 100];
const EMPTY_ROWS: ResponsePurchaseRmCandidateBucketDTO[] = [];
type StatusFilter = "ALL" | ResponsePurchaseRmCandidateBucketDTO["work_order_status"];

export type RmCandidateRow = ResponsePurchaseRmCandidateBucketDTO;

export type RmCandidatesListProps = {
    scope?: PurchaseOrderCategoryDTO;
    /** Changes with the period: a bulk selection made in the old view must not carry over (s2-F1). */
    viewKey: string;
    title: string;
    subtitle: string;
    data: RmCandidateRow[] | undefined;
    isLoading: boolean;
    isError: boolean;
    refetch: () => void;
    readPerm: PermissionKey;
    createPerm: PermissionKey;
    detailPerm?: PermissionKey;
    enableBulkApprove?: boolean;
    /** Right-aligned control rendered next to the title, e.g. a period filter. */
    headerAction?: ReactNode;
};

export function RmCandidatesList({
    scope = "LOCAL",
    viewKey,
    title,
    subtitle,
    data,
    isLoading,
    isError,
    refetch,
    readPerm,
    createPerm,
    detailPerm,
    enableBulkApprove = false,
    headerAction,
}: RmCandidatesListProps) {
    const { has } = usePermissions();
    const candidates = data ?? EMPTY_ROWS;
    // Track the Work Order id, not the row and not the RM slug: approve/correction refetch the list and the
    // open detail sheet must follow the refreshed Work Order state. One RM can have a General, a Prodev, and a
    // Discontinue Work Order in the same month, so the RM slug picks the wrong one.
    const [selectedWorkOrderId, setSelectedWorkOrderId] = useState<number | null>(null);
    const selectedCandidate = selectedWorkOrderId === null ? null : candidates.find((row) => row.work_order_id === selectedWorkOrderId) ?? null;
    const sourcedRms = useMemo(() => sourcedRmSlugs(candidates), [candidates]);
    // Only foreign-currency buckets need the rate snapshot for the IDR approximation.
    // Locked rows carry their own snapshot; the live rate is fetched only when an unlocked foreign row needs it.
    const needsLiveRate = candidatesNeedLiveRate(candidates);
    const rateQuery = useQuery({ ...exchangeRateQueries.rates(), enabled: needsLiveRate });
    // The API returns the whole bucket at once; search, filter and paging are client-side only.
    const [search, setSearch] = useState("");
    const [status, setStatus] = useState<StatusFilter>("ALL");
    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(PAGE_LENGTH[1]);
    const filterActive = search.trim() !== "" || status !== "ALL";
    const visibleRows = useMemo(() => {
        const q = search.trim().toLowerCase();
        return candidates.filter((row) =>
            (status === "ALL" || row.work_order_status === status)
            && (q === "" || [row.rm_name, row.rm_code ?? "", row.supplier_name].some((v) => v.toLowerCase().includes(q))),
        );
    }, [candidates, search, status]);
    // Totals follow the filter so a narrowed list (e.g. one supplier) shows its own estimate.
    const totals = summarizeCandidateTotals(visibleRows, rateQuery.data);
    const safePage = Math.min(page, Math.max(1, Math.ceil(visibleRows.length / pageSize)));
    const pageRows = visibleRows.slice((safePage - 1) * pageSize, safePage * pageSize);
    const resetFilters = () => { setSearch(""); setStatus("ALL"); setPage(1); };
    const showDetail = detailPerm === undefined || has(detailPerm);
    const rateSnapshot = rateQuery.data;
    const eligibleCandidates = useMemo(
        () => candidates.flatMap((row) => candidateBulkCandidate(row, scope) ?? []),
        [candidates, scope],
    );
    const bulkApprove = useBulkApproveSelection(viewKey, eligibleCandidates);
    const { selection, failures, toggle, selectAll, deselect } = bulkApprove;
    // "Pilih semua" works on the rows of the page on screen, which holds at most 100.
    const viewCandidates = useMemo(
        () => pageRows.flatMap((row) => candidateBulkCandidate(row, scope) ?? []),
        [pageRows, scope],
    );
    const bulk = useMemo<BulkApproveColumnState | undefined>(
        () => enableBulkApprove ? { selection, failures, viewCandidates, isPending: bulkApprove.isPending, onToggle: toggle, onSelectAll: selectAll, onDeselect: deselect } : undefined,
        [enableBulkApprove, selection, failures, viewCandidates, bulkApprove.isPending, toggle, selectAll, deselect],
    );
    const columns = useMemo(
        () => RmCandidateColumns({ rateSnapshot, showDetail, onDetail: setSelectedWorkOrderId, scope, sourcedRms, bulk }),
        [rateSnapshot, showDetail, scope, sourcedRms, bulk],
    );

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
                            <p className="text-sm font-semibold">Gagal memuat Kebutuhan dari WO</p>
                            <Button variant="outline" size="sm" onClick={() => refetch()}>Coba lagi</Button>
                        </div>
                    ) : candidates.length === 0 ? (
                        <div className="flex flex-col items-center gap-2 py-6 text-center">
                            <PackageSearch className="h-8 w-8 text-muted-foreground" aria-hidden />
                            <p className="text-sm text-muted-foreground">Tidak ada bahan baku yang perlu dipesan bulan ini.</p>
                        </div>
                    ) : (
                        <div className="flex flex-col gap-3">
                            <div className="flex flex-col gap-3 rounded-md border border-border bg-muted/50 p-3 md:flex-row md:items-center">
                                <InputGroup className="w-full bg-card md:w-80">
                                    <InputGroupAddon>
                                        <Search className="h-4 w-4 text-muted-foreground" />
                                    </InputGroupAddon>
                                    <InputGroupInput
                                        placeholder="Cari bahan baku, barcode, atau supplier..."
                                        aria-label="Cari kebutuhan dari WO"
                                        value={search}
                                        className="h-9 text-xs font-medium"
                                        onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                                    />
                                </InputGroup>
                                <Select value={status} onValueChange={(v) => { setStatus(v as StatusFilter); setPage(1); }}>
                                    <SelectTrigger aria-label="Filter status WO" className="h-9 w-full bg-card text-xs font-medium border-border shadow-none md:w-44">
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="ALL" className="text-xs">Semua status WO</SelectItem>
                                        <SelectItem value="DRAFT" className="text-xs">DRAFT</SelectItem>
                                        <SelectItem value="APPROVED" className="text-xs">APPROVED</SelectItem>
                                    </SelectContent>
                                </Select>
                                {filterActive && (
                                    <Button type="button" variant="ghost" size="sm" className="text-xs" onClick={resetFilters}>
                                        Reset
                                    </Button>
                                )}
                            </div>
                            {enableBulkApprove && <BulkApproveBar selection={selection} isPending={bulkApprove.isPending} onApprove={() => void bulkApprove.approve()} onClear={bulkApprove.clear} />}
                            <DataTable
                                tableId="rm-wo-candidates"
                                columns={columns}
                                data={pageRows}
                                page={safePage}
                                pageSize={pageSize}
                                total={visibleRows.length}
                                pageLength={PAGE_LENGTH}
                                onPageChange={setPage}
                                onPageSizeChange={(size) => { setPageSize(size); setPage(1); }}
                                getRowId={candidateRowKey}
                                enableReorder={false}
                            />
                            <div className="flex flex-col gap-2 rounded-md border border-border bg-muted/40 p-3 md:flex-row md:items-end md:justify-between">
                                <div className="space-y-0.5">
                                    <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Estimasi Pembayaran</p>
                                    <p className="text-[10px] text-muted-foreground">
                                        Akumulasi {visibleRows.length}{filterActive ? ` dari ${candidates.length}` : ""} kandidat · harga supplier utama × kuantitas WO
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
                                            <p className="text-[10px] text-muted-foreground">{CANDIDATE_RATE_ESTIMATE_NOTE}</p>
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
                defaultQty={selectedCandidate?.remaining_qty ?? selectedCandidate?.work_order_quantity ?? selectedCandidate?.approved_qty ?? 0}
                workOrderId={selectedCandidate?.work_order_id}
                workOrderVersion={selectedCandidate?.work_order_version}
                workOrderStatus={selectedCandidate?.work_order_status}
                workOrderQuantity={selectedCandidate?.work_order_quantity}
                remainingQty={selectedCandidate?.remaining_qty}
                activePo={selectedCandidate?.active_po ?? null}
                correction={selectedCandidate?.correction ?? null}
                // A Prodev or Discontinue bucket has no candidate correction (BR21, BR11).
                canCorrect={selectedCandidate === null || !isNonGeneralBucket(selectedCandidate)}
                sourceLabel={selectedCandidate ? candidateRowSourceLabel(selectedCandidate, sourcedRms) : null}
                uom={selectedCandidate?.uom}
                month={selectedCandidate?.month}
                year={selectedCandidate?.year}
                createPerm={createPerm}
                estimate={selectedCandidate ? { unit_price: selectedCandidate.unit_price, currency: selectedCandidate.currency, supplier_name: selectedCandidate.supplier_name, lockedRate: selectedCandidate.locked_rate } : undefined}
                open={selectedCandidate !== null}
                onOpenChange={(open) => { if (!open) setSelectedWorkOrderId(null); }}
            />
        </>
    );
}
