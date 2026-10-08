import { useEffect, useRef, useState, useMemo } from "react";
import {
    type ColumnDef,
    getCoreRowModel,
    getExpandedRowModel,
    type ExpandedState,
    type OnChangeFn,
    useReactTable,
    type VisibilityState,
    type RowSelectionState,
    type Updater,
    type ColumnOrderState,
} from "@tanstack/react-table";
import { ArrowRightLeft as SwipeIcon } from "lucide-react";

import { Checkbox } from "@/components/ui/checkbox";

import { ColumnSettings } from "./column-settings";
import { DataTableGrid } from "./data-table-grid";
import { normalizePinning } from "./column-pinning";
import { useColumnPinning, usePinnedColumnLayout } from "./use-column-pinning";
import { DataTablePagination } from "./data-table-pagination";
import { useLocalStorage } from "@/hooks/use-local-storage";

interface DataTableProps<TData, TValue> {
    tableId?: string;
    columns: ColumnDef<TData, TValue>[];
    data: TData[];
    page: number;
    pageSize: number;
    total: number;
    onPageChange: (page: number) => void;
    onPageSizeChange: (size: number) => void;
    pageLength?: number[];
    state?: {
        columnVisibility?: VisibilityState;
    };
    onColumnVisibilityChange?: OnChangeFn<VisibilityState>;
    enableMultiSelect?: boolean;
    getRowId?: (row: TData, index: number, parent?: unknown) => string;
    rowSelection?: RowSelectionState;
    onRowSelectionChange?: (updater: Updater<RowSelectionState>) => void;
    sorting?: { id: string; desc: boolean } | null;
    onSortingChange?: (id: string, desc: boolean) => void;
    columnOrder?: ColumnOrderState;
    onColumnOrderChange?: (order: ColumnOrderState) => void;
    /** Actual rendered column order after visibility, reordering and pinning. */
    onVisibleColumnIdsChange?: (ids: string[]) => void;
    enableReorder?: boolean;
    persistState?: boolean;
    selectedCount?: number;
    renderSelectedActions?: (selectedRows: TData[]) => React.ReactNode;
    /** When provided, table enables row expansion. Function returns React node to render
     *  beneath the row when expanded. Backward-compatible: omitting keeps default behavior. */
    renderSubComponent?: (row: TData) => React.ReactNode;
    showFooter?: boolean;
    stickyFirstColumn?: boolean;
}

const isColumnOrderState = (value: unknown): value is ColumnOrderState =>
    Array.isArray(value) && value.every((columnId) => typeof columnId === "string");

const isVisibilityState = (value: unknown): value is VisibilityState =>
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    Object.values(value).every((isVisible) => typeof isVisible === "boolean");

