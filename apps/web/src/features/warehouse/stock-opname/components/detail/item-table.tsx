import { useMemo } from "react";
import { AlertTriangle, Download, Loader2, Save, Search, Upload } from "lucide-react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { DataTable } from "@/components/ui/table/data";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import type {
    QueryStockOpnameItemDTO,
    ResponseStockOpnameItemDTO,
} from "@erp/shared/warehouse/stock-opname/stock-opname.schema";
import { STOCK_OPNAME_ITEMS_MAX_PAGES } from "@/features/warehouse/stock-opname/stock-opname.queries";
import {
    getStockOpnameItemColumns,
    StockOpnameCountContext,
    type CountDraftMap,
} from "./item-columns";

interface Props {
    slug: string;
    items: ResponseStockOpnameItemDTO[];
    total: number;
    loadedPages: number;
    hasNextPage: boolean;
    isFetchingNextPage: boolean;
    onLoadMore: () => void;
    isLoading: boolean;
    isError: boolean;
    onRetry: () => void;
    isItem: boolean;
    showInitialCount: boolean;
    showEntityType: boolean;
    showResults: boolean;
    canEditCount: boolean;
    canDownloadTemplate: boolean;
    search: string;
    onSearchChange: (value: string) => void;
    outsideOnly: boolean;
    onOutsideOnlyChange: (value: boolean) => void;
    uncountedOnly: boolean;
    onUncountedOnlyChange: (value: boolean) => void;
    extremeOnly: boolean;
    onExtremeOnlyChange: (value: boolean) => void;
    sortBy: QueryStockOpnameItemDTO["sortBy"];
    sortOrder: QueryStockOpnameItemDTO["sortOrder"];
    onSort: (key: QueryStockOpnameItemDTO["sortBy"]) => void;
    drafts: CountDraftMap;
    rowErrors: Record<string, string>;
    onCountChange: (row: ResponseStockOpnameItemDTO, raw: string) => void;
    onSaveCounts: () => void;
    isSavingCounts: boolean;
    onDownloadTemplate: () => void;
    isDownloadingTemplate: boolean;
    onOpenUpload: () => void;
    onOpenAdd?: () => void;
    returnedRound?: boolean;
    correctionMode?: boolean;
    countReadOnly?: boolean;
}

