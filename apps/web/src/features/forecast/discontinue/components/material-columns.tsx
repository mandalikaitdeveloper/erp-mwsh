import type { ColumnDef } from "@tanstack/react-table";
import { ChevronRight } from "lucide-react";
import type { ResponseDiscontinueMaterialDTO } from "@erp/shared/forecast/discontinue/discontinue.schema";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { StatusPill } from "@/components/ui/status-pill";
import { SortableHeader } from "@/components/ui/table/sortable";
import { formatQuantity } from "@/lib/utils";
import { RmNoteCell } from "@/features/forecast/rm/note/components/rm-note-cell";
import { usePermissions } from "@/features/auth/use.permissions";
import { PriorityCell, PriorityMenu, ReasonMenuItem } from "@/features/forecast/rm/components/priority-controls";
import { PRIORITY_REASONS } from "@/features/forecast/rm/components/priority-labels";
import { PERMISSIONS } from "@/shared/permissions";
import { DISCONTINUE_WORK_ORDER_STATUS_LABELS } from "../discontinue.labels";

interface Props {
    sortBy?: string;
    order?: "asc" | "desc";
    onSort: (key: string) => void;
    /** The view's month: the Catatan cell reads and writes the note of this month (BR12). */
    period: { month: number; year: number };
}

const WORK_ORDER_PILL = {
    DRAFT: "border-warning/25 bg-warning/10 text-warning",
    APPROVED: "border-success/25 bg-success/10 text-success",
} as const;

/**
 * The row menu (ui.md:141-144): "Atur Priority" and, for a WO that holds an allocation (also a fully cancelled one), "Hapus"
 * disabled with its reason. The Discontinue WO has no per-row delete: it ends through "Simpan Work Order", so the item
 * only names the ban. It shows for `forecast:rm:workorder-write` (DS-G05, AC52).
 */
function MaterialRowMenu({ sku, period, workOrder, hasAllocation }: {
    sku: string;
    period: { month: number; year: number };
    workOrder: { id: number; version: number };
    hasAllocation: boolean;
}) {
    const { has } = usePermissions();
    const banned = hasAllocation && has(PERMISSIONS.forecastRm.workOrderWrite);
    return (
        <PriorityMenu variant="row" subject={sku} unit={{ kind: "DISCONTINUE", key: "DISCONTINUE", ...period }}
            targets={[{ work_order_id: workOrder.id, expected_version: workOrder.version }]}>
            {banned ? <ReasonMenuItem label="Hapus" reason={PRIORITY_REASONS.allocated} onSelect={() => undefined} /> : undefined}
        </PriorityMenu>
    );
}

const plainHeader = (label: string) => <span className="text-[9px] uppercase">{label}</span>;
const quantityCell = (value?: number | null) => <span className="block text-right text-sm tabular-nums">{formatQuantity(value, 4)}</span>;

