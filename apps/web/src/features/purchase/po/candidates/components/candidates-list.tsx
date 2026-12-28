import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, PackageSearch, Printer, Search } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { ApiClientError } from "@/lib/api";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { DataTable } from "@/components/ui/table/data";
import { usePermissions } from "@/features/auth/use.permissions";
import { useAuthQuery } from "@/features/auth/use.auth";
import { useTableReportSelection } from "@/hooks/use-table-report-selection";
import { formatIdr } from "@/lib/utils";
import { exchangeRateQueries } from "@/features/master/exchange-rate/exchange-rate.queries";
import type { PermissionKey } from "@/shared/permissions";
import type { PurchaseOrderCategoryDTO } from "@erp/shared";
import type { ResponsePurchaseRmCandidateBucketDTO } from "@erp/shared/purchase/po/candidates/candidates.schema";
import { CANDIDATE_RATE_ESTIMATE_NOTE, candidateTotalCountsText, candidateTotalTitle, candidatesNeedLiveRate, formatCandidateAmount, formatRateSourceLabel, hasVisiblePrice, summarizeCandidateTotals } from "../candidates.totals";
import { candidateRowKey } from "../candidates.bulk";
import { RECOMMENDATION_TOTALS_NOTE, candidateRowSourceLabel, candidateUnitName, isLegacyFlowRow, isNonGeneralBucket, sourcedItemIds } from "../candidates.source";
import { useDraftBulkApprove } from "../use.candidates";
import { BulkApproveDialog } from "./bulk-approve-dialog";
import { workOrderAddBlockedReason } from "../candidates-units";
import { PURCHASE_ORDER_CATEGORY_LABELS } from "@/features/purchase/po/po.labels";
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
    /** The read error. A 403 shows the Alert "Anda tidak punya akses" with no retry (AC28d UI). */
    error?: unknown;
    refetch: () => void;
    /** One key, or the keys that each open the list (a Forecast key reads the totals without a purchase key, BR21). */
    readPerm: PermissionKey | readonly PermissionKey[];
    createPerm: PermissionKey;
    detailPerm?: PermissionKey;
    /** "Cetak terpilih" of the selection toolbar (wo-single-approval AC46); omit it and the toolbar has no print. */
    onPrintSelected?: (rows: RmCandidateRow[]) => void;
    /** Right-aligned control rendered next to the title, e.g. a period filter. */
    headerAction?: ReactNode;
    /** Rendered after the payment estimate, for example the "Disetujui Oleh" boxes of the list (BR15). */
    approverSlot?: ReactNode;
    /** Rendered above the table: the "Status unit" region (BR24). */
    unitsSlot?: ReactNode;
};

