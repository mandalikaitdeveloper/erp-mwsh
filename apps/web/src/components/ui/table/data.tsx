import { useEffect, useRef, useState, useMemo, Fragment } from "react";
import {
    type ColumnDef,
    flexRender,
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
import {
    GripVertical,
    Settings2,
    ChevronDown,
    ArrowUp,
    ArrowDown,
} from "lucide-react";
import { ArrowRightLeft as SwipeIcon, Inbox } from "lucide-react";
import { Reorder } from "framer-motion";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";

import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuTrigger,
    DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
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
    enableReorder?: boolean;
    persistState?: boolean;
    renderSelectedActions?: (selectedRows: TData[]) => React.ReactNode;
    /** When provided, table enables row expansion. Function returns React node to render
     *  beneath the row when expanded. Backward-compatible: omitting keeps default behavior. */
    renderSubComponent?: (row: TData) => React.ReactNode;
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
    renderSubComponent,
}: DataTableProps<TData, TValue>) {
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
            rowSelection,
            sorting: sorting ? [{ id: sorting.id, desc: sorting.desc }] : [],
            ...(renderSubComponent && { expanded }),
        },
        ...(renderSubComponent && {
            onExpandedChange: setExpanded,
            getRowCanExpand: () => true,
            getExpandedRowModel: getExpandedRowModel(),
        }),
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

                {/* Column Settings & Reordering */}
                <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                        <Button
                            variant="outline"
                            size="sm"
                            className="z-1 bg-card text-muted-foreground hover:text-primary transition-all rounded"
                        >
                            <Settings2 className="mr-2 h-4 w-4" />
                            Kolom
                            <ChevronDown className="ml-2 h-3 w-3 opacity-50" />
                        </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent
                        align="end"
                        className="w-64 p-2 z-50 rounded shadow-md border bg-card"
                    >
                        <div className="px-3 py-2 text-[10px] font-bold text-muted-foreground uppercase tracking-widest border-b mb-1">
                            Urutan & Visibilitas
                        </div>
                        <Reorder.Group
                            axis="y"
                            values={columnOrder}
                            onReorder={(newOrder) => {
                                const withoutSelect = newOrder.filter((id) => id !== "select");
                                setColumnOrder(
                                    newOrder.includes("select") ? ["select", ...withoutSelect] : newOrder,
                                );
                            }}
                            className="max-h-[350px] overflow-auto py-1 space-y-0.5"
                        >
                            {columnOrder.map((columnId) => {
                                // Safe lookup to prevent crash
                                const column = table
                                    .getAllLeafColumns()
                                    .find((c) => c.id === columnId);
                                if (!column) return null;
                                const isHidable = column.getCanHide();
                                const header =
                                    typeof column.columnDef.header === "string"
                                        ? column.columnDef.header
                                        : column.id === "select"
                                          ? "Selection"
                                          : column.id || "Action";

                                // Skip select column from reordering in UI if needed, or allow it
                                if (column.id === "select") return null;

                                return (
                                    <Reorder.Item
                                        key={columnId}
                                        value={columnId}
                                        drag={enableReorder ? "y" : false}
                                        className={cn(
                                            "flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-muted transition-colors group",
                                            enableReorder ? "cursor-default" : "cursor-pointer"
                                        )}
                                    >
                                        {enableReorder && (
                                            <div className="cursor-grab active:cursor-grabbing p-1 text-muted-foreground group-hover:text-muted-foreground transition-colors">
                                                <GripVertical className="size-3.5" />
                                            </div>
                                        )}
                                        <div className="flex items-center gap-2 flex-1">
                                            <Checkbox
                                                id={`col-vis-${columnId}`}
                                                checked={column.getIsVisible()}
                                                onCheckedChange={(val) =>
                                                    column.toggleVisibility(!!val)
                                                }
                                                disabled={!isHidable}
                                                className="size-4 rounded border data-[state=checked]:bg-primary data-[state=checked]:border-primary"
                                            />
                                            <label
                                                htmlFor={`col-vis-${columnId}`}
                                                className="text-xs font-semibold text-foreground flex-1 truncate cursor-pointer select-none"
                                            >
                                                {header}
                                            </label>
                                        </div>
                                    </Reorder.Item>
                                );
                            })}
                        </Reorder.Group>
                        <DropdownMenuSeparator className="my-1 bg-muted" />
                        <Button
                            variant="ghost"
                            size="sm"
                            className="w-full text-xs font-semibold text-primary hover:bg-primary/5 rounded-lg py-2 h-auto"
                            onClick={() => {
                                setColumnOrder(table.getAllLeafColumns().map((d) => d.id));
                                setColumnVisibility({});
                            }}
                        >
                            Reset ke Default
                        </Button>
                    </DropdownMenuContent>
                </DropdownMenu>
            </div>

            {/* MAIN TABLE CONTAINER */}
            <div className="relative overflow-hidden rounded border border-border bg-card shadow-sm">
                {/* Floating Selection toolbar */}
                {renderSelectedActions && Object.keys(rowSelection).length > 0 && (
                    <div className="absolute left-14 top-16 z-50 animate-in fade-in slide-in-from-left-4 duration-300 pointer-events-none">
                        <div className="flex items-center gap-2 bg-card/95 backdrop-blur-sm border shadow-2xl rounded-2xl p-2 px-4 pointer-events-auto ring-1 ring-foreground/5">
                            <div className="flex items-center gap-3 pr-3 border-r">
                                <div className="size-6 bg-primary/10 text-primary rounded-lg flex items-center justify-center font-black text-[10px]">
                                    {Object.keys(rowSelection).length}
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
                    <table className="w-full border-collapse border border-border">
                        <thead className="sticky top-0 z-30 bg-card border-b shadow-sm">
                            {table.getHeaderGroups().map((headerGroup) => (
                                <Reorder.Group
                                    key={headerGroup.id}
                                    axis="x"
                                    values={columnOrder}
                                    onReorder={(newOrder) => {
                                        if (!enableReorder) return;
                                        const withoutSelect = newOrder.filter((id) => id !== "select");
                                        setColumnOrder(
                                            newOrder.includes("select") ? ["select", ...withoutSelect] : newOrder,
                                        );
                                    }}
                                    as="tr"
                                >
                                    {headerGroup.headers.map((header, index) => (
                                        <Reorder.Item
                                            key={header.id}
                                            value={header.column.id}
                                            drag={enableReorder && header.column.id !== "select" ? "x" : false}
                                            as="th"
                                            className={cn(
                                                "sticky top-0 whitespace-nowrap px-4 py-3 text-left text-[10px] font-black uppercase tracking-wider",
                                                "border-b border-r border-border bg-muted text-muted-foreground",
                                                "transition-colors duration-200",
                                                enableReorder && "cursor-grab active:cursor-grabbing",
                                                header.column.id === "select" ?
                                                    "w-10 px-2 text-center sticky left-0 z-10 bg-muted" :
                                                    "z-1",
                                                index === 0 && "rounded-tl",
                                                index === headerGroup.headers.length - 1 &&
                                                    "rounded-tr",
                                            )}
                                        >
                                            {header.isPlaceholder ? null : (
                                                <div
                                                    className={cn(
                                                        "flex items-center gap-1",
                                                        header.column.getCanSort() &&
                                                            "cursor-pointer select-none",
                                                    )}
                                                    onClick={header.column.getToggleSortingHandler()}
                                                >
                                                    {flexRender(
                                                        header.column.columnDef.header,
                                                        header.getContext(),
                                                    )}
                                                    {{
                                                        asc: <ArrowUp className="size-3" />,
                                                        desc: <ArrowDown className="size-3" />,
                                                    }[header.column.getIsSorted() as string] ??
                                                        null}
                                                </div>
                                            )}
                                        </Reorder.Item>
                                    ))}
                                </Reorder.Group>
                            ))}
                        </thead>
                        <tbody className="bg-background">
                            {table.getRowModel().rows.length ? (
                                table.getRowModel().rows.map((row) => (
                                    <Fragment key={row.id}>
                                        <tr
                                            className="group transition-colors hover:bg-muted/50"
                                        >
                                            {row.getVisibleCells().map((cell) => (
                                                <td
                                                    key={cell.id}
                                                    className={cn(
                                                        "border-b border-r border-border px-4 py-3 text-[11px] whitespace-nowrap text-foreground/80",
                                                        cell.column.id === "select" ?
                                                            "w-10 px-2 text-center sticky left-0 z-5 bg-card group-hover:bg-muted transition-colors shadow-card" :
                                                            "",
                                                        (cell.column.columnDef.meta as { getCellClassName?: (...args: unknown[]) => string })?.getCellClassName?.(row.original, cell),
                                                    )}
                                                >
                                                    {flexRender(
                                                        cell.column.columnDef.cell,
                                                        cell.getContext(),
                                                    )}
                                                </td>
                                            ))}
                                        </tr>
                                        {renderSubComponent && row.getIsExpanded() && (
                                            <tr>
                                                <td
                                                    colSpan={row.getVisibleCells().length}
                                                    className="border-b border-r border-border bg-muted/50 p-0"
                                                >
                                                    {renderSubComponent(row.original)}
                                                </td>
                                            </tr>
                                        )}
                                    </Fragment>
                                ))
                            ) : (
                                <tr>
                                    <td
                                        colSpan={table.getAllLeafColumns().length}
                                        className="h-40 border-b border-r border-border text-center"
                                    >
                                        <div className="flex flex-col items-center justify-center gap-2 text-muted-foreground">
                                            <Inbox className="h-8 w-8 opacity-30" />
                                            <p className="text-sm font-medium">
                                                Tidak ada data ditemukan.
                                            </p>
                                        </div>
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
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
