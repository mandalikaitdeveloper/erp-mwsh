import { useCallback, useEffect, useState } from "react";
import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { MonthPicker } from "@/components/ui/form/month-picker";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { usePermissions } from "@/features/auth/use.permissions";
import { useDebouncedUrlInput } from "@/shared/hooks";
import { formatQuantity } from "@/lib/utils";
import { currentPeriodMonth } from "@erp/shared/lib/period-month";
import { purchaseCapabilityPermissions } from "@erp/shared/rbac/purchase-capabilities";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { poPermission } from "../../po-permissions";
import { readyWorkOrderQuery } from "../../po-list-tabs";
import type { PurchaseOrderListSearchDTO } from "../../po-list.schema";
import { candidateSourceLabel } from "../candidates.source";
import { useReadyWorkOrders } from "../use.candidates";
import { RmSupplierCompareDialog } from "./rm-supplier-compare-dialog";

const CATEGORY_LABELS = { FRAGRANCE: "Fragrance", IMPORT: "Impor", LOCAL: "Lokal" } as const;

/**
 * "WO Siap Dibeli": approved WOs with remaining quantity, paged on the server. Category, period, search and page
 * come from the URL. Choosing a supplier saves the allocation as a draft first, then hands that draft to the page.
 */
type ReadyWorkOrderSectionProps = {
    search: PurchaseOrderListSearchDTO;
    onPatch: (patch: Partial<PurchaseOrderListSearchDTO>) => void;
    onDraftReady: (po: ResponsePurchaseOrderDTO) => void;
};