export function RmCandidatesList({
    scope = "LOCAL",
    viewKey,
    title,
    subtitle,
    data,
    isLoading,
    isError,
    error,
    refetch,
    readPerm,
    createPerm,
    detailPerm,
    onPrintSelected,
    headerAction,
    approverSlot,
    unitsSlot,
}: RmCandidatesListProps) {
    const { has } = usePermissions();
    const candidates = data ?? EMPTY_ROWS;
    // Track the Work Order id, not the row and not the RM slug: approve/correction refetch the list and the
    // open detail sheet must follow the refreshed Work Order state. One RM can have a General, a Prodev, and a
    // Discontinue Work Order in the same month, so the RM slug picks the wrong one.
    const [selectedWorkOrderId, setSelectedWorkOrderId] = useState<number | null>(null);
    // A 403 on the reread (for example after a closed legacy unit) leaves the old rows in the cache. The detail sheet closes
    // and its old actions go with it (P1-R1-F3, BR27).
    const accessDenied = isError && error instanceof ApiClientError && error.status === 403;
    useEffect(() => { if (accessDenied) setSelectedWorkOrderId(null); }, [accessDenied]);
    const selectedCandidate = selectedWorkOrderId === null || accessDenied ? null : candidates.find((row) => row.work_order_id === selectedWorkOrderId) ?? null;
    const sourcedItems = useMemo(() => sourcedItemIds(candidates), [candidates]);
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
            && (q === "" || [row.item?.name ?? "", row.item?.sku ?? "", row.supplier_name].some((v) => v.toLowerCase().includes(q))),
        );
    }, [candidates, search, status]);
    // Totals follow the filter so a narrowed list (e.g. one supplier) shows its own estimate.
    const totals = summarizeCandidateTotals(visibleRows, rateQuery.data);
    const safePage = Math.min(page, Math.max(1, Math.ceil(visibleRows.length / pageSize)));
    const pageRows = visibleRows.slice((safePage - 1) * pageSize, safePage * pageSize);
    const resetFilters = () => { setSearch(""); setStatus("ALL"); setPage(1); };
    const showDetail = detailPerm === undefined || has(detailPerm);
    // A legacy row of a token without the read key shows why it has no Detail button (R37, P1-R1-F5).
    const detailReason = !showDetail && candidates.some(isLegacyFlowRow) ? `Perlu akses baca PO ${PURCHASE_ORDER_CATEGORY_LABELS[scope]}` : undefined;
    const rateSnapshot = rateQuery.data;
    // One shared selection column (wo-single-approval AC24). The bucket loads at once, so the selection holds rows of every
    // page; a period, category, search, or status change gives a new fingerprint and clears it (list-and-table.md:14).
    const { user } = useAuthQuery();
    const selectionQuery = { viewKey, search: search.trim(), status };
    const reportSelection = useTableReportSelection({ actor: user?.id ?? null, dataset: `purchase.candidates.${scope}`, query: selectionQuery });
    const { selectedIds, onRowSelectionChange } = reportSelection;
    const selectedRows = useMemo(() => {
        const keys = new Set(selectedIds);
        return candidates.filter((row) => keys.has(candidateRowKey(row)));
    }, [candidates, selectedIds]);
    // Approved WO leave the selection; failed and unsent rows stay selected (ui.md → Purchase Draft).
    const dropApproved = useCallback((workOrderIds: readonly number[]) => {
        const approved = new Set(workOrderIds.map(String));
        onRowSelectionChange((current) => Object.fromEntries(Object.entries(current).filter(([key]) => !approved.has(key))));
    }, [onRowSelectionChange]);
    const approvalViewKey = JSON.stringify(selectionQuery);
    const approval = useDraftBulkApprove({ rows: selectedRows, category: scope, viewKey: approvalViewKey, onApproved: dropApproved });
    // A new-flow row is a totals row (BR21, A19): the page adds the totals columns and the info strip for it.
    const hasRecommendationRows = candidates.some((row) => !isLegacyFlowRow(row));
    const columns = useMemo(
        () => RmCandidateColumns({ rateSnapshot, showDetail, ...(detailReason === undefined ? {} : { detailReason }), onDetail: setSelectedWorkOrderId, sourcedItems, approvalFailures: approval.failures, showTotals: hasRecommendationRows }),
        [rateSnapshot, showDetail, detailReason, sourcedItems, approval.failures, hasRecommendationRows],
    );

    if (!(Array.isArray(readPerm) ? readPerm.some((key) => has(key)) : has(readPerm as PermissionKey))) return null;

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
                    {unitsSlot}
                    {isLoading ? (
                        <div className="flex flex-col gap-2"><Skeleton className="h-10 w-full" /><Skeleton className="h-10 w-full" /></div>
                    ) : isError && error instanceof ApiClientError && error.status === 403 ? (
                        <Alert variant="destructive">
                            <AlertDescription>Anda tidak punya akses</AlertDescription>
                        </Alert>
                    ) : isError ? (
                        <div className="flex flex-col items-center gap-2 py-6 text-center">
                            <AlertTriangle className="h-8 w-8 text-destructive" aria-hidden />
                            <p className="text-sm font-semibold">Gagal memuat Kebutuhan dari WO</p>
                            <Button variant="outline" size="sm" onClick={() => refetch()}>Coba lagi</Button>
                        </div>
                    ) : candidates.length === 0 ? (
                        <div className="flex flex-col items-center gap-2 py-6 text-center">
                            <PackageSearch className="h-8 w-8 text-muted-foreground" aria-hidden />
                            <p className="text-sm text-muted-foreground">Tidak ada bahan baku yang perlu dipesan pada periode ini.</p>
                        </div>
                    ) : (
                        <div className="flex flex-col gap-3">
                            {hasRecommendationRows && (
                                <Alert>
                                    <AlertDescription>{RECOMMENDATION_TOTALS_NOTE}</AlertDescription>
                                </Alert>
                            )}
                            <div className="flex flex-wrap items-center gap-2">
                                <InputGroup className="h-9 min-w-full flex-1 bg-card sm:min-w-64 pointer-coarse:h-11">
                                    <InputGroupAddon>
                                        <Search className="h-4 w-4 text-muted-foreground" />
                                    </InputGroupAddon>
                                    <InputGroupInput
                                        placeholder="Cari SKU, nama item, atau supplier..."
                                        aria-label="Cari kebutuhan dari WO"
                                        value={search}
                                        className="h-full text-xs font-medium"
                                        onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                                    />
                                </InputGroup>
                                <Select value={status} onValueChange={(v) => { setStatus(v as StatusFilter); setPage(1); }}>
                                    <SelectTrigger aria-label="Filter status WO" className="h-9 w-44 bg-card text-xs font-medium border-border shadow-none pointer-coarse:data-[size=default]:h-11">
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="ALL" className="text-xs">Semua status WO</SelectItem>
                                        <SelectItem value="DRAFT" className="text-xs">DRAFT</SelectItem>
                                        <SelectItem value="APPROVED" className="text-xs">APPROVED</SelectItem>
                                    </SelectContent>
                                </Select>
                                {filterActive && (
                                    <Button type="button" variant="ghost" size="sm" className="h-9 text-xs font-medium pointer-coarse:h-11" onClick={resetFilters}>
                                        Reset
                                    </Button>
                                )}
                            </div>
                            {reportSelection.selectedCount > 0 && (
                                <div role="group" aria-label="Aksi kandidat terpilih" className="flex flex-wrap items-center gap-2 rounded-md border border-primary/20 bg-primary/5 p-3">
                                    <span className="mr-auto text-xs font-bold text-primary">{reportSelection.selectedCount} dipilih</span>
                                    {onPrintSelected && (
                                        <Button type="button" size="sm" variant="outline" onClick={() => onPrintSelected(selectedRows)}>
                                            <Printer className="size-4" aria-hidden /> Cetak terpilih
                                        </Button>
                                    )}
                                    <BulkApproveDialog key={approvalViewKey} eligible={approval.eligible} skipped={approval.skipped} isPending={approval.isPending} onApprove={approval.approve} />
                                    <Button type="button" size="sm" variant="ghost" onClick={reportSelection.clearSelection}>Batal pilih</Button>
                                </div>
                            )}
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
                                enableMultiSelect
                                rowSelection={reportSelection.rowSelection}
                                onRowSelectionChange={onRowSelectionChange}
                                selectedCount={reportSelection.selectedCount}
                            />
                            {/* No priced row (every price hidden): there is no estimate to show. */}
                            {totals.byCurrency.length > 0 && (
                            <div className="flex flex-col gap-2 rounded-md border border-border bg-muted/40 p-3 md:flex-row md:items-end md:justify-between">
                                <div className="space-y-0.5">
                                    <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">{candidateTotalTitle(totals, "Estimasi Pembayaran")}</p>
                                    <p className="text-[10px] text-muted-foreground">
                                        {totals.hiddenCount > 0
                                            ? `${filterActive ? `${visibleRows.length} dari ${candidates.length} kandidat · ` : ""}${candidateTotalCountsText(totals)} · harga supplier utama × kuantitas WO`
                                            : `Akumulasi ${visibleRows.length}${filterActive ? ` dari ${candidates.length}` : ""} kandidat · harga supplier utama × kuantitas WO`}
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
                            )}
                            {approverSlot}
                        </div>
                    )}
                </CardContent>
            </Card>
            <RmSupplierCompareDialog
                scope={scope}
                itemId={selectedCandidate?.item?.id ?? null}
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
                sourceLabel={selectedCandidate ? candidateRowSourceLabel(selectedCandidate, sourcedItems) : null}
                uom={selectedCandidate ? candidateUnitName(selectedCandidate) : undefined}
                itemSku={selectedCandidate?.item?.sku}
                month={selectedCandidate?.month}
                year={selectedCandidate?.year}
                createPerm={createPerm}
                addBlockedReason={workOrderAddBlockedReason(selectedCandidate)}
                // A hidden price (null) gives no estimate: the sheet opens without the "Estimasi Harga" block.
                estimate={selectedCandidate && hasVisiblePrice(selectedCandidate) ? { unit_price: selectedCandidate.unit_price, currency: selectedCandidate.currency, supplier_name: selectedCandidate.supplier_name, lockedRate: selectedCandidate.locked_rate } : undefined}
                open={selectedCandidate !== null}
                onOpenChange={(open) => { if (!open) setSelectedWorkOrderId(null); }}
            />
        </>
    );
}
