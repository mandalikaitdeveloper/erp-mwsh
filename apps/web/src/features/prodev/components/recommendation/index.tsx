import { useState } from "react";
import { Printer, Search } from "lucide-react";
import { Can } from "@/components/auth/can";
import { UnitLockHint } from "@/components/signature/unit-lock-hint";
import { isUnitLocked } from "@/components/signature/unit-stage";
import { Button } from "@/components/ui/button";
import { MonthPicker } from "@/components/ui/form/month-picker";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { DataTablePagination } from "@/components/ui/table/data-table-pagination";
import { PERMISSIONS } from "@/shared/permissions";
import { useActionProdevRecommendationPrint, useProdevSignOff } from "../../sign-off/use.sign-off";
import { useProdevRecommendation, useProdevRecommendationState } from "../../use.projection";
import { TabState } from "../detail/tab-state";
import { CorrectionsDialog } from "./corrections-dialog";
import { RecommendationSignOff } from "./recommendation-sign-off";
import { RecommendationTable } from "./recommendation-table";
import { WorkOrderDialog } from "./work-order-dialog";

// Rekomendasi RM list mode: paged, 20 rows (ui.md, FD04).
const PAGE_SIZES = [10, 20, 50, 100];

interface Props {
    id: string;
    canEdit: boolean;
}

type Dialog = "corrections" | "work-order" | null;

/**
 * Rekomendasi RM tab: the Prodev Recommendation per RM, bulk corrections, and draft Work Orders for
 * the chosen period (BR7). Page, take, search, and period live in the route URL (FD04).
 */
export function RecommendationTab({ id, canEdit }: Props) {
    const { search: searchInput, setSearch, queryParams, period, setPeriod, setPage, setPageSize } =
        useProdevRecommendationState();
    const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
    const [dialog, setDialog] = useState<Dialog>(null);

    const recommendation = useProdevRecommendation(id, queryParams);
    const print = useActionProdevRecommendationPrint(id);
    // The same query as the signature panel: one request. A submitted or released unit refuses the WO writers (BR22).
    const locked = isUnitLocked(useProdevSignOff(id, period).data?.stage);
    const rows = recommendation.data?.items ?? [];
    const total = recommendation.data?.total ?? 0;
    // A selection never outlives its page: only the rows on screen can be edited (S22).
    const selectedRows = rows.filter((row) => selected.has(row.rm_slug));
    const hasSelection = selectedRows.length > 0;

    const reload = () => void recommendation.refetch();
    const closeDialog = () => setDialog(null);
    const changePage = (next: number) => {
        setSelected(new Set());
        setPage(next);
    };
    const toggle = (rmSlug: string) =>
        setSelected((prev) => {
            const next = new Set(prev);
            if (!next.delete(rmSlug)) next.add(rmSlug);
            return next;
        });

    return (
        <>
            <div className="flex flex-col gap-4">
                <div className="flex flex-col gap-3 md:flex-row md:items-center">
                    <InputGroup className="w-full bg-card md:w-72">
                        <InputGroupAddon>
                            <Search className="size-4 text-muted-foreground" />
                        </InputGroupAddon>
                        <InputGroupInput
                            placeholder="Cari RM..."
                            value={searchInput}
                            className="h-9 text-xs font-medium"
                            aria-label="Cari RM"
                            onChange={(event) => {
                                setSearch(event.target.value);
                                setSelected(new Set());
                            }}
                        />
                    </InputGroup>
                    <div className="flex flex-wrap items-center gap-2 md:ml-auto">
                        {canEdit && (
                            <>
                                <Button size="sm" variant="outline" disabled={!hasSelection || locked} onClick={() => setDialog("corrections")}>
                                    Bulk koreksi
                                </Button>
                                <div className="flex items-center gap-2">
                                    <span className="text-[10px] font-extrabold uppercase text-muted-foreground">Periode WO</span>
                                    <MonthPicker value={period} onChange={setPeriod} className="w-44" />
                                </div>
                            </>
                        )}
                        <Can perm={PERMISSIONS.prodev.read}>
                            <Button size="sm" variant="outline" disabled={print.isPending || recommendation.isLoading} onClick={() => void print.printPdf(queryParams, period)}>
                                <Printer className="mr-2 size-4" aria-hidden />Cetak / PDF
                            </Button>
                        </Can>
                        {canEdit && (
                            <Button size="sm" className="font-bold" disabled={!hasSelection || locked} onClick={() => setDialog("work-order")}>
                                Buat Draft WO
                            </Button>
                        )}
                    </div>
                </div>
                <UnitLockHint locked={locked} />
                {/* The toolbar stays mounted while a new search loads, so the input keeps its focus. */}
                <TabState isLoading={recommendation.isLoading} isError={recommendation.isError} onRetry={reload}>
                    {rows.length === 0 ? (
                        <p className="py-10 text-center text-sm text-muted-foreground">
                            {queryParams.search ? "Tidak ada RM yang cocok" : "Belum ada rekomendasi RM"}
                        </p>
                    ) : (
                        <>
                            <RecommendationTable
                                id={id}
                                rows={rows}
                                canEdit={canEdit}
                                locked={locked}
                                selected={selected}
                                onToggle={toggle}
                                onConflict={reload}
                            />
                            <DataTablePagination
                                page={queryParams.page ?? 1}
                                take={queryParams.take ?? 20}
                                total={total}
                                pageLength={PAGE_SIZES}
                                onPageChange={changePage}
                                onPageSizeChange={(next) => {
                                    setSelected(new Set());
                                    setPageSize(next);
                                }}
                            />
                        </>
                    )}
                </TabState>
                <RecommendationSignOff id={id} period={period} />
            </div>
            {dialog === "corrections" && (
                <CorrectionsDialog id={id} rows={selectedRows} onClose={closeDialog} onConflict={reload} />
            )}
            {dialog === "work-order" && (
                <WorkOrderDialog id={id} rows={selectedRows} period={period} onClose={closeDialog} onConflict={reload} />
            )}
        </>
    );
}
