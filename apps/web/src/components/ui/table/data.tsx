import { listPageCount } from "@erp/shared/lib/boundary";
import { Button } from "@/components/ui/button";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useId, useEffect, useRef, useState, useMemo } from "react";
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
import { measureElement as measureVirtualRow, useVirtualizer } from "@tanstack/react-virtual";
import { ArrowRightLeft as SwipeIcon } from "lucide-react";

import { Checkbox } from "@/components/ui/checkbox";

import { ColumnSettings } from "./column-settings";
import { DataTableGrid } from "./data-table-grid";
import { useCenterScroll } from "./use-center-scroll";
import { useColumnMotion } from "./use-column-motion";
import { fitColumnPins, type MoveColumn, normalizePinning, type PinPreference } from "./column-pinning";
import { useCenterMeasurements, useColumnPinning, usePinnedColumnLayout } from "./use-column-pinning";
import { DataTablePagination } from "./data-table-pagination";
import { LoadMoreStatus, type LoadMoreState } from "./load-more-status";
import { useLoadMoreSentinel } from "./use-load-more-sentinel";
import { useLocalStorage } from "@/hooks/use-local-storage";

interface DataTableProps<TData, TValue> {
    tableId?: string;
    columns: ColumnDef<TData, TValue>[];
    data: TData[];
    page: number;
    pageSize: number;
    pageSizeLabel?: string;
    total: number;
    totalCapped?: boolean;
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
    /** Visible columns for reports after visibility, reordering and pinning. */
    onVisibleColumnIdsChange?: (ids: string[]) => void;
    /** Render the table toolbar with its existing column settings control. */
    renderToolbar?: (columnSettings: React.ReactNode, resetColumns: () => void) => React.ReactNode;
    enableReorder?: boolean;
    persistState?: boolean;
    /** Fixed anchors around a scrollable center. */
    centerPins?: PinPreference;
    /** Display flat columns in this order until customized. Reports retain the declared order. */
    defaultDisplayOrder?: readonly string[];
    alternateBody?: React.ReactNode;
    /** Removable pins for first use and reset. Pass a module constant. */
    defaultPinning?: PinPreference;
    selectedCount?: number;
    renderSelectedActions?: (selectedRows: TData[]) => React.ReactNode;
    /** When provided, table enables row expansion. Function returns React node to render
     *  beneath the row when expanded. Backward-compatible: omitting keeps default behavior. */
    renderSubComponent?: (row: TData) => React.ReactNode;
    showFooter?: boolean;
    showPagination?: boolean;
    stickyFirstColumn?: boolean;
    /** Render only the rows inside the scroll viewport (default on). Ignored with `renderSubComponent`. */
    virtualize?: boolean;
    /** Collapse the minimum scroll viewport height for compact tables. */
    fitContent?: boolean;
    /**
     * Infinite list: renders the counter, the busy text and a fallback button as the last row inside
     * the scroll container, and loads the next page when that row nears the view. Pair with `showPagination={false}`.
     */
    loadMore?: LoadMoreState;
}

/** Row height estimate until the first row is measured; then that height estimates unseen rows. */
const VIRTUAL_ROW_ESTIMATE = 41;
/** Matches the scroll container's 600px upper bound so the first render already shows a window of rows. */
const VIRTUAL_INITIAL_RECT = { width: 0, height: 600 };

const isColumnOrderState = (value: unknown): value is ColumnOrderState =>
    Array.isArray(value) && value.every((columnId) => typeof columnId === "string");

const isVisibilityState = (value: unknown): value is VisibilityState =>
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    Object.values(value).every((isVisible) => typeof isVisible === "boolean");

/** Keep 'select' pinned to the front of any column order. */
const withSelectFirst = (order: ColumnOrderState): ColumnOrderState =>
    order.includes("select") ? ["select", ...order.filter((id) => id !== "select")] : order;

/** Remounts per tableId so each table starts from its own saved preferences. */
export function DataTable<TData, TValue>(props: DataTableProps<TData, TValue>) {
    return <DataTableView key={props.tableId} {...props} />;
}

