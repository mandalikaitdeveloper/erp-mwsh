import { useCallback, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { usePageTitle } from "@/components/providers/page-title";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { MonthRangePicker } from "@/components/ui/form/month-range-picker";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DataTable } from "@/components/ui/table/data";
import { ListReportToolbar } from "@/components/ui/table/list-report-toolbar";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { apiErrorCode } from "@/lib/api";
import { currentPeriodMonth } from "@erp/shared/lib/period-month";
import { ITEM_STOCK_OUTLET_CONDITIONS, type ResponseItemStockOutletOptionDTO } from "@erp/shared/warehouse/stock/outlet/outlet.schema";
import type { ResponseItemStockCardMovementDTO } from "@erp/shared/warehouse/stock/stock/stock.schema";
import { getCardColumns } from "@/features/warehouse/stock/card/components/card-columns";
import { CardEmptyText } from "@/features/warehouse/stock/card/components/card-states";
import { CardSummary, CardSummarySkeleton } from "@/features/warehouse/stock/card/components/card-summary";
import { isItemStockCardItemId } from "@/features/warehouse/stock/card/card-state";
import { StockLoadError } from "@/features/warehouse/stock/stock/components/stock-empty-state";
import { useMonthRangeDraft } from "@/features/warehouse/stock/stock/use.month-range";
import { applyOutletCardSearchPatch, toOutletCardQuery, validateOutletItemStockSearch, type OutletCardSearch } from "../outlet-state";
import { useOutletItemStockCard, useOutletItemStockOptions } from "../use.outlet";

type Patch = (next: Partial<OutletCardSearch>) => void;
type Condition = (typeof ITEM_STOCK_OUTLET_CONDITIONS)[number];

// "Good" and "Return" are the cell terms of an outlet (ui.md S7f, field terms).
const CONDITION_LABELS: Record<Condition, string> = { GOOD: "Good", RETURN: "Return" };

// The list route types its search by the validated output, so the typed link names the defaults of an empty URL.
const LIST_SEARCH = validateOutletItemStockSearch({});

function FilterField({ label, children }: { label: string; children: ReactNode }) {
    return (
        <div className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold text-muted-foreground">{label}</span>
            {children}
        </div>
    );
}

interface OutletCardFilterRowProps {
    search: OutletCardSearch;
    outlets: readonly ResponseItemStockOutletOptionDTO[];
    loading: boolean;
    onPatch: Patch;
}

/** The filter row (ui.md S7f, Kartu Stok of an outlet): "Outlet", "Kondisi", and the month range. Each control applies at once and lives in the URL (DS-G01). */
function OutletCardFilterRow({ search, outlets, loading, onPatch }: OutletCardFilterRowProps) {
    const { range, error, pick } = useMonthRangeDraft(search, onPatch);
    const pickCondition = (value: string) => {
        const condition = ITEM_STOCK_OUTLET_CONDITIONS.find((item) => item === value);
        if (condition) onPatch({ stock_condition: condition });
    };
    return (
        <div role="group" aria-label="Filter Kartu Stok" className="flex flex-wrap items-end gap-2">
            <FilterField label="Outlet">
                <Select value={search.outlet ?? ""} disabled={loading || outlets.length === 0} onValueChange={(value) => onPatch({ outlet: value })}>
                    <SelectTrigger aria-label="Outlet" className="h-9 w-full bg-card sm:w-56">
                        <SelectValue placeholder={loading ? "Memuat..." : "Pilih Outlet"} />
                    </SelectTrigger>
                    <SelectContent>
                        {outlets.map((outlet) => <SelectItem key={outlet.slug} value={outlet.slug}>{outlet.name}</SelectItem>)}
                    </SelectContent>
                </Select>
            </FilterField>
            <FilterField label="Kondisi">
                <Select value={search.stock_condition} onValueChange={pickCondition}>
                    <SelectTrigger aria-label="Kondisi" className="h-9 w-full bg-card sm:w-36"><SelectValue /></SelectTrigger>
                    <SelectContent>
                        {ITEM_STOCK_OUTLET_CONDITIONS.map((condition) => <SelectItem key={condition} value={condition}>{CONDITION_LABELS[condition]}</SelectItem>)}
                    </SelectContent>
                </Select>
            </FilterField>
            {/* The picker has its own fixed width. It offers no year after the current one: a later month holds no movement (L388). */}
            <MonthRangePicker from={range.from} to={range.to} maxYear={Number(currentPeriodMonth().slice(0, 4))} onChange={pick} />
            {error && <p role="alert" className="w-full text-xs text-destructive">{error}</p>}
        </div>
    );
}

function BackLink() {
    return (
        <Button asChild variant="outline" size="sm" className="self-start sm:self-auto">
            <Link to="/outlet/item-stock" search={LIST_SEARCH}><ArrowLeft aria-hidden="true" className="size-4" />Kembali ke Stok Item Outlet</Link>
        </Button>
    );
}

