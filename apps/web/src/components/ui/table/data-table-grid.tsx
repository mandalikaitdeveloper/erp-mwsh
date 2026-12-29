import type { MoveColumn } from "./column-pinning";
import { useRef, Fragment, memo, useId, type ReactNode } from "react";
import { flexRender, type Cell, type ColumnDef, type ColumnOrderState, type Header, type Row, type RowData, type Table, type Updater } from "@tanstack/react-table";
import type { VirtualItem } from "@tanstack/react-virtual";
import { ArrowUp, ArrowDown, GripVertical, Inbox } from "lucide-react";
import { Reorder } from "framer-motion";
import { ColumnPinControl } from "./column-pin-control";
import { cn } from "@/lib/utils";
import { reorderByHeaderRow, type HeaderRowItem } from "./column-order";

declare module "@tanstack/react-table" {
    interface ColumnMeta<TData extends RowData, TValue> {
        getCellClassName?: (row: TData, cell: Cell<TData, TValue>) => string;
        /** Optional static class applied to this column's header cell, e.g. table-scoped vertical padding. */
        headerClassName?: string;
        /** Header text for the column settings panel. Required when `header` is a renderer (FU09). */
        label?: string;
        /** Individual report fields represented by a single movable column. */
        reportColumnIds?: readonly string[];
    }
}

/**
 * Pin side of one header cell, from the leaves of its own segment. A group column's `getIsPinned()`
 * reports the pin of any leaf, so a center segment of a split group would turn sticky without this.
 * `anchor` is the leaf whose measured offset the cell uses: the first leaf on the left, the last on the right.
 */
function headerPin<TData>(header: Header<TData, unknown>): { side: false | "left" | "right"; anchor?: string } {
    if (header.subHeaders.length === 0) return { side: header.column.getIsPinned() };
    const leaves = header.getLeafHeaders().filter((leaf) => leaf.subHeaders.length === 0);
    const side = leaves[0]?.column.getIsPinned() ?? false;
    if (!side || leaves.some((leaf) => leaf.column.getIsPinned() !== side)) return { side: false };
    return { side, anchor: (side === "left" ? leaves[0] : leaves.at(-1))?.column.id };
}

const edgeClass = "after:pointer-events-none after:absolute after:inset-y-0 after:w-0.5 after:bg-primary/50 after:shadow-sm data-[pin-edge=left]:after:right-0 data-[pin-edge=right]:after:left-0";
const dropClass = "data-[drop-edge]:before:pointer-events-none data-[drop-edge]:before:absolute data-[drop-edge]:before:inset-y-0 data-[drop-edge]:before:z-10 data-[drop-edge]:before:w-1 data-[drop-edge]:before:bg-primary data-[drop-edge=left]:before:left-0 data-[drop-edge=right]:before:right-0";

// A wide center header can extend behind the pinned cells. Keep its insertion line visible.
function dropLine(target: HTMLTableCellElement, after: boolean, pinned: boolean) {
    if (pinned) return target;
    const side = after ? "right" : "left";
    const boundary = target.parentElement?.querySelector<HTMLTableCellElement>(`[data-pin-edge="${side}"]`);
    if (!boundary) return target;
    const cell = target.getBoundingClientRect(), edge = boundary.getBoundingClientRect();
    return (after ? cell.right > edge.left : cell.left < edge.right) ? boundary : target;
}

function pinClass(side: false | "left" | "right", header: boolean): string {
    return cn(side && "sticky", side === "left" && "left-[var(--column-pin-offset,0px)]", side === "right" && "right-[var(--column-pin-offset,0px)]",
        side && (header ? "z-20" : "z-10 bg-[linear-gradient(var(--column-pin-tint,transparent),var(--column-pin-tint,transparent)),linear-gradient(var(--card),var(--card))]"));
}

export interface VirtualRows {
    items: VirtualItem[];
    paddingTop: number;
    paddingBottom: number;
    measureElement: (element: HTMLTableRowElement | null) => void;
}

function SpacerRow({ height, colSpan }: { height: number; colSpan: number }) {
    if (height <= 0) return null;
    return <tr aria-hidden="true"><td colSpan={colSpan} className="p-0" style={{ height }} /></tr>;
}