export function ReadyWorkOrderSection({ search, onPatch, onDraftReady }: ReadyWorkOrderSectionProps) {
    const { has, hasAll } = usePermissions();
    const query = readyWorkOrderQuery(search);
    const { data, isLoading, isError, isFetching, refetch } = useReadyWorkOrders(query);
    // The choice is the row's identity, not a copy: after an allocation conflict the dialog follows the refreshed row.
    const [choice, setChoice] = useState<{ workOrderId: number; rmSlug: string } | null>(null);
    const [gone, setGone] = useState(false);
    const commitSearch = useCallback(
        (value: string) => onPatch({ wo_search: value || undefined, wo_page: undefined }),
        [onPatch],
    );
    const { value: text, setValue: setText } = useDebouncedUrlInput(search.wo_search ?? "", commitSearch);

    // The default is the ERP business month (Asia/Jakarta), the same month the API picks when the URL has none.
    const [businessYear, businessMonth] = currentPeriodMonth().split("-").map(Number) as [number, number];
    const period = search.wo_month !== undefined && search.wo_year !== undefined
        ? { month: Number(search.wo_month), year: Number(search.wo_year) }
        : { month: businessMonth, year: businessYear };
    const rows = data?.items ?? [];
    const selected = choice === null ? null : rows.find((row) => row.work_order_id === choice.workOrderId && row.rm_slug === choice.rmSlug) ?? null;
    // A row that is not in a settled list is no longer eligible: no confirmation may use it.
    useEffect(() => {
        if (choice !== null && selected === null && data !== undefined && !isFetching) {
            setChoice(null);
            setGone(true);
        }
    }, [choice, selected, data, isFetching]);
    const settled = !isLoading && !isError;
    const pageCount = data === undefined ? 1 : Math.max(1, Math.ceil(data.total / data.take));
    const page = data?.page ?? query.page ?? 1;

    return (
        <section
            id="po-ready-wo-section"
            aria-label="WO Siap Dibeli"
            tabIndex={-1}
            className="flex flex-col gap-4 rounded-md border border-border bg-card p-4 outline-none focus-visible:ring-2 focus-visible:ring-ring md:p-6"
        >
            <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
                <div className="space-y-1">
                    <h2 className="text-base font-bold text-foreground">WO Siap Dibeli</h2>
                    <p className="text-xs text-muted-foreground">WO yang sudah disetujui dan masih punya sisa untuk dibeli.</p>
                </div>
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <MonthPicker
                        value={period}
                        onChange={(next) => onPatch({ wo_month: next.month, wo_year: next.year, wo_page: undefined })}
                        placeholder="Pilih bulan"
                        className="w-40"
                    />
                    <InputGroup className="bg-card sm:w-64">
                        <InputGroupAddon><Search className="h-4 w-4" aria-hidden /></InputGroupAddon>
                        <InputGroupInput
                            placeholder="Cari material WO..."
                            value={text}
                            onChange={(event) => setText(event.target.value)}
                            aria-label="Cari material WO"
                        />
                    </InputGroup>
                </div>
            </div>

            {gone && <p role="status" className="text-xs text-warning">WO ini tidak lagi tersedia untuk dibeli. Pilih WO lain.</p>}
            {isLoading && <TableSkeleton />}
            {isError && (
                <div role="alert" className="flex flex-col items-center gap-3 py-10 text-center">
                    <p className="text-sm font-semibold">Gagal memuat WO siap dibeli</p>
                    <Button variant="outline" size="sm" onClick={() => void refetch()}>Coba lagi</Button>
                </div>
            )}
            {settled && rows.length === 0 && (
                <p className="py-10 text-center text-sm text-muted-foreground">
                    {data !== undefined && data.total > 0
                        ? "Tidak ada WO pada halaman ini"
                        : search.wo_search ? "Tidak ada WO yang cocok dengan pencarian" : "Belum ada WO siap dibeli pada periode ini"}
                </p>
            )}
            {settled && (rows.length > 0 || page > 1) && (
                <>
                    {rows.length > 0 && (
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>Kode Material</TableHead>
                                <TableHead>Kategori</TableHead>
                                <TableHead>Sumber WO</TableHead>
                                <TableHead className="text-right">Disetujui</TableHead>
                                <TableHead className="text-right">Dialokasikan</TableHead>
                                <TableHead className="text-right">Sisa</TableHead>
                                <TableHead><span className="sr-only">Tindakan</span></TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {rows.map((row) => {
                                                                const unit = row.uom ? ` ${row.uom}` : "";
                                return (
                                    <TableRow key={`${row.work_order_id}:${row.rm_slug}`}>
                                        <TableCell>
                                            <span className="block font-bold">{row.rm_name}</span>
                                            <span className="text-xs text-muted-foreground">{row.rm_code ?? "-"}</span>
                                        </TableCell>
                                        <TableCell>{CATEGORY_LABELS[row.category]}</TableCell>
                                        <TableCell>{candidateSourceLabel(row.work_order_source) ?? "General"}</TableCell>
                                        <TableCell className="text-right tabular-nums">{formatQuantity(row.approved_qty)}{unit}</TableCell>
                                        <TableCell className="text-right tabular-nums">{formatQuantity(row.allocated_qty)}{unit}</TableCell>
                                        <TableCell className="text-right font-bold tabular-nums">{formatQuantity(row.remaining_qty)}{unit}</TableCell>
                                        <TableCell className="text-right">
                                            {has(poPermission(row.category, "read")) && (
                                                <Button size="sm" variant="outline" onClick={() => { setGone(false); setChoice({ workOrderId: row.work_order_id, rmSlug: row.rm_slug }); }}>Pilih supplier</Button>
                                            )}
                                        </TableCell>
                                    </TableRow>
                                );
                            })}
                        </TableBody>
                    </Table>
                    )}
                    <div className="flex items-center justify-between gap-3">
                        <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => onPatch({ wo_page: Math.min(page - 1, pageCount) })}>Sebelumnya</Button>
                        <p aria-live="polite" className="text-xs text-muted-foreground">Halaman {page} dari {pageCount}</p>
                        <Button variant="outline" size="sm" disabled={page >= pageCount} onClick={() => onPatch({ wo_page: page + 1 })}>Berikutnya</Button>
                    </div>
                </>
            )}

            <RmSupplierCompareDialog
                scope={selected?.category}
                rmSlug={selected?.rm_slug ?? null}
                defaultQty={selected?.remaining_qty ?? 0}
                workOrderId={selected?.work_order_id}
                workOrderVersion={selected?.work_order_version}
                workOrderStatus="APPROVED"
                workOrderQuantity={selected?.approved_qty}
                remainingQty={selected?.remaining_qty}
                canDraft={selected !== null && hasAll(purchaseCapabilityPermissions(selected.category, "draft"))}
                canCorrect={false}
                sourceLabel={selected ? candidateSourceLabel(selected.work_order_source) : null}
                uom={selected?.uom}
                month={selected?.month}
                year={selected?.year}
                refreshing={isFetching}
                refreshFailed={isError && data !== undefined}
                onRefresh={() => void refetch()}
                open={selected !== null}
                onOpenChange={(open) => { if (!open) setChoice(null); }}
                onAdded={(po) => { setChoice(null); onDraftReady(po); }}
            />
        </section>
    );
}
