import { useState } from "react";
import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MonthPicker } from "@/components/ui/form/month-picker";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { DataTablePagination } from "@/components/ui/table/data-table-pagination";
import { useDebounce } from "@/shared/hooks";
import { useProdevRecommendation } from "../../use.projection";
import { TabState } from "../detail/tab-state";
import { CorrectionsDialog } from "./corrections-dialog";
import { RecommendationTable } from "./recommendation-table";
import { WorkOrderDialog } from "./work-order-dialog";

// Rekomendasi RM list mode: paged, 20 rows (ui.md, FD04).
const PAGE_SIZES = [10, 20, 50, 100];
const DEFAULT_TAKE = 20;

interface Props {
    id: string;
    canEdit: boolean;
}

function currentPeriod() {
    const now = new Date();
    return { month: now.getMonth() + 1, year: now.getFullYear() };
}

type Dialog = "corrections" | "work-order" | null;

/**
 * Rekomendasi RM tab: the Prodev Recommendation per RM, bulk corrections, and draft Work Orders for
 * the chosen period (BR7). The list state lives in the tab: the route keeps only `tab`.
 */
export function RecommendationTab({ id, canEdit }: Props) {
    const [page, setPage] = useState(1);
    const [take, setTake] = useState(DEFAULT_TAKE);
    const [searchInput, setSearchInput] = useState("");
    const [period, setPeriod] = useState(currentPeriod);
    const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
    const [dialog, setDialog] = useState<Dialog>(null);
    const search = useDebounce(searchInput.trim(), 500);

    const recommendation = useProdevRecommendation(id, { page, take, search: search || undefined });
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
                                setSearchInput(event.target.value);
                                setSelected(new Set());
                                setPage(1);
                            }}
                        />
                    </InputGroup>
                    {canEdit && (
                        <div className="flex flex-wrap items-center gap-2 md:ml-auto">
                            <Button size="sm" variant="outline" disabled={!hasSelection} onClick={() => setDialog("corrections")}>
                                Bulk koreksi
                            </Button>
                            <div className="flex items-center gap-2">
                                <span className="text-[10px] font-extrabold uppercase text-muted-foreground">Periode WO</span>
                                <MonthPicker value={period} onChange={setPeriod} className="w-44" />
                            </div>
                            <Button size="sm" className="font-bold" disabled={!hasSelection} onClick={() => setDialog("work-order")}>
                                Buat Draft WO
                            </Button>
                        </div>
                    )}
                </div>
                {/* The toolbar stays mounted while a new search loads, so the input keeps its focus. */}
                <TabState isLoading={recommendation.isLoading} isError={recommendation.isError} onRetry={reload}>
                    {rows.length === 0 ? (
                        <p className="py-10 text-center text-sm text-muted-foreground">
                            {search ? "Tidak ada RM yang cocok" : "Belum ada rekomendasi RM"}
                        </p>
                    ) : (
                        <>
                            <RecommendationTable
                                id={id}
                                rows={rows}
                                canEdit={canEdit}
                                selected={selected}
                                onToggle={toggle}
                                onConflict={reload}
                            />
                            <DataTablePagination
                                page={page}
                                take={take}
                                total={total}
                                pageLength={PAGE_SIZES}
                                onPageChange={changePage}
                                onPageSizeChange={(next) => {
                                    setSelected(new Set());
                                    setTake(next);
                                    setPage(1);
                                }}
                            />
                        </>
                    )}
                </TabState>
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