function DataTableView<TData, TValue>({
    tableId,
    columns: userColumns,
    data,
    page,
    pageSize,
    pageSizeLabel,
    total,
    totalCapped,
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
    renderToolbar,
    enableReorder = true,
    persistState = true,
    centerPins, defaultDisplayOrder, alternateBody, defaultPinning,
    renderSelectedActions,
    selectedCount,
    renderSubComponent,
    onVisibleColumnIdsChange,
    showFooter = false,
    showPagination = true,
    stickyFirstColumn = false,
    virtualize = true,
    fitContent = false,
    loadMore,
}: DataTableProps<TData, TValue>) {
    const { pinning, isReady: pinningReady, setPinning, reset: resetPinning } = useColumnPinning(tableId, persistState, defaultPinning);
    const scrollSurface = useRef<HTMLDivElement>(null);
    const containerRef = useRef<HTMLDivElement>(null);
    const sentinelRef = useRef<HTMLDivElement>(null);
    const [isOverflowing, setIsOverflowing] = useState(false);
    const [internalRowSelection, setInternalRowSelection] = useState<RowSelectionState>({});
    const [expanded, setExpanded] = useState<ExpandedState>({});

    const scrollBoxId = useId();
    const fallbackId = useRef(Math.random().toString(36).substring(7)).current;

    // Persistence
    const [persistedVisibility, setPersistedVisibility] = persistState
        ? useLocalStorage<VisibilityState>(
              tableId ? `${tableId}-visibility` : `unpersisted-vis-${fallbackId}`,
              externalState?.columnVisibility || {},
              isVisibilityState,
          )
        : [{} as VisibilityState, () => {}];
    const [localOrder, setLocalOrder] = useState<ColumnOrderState>([]);
    // The saved order may hold ids of columns not rendered yet (data-driven columns);
    // `columnOrder` is its projection onto the current columns.
    const [savedOrder, setSavedOrder] = persistState
        ? useLocalStorage<ColumnOrderState>(
              tableId ? `${tableId}-order` : `unpersisted-ord-${fallbackId}`,
              [],
              isColumnOrderState,
          )
        : [localOrder, setLocalOrder];

    const [columnVisibility, setColumnVisibility] = useState<VisibilityState>(persistedVisibility);
    const [columnOrder, setColumnOrder] = useState<ColumnOrderState>(() => withSelectFirst(enableReorder ? savedOrder : []));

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

    const totalPages = listPageCount(total, pageSize);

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

    // User reorder: saved ids of columns not rendered right now stay in the saved order.
    const updateColumnOrder = (updater: Updater<ColumnOrderState>) => {
        const next = withSelectFirst(typeof updater === "function" ? updater(columnOrder) : updater);
        setColumnOrder(next);
        if (enableReorder) setSavedOrder([...next, ...savedOrder.filter((id) => !next.includes(id))]);
    };

    // A saved layout can predate required columns. Keep them available in the grid.
    const requiredIds = centerPins && [...centerPins.left, ...centerPins.right,
        ...columns.flatMap(column => column.id && column.enableHiding === false ? [column.id] : [])];
    const table = useReactTable({
        data,
        columns,
        manualPagination: true,
        manualSorting: true,
        pageCount: totalPages,
        state: {
            pagination: { pageIndex: page - 1, pageSize },
            columnVisibility: requiredIds ? {...columnVisibility, ...Object.fromEntries(requiredIds.map(id => [id,true]))} : columnVisibility,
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
        onColumnOrderChange: updateColumnOrder,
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
    const size = useCenterMeasurements(containerRef, !!centerPins && !alternateBody,
        JSON.stringify([columnOrder, columnVisibility, normalizedPinning]), data);
    useCenterScroll(scrollSurface, containerRef, centerPins && !alternateBody ? size.overflow : 0);
    const pins = centerPins ? fitColumnPins(normalizedPinning, centerPins, size.widths, size.width) : normalizedPinning;
    table.setOptions((options) => ({ ...options, state: { ...options.state, columnPinning: pins } }));
    const [warning, setWarning] = useState("");
    const move: MoveColumn | undefined = centerPins ? (id, side, target) => {
        const order = table.getAllLeafColumns().map(column => column.id);
        const fixed = [...centerPins.left, ...centerPins.right];
        if (fixed.includes(id)) return;
        const siblings = table.getVisibleLeafColumns().filter(column => !fixed.includes(column.id) && column.getIsPinned() === side);
        const neighbor = typeof target === "number" ? siblings[siblings.findIndex(col => col.id === id) + target]?.id : target;
        if (typeof target === "number" && !neighbor) return;
        const next = order.filter(key => key !== id);
        next.splice(neighbor ? order.indexOf(neighbor) : side === "right" ? 0 : next.length, 0, id);
        const proposed = {left: pinning.left.filter(key => key !== id), right: pinning.right.filter(key => key !== id)};
        if (side) proposed[side].push(id);
        const fit = fitColumnPins(normalizePinning(proposed, next, enableMultiSelect), centerPins, size.widths, size.width);
        const remaining = [...fit.left, ...fit.right];
        if (side && (!remaining.includes(id) || [...pins.left, ...pins.right].some(key => !remaining.includes(key)))) {
            setWarning("Ruang tengah minimal 200 px. Lepas pin lain terlebih dahulu.");
            return;
        }
        motion.capture();
        setWarning("");
        if (neighbor) updateColumnOrder(next);
        setPinning(proposed);
    } : undefined;
    const pinSignature = JSON.stringify(normalizedPinning);
    // Persist the normalized pins, keeping saved pins of columns not rendered yet.
    useEffect(() => {
        if (!pinningReady) return;
        const leafIds = new Set(table.getAllLeafColumns().map((column) => column.id));
        setPinning((saved) => ({
            left: [...normalizedPinning.left, ...(saved.left ?? []).filter((id) => !leafIds.has(id))],
            right: [...normalizedPinning.right, ...(saved.right ?? []).filter((id) => !leafIds.has(id))],
        }));
    }, [pinSignature, setPinning, pinningReady]);
    const rows = table.getRowModel().rows;
    const measuredRowHeight = useRef<number | undefined>(undefined);
    const rowVirtualizer = useVirtualizer({
        count: virtualize && !renderSubComponent ? rows.length : 0,
        getScrollElement: () => containerRef.current,
        estimateSize: () => measuredRowHeight.current ?? VIRTUAL_ROW_ESTIMATE,
        measureElement: (element, entry, instance) => {
            const height = measureVirtualRow(element, entry, instance);
            if (height > 0) measuredRowHeight.current ??= height;
            return height;
        },
        initialRect: VIRTUAL_INITIAL_RECT,
        overscan: 10,
    });
    const virtualItems = rowVirtualizer.getVirtualItems();
    // A container without measured height (e.g. hidden) yields no items: render every row instead.
    const isVirtual = virtualItems.length > 0;
    const virtualRows = isVirtual ? {
        items: virtualItems,
        paddingTop: virtualItems[0]?.start ?? 0,
        paddingBottom: rowVirtualizer.getTotalSize() - (virtualItems.at(-1)?.end ?? 0),
        measureElement: rowVirtualizer.measureElement,
    } : undefined;
    // Pin offsets are written per cell, so newly rendered virtual rows need a re-measure.
    const virtualRange = isVirtual ? `${virtualItems[0]?.index ?? 0}-${virtualItems.at(-1)?.index ?? 0}` : "";
    const layoutRevision = JSON.stringify([columnOrder, columnVisibility, page, virtualRange, !!alternateBody]);
    const renderedIds = table.getHeaderGroups().at(-1)?.headers.map((header) => header.column.id) ?? [];
    let visibleColumnIds = renderedIds;
    if (defaultDisplayOrder && centerPins) {
        // The grid can force controls visible or temporarily suspend pins. Reports use saved preferences.
        const reportFields = (id: string) => table.getColumn(id)?.columnDef.meta?.reportColumnIds;
        const visible = (id: string) => renderedIds.includes(id) && (columnVisibility[id] !== false || !!reportFields(id));
        const ordered = savedOrder.length ? table.getAllLeafColumns() : columns;
        const base = ordered.flatMap(column => column.id && visible(column.id) ? [column.id] : []);
        const fixed = new Set([...centerPins.left, ...centerPins.right]);
        const optional = (id: string) => !fixed.has(id) && visible(id);
        // Optional pins follow screen order. Without a saved order, keep the other fields in staging order.
        const left = [...centerPins.left.filter(visible), ...normalizedPinning.left.filter(optional)];
        const right = normalizedPinning.right.filter(id => optional(id) && (savedOrder.length || !defaultPinning?.right.includes(id)));
        if (savedOrder.length) right.push(...centerPins.right.filter(visible));
        const moved = new Set([...left, ...right]);
        visibleColumnIds = [...left, ...base.filter(id => !moved.has(id)), ...right].flatMap(id =>
            reportFields(id)?.filter(field => columnVisibility[field] !== false) ?? [id]);
    }
    const visibleColumnSignature = visibleColumnIds.join("|");
    useEffect(() => {
        onVisibleColumnIdsChange?.(visibleColumnIds);
    }, [visibleColumnSignature, onVisibleColumnIdsChange]);
    usePinnedColumnLayout(containerRef, pins, layoutRevision, data);
    const motion = useColumnMotion(containerRef);
    useLoadMoreSentinel({
        sentinelRef,
        rootRef: containerRef,
        enabled: Boolean(loadMore?.hasNextPage) && !loadMore?.isFetchingNextPage,
        loadedCount: data.length,
        onLoadMore: loadMore?.onLoadMore ?? (() => {}),
    });

    useEffect(() => {
        if (!containerRef.current) return;
        const { scrollWidth, clientWidth } = containerRef.current;
        setIsOverflowing(scrollWidth > clientWidth);
    }, [data, columns, columnVisibility]);

    // Project the saved order onto the actual columns (handling added/removed columns like 'select');
    // columns without a saved position are appended. Never writes back, so late columns keep their place.
    useEffect(() => {
        const allColumnIds = table.getAllLeafColumns().map((c) => c.id);
        const preferred = savedOrder.length ? savedOrder : defaultDisplayOrder ?? [];
        const base = enableReorder ? preferred.filter((id) => allColumnIds.includes(id)) : [];
        const next = withSelectFirst([...base, ...allColumnIds.filter((id) => !base.includes(id))]);
        setColumnOrder((prevOrder) => (prevOrder.join("\u0000") === next.join("\u0000") ? prevOrder : next));
    }, [columns, enableMultiSelect, enableReorder, savedOrder, defaultDisplayOrder]);

    const resetColumns = () => {
        if (centerPins) {
            setColumnOrder([]);
            setSavedOrder([]);
            setWarning("");
            if (containerRef.current) containerRef.current.scrollLeft = 0;
        } else {
            updateColumnOrder(table.getAllLeafColumns().map(column => column.id));
        }
        // Uncontrolled tables can supply defaults per tableId. Controlled tables own the live visibility.
        if (externalOnColumnVisibilityChange) table.resetColumnVisibility();
        else table.setColumnVisibility(externalState?.columnVisibility ?? {});
        resetPinning();
    };
    const columnSettings = (
        <ColumnSettings table={table} columnOrder={columnOrder} enableReorder={enableReorder}
            compactTrigger={Boolean(renderToolbar)}
            onOrderChange={updateColumnOrder} onReset={resetColumns} />
    );
    const scrollHint = !centerPins && isOverflowing && (
        <div className="flex items-center gap-2 lg:hidden">
            <div className="flex items-center justify-center bg-primary/10 text-primary rounded p-1 animate-pulse">
                <SwipeIcon size={12} />
            </div>
            <span className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider">
                Geser horizontal
            </span>
        </div>
    );

    return (
        <div className="flex flex-col gap-3 w-full">
            {renderToolbar ? (
                <>
                    {renderToolbar(columnSettings, resetColumns)}
                    {scrollHint}
                </>
            ) : (
                <div className="flex items-center justify-between px-1">
                    <div className="flex items-center gap-2">{scrollHint}</div>
                    {columnSettings}
                </div>
            )}

            {warning && <p role="status" className="text-sm text-warning">{warning}</p>}
            {alternateBody ?? (
            <div ref={scrollSurface} className="relative isolate overflow-hidden rounded border border-border bg-card shadow-sm">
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
                    id={centerPins ? scrollBoxId : undefined}
                    // Short or landscape viewports: cap the box below the visible height so the footer and pagination stay reachable.
                    className={`overflow-auto max-h-[min(600px,calc(100dvh-14rem))] ${fitContent ? "" : "min-h-56"} ${centerPins ? "overscroll-x-contain data-[panning]:cursor-grabbing data-[panning]:select-none [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" : "scrollbar-thin scrollbar-thumb-border"}`}
                >
                    <DataTableGrid move={move} preview={motion.preview} table={table} columnOrder={columnOrder} enableReorder={enableReorder}
                        setColumnOrder={updateColumnOrder} renderSubComponent={renderSubComponent}
                        showFooter={showFooter} stickyFirstColumn={stickyFirstColumn} virtualRows={virtualRows} />
                    {loadMore && (
                        <LoadMoreStatus {...loadMore} loaded={data.length} sentinelRef={sentinelRef}
                            className="sticky left-0 w-full border-t border-border bg-card" />
                    )}
                </div>
                {centerPins && <VerticalCue box={containerRef}/>}
                {centerPins && size.overflow > 0 && <CenterRail controls={scrollBoxId} box={containerRef} pins={pins} size={size}/>}
            </div>)}

            {showPagination && (
                <DataTablePagination
                    page={page}
                    take={pageSize}
                    pageSizeLabel={pageSizeLabel}
                    total={total}
                    totalCapped={totalCapped}
                    pageLength={pageLength}
                    onPageChange={onPageChange}
                    onPageSizeChange={onPageSizeChange}
                />
            )}
        </div>
    );
}

function VerticalCue({box}: {box: React.RefObject<HTMLDivElement | null>}) {
    const thumb = useRef<HTMLDivElement>(null);
    useEffect(() => {
        const el = box.current;
        const cue = thumb.current;
        if (!el || !cue) return;
        const sync = () => {
            const ratio = el.clientHeight / el.scrollHeight;
            cue.hidden = !(ratio < 1);
            cue.style.height = `${el.clientHeight * ratio}px`;
            cue.style.top = `${el.scrollTop * ratio}px`;
        };
        sync();
        const observer = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(sync);
        observer?.observe(el);
        if (el.firstElementChild) observer?.observe(el.firstElementChild);
        el.addEventListener("scroll", sync);
        return () => { observer?.disconnect(); el.removeEventListener("scroll", sync); };
    }, [box]);
    return <div ref={thumb} aria-hidden className="pointer-events-none absolute right-0 z-30 w-1 rounded-full bg-muted-foreground/60"/>;
}

function CenterRail({ controls, box, pins, size }: {
    controls: string;
    box: React.RefObject<HTMLDivElement | null>; pins: PinPreference; size: ReturnType<typeof useCenterMeasurements>;
}) {
    const [offset, setOffset] = useState(0);
    useEffect(() => {
        const el = box.current;
        if (!el) return;
        const sync = () => setOffset(el.scrollLeft);
        sync();
        el.addEventListener("scroll", sync);
        return () => el.removeEventListener("scroll", sync);
    }, [box, size]);
    const sum = (keys: string[]) => keys.reduce((w, key) => w + (size.widths.get(key) ?? 0), 0);
    const marginLeft = sum(pins.left);
    const marginRight = sum(pins.right);
    const width = size.width - marginLeft - marginRight;
    const thumb = Math.min(.9, Math.max(.1, width / (width + size.overflow)));
    const scroll = (value: number) => { if (box.current) box.current.scrollLeft = Math.max(0, Math.min(size.overflow, value)); };
    const seek = (event: React.PointerEvent<HTMLDivElement>) => {
        const rect = event.currentTarget.getBoundingClientRect();
        scroll(((event.clientX - rect.left) / rect.width - thumb / 2) * size.overflow / (1 - thumb));
    };
    return <div style={{marginLeft, marginRight}} className="flex items-center gap-1 px-2">
        <Button size="icon" variant="ghost" className="size-7" aria-label="Gulir ke kiri" onClick={() => scroll(offset - 160)}><ChevronLeft/></Button>
        <div tabIndex={0} role="scrollbar" aria-controls={controls} aria-label="Gulir kolom tengah" aria-orientation="horizontal"
            aria-valuenow={Math.round(offset)} aria-valuemin={0} aria-valuemax={size.overflow}
            className="flex h-7 flex-1 touch-none cursor-pointer items-center focus-visible:ring-2 focus-visible:ring-ring"
            onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); seek(e); }}
            onPointerMove={e => { if (e.currentTarget.hasPointerCapture(e.pointerId)) seek(e); }}
            onKeyDown={event => {
                const keys: Record<string, number> = {Home: 0, End: size.overflow, ArrowLeft: offset - 80, ArrowRight: offset + 80, PageUp: offset - width, PageDown: offset + width};
                if (event.key in keys) { event.preventDefault(); scroll(keys[event.key]); }
            }}>
            <div className="h-1.5 w-full rounded-full bg-border">
                <div className="h-full rounded-full bg-primary" style={{ width: `${100 * thumb}%`, marginLeft: `${100 * (1 - thumb) * offset / size.overflow}%` }}/>
            </div>
        </div>
        <Button size="icon" variant="ghost" className="size-7" aria-label="Gulir ke kanan" onClick={() => scroll(offset + 160)}><ChevronRight/></Button>
    </div>;
}
