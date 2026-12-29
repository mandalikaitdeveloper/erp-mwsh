import { flexRender, type Cell, type ColumnDef } from "@tanstack/react-table";
import { RmNoteCell } from "@/features/forecast/rm/note/components/rm-note-cell";
import { ChevronRight, ClipboardCheck, LockKeyhole } from "lucide-react";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { Button } from "@/components/ui/button";
import { Can } from "@/components/auth/can";
import { usePermissions } from "@/features/auth/use.permissions";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { PERMISSIONS } from "@/shared/permissions";
import { cn } from "@/lib/utils";
import { formatForecastPeriod } from "@/features/forecast/components/period-label";
import { stockLineText } from "../stock.labels";
import { formatRmQuantity, planningNeedCells, workOrderReviewState, type WorkOrderReviewState } from "../recommendation-state";
import { poPermission } from "@/features/purchase/po/po-permissions";
import type { getForecastRmColumns } from "./columns";
import { ForecastModelSummary } from "@/features/forecast/components/forecast-model-summary";
import { FormulaHint, ItemNameCell } from "./column-cells";
import { SortableHeader } from "@/components/ui/table/sortable";
import { findWorkOrderPoGap, workOrderPoGapLabel } from "./work-order-po-gap";
import { workOrderUnboughtMark } from "./work-order-unbought";
import { RM_SAFETY_HINT_DESCRIPTION } from "./rm-safety-hint";
import { DirectPriority, PriorityCell, PriorityMenu, ReasonMenuItem, workOrderWriteReason, type PriorityMenuContext } from "./priority-controls";

function Quantity({ value, danger = false }: { value: number | null; danger?: boolean }) {
    return <span className={cn("text-sm font-bold tabular-nums", danger ? "text-destructive" : "text-foreground")}>{value === null ? "—" : formatRmQuantity(value)}</span>;
}

const RECOMMENDATION_FORMULA = "Rekomendasi = maks(0, Total Need + Safety Stock − Stok − Total Open PO)";
const RECOMMENDATION_DESCRIPTION = "Setara dengan maks(0, Total Need − (Net Stock + Total Open PO)). Safety Stock diperhitungkan sekali; hasil positif berarti perlu beli.";

function FormulaHeader({ title, formula, description }: { title: string; formula: string; description: string }) {
    return <span className="flex items-center text-[9px] uppercase">{title}<FormulaHint title={title} formula={formula} description={description} /></span>;
}

/** BR26: the mark of a Work Order month that is not bought yet. It belongs to no month entry; the tooltip lists each such month. */
function WorkOrderUnboughtChip({ row }: { row: Pick<ResponseForecastRmDTO, "work_order_unbought"> }) {
    const mark = workOrderUnboughtMark(row);
    if (!mark) return null;
    return <Tooltip>
        <TooltipTrigger asChild><span tabIndex={0} role="group" aria-label={mark.text} className="whitespace-nowrap rounded-full border border-warning/25 bg-warning/10 px-2 py-0.5 text-[9px] font-black uppercase tracking-widest text-warning focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{mark.label}</span></TooltipTrigger>
        <TooltipContent variant="light" sideOffset={6} className="whitespace-normal px-3 py-2 text-xs tabular-nums">{mark.lines.map(line => <div key={line}>{line}</div>)}</TooltipContent>
    </Tooltip>;
}

function MonthLabels({ periods }: { periods: readonly { month: number; year: number }[] }) {
    return <div className="mt-2 flex gap-2 border-t border-border pt-2">{periods.map(period =>
        <span key={`${period.year}-${period.month}`} className="w-20 shrink-0 text-center text-[9px] font-semibold text-muted-foreground">{formatForecastPeriod(period.month, period.year)}</span>
    )}</div>;
}

