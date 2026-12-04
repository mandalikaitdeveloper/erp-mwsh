import { useCallback, useMemo, type ReactNode } from "react";
import { AlertTriangle, Search } from "lucide-react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DataTable } from "@/components/ui/table/data";
import { ListReportToolbar } from "@/components/ui/table/list-report-toolbar";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { usePermissions } from "@/features/auth/use.permissions";
import { ApiClientError } from "@/lib/api";
import { formatNumber, formatQuantity } from "@/lib/utils";
import { PERMISSIONS } from "@/shared/permissions";
import type { QueryItemStockTabDTO } from "@erp/shared/warehouse/item-stock/tab/tab.schema";
import { useWarehouseItemStockTab, useWarehouseItemStockTabTableState } from "../use.tab";
import { getWarehouseItemStockTabColumns } from "./tab-columns";

type ItemType = NonNullable<QueryItemStockTabDTO["item_type"]>;

// The rate limiter answers in English; UI text is Indonesian (QA Q6). The limit is 30 reads in 60 s.
const TOO_MANY_REQUESTS_MESSAGE = "Terlalu banyak permintaan stok. Tunggu sebentar, lalu coba lagi.";

// Both item type tabs always show (BR33). The Warehouse type does not limit them (BR27, BR32).
const ITEM_TYPE_TABS: { value: ItemType; label: string }[] = [
    { value: "FG", label: "Item FG" },
    { value: "RM", label: "Item RM" },
];

interface Props {
    slug: string;
    query: QueryItemStockTabDTO;
    navigate: (next: QueryItemStockTabDTO, replace?: boolean) => void;
}