interface OutletCardBodyProps {
    search: OutletCardSearch;
    card: ReturnType<typeof useOutletItemStockCard>;
    outlets: ReturnType<typeof useOutletItemStockOptions>;
    patch: Patch;
}

/** The filter row, the summary line, and the paged movement table of one read. Each region shows its own loading, empty, and error state. */
function OutletCardBody({ search, card, outlets, patch }: OutletCardBodyProps) {
    const { data } = card;
    const rows = data?.items ?? [];
    const total = data?.total ?? 0;
    const hasOutlet = Boolean(search.outlet);
    const outletMissing = apiErrorCode(card.error) === "STOCK_LOCATION_NOT_FOUND";
    const toolbar = () => (
        <ListReportToolbar
            entityLabel="Mutasi"
            title="Mutasi"
            total={total}
            selectedCount={0}
            showTableTools
            reloadLabel="Muat Ulang Kartu Stok"
            onClearSelection={() => undefined}
            isFetching={card.isFetching}
            onRefresh={() => void card.refetch()}
        />
    );

    return (
        <div className="flex w-full min-w-0 flex-col gap-3">
            <OutletCardFilterRow search={search} outlets={outlets.data ?? []} loading={outlets.isLoading} onPatch={patch} />
            {!hasOutlet ? (
                <CardEmptyText>Pilih outlet untuk melihat Kartu Stok.</CardEmptyText>
            ) : outletMissing ? (
                <Alert variant="destructive" className="rounded-md">
                    <AlertTitle>Outlet tidak ditemukan.</AlertTitle>
                    <AlertDescription>Pilih outlet yang punya stok item ini.</AlertDescription>
                </Alert>
            ) : (
                <>
                    {data ? <CardSummary type="fg" summary={data.summary} /> : card.isLoading && <CardSummarySkeleton />}
                    {card.isError && <StockLoadError title="Kartu stok gagal dimuat. Coba lagi." error={card.error} disabled={card.isFetching} onRetry={() => void card.refetch()} />}
                    {card.isLoading ? (
                        <TableSkeleton />
                    ) : rows.length > 0 ? (
                        <DataTable
                            tableId="item-stock-outlet-card"
                            // The toolbar has the title, the count, and the reload only: no column settings, no export (as the Kartu Stok of a Gudang).
                            renderToolbar={toolbar}
                            columns={getCardColumns("fg", { salesImport: true })}
                            data={rows}
                            page={search.page}
                            pageSize={search.take}
                            total={total}
                            onPageChange={(page) => patch({ page })}
                            onPageSizeChange={(take) => patch({ take, page: 1 })}
                            virtualize={false}
                            getRowId={(row: ResponseItemStockCardMovementDTO) => String(row.id)}
                        />
                    ) : (
                        // Without rows the table is not rendered: its own empty row would repeat the empty state (DS-G06).
                        <>
                            {toolbar()}
                            {!card.isError && <CardEmptyText>Belum ada mutasi pada rentang ini.</CardEmptyText>}
                        </>
                    )}
                </>
            )}
        </div>
    );
}

export interface OutletCardScreenProps {
    itemId: string;
    /** The URL state of the screen: the route validates it. */
    search: OutletCardSearch;
    /** Writes the next URL state. The route navigates to it. */
    onSearchChange: (next: OutletCardSearch) => void;
}

/**
 * The Kartu Stok of an outlet (ui.md S7f, `/outlet/item-stock/$itemId`): the movements of one item at one outlet and one
 * condition (Good or Return) in a month range, oldest first, with Saldo awal above the rows on every page (BR84).
 */
export function OutletCardScreen({ itemId, search, onSearchChange }: OutletCardScreenProps) {
    usePageTitle("Kartu Stok");
    const card = useOutletItemStockCard(itemId, toOutletCardQuery(search));
    const outlets = useOutletItemStockOptions({ take: 100 });
    const patch = useCallback<Patch>((next) => onSearchChange(applyOutletCardSearchPatch(search, next)), [search, onSearchChange]);
    // A bad route id is the same state as an unknown item: the read stays idle and the page says so (F1).
    const itemMissing = !isItemStockCardItemId(itemId) || apiErrorCode(card.error) === "STOCK_ITEM_NOT_FOUND";
    const item = card.data?.item;

    return (
        <div className="flex w-full min-w-0 flex-col gap-5">
            <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 flex-col gap-1">
                    <h1 className="text-2xl font-bold tracking-tight text-foreground">Kartu Stok</h1>
                    {item && <p className="truncate text-sm text-muted-foreground">{`${item.sku} · ${item.name}`}</p>}
                </div>
                <BackLink />
            </header>
            <Card className="min-w-0 gap-0 rounded-md border-border py-0 shadow-none">
                <CardContent className="min-w-0 px-3 py-3 sm:px-4 sm:py-4">
                    {itemMissing ? <CardEmptyText>Item tidak ditemukan.</CardEmptyText> : <OutletCardBody search={search} card={card} outlets={outlets} patch={patch} />}
                </CardContent>
            </Card>
        </div>
    );
}