interface BodyRowProps<TData> {
    row: Row<TData>;
    measureElement?: (element: HTMLTableRowElement | null) => void;
    renderSubComponent?: (row: TData) => ReactNode;
    stickyFirstColumn: boolean;
    /** Row-level table state read by cells; with `columns` and `layoutKey` they decide when the row re-renders. */
    selected: boolean;
    expanded: boolean;
    columns: ColumnDef<TData, unknown>[];
    /** Visible column ids and pin sides. */
    layoutKey: string;
    leftEdge?: string;
    rightEdge?: string;
}

/** Memoized so scrolling a virtualized table renders only the rows entering the viewport. */
const BodyRow = memo(function BodyRow<TData>({ row, measureElement, renderSubComponent, stickyFirstColumn, leftEdge, rightEdge }: BodyRowProps<TData>) {
    return (
        <Fragment>
            <tr
                ref={measureElement}
                data-index={measureElement ? row.index : undefined}
                className="group transition-colors hover:bg-muted/50"
            >
                {row.getVisibleCells().map((cell, index) => (
                    <td
                        key={cell.id}
                        data-column-id={cell.column.id}
                        data-pin-side={cell.column.getIsPinned() || undefined}
                        data-pin-edge={cell.column.id === leftEdge ? "left" : cell.column.id === rightEdge ? "right" : undefined}
                        className={cn(
                            "border-b border-r border-border px-4 py-3 text-[11px] whitespace-nowrap text-foreground/80",
                            cell.column.id === "select" ?
                                "w-10 px-2 text-center bg-card group-hover:bg-muted transition-colors shadow-card" :
                                "",
                            cell.column.columnDef.meta?.getCellClassName?.(row.original, cell),
                            pinClass(cell.column.getIsPinned(), false),
                            (cell.column.id === leftEdge || cell.column.id === rightEdge) && edgeClass,
                            stickyFirstColumn && index === 0 && "sticky left-0 z-10 bg-card",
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
    );
}) as <TData>(props: BodyRowProps<TData>) => ReactNode;

function ColumnHeader({ nativeDrag, pinned, value, drag, children, ...props }: {
    nativeDrag?: React.ThHTMLAttributes<HTMLTableCellElement>;
    pinned: boolean;
    value: string;
    drag: false | "x";
    className: string;
    "aria-labelledby"?: string;
    "data-column-id": string;
    "data-pin-side"?: string;
    "data-pin-anchor"?: string;
    "data-pin-edge"?: string;
    colSpan?: number;
    rowSpan?: number;
    children: ReactNode;
}) {
    return pinned ? <th {...props} {...nativeDrag}>{children}</th> : <Reorder.Item as="th" value={value} drag={drag} {...props}>{children}</Reorder.Item>;
}

export function DataTableGrid<TData>({ move, preview, table, columnOrder, enableReorder, setColumnOrder, renderSubComponent, showFooter = false, stickyFirstColumn = false, virtualRows }: {
    move?: MoveColumn;
    preview?: (source?: string, target?: string) => void;
    table: Table<TData>;
    columnOrder: ColumnOrderState;
    enableReorder: boolean;
    setColumnOrder: (updater: Updater<ColumnOrderState>) => void;
    renderSubComponent?: (row: TData) => ReactNode;
    showFooter?: boolean;
    stickyFirstColumn?: boolean;
    virtualRows?: VirtualRows;
}) {
    const source = useRef<string | null>(null);
    const marker = useRef<{ target: HTMLTableCellElement; line: HTMLTableCellElement } | null>(null);
    const clearMarker = () => {
        if (marker.current) delete marker.current.line.dataset.dropEdge;
        marker.current = null;
    };
    const leftEdge = move ? table.getLeftVisibleLeafColumns().at(-1)?.id : undefined;
    const rightEdge = move ? table.getRightVisibleLeafColumns()[0]?.id : undefined;
    const headerId = useId();
    const rows = table.getRowModel().rows;
    const renderedRows = virtualRows ? virtualRows.items.map((item) => rows[item.index]) : rows;
    const colSpan = table.getVisibleLeafColumns().length;
    const layoutKey = table.getVisibleLeafColumns().map((column) => `${column.id}:${column.getIsPinned() || ""}`).join("|");
    // Grouped headers: an ungrouped leaf column spans every header row (rowSpan), so only the group
    // label sits above its leaf columns. Drag reorder works only on a single header row.
    // Build each header row from the left, center, and right header groups, so one group cell never
    // spans leaves of two pin sides. `getHeaderGroups()` merges adjacent siblings across sides.
    const leftGroups = table.getLeftHeaderGroups();
    const rightGroups = table.getRightHeaderGroups();
    const headerGroups = table.getCenterHeaderGroups().map((group, depth) => ({
        id: group.id,
        headers: [...(leftGroups[depth]?.headers ?? []), ...group.headers, ...(rightGroups[depth]?.headers ?? [])],
    }));
    const headerDepth = headerGroups.length;
    // Resolve each header row first: a placeholder over an ungrouped leaf becomes that leaf with a
    // rowSpan, and the leaf is skipped in the rows below it.
    const spanned = new Set<string>();
    const headerRows = headerGroups.map((headerGroup, groupIndex) => ({
        id: headerGroup.id,
        cells: headerGroup.headers.flatMap((placed) => {
            if (placed.isPlaceholder) {
                let leaf = placed;
                while (leaf.isPlaceholder && leaf.subHeaders.length === 1) leaf = leaf.subHeaders[0]!;
                if (!leaf.isPlaceholder && leaf.subHeaders.length === 0) {
                    spanned.add(leaf.column.id);
                    return [{ header: leaf, rowSpan: headerDepth - groupIndex }];
                }
                return [{ header: placed, rowSpan: 1 }];
            }
            return spanned.has(placed.column.id) ? [] : [{ header: placed, rowSpan: 1 }];
        }),
    }));
    // Drag reorder works on every header row, grouped headers included: a group header moves its
    // leaves together, and a leaf moves only inside its group segment. Pinned headers and `select`
    // stay put. The drag identity is the header id: one group column can render as several segments.
    const parentSegment = new Map<string, string>();
    for (const group of headerGroups) {
        for (const parent of group.headers) {
            if (parent.isPlaceholder) continue;
            for (const child of parent.subHeaders) parentSegment.set(child.id, parent.id);
        }
    }
    const dragItems = (cells: typeof headerRows[number]["cells"]): HeaderRowItem[] => cells.flatMap(({ header }) =>
        enableReorder && !header.isPlaceholder && header.column.id !== "select" && !headerPin(header).side
            ? [{ value: header.id, leafIds: header.getLeafHeaders().filter((leaf) => leaf.subHeaders.length === 0).map((leaf) => leaf.column.id), parentId: parentSegment.get(header.id) }]
            : []);
    const firstLeafId = table.getVisibleLeafColumns()[0]?.id;
    return (
        <table className="w-full border-collapse border border-border">
            <thead className="sticky top-0 z-30 bg-card border-b shadow-sm">
                {headerRows.map((headerRow, groupIndex) => {
                    const items = dragItems(headerRow.cells);
                    const draggable = new Set(items.map((item) => item.value));
                    return (
                    <Reorder.Group
                        key={headerRow.id}
                        axis="x"
                        values={items.map((item) => item.value)}
                        onReorder={(sequence) => {
                            if (!enableReorder) return;
                            const next = reorderByHeaderRow(columnOrder, items, sequence);
                            if (next !== columnOrder) setColumnOrder(next);
                        }}
                        as="tr"
                    >
                        {headerRow.cells.map(({ header, rowSpan }, index) => {
                            const pin = headerPin(header);
                            const movable = header.column.getCanPin() && header.column.id !== "select";
                            const canDrag = !move && draggable.has(header.id);
                            const id = header.column.id;
                            const edge = move && pin.side && header.getLeafHeaders().some(leaf =>
                                leaf.column.id === (pin.side === "left" ? leftEdge : rightEdge)) ? pin.side : undefined;
                            return (
                            <ColumnHeader
                                key={header.id}
                                nativeDrag={move ? {
                                    draggable: movable,
                                    onDragStart: event => {
                                        if (!movable) return;
                                        source.current = id;
                                        event.dataTransfer?.setData("text/plain", id);
                                    },
                                    onDragOver: event => {
                                        if (!source.current) return;
                                        event.preventDefault();
                                        if (marker.current?.target !== event.currentTarget) {
                                            clearMarker();
                                            if (id !== source.current && (movable || edge)) {
                                                // Match the insertion index in the stored order, even across pin sides.
                                                const order = table.getAllLeafColumns().map(column => column.id);
                                                const after = movable ? order.indexOf(source.current) < order.indexOf(id) : pin.side === "left";
                                                const target = event.currentTarget;
                                                const line = dropLine(target, after, !!pin.side);
                                                marker.current = { target, line };
                                                line.dataset.dropEdge = (line === target ? after : !after) ? "right" : "left";
                                            }
                                        }
                                        preview?.(source.current, movable && id !== source.current ? id : undefined);
                                    },
                                    onDragLeave: event => {
                                        if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return;
                                        if (marker.current?.target === event.currentTarget) clearMarker();
                                    },
                                    onDragEnd: () => { clearMarker(); source.current = null; preview?.(); },
                                    onDrop: event => {
                                        clearMarker();
                                        event.preventDefault();
                                        if (source.current && source.current !== id) move(source.current, pin.side, movable ? id : undefined);
                                        preview?.();
                                        source.current = null;
                                    },
                                } : undefined}
                                value={header.id}
                                pinned={!canDrag}
                                drag={canDrag ? "x" : false}
                                aria-labelledby={header.isPlaceholder ? undefined : `${headerId}-${groupIndex}-${index}`}
                                data-column-id={header.column.id}
                                data-pin-side={pin.side || undefined}
                                data-pin-anchor={pin.anchor}
                                data-pin-edge={edge}
                                colSpan={header.colSpan}
                                rowSpan={rowSpan}
                                className={cn(
                                    "whitespace-nowrap px-4 py-3 text-left text-[10px] font-black uppercase tracking-wider",
                                    headerDepth === 1 && "sticky top-0",
                                    "border-b border-r border-border bg-muted text-muted-foreground",
                                    "transition-colors duration-200",
                                    (canDrag || (move && movable)) && "cursor-grab active:cursor-grabbing",
                                    header.column.id === "select" ?
                                        "w-10 px-2 text-center bg-muted" :
                                        "z-1",
                                    index === 0 && "rounded-tl",
                                    index === headerRow.cells.length - 1 &&
                                        "rounded-tr",
                                    header.colSpan > 1 && "py-1.5 text-center",
                                    header.column.columnDef.meta?.headerClassName,
                                    pinClass(pin.side, true),
                                    edge && edgeClass,
                                    move && dropClass,
                                    move && headerDepth > 1 && !pin.side && "relative",
                                    stickyFirstColumn && ((index === 0 && groupIndex === 0) || header.column.id === firstLeafId) && "sticky left-0 z-20 bg-muted",
                                )}
                            >
                                {header.isPlaceholder ? null : (
                                    <div className={cn("flex items-center gap-1.5", move && movable && "-mx-1.5 gap-0.5")}>
                                        {move && movable && <GripVertical data-column-grip="" aria-hidden className="size-3.5 shrink-0 text-muted-foreground/70 hover:text-primary"/>}
                                        <div
                                            id={`${headerId}-${groupIndex}-${index}`}
                                            className={cn(
                                                "flex flex-1 items-center gap-1",
                                                header.colSpan > 1 && "justify-center",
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
                                        {header.column.id !== "select" && header.column.columns.length === 0 && header.column.getCanPin() && <ColumnPinControl move={move} column={header.column} />}
                                    </div>
                                )}
                            </ColumnHeader>
                            );
                        })}
                    </Reorder.Group>
                    );
                })}
            </thead>
            <tbody className="bg-background">
                {rows.length ? (
                    <>
                    {virtualRows && <SpacerRow height={virtualRows.paddingTop} colSpan={colSpan} />}
                    {renderedRows.map((row) => (
                        <BodyRow key={row.id} row={row} measureElement={virtualRows?.measureElement}
                            renderSubComponent={renderSubComponent} stickyFirstColumn={stickyFirstColumn}
                            selected={row.getIsSelected()} expanded={row.getIsExpanded()}
                            leftEdge={leftEdge} rightEdge={rightEdge}
                            columns={table.options.columns} layoutKey={layoutKey} />
                    ))}
                    {virtualRows && <SpacerRow height={virtualRows.paddingBottom} colSpan={colSpan} />}
                    </>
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
            {showFooter && <tfoot className="sticky bottom-0 z-20 bg-muted font-bold">
                {table.getFooterGroups().map((group) => <tr key={group.id}>
                    {group.headers.map((header, index) => <td key={header.id} colSpan={header.colSpan} className={cn("border border-border px-4 py-3 text-sm text-foreground", stickyFirstColumn && index === 0 && "sticky left-0 z-10 bg-muted")}>
                        {header.isPlaceholder ? null : flexRender(header.column.columnDef.footer, header.getContext())}
                    </td>)}
                </tr>)}
            </tfoot>}
        </table>
    );
}