export function DataTable<TData, TValue>({
    tableId,
    columns: userColumns,
    data,
    page,
    pageSize,
    total,
    onPageChange,
    onPageSizeChange,
    state: externalState,
    onColumnVisibilityChange: externalOnColumnVisibilityChange,
    pageLength,
    enableMultiSelect = false,
    getRowId,
    rowSelection: controlledRowSelection,
    onRowSelectionChange,
    sorting,
    onSortingChange,
    enableReorder = true,
    persistState = true,
    renderSelectedActions,
    selectedCount,
    renderSubComponent,
    onVisibleColumnIdsChange,
    showFooter = false,
    stickyFirstColumn = false,
}: DataTableProps<TData, TValue>) {
    const { pinning, isReady: pinningReady, setPinning, reset: resetPinning } = useColumnPinning(tableId, persistState);
    const containerRef = useRef<HTMLDivElement>(null);
    const [isOverflowing, setIsOverflowing] = useState(false);
    const [internalRowSelection, setInternalRowSelection] = useState<RowSelectionState>({});
    const [expanded, setExpanded] = useState<ExpandedState>({});

    const fallbackId = useRef(Math.random().toString(36).substring(7)).current;

    // Persistence
    const [persistedVisibility, setPersistedVisibility] = persistState
        ? useLocalStorage<VisibilityState>(
              tableId ? `${tableId}-visibility` : `unpersisted-vis-${fallbackId}`,
              externalState?.columnVisibility || {},
              isVisibilityState,
          )
        : [{} as VisibilityState, () => {}];
    const [persistedOrder, setPersistedOrder] = persistState
        ? useLocalStorage<ColumnOrderState>(
              tableId ? `${tableId}-order` : `unpersisted-ord-${fallbackId}`,
              [],
              isColumnOrderState,
          )
        : [[] as ColumnOrderState, () => {}];

    const [columnVisibility, setColumnVisibility] = useState<VisibilityState>(persistedVisibility);
    // Keep 'select' pinned to the front; user may have a persisted order with it elsewhere
    const [columnOrder, setColumnOrder] = useState<ColumnOrderState>(() => {
        const base = enableReorder ? persistedOrder : [];
        const withoutSelect = base.filter((id) => id !== "select");
        return base.includes("select") ? ["select", ...withoutSelect] : base;
    });

    // Sync with persistence ONLY if fully controlled by parent
    useEffect(() => {
        if (externalState?.columnVisibility !== undefined && externalOnColumnVisibilityChange) {
            setColumnVisibility(externalState.columnVisibility);
        }
    }, [externalState?.columnVisibility, externalOnColumnVisibilityChange]);

    useEffect(() => {
        if (tableId) {
            setPersistedVisibility(columnVisibility);
        }
    }, [columnVisibility, tableId]);

    useEffect(() => {
        if (tableId && enableReorder) {
            setPersistedOrder(columnOrder);
        }
    }, [columnOrder, tableId, enableReorder]);

    const totalPages = Math.max(1, Math.ceil(total / pageSize));

    const rowSelection =
        controlledRowSelection !== undefined ? controlledRowSelection : internalRowSelection;
    const effectiveSelectedCount = selectedCount ?? Object.values(rowSelection).filter((selected) => selected === true).length;
    const setRowSelection = onRowSelectionChange ?? setInternalRowSelection;

    const columns = useMemo(() => {
        let baseColumns = [...userColumns];

        // If multi-select is disabled, ensure no 'select' column exists
        if (!enableMultiSelect) {
            return baseColumns.filter((col) => col.id !== "select");
        }

        // Prevent duplicate 'select' column if it already exists in userColumns
        const hasSelectColumn = baseColumns.some((col) => col.id === "select");
        if (hasSelectColumn) return baseColumns;

        const selectColumn: ColumnDef<TData, unknown> = {
            id: "select",
            header: ({ table }) => (
                <Checkbox
                    checked={
                        table.getIsAllPageRowsSelected()
                            ? true
                            : table.getIsSomePageRowsSelected()
                              ? "indeterminate"
                              : false
                    }
                    onCheckedChange={(value) => table.toggleAllPageRowsSelected(!!value)}
                    aria-label="Select all"
                    className="translate-y-[2px]"
                />
            ),
            cell: ({ row }) => (
                <Checkbox
                    checked={row.getIsSelected()}
                    onCheckedChange={(value) => row.toggleSelected(!!value)}
                    aria-label="Select row"
                    className="translate-y-[2px]"
                />
            ),
            enableSorting: false,
            enableHiding: false,
        };

        return [selectColumn, ...baseColumns];
    }, [userColumns, enableMultiSelect]);

    const table = useReactTable({
        data,
        columns,
        manualPagination: true,
        manualSorting: true,
        pageCount: totalPages,
        state: {
            pagination: { pageIndex: page - 1, pageSize },
            columnVisibility,
            columnOrder,
            columnPinning: pinning,
            rowSelection,
            sorting: sorting ? [{ id: sorting.id, desc: sorting.desc }] : [],
            ...(renderSubComponent && { expanded }),
        },
        ...(renderSubComponent && {
            onExpandedChange: setExpanded,
            getRowCanExpand: () => true,
            getExpandedRowModel: getExpandedRowModel(),
        }),
        onColumnPinningChange: setPinning,
        enableRowSelection: enableMultiSelect,
        onRowSelectionChange: setRowSelection,
        onSortingChange: (updater) => {
            const next =
                typeof updater === "function"
                    ? updater(sorting ? [{ id: sorting.id, desc: sorting.desc }] : [])
                    : updater;
            if (next.length > 0) {
                onSortingChange?.(next[0].id, next[0].desc);
            } else {
                // If sorting cleared
                onSortingChange?.("", false);
            }
        },
        onColumnVisibilityChange: (updater) => {
            const next = typeof updater === "function" ? updater(columnVisibility) : updater;
            setColumnVisibility(next);
            externalOnColumnVisibilityChange?.(updater);
        },
        onColumnOrderChange: (updater) => {
            setColumnOrder((prev) => {
                const next = typeof updater === "function" ? updater(prev) : updater;
                const withoutSelect = next.filter((id) => id !== "select");
                return next.includes("select") ? ["select", ...withoutSelect] : next;
            });
        },
        getRowId,
        onPaginationChange: (updater) => {
            const next =
                typeof updater === "function" ? updater(table.getState().pagination) : updater;
            if (next.pageIndex !== page - 1) onPageChange(next.pageIndex + 1);
            if (next.pageSize !== pageSize) onPageSizeChange(next.pageSize);
        },
        getCoreRowModel: getCoreRowModel(),
    });

    const normalizedPinning = normalizePinning(pinning, table.getAllLeafColumns().map((column) => column.id), enableMultiSelect);
    table.setOptions((options) => ({ ...options, state: { ...options.state, columnPinning: normalizedPinning } }));
    const pinSignature = JSON.stringify(normalizedPinning);
    useEffect(() => { if (pinningReady) setPinning(normalizedPinning); }, [pinSignature, setPinning, pinningReady]);
    const layoutRevision = JSON.stringify([columnOrder, columnVisibility, page]);
    const visibleColumnIds = table.getHeaderGroups().at(-1)?.headers.map((header) => header.column.id) ?? [];
    const visibleColumnSignature = visibleColumnIds.join("|");
    useEffect(() => {
        onVisibleColumnIdsChange?.(visibleColumnIds);
    }, [visibleColumnSignature, onVisibleColumnIdsChange]);
    usePinnedColumnLayout(containerRef, normalizedPinning, layoutRevision, data);

    useEffect(() => {
        if (!containerRef.current) return;
        const { scrollWidth, clientWidth } = containerRef.current;
        setIsOverflowing(scrollWidth > clientWidth);
    }, [data, columns, columnVisibility]);

    // Synchronize column order with actual columns (handling added/removed columns like 'select')
    useEffect(() => {
        const allColumnIds = table.getAllLeafColumns().map((c) => c.id);

        setColumnOrder((prevOrder) => {
            // Filter out stale IDs
            const filteredOrder = prevOrder.filter((id) => allColumnIds.includes(id));

            // Find missing IDs
            const missingIds = allColumnIds.filter((id) => !filteredOrder.includes(id));

            // If nothing changed, return previous state
            if (
                missingIds.length === 0 &&
                filteredOrder.length === prevOrder.length &&
                prevOrder.length > 0
            ) {
                return prevOrder;
            }

            // If prevOrder was empty, just use all identifiers
            if (prevOrder.length === 0) return allColumnIds;

            // Otherwise, construct new order
            let newOrder = [...filteredOrder];

            // If 'select' is missing and should be there, put it at the start
            if (missingIds.includes("select")) {
                newOrder = ["select", ...newOrder];
            }

            // Add remaining missing IDs at the end
            missingIds
                .filter((id) => id !== "select")
                .forEach((id) => {
                    if (!newOrder.includes(id)) newOrder.push(id);
                });

            return newOrder;
        });
    }, [columns, enableMultiSelect]);

    return (
        <div className="flex flex-col gap-3 w-full">
            <div className="flex items-center justify-between px-1">
                <div className="flex items-center gap-2">
                    {isOverflowing && (
                        <div className="flex items-center gap-2 lg:hidden">
                            <div className="flex items-center justify-center bg-primary/10 text-primary rounded p-1 animate-pulse">
                                <SwipeIcon size={12} />
                            </div>
                            <span className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider">
                                Geser horizontal
                            </span>
                        </div>
                    )}
                </div>

                <ColumnSettings table={table} columnOrder={columnOrder} enableReorder={enableReorder}
                    onOrderChange={setColumnOrder} onResetPinning={resetPinning} />
            </div>

            {/* MAIN TABLE CONTAINER */}
            <div className="relative overflow-hidden rounded border border-border bg-card shadow-sm">
                {/* Floating Selection toolbar */}
                {renderSelectedActions && effectiveSelectedCount > 0 && (
                    <div className="absolute left-14 top-16 z-50 animate-in fade-in slide-in-from-left-4 duration-300 pointer-events-none">
                        <div className="flex items-center gap-2 bg-card/95 backdrop-blur-sm border shadow-2xl rounded-2xl p-2 px-4 pointer-events-auto ring-1 ring-foreground/5">
                            <div className="flex items-center gap-3 pr-3 border-r">
                                <div className="size-6 bg-primary/10 text-primary rounded-lg flex items-center justify-center font-black text-[10px]">
                                    {effectiveSelectedCount}
                                </div>
                                <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest whitespace-nowrap">
                                    Terpilih
                                </span>
                            </div>
                            <div className="flex items-center gap-1">
                                {renderSelectedActions(
                                    table.getSelectedRowModel().rows.map((r) => r.original)
                                )}
                            </div>
                        </div>
                    </div>
                )}

                <div
                    ref={containerRef}
                    className="overflow-auto max-h-[600px] scrollbar-thin scrollbar-thumb-border"
                >
                    <DataTableGrid table={table} columnOrder={columnOrder} enableReorder={enableReorder}
                        setColumnOrder={setColumnOrder} renderSubComponent={renderSubComponent}
                        showFooter={showFooter} stickyFirstColumn={stickyFirstColumn} />
                </div>
            </div>

            <DataTablePagination
                page={page}
                take={pageSize}
                total={total}
                pageLength={pageLength}
                onPageChange={onPageChange}
                onPageSizeChange={onPageSizeChange}
            />
        </div>
    );
}