function NeedCells({ row, periods, onEdit, readOnly = false }: {
    row: ResponseForecastRmDTO;
    periods: { month: number; year: number }[];
    readOnly?: boolean;
    onEdit?: (row: ResponseForecastRmDTO, period: { month: number; year: number }) => void;
}) {
    const canAdjust = usePermissions().has(PERMISSIONS.forecastRm.adjust);
    if (!row.planning) return <span className="text-xs text-muted-foreground">Planning tidak tersedia</span>;
    const cells = planningNeedCells(row.planning.monthly, periods, row.planning.effective_horizon, row.net_stock);
    if (readOnly) return <div className="flex gap-2">{cells.map(cell => <Tooltip key={`${cell.year}-${cell.month}`}>
        <TooltipTrigger asChild>
            <span tabIndex={0} aria-label={`Kebutuhan arsip ${row.name} ${formatForecastPeriod(cell.month, cell.year)}`} className={cn("flex h-9 w-20 shrink-0 items-center justify-center rounded-md border border-border text-sm font-bold tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", cell.insufficient ? "text-destructive" : "text-foreground", cell.inHorizon ? "bg-muted/50" : "bg-card")}>{cell.amount === undefined ? "—" : formatRmQuantity(cell.amount)}{cell.overridden ? " *" : ""}</span>
        </TooltipTrigger>
        <TooltipContent variant="light" sideOffset={6}>{cell.source === undefined ? "Sumber tidak tersedia" : `Kebutuhan sumber: ${formatRmQuantity(cell.source)}${cell.overridden ? " · Override manual" : ""}`}</TooltipContent>
    </Tooltip>)}</div>;
    return <div className="flex gap-2">{cells.map(cell => <Tooltip key={`${cell.year}-${cell.month}`}>
        <TooltipTrigger asChild>
            <Button variant="ghost" type="button" disabled={readOnly || !canAdjust || cell.locked || !onEdit || cell.amount === undefined}
                onClick={() => onEdit?.(row, cell)} aria-label={`${readOnly ? "Kebutuhan arsip" : "Ubah kebutuhan"} ${row.name} ${formatForecastPeriod(cell.month, cell.year)}`}
                className={cn("flex h-9 w-20 shrink-0 items-center justify-center gap-1 rounded-md border px-2 py-1.5 text-sm tabular-nums disabled:cursor-default focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    cell.overridden ? "border-warning/25 bg-warning/10" : cell.inHorizon ? "border-border bg-muted/50" : "border-transparent bg-card")}>
                <span className={cn("font-bold", cell.insufficient ? "text-destructive" : "text-foreground")}>{cell.amount === undefined ? "—" : formatRmQuantity(cell.amount)}{cell.overridden && <span className="ml-0.5 text-warning">*</span>}</span>
                {cell.locked && cell.amount !== undefined && <LockKeyhole className="size-3 shrink-0 text-muted-foreground" aria-label="Periode terkunci" />}
            </Button>
        </TooltipTrigger>
        <TooltipContent variant="light" sideOffset={6} collisionPadding={12}
            className="w-64 max-w-[calc(100vw-1.5rem)] space-y-2 whitespace-normal px-3 py-2.5 text-left text-xs leading-5">
            <div className="flex items-baseline justify-between gap-3">
                <span className="text-muted-foreground">Kebutuhan sumber</span>
                <span className="font-bold tabular-nums text-foreground">{cell.source === undefined ? "Tidak tersedia" : formatRmQuantity(cell.source)}</span>
            </div>
            <div className="border-t border-border pt-2 text-muted-foreground">
                <p>{cell.overridden ? "Override manual" : "Mengikuti sumber"}</p>
                <p>{cell.inHorizon ? "Termasuk dalam horizon" : "Di luar horizon"}</p>
                {cell.locked && cell.amount !== undefined && <p>Periode terkunci</p>}
            </div>
            {cell.insufficient && <p className="border-t border-border pt-2 text-destructive">Kebutuhan kumulatif melebihi Net Stock.</p>}
        </TooltipContent>
    </Tooltip>)}</div>;
}

const REVIEW_LABELS: Record<WorkOrderReviewState, string> = { none: "Belum ada", pending: "Pending", correction: "Koreksi", approved: "Approved" };
const RM_REVIEW_LABELS = { ...REVIEW_LABELS, pending: "Menunggu", approved: "Disetujui" };
const REVIEW_PILL: Record<WorkOrderReviewState, string> = {
    none: "border-border bg-muted text-muted-foreground",
    pending: "border-border bg-muted text-foreground",
    correction: "border-destructive/25 bg-destructive/10 text-destructive",
    approved: "border-success/25 bg-success/10 text-success",
};
// Row color per Work Order review state: a left strip on the first cell and a light tint on every cell.
const REVIEW_TINT: Partial<Record<WorkOrderReviewState, string>> = { correction: "bg-destructive/5", approved: "bg-success/5" };
const REVIEW_STRIP: Partial<Record<WorkOrderReviewState, string>> = {
    correction: "shadow-[inset_4px_0_0_var(--color-destructive)]",
    approved: "shadow-[inset_4px_0_0_var(--color-success)]",
};

// Approval and correction run in the Purchase candidate dialog, gated by the permission of the RM's purchase category.
export function WorkOrderReviewCell({ row, readOnly, onReview, responsive }: { responsive?: boolean; row: ResponseForecastRmDTO; readOnly?: boolean; onReview?: (row: ResponseForecastRmDTO) => void }) {
    const state = workOrderReviewState(row);
    const category = row.planning?.purchase_category ?? null;
    const pill = <span className={cn("whitespace-nowrap rounded-full border px-2 py-0.5 text-[9px] font-black uppercase tracking-widest", REVIEW_PILL[state])}>{(responsive ? RM_REVIEW_LABELS : REVIEW_LABELS)[state]}</span>;
    // Review is open while the period has no Work Order or a DRAFT one; APPROVED closes it.
    if (row.work_order_status === "APPROVED" || readOnly || !onReview) return pill;
    if (!category) return <div className="flex flex-col gap-1">{pill}<span className="text-[9px] text-muted-foreground">Supplier prioritas belum valid</span></div>;
    // Without a Work Order only the correction can run, so only its key opens the review.
    const keys = row.work_order_status === "DRAFT"
        ? [poPermission(category, "candidate-approve"), poPermission(category, "candidate-correction")]
        : [poPermission(category, "candidate-correction")];
    return <div className="flex flex-wrap items-center gap-2">{pill}
        <Can anyOf={keys}>
            <Button size="sm" variant="outline" className="h-7 px-2 text-xs" aria-label={`Approve atau koreksi Work Order ${row.name}`} onClick={() => onReview(row)}>
                <ClipboardCheck className="size-3.5" aria-hidden /> Review
            </Button>
        </Can>
    </div>;
}

/**
 * The row menu: "Atur Priority" follows `forecast:rm:submit`, "Reset" follows `forecast:rm:workorder-write` (FS01, ui.md:141-144).
 * Each item has its own key, so a holder of one key never loses it to the other. Reset names its reason: an allocation
 * or a unit that the maker has signed (BR16, BR22).
 */
function RowActionMenu({ subject, unit, workOrder, hasAllocation, onReset }: {
    subject: string;
    unit: { kind: "RM_GROUP"; key: string; month: number; year: number };
    workOrder: { id: number; version: number };
    hasAllocation: boolean | undefined;
    onReset: (() => void) | undefined;
}) {
    const { has } = usePermissions();
    const resetItem = onReset && has(PERMISSIONS.forecastRm.workOrderWrite)
        ? ({ unit: unitRead }: PriorityMenuContext) => <ReasonMenuItem label="Reset" reason={workOrderWriteReason(unitRead, hasAllocation)} onSelect={onReset} />
        : undefined;
    return <PriorityMenu variant="row" subject={subject} unit={unit} targets={[{ work_order_id: workOrder.id, expected_version: workOrder.version }]}>{resetItem}</PriorityMenu>;
}

/** "Cadangan Prodev" shows only when at least one row holds a reservation above 0 (BR8). */
export const hasProdevReservation = (rows: readonly ResponseForecastRmDTO[] | undefined): boolean =>
    rows?.some((row) => (row.prodev_reservation ?? 0) > 0) ?? false;

export const RM_FIXED_PINS = {left:["select","sku","name"],right:["actions"]};
export const RM_DEFAULT_PINNING = {left:[],right:["workorder"]};

export const RM_DISPLAY_ORDER = ["sku","name","net_stock","forecast-values","total_need","recommendation",
    "moq","recipe_safety_stock_avg","current_stock_open_po","prodev_reservation","sales-history","lead_time",
    "open_po_monthly","total_po","note",...RM_DEFAULT_PINNING.right,...RM_FIXED_PINS.right];

const WORK_FIELDS = [
    { id: "workorder", label: "Qty" },
    { id: "work_order_priority", label: "Prioritas" },
    { id: "recommendation_correction", label: "Koreksi" },
    { id: "work_order_review", label: "Status" },
];
const workGrid = "grid w-full min-w-[24rem] grid-cols-[5rem_7.75rem_minmax(4.25rem,1fr)_6rem] items-center gap-1 text-center";

/** Keep the original fields for the detail sheet. Only the desktop grid moves them as one column. */
export function groupWorkOrderColumns(columns: ColumnDef<ResponseForecastRmDTO>[]): ColumnDef<ResponseForecastRmDTO>[] {
    const fields = WORK_FIELDS.map(field => ({
        ...field, column: columns.find(column => column.id === field.id)!,
    }));
    const qty = fields[0]!.column;
    const group: ColumnDef<ResponseForecastRmDTO> = {
        id: "workorder", enableHiding: false,
        meta: {
            ...qty.meta, label: "Work Order",
            reportColumnIds: ["work_order_priority", "workorder", "recommendation_correction"],
            headerClassName: cn(qty.meta?.headerClassName,
                "[&>div]:relative [&>div]:mx-0 [&_[data-column-grip]]:absolute [&_[data-column-grip]]:top-1",
                "[&_[data-column-pin-trigger]]:absolute [&_[data-column-pin-trigger]]:right-0 [&_[data-column-pin-trigger]]:top-0"),
        },
        header: () => <div className="w-full text-center">
            <div className="leading-6">Work Order</div>
            <div className={cn(workGrid, "mt-1 border-t border-border pt-2 font-semibold")}>
                {fields.map(field => <span key={field.id}>{field.label}</span>)}
            </div>
        </div>,
        cell: context => <div className={cn(workGrid, "whitespace-normal [overflow-wrap:anywhere]")}>
            {fields.map(({ id, label, column }) => <div key={id} role="group" aria-label={label}
                className="min-w-0 [&>.flex]:justify-center [&>button]:h-auto [&>button]:min-h-8 [&>button]:max-w-full [&>button]:whitespace-normal [&>button]:px-1.5">
                {id === "work_order_priority" && context.row.original.work_order_id == null
                    ? "—" : flexRender(column.cell, context)}
            </div>)}
        </div>,
    };
    return columns.flatMap(column => column === qty ? [group] : fields.some(field => field.column === column) ? [] : [column]);
}

export function getRmRecommendationColumns(options: Parameters<typeof getForecastRmColumns>[0] & {
    responsive?: boolean;
    onNote?: (target:{row: ResponseForecastRmDTO; history:boolean}) => void;
    onDetail?: (id: string) => void;
    onEditHorizon: (row: ResponseForecastRmDTO) => void;
    onReviewWorkOrder?: (row: ResponseForecastRmDTO) => void;
    group?: string;
    /** Adds the "Cadangan Prodev" column. The list sets it from `hasProdevReservation`. */
    showProdevReservation?: boolean;
    /** Failure note of the last bulk WO approval by Work Order id (wo-single-approval AC25), shown in Status WO. */
    approvalFailures?: ReadonlyMap<number, string>;
    /** The read month of the unit (the WO month). The row menu needs it with `group` to name the unit (AB7). */
    period?: { month: number; year: number };
    /** "Reset" of the row menu: opens the existing Work Order dialog, which holds the reset (ui.md:144). */
    onResetWorkOrder?: (row: ResponseForecastRmDTO) => void;
}): ColumnDef<ResponseForecastRmDTO>[] {
    const columns: ColumnDef<ResponseForecastRmDTO>[] = [
        // ui.md: "SKU" is the first data column (DS-G02); "Nama" carries the FG or RM chip (BR19).
        { id: "sku", enableHiding: false, meta: { label: "SKU" }, header: () => <SortableHeader label="SKU" sortKey="sku" activeSortBy={options.sortBy} activeSortOrder={options.sortOrder} onSort={options.onSort ?? (() => {})} />, cell: ({ row }) => <span className={options.responsive ? "block max-w-24 whitespace-normal text-xs font-bold text-foreground [overflow-wrap:anywhere]" : "font-mono text-sm font-bold text-foreground"}>{row.original.sku}</span> },
        { id: "name", enableHiding: false, meta: { label: "Nama" }, header: "Nama", size: 220, cell: ({ row }) => <div className="flex flex-col gap-0.5">
            {options.responsive ? <div className="w-28 whitespace-normal [overflow-wrap:anywhere] xl:w-48">
                <strong className="text-xs text-foreground">{row.original.name}</strong>
                <p className="text-[10px] text-muted-foreground">{[row.original.item_type,row.original.uom].filter(Boolean).join(" · ")}</p>
            </div> : <ItemNameCell row={row.original} />}
            {row.original.planning && !row.original.planning.supplier_priority_valid && <p className="text-[9px] text-destructive">Supplier prioritas tidak valid</p>}
        </div> },
        { id: "moq", header: "MOQ", cell: ({ row }) => <Quantity value={row.original.moq} /> },
        { id: "recipe_safety_stock_avg", meta: { label: "Safety Stock" }, header: () => <span className="flex items-center text-[9px] uppercase">Safety Stock<FormulaHint title="Safety Stock" formula="FG Forecast aktif: Kontribusi resep = Σ (safety FG × resep BOM)" description={`${RM_SAFETY_HINT_DESCRIPTION} Nilai berasal dari backend.`} /></span>, cell: ({ row }) => <span className="text-sm font-bold tabular-nums text-foreground">{formatRmQuantity(row.original.planning?.safety_stock ?? row.original.effective_safety_stock)}</span> },
        { id: "net_stock", meta: { label: "Net Stock" }, header: () => <FormulaHeader title="Net Stock" formula="Net Stock = Stok − Safety Stock" description="Stok yang tersedia setelah menyisihkan Safety Stock. Stok adalah saldo GOOD semua Warehouse. Nilainya dapat negatif." />, cell: ({ row }) => <div><Quantity value={row.original.net_stock} danger={row.original.net_stock < 0} /><p className="text-[9px] text-muted-foreground">{stockLineText(row.original)}</p></div> },
        { id: "current_stock_open_po", meta: { label: "Stok + Open PO" }, header: () => <FormulaHeader title="Stok + Open PO" formula="Stok + Open PO = Net Stock + Total Open PO" description="Menggunakan stok setelah dikurangi Safety Stock, ditambah kuantitas Open PO yang masih terbuka." />, cell: ({ row }) => <span className="text-sm font-bold tabular-nums text-foreground">{formatRmQuantity(row.original.available_stock)}</span> },
        ...(options.showProdevReservation ? [{ id: "prodev_reservation", meta: { label: "Cadangan Prodev" }, header: () => <FormulaHeader title="Cadangan Prodev" formula="Suplai General = Stok + Open PO − Cadangan Prodev + Suplai selesai" description="Bagian Open PO yang ditahan Work Order Prodev dari Proyeksi yang masih Open. Nilai berasal dari backend dan sudah dikurangkan dari suplai General." />, cell: ({ row }) => <Quantity value={(row.original.prodev_reservation ?? 0) > 0 ? row.original.prodev_reservation ?? null : null} /> } satisfies ColumnDef<ResponseForecastRmDTO>] : []),
        { id: "sales-history", meta: { label: "Sales History" }, header: ({ table }) => <div><span className="text-[9px] font-bold uppercase">Sales History</span><p className="text-[9px] font-normal text-muted-foreground">{options.salesHistoryMonths ?? 3} bulan terakhir · diatur di Forecast FG</p><MonthLabels periods={(table.options.data[0]?.sales_history ?? []).slice(-(options.salesHistoryMonths ?? 3))} /></div>, cell: ({ row, table }) => <div className="flex gap-2">{(table.options.data[0]?.sales_history ?? []).slice(-(options.salesHistoryMonths ?? 3)).map(period => {
            const actual = row.original.sales_history.find(item => item.month === period.month && item.year === period.year)?.actual_sales;
            return <span key={`${period.year}-${period.month}`} aria-label={`Sales ${row.original.name} ${formatForecastPeriod(period.month, period.year)}`} className="flex h-9 w-20 shrink-0 items-center justify-center rounded-md border border-border bg-muted/50 text-sm font-bold tabular-nums text-foreground">{actual === undefined ? "—" : formatRmQuantity(actual)}</span>;
        })}</div> },
        { id: "lead_time", header: "LT", cell: ({ row }) => <div><Quantity value={row.original.lead_time} /><p className="text-[9px] text-muted-foreground">Hari</p></div> },
        { id: "forecast-values", meta: { label: "Needs Buy" }, header: () => <div><span className="text-[9px] font-bold uppercase">Needs Buy</span><p className="text-[9px] font-normal text-muted-foreground">{options.periods.length} bulan{!options.readOnly && <Can perm={PERMISSIONS.forecastRm.adjust}> · klik untuk ubah</Can>}</p><MonthLabels periods={options.periods} /></div>, size: options.periods.length * 88, cell: ({ row }) => (
            <ForecastModelSummary showModel={Boolean(options.showModel) && row.original.planning?.source === "RM_ENGINE"} months={row.original.monthly_data}>
                <NeedCells row={row.original} periods={options.periods} readOnly={options.readOnly} onEdit={options.readOnly ? undefined : options.onEditNeed} />
            </ForecastModelSummary>
        ) },
        { id: "total_need", enableHiding: false, meta: { label: "Total Need" }, header: () => <FormulaHeader title="Total Need" formula="Total Need = Σ kebutuhan efektif dalam horizon RM" description="Menjumlahkan kebutuhan dari periode mulai sesuai horizon yang dipilih per RM. Override manual, termasuk nol, menggantikan kebutuhan sumber." />, cell: ({ row }) => {
            const planning = row.original.planning;
            if (!planning) return <span className="text-xs text-muted-foreground">Tidak tersedia</span>;
            const value = <span className="inline-flex items-center gap-2 whitespace-nowrap"><span className="text-sm font-bold tabular-nums text-foreground">{formatRmQuantity(planning.total_need)}</span><span className="rounded-full border border-border bg-muted px-2 py-0.5 text-[9px] font-semibold text-muted-foreground">{planning.effective_horizon} bln</span></span>;
            const anchor = options.periods[0];
            const locked = anchor && planning.monthly.find(month => month.month === anchor.month && month.year === anchor.year)?.locked;
            if (options.readOnly) return value;
            return <Tooltip>
                <Can perm={PERMISSIONS.forecastRm.adjust} fallback={<TooltipTrigger asChild><span tabIndex={0} className="inline-flex h-9 items-center">{value}</span></TooltipTrigger>}>
                    <TooltipTrigger asChild><Button variant="ghost" className="h-9 px-1.5" disabled={locked} aria-label={`Ubah horizon Total Need ${row.original.name}`} onClick={() => options.onEditHorizon(row.original)}>{value}</Button></TooltipTrigger>
                </Can>
                <TooltipContent variant="light" sideOffset={6} collisionPadding={12} className="w-64 max-w-[calc(100vw-1.5rem)] space-y-2 whitespace-normal px-3 py-2.5 text-left text-xs leading-5">
                    <p>Total Need: kebutuhan selama {planning.effective_horizon} bulan dari periode mulai.</p>
                    <p className="border-t border-border pt-2"><span className="text-muted-foreground">Pembanding 2 bulan pertama: </span><span className="font-bold tabular-nums">{formatRmQuantity(planning.total_need_two_months)}</span></p>
                    <p className="text-muted-foreground">Rekomendasi memakai Total Need sesuai horizon RM, kemudian memperhitungkan Safety Stock, stok, dan Open PO.</p>
                </TooltipContent>
            </Tooltip>;
        } },
        { id: "recommendation", meta: { label: "Rekomendasi" }, header: () => <FormulaHeader title="Rekomendasi" formula={RECOMMENDATION_FORMULA} description={RECOMMENDATION_DESCRIPTION} />, cell: ({ row }) => {
            if (!row.original.planning) return <span className="text-xs text-muted-foreground">Tidak tersedia</span>;
            const quantity = row.original.planning.recommendation_quantity;
            return <div className="flex flex-wrap items-center gap-2"><Quantity value={quantity} /><span className={cn("whitespace-nowrap rounded-full border px-2 py-0.5 text-[9px] font-black uppercase tracking-widest", quantity > 0 ? "border-warning/25 bg-warning/10 text-warning" : "border-success/25 bg-success/10 text-success")}>{quantity > 0 ? "Perlu beli" : "Cukup"}</span></div>;
        } },
        { id: "open_po_monthly", meta: { label: "Open PO" }, header: () => <div><span>Open PO</span><MonthLabels periods={options.openPoPeriods ?? []} /></div>, cell: ({ row }) => <div className="flex flex-col items-start gap-1"><WorkOrderUnboughtChip row={row.original} /><div className="flex gap-2">{(options.openPoPeriods ?? []).map(period => {
            const quantity = row.original.open_po_monthly.find(item => item.month === period.month && item.year === period.year)?.quantity ?? 0;
            const gap = findWorkOrderPoGap(row.original, period);
            const baseLabel = `Open PO ${row.original.name} ${formatForecastPeriod(period.month, period.year)}: ${formatRmQuantity(quantity)}`;
            const button = <Button variant="ghost" key={`${period.year}-${period.month}`} type="button" disabled={!options.onOpenPoCell} aria-label={gap ? `${baseLabel}. ${workOrderPoGapLabel(gap)}` : baseLabel} onClick={() => options.onOpenPoCell?.(row.original, period)} className={cn("relative flex h-9 w-20 shrink-0 items-center justify-center rounded-md border bg-card px-2 py-1.5 text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", gap ? "border-warning/50" : "border-border")}><span className="text-sm font-bold tabular-nums">{formatRmQuantity(quantity)}</span>{gap && <span aria-hidden className="absolute -top-2 right-0.5 rounded-full border border-warning/25 bg-card px-1 text-[8px] font-black leading-3 text-warning">≠ WO</span>}</Button>;
            if (!gap) return button;
            return <Tooltip key={`${period.year}-${period.month}`}>
                <TooltipTrigger asChild><span className="inline-flex">{button}</span></TooltipTrigger>
                <TooltipContent variant="light" sideOffset={6} className="whitespace-normal px-3 py-2 text-xs tabular-nums">{workOrderPoGapLabel(gap)}</TooltipContent>
            </Tooltip>;
        })}</div></div> },
        { id: "total_po", header: "Total Open PO", cell: ({ row }) => <Quantity value={row.original.open_po_quantity} /> },
        // rm-notes: the note of the read month (periods[0], plan N8).
        { id: "note", meta: { label: "Catatan" }, header: "Catatan", cell: ({ row }) => <RmNoteCell onOpenNote={options.onNote ? history => options.onNote?.({row:row.original,history}) : undefined} itemId={row.original.item_id} sku={row.original.sku} name={row.original.name} period={options.periods[0]} note={row.original.note} readOnly={options.readOnly} /> },
    ];
    const workOrderColumns: ColumnDef<ResponseForecastRmDTO>[] = [
        // The id is the report key of the Discontinue material list too (BR2); a row with no WO shows "–".
        { id: "work_order_priority", meta: { label: options.responsive ? "Prioritas" : "Priority" }, header: options.responsive ? "Prioritas" : "Priority", cell: ({ row }) => {
            const { work_order_id, work_order_version, work_order_priority, sku } = row.original;
            return options.responsive && work_order_id != null && work_order_version != null
                ? <DirectPriority subject={sku} priority={work_order_priority}
                    targets={[{ work_order_id, expected_version: work_order_version }]} />
                : options.responsive && work_order_id == null ? <span>Tanpa WO</span> : <PriorityCell responsive={options.responsive} priority={work_order_priority} />;
        } },
        { id: "workorder", header: "Qty WO", cell: ({ row }) => {
            const { work_order_status: status, work_order_quantity: quantity } = row.original;
            const label = status && quantity !== null ? formatRmQuantity(quantity) : "Buat WO";
            if (options.readOnly) return <span className="text-xs text-muted-foreground">{status ? label : "Belum ada"}</span>;
            return <Can perm={PERMISSIONS.forecastRm.workOrderWrite} fallback={<span className="text-xs text-muted-foreground">{status ? label : "Belum ada"}</span>}><Button size="sm" variant="outline" aria-label={status ? `Buka Workorder ${label}` : "Buat Workorder"} onClick={() => options.onWorkOrder(row.original)} className="h-8 text-xs tabular-nums">{label}</Button></Can>;
        } },
        { id: "recommendation_correction", header: "Koreksi", cell: ({ row }) => {
            const correction = row.original.recommendation_correction;
            if (correction?.quantity == null) return <span className="text-xs text-muted-foreground">—</span>;
            return <div className="flex max-w-40 flex-col whitespace-normal"><Quantity value={correction.quantity} />{correction.reason && <span className="text-[9px] text-muted-foreground [overflow-wrap:anywhere]">{correction.reason}</span>}</div>;
        } },
        { id: "work_order_review", header: "Status WO", cell: ({ row }) => {
            const { work_order_id } = row.original;
            const failure = work_order_id == null ? undefined : options.approvalFailures?.get(work_order_id);
            return <div className="space-y-1">
                <WorkOrderReviewCell responsive={options.responsive} row={row.original} readOnly={options.readOnly} onReview={options.onReviewWorkOrder} />
                {failure && <p role="alert" className="max-w-40 whitespace-normal text-xs text-destructive">{failure}</p>}
            </div>;
        } },
    ];
    const withMeta = (column: ColumnDef<ResponseForecastRmDTO>): ColumnDef<ResponseForecastRmDTO> => ({ ...column, meta: { ...column.meta, headerClassName: "px-3 py-2 text-[9px] uppercase", getCellClassName: (row: ResponseForecastRmDTO, cell: Cell<ResponseForecastRmDTO, unknown>) => {
        const state = workOrderReviewState(row);
        // The strip goes on the first visible data cell, so it follows reorder, hiding, and pinning.
        const isFirst = cell.row.getVisibleCells().find(visible => visible.column.id !== "select")?.id === cell.id;
        return cn("px-3 py-2 align-middle", REVIEW_TINT[state], isFirst && REVIEW_STRIP[state]);
    } } });
    // Qty WO, Koreksi, and Status WO sit under one "Work Order" group header; the leaf ids stay the report column ids.
    const { group, period, readOnly, onResetWorkOrder } = options;
    // Row menu (ui.md:141, :144): "Atur Priority" for a row that has a WO, and "Reset" with its reason.
    const actionsColumn: ColumnDef<ResponseForecastRmDTO> = {
        id: "actions",
        header: "Aksi",
        meta: { label: "Aksi", headerClassName: "px-3 py-1.5 text-[9px] uppercase" },
        cell: ({ row }) => {
            const { work_order_id, work_order_version, has_allocation, sku } = row.original;
            if (!group || !period || work_order_id == null || work_order_version == null) return null;
            return <RowActionMenu subject={sku} unit={{ kind: "RM_GROUP", key: group, ...period }} workOrder={{ id: work_order_id, version: work_order_version }}
                hasAllocation={has_allocation} onReset={onResetWorkOrder ? () => onResetWorkOrder(row.original) : undefined} />;
        },
    };
    if (options.responsive) {
        const detail: ColumnDef<ResponseForecastRmDTO> = {
            id:"actions", header:"Detail", cell: ({row}) => <Button size="icon" variant="ghost" className="size-8 text-primary"
                data-rm-detail={row.original.item_id} aria-label={`Lihat rincian ${row.original.sku}`}
                onClick={() => options.onDetail?.(row.original.item_id)}><ChevronRight/></Button>,
        };
        return [...columns,...workOrderColumns,detail].map(column => {
            const fixed = RM_FIXED_PINS.left.includes(column.id!) || RM_FIXED_PINS.right.includes(column.id!);
            const required = fixed || RM_DEFAULT_PINNING.right.includes(column.id!);
            return {...withMeta(column), ...(required && {enableHiding:false}), ...(fixed && {enablePinning:false})};
        });
    }
    return [
        ...columns.map(withMeta),
        { id: "work_order", header: "Work Order", meta: { headerClassName: "px-3 py-1.5 text-[9px] uppercase" }, columns: workOrderColumns.map(withMeta) },
        ...(readOnly ? [] : [actionsColumn]),
    ];
}