/** Column ids that match the CSV report keys, except `work_order` (two report keys) and `breakdown` (none). */
export const getDiscontinueMaterialColumns = ({ sortBy, order, onSort, period }: Props): ColumnDef<ResponseDiscontinueMaterialDTO>[] => [
    {
        id: "sku",
        meta: { label: "SKU" },
        header: () => <SortableHeader label="SKU" sortKey="sku" activeSortBy={sortBy} activeSortOrder={order} onSort={onSort} />,
        cell: ({ row }) => <span className="text-sm font-bold text-foreground">{row.original.sku}</span>,
    },
    {
        id: "name",
        meta: { label: "NAMA" },
        header: () => <SortableHeader label="NAMA" sortKey="name" activeSortBy={sortBy} activeSortOrder={order} onSort={onSort} />,
        // The material is an FG or an RM item: the chip names its type.
        cell: ({ row }) => (
            <span className="flex items-start gap-2">
                <span className="min-w-0 text-sm text-foreground [overflow-wrap:anywhere]">{row.original.name}</span>
                <Badge variant="outline" className="shrink-0 px-1.5 py-0 text-[9px] font-bold">{row.original.item_type}</Badge>
            </span>
        ),
    },
    {
        id: "uom",
        meta: { label: "SATUAN" },
        header: () => plainHeader("SATUAN"),
        cell: ({ row }) => <span className="text-sm text-muted-foreground">{row.original.uom ?? "—"}</span>,
    },
    {
        id: "stock",
        meta: { label: "STOK" },
        header: () => plainHeader("STOK"),
        cell: ({ row }) => quantityCell(row.original.stock),
    },
    {
        id: "open_po",
        meta: { label: "OPEN PO" },
        header: () => plainHeader("OPEN PO"),
        cell: ({ row }) => quantityCell(row.original.open_po),
    },
    {
        id: "total_need",
        meta: { label: "TOTAL KEBUTUHAN" },
        header: () => <SortableHeader label="TOTAL KEBUTUHAN" sortKey="total_need" activeSortBy={sortBy} activeSortOrder={order} onSort={onSort} />,
        cell: ({ row }) => quantityCell(row.original.total_need),
    },
    {
        id: "recommendation",
        meta: { label: "REKOMENDASI" },
        header: () => <SortableHeader label="REKOMENDASI" sortKey="recommendation" activeSortBy={sortBy} activeSortOrder={order} onSort={onSort} />,
        cell: ({ row }) => <span className="block text-right text-sm font-bold tabular-nums text-foreground">{formatQuantity(row.original.recommendation, 2)}</span>,
    },
    {
        id: "work_order",
        meta: { label: "WORK ORDER" },
        header: () => plainHeader("WORK ORDER"),
        cell: ({ row }) => {
            const workOrder = row.original.work_order;
            if (!workOrder) return <span className="text-sm text-muted-foreground">—</span>;
            return (
                <span className="flex items-center gap-2">
                    <StatusPill className={WORK_ORDER_PILL[workOrder.status]}>{DISCONTINUE_WORK_ORDER_STATUS_LABELS[workOrder.status]}</StatusPill>
                    <span className="text-sm tabular-nums">{formatQuantity(workOrder.quantity, 2)}</span>
                </span>
            );
        },
    },
    {
        // The id is the report key of the Priority column (BR2, `DISCONTINUE_MATERIAL_REPORT_COLUMN_KEYS`).
        id: "work_order_priority",
        meta: { label: "PRIORITY" },
        header: () => plainHeader("PRIORITY"),
        cell: ({ row }) => <PriorityCell priority={row.original.work_order_priority} />,
    },
    {
        id: "note",
        meta: { label: "CATATAN" },
        header: () => plainHeader("CATATAN"),
        // The item RM note with its edit (`forecast:rm:adjust`) and history (`forecast:rm:read`) controls (BR12).
        cell: ({ row }) => <RmNoteCell itemId={row.original.item_id} sku={row.original.sku} name={row.original.name} period={period} note={row.original.note} />,
    },
    {
        id: "breakdown",
        meta: { label: "RINCIAN FG" },
        header: () => plainHeader("RINCIAN FG"),
        cell: ({ row }) => (
            <Button
                type="button"
                variant="outline"
                size="sm"
                className="gap-1.5"
                aria-label={`${row.getIsExpanded() ? "Tutup" : "Lihat"} rincian FG ${row.original.name}`}
                aria-expanded={row.getIsExpanded()}
                onClick={row.getToggleExpandedHandler()}
            >
                <ChevronRight className={`size-3 transition-transform ${row.getIsExpanded() ? "rotate-90" : ""}`} aria-hidden />
                {row.original.breakdown.length} FG
            </Button>
        ),
    },
    {
        // Row menu (ui.md:141): "Atur Priority" for a row that has a WO. Not a report column.
        id: "actions",
        meta: { label: "AKSI" },
        header: () => plainHeader("AKSI"),
        cell: ({ row }) => {
            const workOrder = row.original.work_order;
            if (!workOrder) return null;
            return <MaterialRowMenu sku={row.original.sku} period={period} workOrder={workOrder} hasAllocation={row.original.has_allocation === true} />;
        },
    },
];