export function StockOpnameItemTable({
    slug,
    items,
    total,
    loadedPages,
    hasNextPage,
    isFetchingNextPage,
    onLoadMore,
    isLoading,
    isError,
    onRetry,
    isItem,
    showInitialCount,
    showEntityType,
    showResults,
    canEditCount,
    canDownloadTemplate,
    search,
    onSearchChange,
    outsideOnly,
    onOutsideOnlyChange,
    uncountedOnly,
    onUncountedOnlyChange,
    extremeOnly,
    onExtremeOnlyChange,
    sortBy,
    sortOrder,
    onSort,
    drafts,
    rowErrors,
    onCountChange,
    onSaveCounts,
    isSavingCounts,
    onDownloadTemplate,
    isDownloadingTemplate,
    onOpenUpload,
    onOpenAdd,
    returnedRound,
    correctionMode,
    countReadOnly,
}: Props) {
    const dirtyCount = Object.keys(drafts).length;

    const columns = useMemo(
        () =>
            getStockOpnameItemColumns({
                isItem,
                showInitialCount,
                showEntityType,
                showResults,
                sortBy,
                sortOrder,
                onSort,
            }),
        [isItem, showInitialCount, showEntityType, showResults, sortBy, sortOrder, onSort],
    );

    const countContextValue = useMemo(
        () => ({
            canEditCount,
            readOnly: countReadOnly,
            drafts,
            rowErrors,
            onCountChange,
        }),
        [canEditCount, countReadOnly, drafts, rowErrors, onCountChange],
    );

    const hitPageCap = loadedPages >= STOCK_OPNAME_ITEMS_MAX_PAGES && items.length < total;
    const searchLabel = isItem ? "Cari SKU atau nama" : "Cari kode atau nama";

    return (
        <Card className="rounded-md border-border shadow-none">
            <CardHeader className="flex flex-col gap-3 border-b border-border p-4 md:p-6">
                <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                    <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
                        <InputGroup className="w-full bg-card sm:w-64">
                            <InputGroupAddon>
                                <Search className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                            </InputGroupAddon>
                            <InputGroupInput
                                aria-label={searchLabel}
                                placeholder={searchLabel}
                                value={search}
                                onChange={(e) => onSearchChange(e.target.value)}
                                className="h-9 text-xs font-medium"
                            />
                        </InputGroup>

                        {showResults && (
                            <div className="flex items-center gap-2 rounded-md border border-border bg-card px-2.5 py-1.5">
                                <Switch
                                    id="opname-outside-only"
                                    checked={outsideOnly}
                                    onCheckedChange={onOutsideOnlyChange}
                                />
                                <Label htmlFor="opname-outside-only" className="cursor-pointer text-xs font-semibold">
                                    Hanya di luar toleransi
                                </Label>
                            </div>
                        )}

                        {showResults && (
                            <div className="flex items-center gap-2 rounded-md border border-border bg-card px-2.5 py-1.5">
                                <Switch
                                    id="opname-extreme-only"
                                    checked={extremeOnly}
                                    onCheckedChange={onExtremeOnlyChange}
                                />
                                <Label htmlFor="opname-extreme-only" className="cursor-pointer text-xs font-semibold">
                                    Hanya selisih ekstrem
                                </Label>
                            </div>
                        )}

                        <div className="flex items-center gap-2 rounded-md border border-border bg-card px-2.5 py-1.5">
                            <Switch
                                id="opname-uncounted-only"
                                checked={uncountedOnly}
                                onCheckedChange={onUncountedOnlyChange}
                            />
                            <Label htmlFor="opname-uncounted-only" className="cursor-pointer text-xs font-semibold">
                                Belum dihitung
                            </Label>
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        {onOpenAdd && <Button type="button" variant="outline" size="sm" onClick={onOpenAdd}>Tambah barang</Button>}
                        <Can perm={PERMISSIONS.warehouse.opnameWrite}>
                            {canDownloadTemplate && (
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    disabled={isDownloadingTemplate}
                                    onClick={onDownloadTemplate}
                                    className="font-bold"
                                >
                                    {isDownloadingTemplate ? (
                                        <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                                    ) : (
                                        <Download className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                                    )}
                                    Unduh template
                                </Button>
                            )}
                        </Can>
                        <Can perm={PERMISSIONS.warehouse.opnameWrite}>
                            {canEditCount && !correctionMode && (
                                <>
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        onClick={onOpenUpload}
                                        className="font-bold"
                                    >
                                        <Upload className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                                        Upload CSV
                                    </Button>
                                    {!returnedRound && <Button
                                        type="button"
                                        variant="success"
                                        size="sm"
                                        disabled={dirtyCount === 0 || isSavingCounts}
                                        onClick={onSaveCounts}
                                        className="font-bold"
                                    >
                                        {isSavingCounts ? (
                                            <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                                        ) : (
                                            <Save className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                                        )}
                                        {isSavingCounts
                                            ? "Menyimpan..."
                                            : dirtyCount > 0
                                              ? `Simpan hitungan (${dirtyCount})`
                                              : "Simpan hitungan"}
                                    </Button>}
                                </>
                            )}
                        </Can>
                    </div>
                </div>
            </CardHeader>

            <CardContent className="p-4 md:p-6">
                {isError ? (
                    <Alert variant="destructive">
                        <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                        <AlertTitle>Gagal memuat daftar item</AlertTitle>
                        <AlertDescription className="flex items-center justify-between gap-2">
                            <span>Daftar item stock opname gagal dimuat. Coba lagi.</span>
                            <Button variant="outline" size="xs" onClick={onRetry}>
                                Coba lagi
                            </Button>
                        </AlertDescription>
                    </Alert>
                ) : isLoading ? (
                    <TableSkeleton />
                ) : items.length === 0 ? (
                    <p className="py-10 text-center text-sm font-medium text-muted-foreground">
                        {search || outsideOnly || uncountedOnly || extremeOnly
                            ? "Tidak ada item yang cocok dengan filter."
                            : isItem ? "Belum ada barang di opname ini." : "Belum ada item pada stock opname ini."}
                    </p>
                ) : (
                    <div className="flex flex-col gap-3">
                        <StockOpnameCountContext.Provider value={countContextValue}>
                            <DataTable
                                tableId={`stock-opname-items-${slug}`}
                                columns={columns}
                                data={items}
                                page={1}
                                pageSize={Math.max(items.length, 100)}
                                total={total}
                                onPageChange={() => {}}
                                onPageSizeChange={() => {}}
                                showPagination={false}
                                virtualize
                                getRowId={(row) => row.id}
                            />
                        </StockOpnameCountContext.Provider>
                        <div
                            aria-live="polite"
                            className="flex flex-col items-center justify-between gap-2 border-t border-border pt-3 sm:flex-row"
                        >
                            <p className="text-xs text-muted-foreground tabular-nums">
                                Menampilkan {items.length} dari {total} item
                            </p>
                            {hitPageCap ? (
                                <p className="text-xs font-medium text-warning">
                                    Batas muat halaman tercapai. Gunakan pencarian atau filter untuk mempersempit item.
                                </p>
                            ) : (
                                hasNextPage && (
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        disabled={isFetchingNextPage}
                                        onClick={onLoadMore}
                                    >
                                        {isFetchingNextPage ? (
                                            <>
                                                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                                                Memuat...
                                            </>
                                        ) : (
                                            "Muat lagi"
                                        )}
                                    </Button>
                                )
                            )}
                        </div>
                    </div>
                )}
            </CardContent>
        </Card>
    );
}
