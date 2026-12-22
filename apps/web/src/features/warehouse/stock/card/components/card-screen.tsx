import { Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { usePageTitle } from "@/components/providers/page-title";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { DataTable } from "@/components/ui/table/data";
import { ListReportToolbar } from "@/components/ui/table/list-report-toolbar";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { apiErrorCode } from "@/lib/api";
import type { ResponseItemStockCardMovementDTO } from "@erp/shared/warehouse/stock/stock/stock.schema";
import { StockLoadError } from "@/features/warehouse/stock/stock/components/stock-empty-state";
import { stockTitleOf, validateItemStockSearch, withoutUndefined } from "@/features/warehouse/stock/stock/stock-state";
import type { ItemStockCardType } from "../card.service";
import { isItemStockCardItemId, toCardQuery, type ItemStockCardSearch } from "../card-state";
import { useItemStockCard, useItemStockCardTableState } from "../use.card";
import { getCardColumns } from "./card-columns";
import { CardFilterRow } from "./card-filter-row";
import { CardEmptyText, CardLocationNotFound } from "./card-states";
import { CardSummary, CardSummarySkeleton } from "./card-summary";

export interface KartuStokScreenProps {
    type: ItemStockCardType;
    itemId: string;
    /** The URL state of the screen: the route validates it. */
    search: ItemStockCardSearch;
    /** Writes the next URL state. The route navigates to it. */
    onSearchChange: (next: ItemStockCardSearch) => void;
}

type Patch = (next: Partial<ItemStockCardSearch>) => void;

// The list route types its search by the validated output, so the typed link names the defaults of an empty URL.
const LIST_SEARCH = validateItemStockSearch({});

/** The link back to the list of the type. It is a page action, so it sits in the header at the right (DS-B02). */
function BackLink({ type }: { type: ItemStockCardType }) {
    const label = `Kembali ke ${stockTitleOf(type)}`;
    return (
        <Button asChild variant="outline" size="sm" className="self-start sm:self-auto">
            {type === "fg" ? (
                <Link to="/warehouse/stock/fg" search={LIST_SEARCH}><ArrowLeft aria-hidden="true" className="size-4" />{label}</Link>
            ) : (
                <Link to="/warehouse/stock/rm" search={LIST_SEARCH}><ArrowLeft aria-hidden="true" className="size-4" />{label}</Link>
            )}
        </Button>
    );
}

/**
 * A Warehouse of the URL that holds no balance row of the item answered 404 (BR18). The page keeps the Warehouse
 * choice: it reads the item again without the refused Warehouse, and the server answers with the choice.
 */
function MissingLocation({ type, itemId, search, patch }: { type: ItemStockCardType; itemId: string; search: ItemStockCardSearch; patch: Patch }) {
    const choice = useItemStockCard(type, itemId, withoutUndefined({ ...toCardQuery(search), location_slug: undefined }));
    return (
        <div className="flex flex-col gap-3">
            <CardLocationNotFound />
            <CardFilterRow search={search} locations={choice.data?.locations ?? []} location={undefined} loading={choice.isLoading} onPatch={patch} />
        </div>
    );
}

interface CardBodyProps {
    type: ItemStockCardType;
    search: ItemStockCardSearch;
    card: ReturnType<typeof useItemStockCard>;
    patch: Patch;
}

/** The filter row, the summary line, and the paged movement table of one read. Each region shows its own loading, empty, and error state. */
function CardBody({ type, search, card, patch }: CardBodyProps) {
    const { data } = card;
    // The item has no balance row at any Warehouse: nothing to filter and no table (ui.md → States).
    if (data && data.location === null) return <CardEmptyText>Item ini belum punya stok di gudang mana pun.</CardEmptyText>;

    const rows = data?.items ?? [];
    const total = data?.total ?? 0;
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
            <CardFilterRow search={search} locations={data?.locations ?? []} location={data?.location ?? undefined} loading={card.isLoading} onPatch={patch} />
            {data ? <CardSummary type={type} summary={data.summary} /> : card.isLoading && <CardSummarySkeleton />}

            {card.isError && <StockLoadError title="Kartu stok gagal dimuat. Coba lagi." error={card.error} disabled={card.isFetching} onRetry={() => void card.refetch()} />}
            {card.isLoading ? (
                <TableSkeleton />
            ) : rows.length > 0 ? (
                <DataTable
                    tableId={`item-stock-${type}-card`}
                    // The toolbar has the title, the count, and the reload only: no column settings, no export (ui.md → A4).
                    renderToolbar={toolbar}
                    columns={getCardColumns(type)}
                    data={rows}
                    page={search.page}
                    pageSize={search.take}
                    total={total}
                    // The Kartu Stok API caps `take` at 100 (BR6); the default 10–500 would offer sizes it answers 422 to.
                    pageLength={[10, 25, 50, 100]}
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
        </div>
    );
}

/**
 * The Kartu Stok page (ui.md → Kartu Stok, list report on its own page, BR16 to BR18): the movements of one item at one
 * Warehouse and one condition in a month range, oldest first, with Saldo awal above the rows on every page.
 */
export function KartuStokScreen({ type, itemId, search, onSearchChange }: KartuStokScreenProps) {
    usePageTitle("Kartu Stok");
    const card = useItemStockCard(type, itemId, toCardQuery(search));
    const { patch } = useItemStockCardTableState(search, onSearchChange);
    // A bad route id is the same state as an unknown item: the read stays idle and the page says so (F1).
    const itemMissing = !isItemStockCardItemId(itemId) || apiErrorCode(card.error) === "STOCK_ITEM_NOT_FOUND";
    const errorCode = apiErrorCode(card.error);
    const item = card.data?.item;

    return (
        <div className="flex w-full min-w-0 flex-col gap-5">
            <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 flex-col gap-1">
                    <h1 className="text-2xl font-bold tracking-tight text-foreground">Kartu Stok</h1>
                    {item && <p className="truncate text-sm text-muted-foreground">{`${item.sku} · ${item.name}`}</p>}
                </div>
                <BackLink type={type} />
            </header>

            {itemMissing ? (
                <Card className="min-w-0 gap-0 rounded-md border-border py-0 shadow-none">
                    <CardContent className="min-w-0 px-3 py-3 sm:px-4 sm:py-4">
                        <CardEmptyText>Item tidak ditemukan.</CardEmptyText>
                    </CardContent>
                </Card>
            ) : (
                <Card className="min-w-0 gap-0 rounded-md border-border py-0 shadow-none">
                    <CardContent className="min-w-0 px-3 py-3 sm:px-4 sm:py-4">
                        {errorCode === "STOCK_LOCATION_NOT_FOUND" ? (
                            <MissingLocation type={type} itemId={itemId} search={search} patch={patch} />
                        ) : (
                            <CardBody type={type} search={search} card={card} patch={patch} />
                        )}
                    </CardContent>
                </Card>
            )}
        </div>
    );
}