// Read-only "Stok" section of the Warehouse object page (ui.md → Detail Gudang, tab "Stok"). No primary action.
export function WarehouseItemStockTabSection({ slug, query, navigate }: Props) {
    // Without item_type in the URL, the first tab (FG) shows.
    const itemType: ItemType = query.item_type ?? "FG";
    const effectiveQuery = useMemo(() => ({ ...query, item_type: itemType }), [query, itemType]);
    // FG quantities are whole pieces; RM quantities keep up to two decimals (FD08).
    const formatQty = itemType === "RM" ? (value: number) => formatQuantity(value) : (value: number) => formatNumber(value);

    const { data, isLoading, isFetching, error, refetch } = useWarehouseItemStockTab(slug, effectiveQuery, true);
    const { patch, search, setSearch } = useWarehouseItemStockTabTableState(query, navigate);
    // HOLD shows when a row on the page is held, for either item type (ui.md, hold_qty when held).
    const showHold = useMemo(() => (data?.items ?? []).some((row) => row.hold_qty > 0), [data]);

    const onSort = useCallback(
        (key: string) => {
            const sortBy = key as QueryItemStockTabDTO["sortBy"];
            if (query.sortBy === sortBy) patch({ sortOrder: query.sortOrder === "asc" ? "desc" : "asc" });
            else patch({ sortBy, sortOrder: "asc" });
        },
        [query.sortBy, query.sortOrder, patch],
    );

    // The SKU links to the Kartu Stok only with the read key of the item type (UX gate; the API is the authority, FS01).
    const { has } = usePermissions();
    const canOpenCard = has(itemType === "FG" ? PERMISSIONS.warehouse.itemStockFgRead : PERMISSIONS.warehouse.itemStockRmRead);

    const columns = useMemo(
        () =>
            getWarehouseItemStockTabColumns({
                itemType,
                locationSlug: slug,
                canOpenCard,
                showHold,
                sortBy: query.sortBy,
                sortOrder: query.sortOrder,
                onSort,
            }),
        [itemType, slug, canOpenCard, showHold, query.sortBy, query.sortOrder, onSort],
    );

    // A Warehouse that the user cannot read answers 404 (AC25): the section shows the not-found state.
    if (error instanceof ApiClientError && error.status === 404) {
        return <p className="py-12 text-center text-sm font-bold text-foreground">Gudang tidak ditemukan</p>;
    }

    // The standard table toolbar: title with the count, reload, column settings. No export: the tab has no report endpoint (DS-B02).
    const title = itemType === "FG" ? "Item FG" : "Item RM";
    const toolbar = (columnSettings?: ReactNode) => (
        <ListReportToolbar
            entityLabel={title}
            title={title}
            total={data?.total ?? 0}
            selectedCount={0}
            columnSettings={columnSettings}
            showTableTools
            onClearSelection={() => undefined}
            isFetching={isFetching}
            onRefresh={() => void refetch()}
        />
    );

    const loading = (isLoading || isFetching) && !data;
    const errorMessage = error
        ? error instanceof ApiClientError && error.status === 429
            ? TOO_MANY_REQUESTS_MESSAGE
            : "Stok gagal dimuat. Coba lagi."
        : null;

    return (
        <Card className="gap-0 rounded-md border-border py-0 shadow-none">
            {/* The page tab "Stok" names this section, so the card repeats no title (floorplans.md → Object page). */}
            <CardHeader className="p-4 md:p-6 border-b border-border flex flex-col items-stretch gap-3">
                <Tabs value={itemType} onValueChange={(value) => patch({ item_type: value as ItemType })}>
                    <TabsList aria-label="Tipe item">
                        {ITEM_TYPE_TABS.map((tab) => (
                            <TabsTrigger key={tab.value} value={tab.value}>
                                {tab.label}
                            </TabsTrigger>
                        ))}
                    </TabsList>
                </Tabs>
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <InputGroup className="w-full sm:w-72 bg-card">
                        <InputGroupAddon>
                            <Search className="h-4 w-4 text-muted-foreground" />
                        </InputGroupAddon>
                        <InputGroupInput
                            aria-label="Cari kode atau nama"
                            placeholder="Cari kode atau nama"
                            value={search}
                            className="h-9 text-xs font-medium"
                            onChange={(e) => setSearch(e.target.value)}
                        />
                    </InputGroup>
                    <div className="flex items-center gap-2 px-2 py-1.5 rounded-md border border-border bg-card">
                        <Switch
                            id="warehouse-stock-include-zero"
                            checked={query.include_zero}
                            onCheckedChange={(checked) => patch({ include_zero: checked })}
                        />
                        <Label htmlFor="warehouse-stock-include-zero" className="text-xs font-semibold cursor-pointer">
                            Tampilkan stok nol
                        </Label>
                    </div>
                </div>
                {data && !errorMessage && (
                    <p data-testid="stock-summary" className="text-xs text-muted-foreground tabular-nums">
                        <span className="font-bold text-success">Good {formatQty(data.totals.total_good)}</span>
                        {showHold && (
                            <span className="font-bold text-warning"> · Hold {formatQty(data.totals.total_hold)}</span>
                        )}
                        <span className="font-bold text-destructive"> · Reject {formatQty(data.totals.total_reject)}</span>
                    </p>
                )}
            </CardHeader>
            <CardContent className="p-6">
                {errorMessage ? (
                    <Alert variant="destructive">
                        <AlertTriangle className="h-4 w-4" />
                        <AlertTitle>Terjadi kesalahan</AlertTitle>
                        <AlertDescription className="flex items-center justify-between gap-2">
                            <span>{errorMessage}</span>
                            <Button variant="outline" size="xs" className="border-destructive/30" onClick={() => void refetch()}>
                                Coba lagi
                            </Button>
                        </AlertDescription>
                    </Alert>
                ) : loading ? (
                    <TableSkeleton />
                ) : data && data.items.length === 0 ? (
                    // Without rows the table is not rendered: its own empty row would repeat the empty state (DS-G06).
                    <>
                        {toolbar()}
                        <p className="py-12 text-center text-sm font-medium text-muted-foreground">
                            {query.search ? "Tidak ada item yang cocok dengan pencarian." : "Belum ada stok di gudang ini."}
                        </p>
                    </>
                ) : (
                    <DataTable
                        tableId={`warehouse-item-stock-tab-${slug}-${itemType}`}
                        renderToolbar={toolbar}
                        columns={columns}
                        data={data?.items ?? []}
                        page={query.page}
                        pageSize={query.take}
                        total={data?.total ?? 0}
                        onPageChange={(page) => navigate({ ...query, page })}
                        onPageSizeChange={(take) => patch({ take })}
                        getRowId={(row) => row.item_id}
                    />
                )}
            </CardContent>
        </Card>
    );
}
