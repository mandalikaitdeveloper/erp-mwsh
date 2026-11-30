import type { Cell, ColumnDef } from "@tanstack/react-table";
import { RmNoteCell } from "@/features/forecast/rm/note/components/rm-note-cell";
import { Link } from "@tanstack/react-router";
import { ClipboardCheck, LockKeyhole } from "lucide-react";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Can } from "@/components/auth/can";
import { usePermissions } from "@/features/auth/use.permissions";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { PERMISSIONS } from "@/shared/permissions";
import { cn } from "@/lib/utils";
import { formatForecastPeriod } from "@/features/forecast/components/period-label";
import { stockLineText } from "../paired-fg-stock.labels";
import { formatRmQuantity, planningNeedCells, workOrderReviewState, type WorkOrderReviewState } from "../recommendation-state";
import { poPermission } from "@/features/purchase/po/po-permissions";
import type { getForecastRmColumns } from "./columns";
import { ForecastModelSummary } from "../../components/forecast-model-summary";
import { FormulaHint } from "./column-cells";
import { findWorkOrderPoGap, workOrderPoGapLabel } from "./work-order-po-gap";
import { formatPeriodMonthLabel } from "@/shared/period-month-options";

function Quantity({ value, danger = false }: { value: number | null; danger?: boolean }) {
    return <span className={cn("text-sm font-bold tabular-nums", danger ? "text-destructive" : "text-foreground")}>{value === null ? "—" : formatRmQuantity(value)}</span>;
}

/** Show the earlier RM balance only when no paired FG stock contributes to the current stock. */
function StockCountNote({ lastBalance, fgStock }: { lastBalance: ResponseForecastRmDTO["stock_last_balance"]; fgStock: number }) {
    if (!lastBalance || fgStock > 0) return null;
    return <div className="mt-1 flex flex-col items-start gap-0.5">
        <Badge variant="outline" className="border-warning/40 bg-warning/10 text-[9px] text-warning">Belum SO bulan ini</Badge>
        <span className="text-[9px] text-muted-foreground">{`Saldo terakhir ${formatPeriodMonthLabel(lastBalance.period_month)}: ${formatRmQuantity(lastBalance.qty)}`}</span>
    </div>;
}

const RECOMMENDATION_FORMULA = "Rekomendasi = maks(0, Total Need + Safety Stock − Stok fisik − Total Open PO − Di QC)";
const RECOMMENDATION_DESCRIPTION = "Setara dengan maks(0, Total Need − (Net Stock + Total Open PO + Di QC)). Safety Stock diperhitungkan sekali; hasil positif berarti perlu beli.";

/** A yield has up to 6 decimals (anchor-group BR3); the tooltip shows it as stored. */
const yieldFormatter = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 6 });

/** anchor-group BR19: a member Final shows its rounding on hover, from server values only. */
function FinalRecommendationValue({ row, quantity }: { row: ResponseForecastRmDTO; quantity: number }) {
    const anchor = row.planning?.anchor;
    const base = anchor?.base_recommendation_quantity;
    const sheets = anchor?.recommendation_sheets;
    const yieldPerUnit = anchor?.yield_per_anchor_unit;
    if (anchor?.role !== "MEMBER" || base == null || sheets == null || yieldPerUnit == null) return <Quantity value={quantity} />;
    const yieldText = yieldFormatter.format(yieldPerUnit);
    // A decimal yield rounds Final up to the 2-decimal Work Order scale (BR19).
    const product = `${formatRmQuantity(sheets)} × ${yieldText}${Number.isInteger(yieldPerUnit) ? "" : ", dibulatkan ke atas ke 2 desimal"}`;
    return <Tooltip>
        <TooltipTrigger asChild>
            <Button type="button" variant="ghost" className="h-auto px-1 py-0.5" aria-label={`Rincian Final Rekomendasi ${row.rm_name}`}><Quantity value={quantity} /></Button>
        </TooltipTrigger>
        <TooltipContent variant="light" sideOffset={6} collisionPadding={12} className="w-64 max-w-[calc(100vw-1.5rem)] space-y-1 whitespace-normal px-3 py-2.5 text-left text-xs leading-5 tabular-nums">
            <p>{`Rekomendasi Base ${formatRmQuantity(base)} ÷ Yield ${yieldText}`}</p>
            <p>{`Dibulatkan ke atas: ${formatRmQuantity(sheets)} lembar`}</p>
            <p className="border-t border-border pt-1 font-bold">{`${product} = ${formatRmQuantity(quantity)}`}</p>
        </TooltipContent>
    </Tooltip>;
}

function FormulaHeader({ title, formula, description }: { title: string; formula: string; description: string }) {
    return <span className="flex items-center text-[9px] uppercase">{title}<FormulaHint title={title} formula={formula} description={description} /></span>;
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
    if (readOnly) return <div className="flex gap-2">{cells.map(cell => <span key={`${cell.year}-${cell.month}`} aria-label={`Kebutuhan arsip ${row.rm_name} ${formatForecastPeriod(cell.month, cell.year)}`} title={cell.source === undefined ? "Sumber tidak tersedia" : `Kebutuhan sumber: ${formatRmQuantity(cell.source)}${cell.overridden ? " · Override manual" : ""}`} className={cn("flex h-9 w-20 shrink-0 items-center justify-center rounded-md border border-border text-sm font-bold tabular-nums", cell.insufficient ? "text-destructive" : "text-foreground", cell.inHorizon ? "bg-muted/50" : "bg-card")}>{cell.amount === undefined ? "—" : formatRmQuantity(cell.amount)}{cell.overridden ? " *" : ""}</span>)}</div>;
    return <div className="flex gap-2">{cells.map(cell => <Tooltip key={`${cell.year}-${cell.month}`}>
        <TooltipTrigger asChild>
            <Button variant="ghost" type="button" disabled={readOnly || !canAdjust || cell.locked || !onEdit || cell.amount === undefined}
                onClick={() => onEdit?.(row, cell)} aria-label={`${readOnly ? "Kebutuhan arsip" : "Ubah kebutuhan"} ${row.rm_name} ${formatForecastPeriod(cell.month, cell.year)}`}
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
function WorkOrderReviewCell({ row, readOnly, onReview }: { row: ResponseForecastRmDTO; readOnly?: boolean; onReview?: (row: ResponseForecastRmDTO) => void }) {
    const state = workOrderReviewState(row);
    const category = row.planning?.purchase_category ?? null;
    const pill = <span className={cn("whitespace-nowrap rounded-full border px-2 py-0.5 text-[9px] font-black uppercase tracking-widest", REVIEW_PILL[state])}>{REVIEW_LABELS[state]}</span>;
    // Review is open while the period has no Work Order or a DRAFT one; APPROVED closes it.
    if (row.work_order_status === "APPROVED" || readOnly || !onReview) return pill;
    if (!category) return <div className="flex flex-col gap-1">{pill}<span className="text-[9px] text-muted-foreground">Supplier prioritas belum valid</span></div>;
    // Without a Work Order only the correction can run, so only its key opens the review.
    const keys = row.work_order_status === "DRAFT"
        ? [poPermission(category, "candidate-approve"), poPermission(category, "candidate-correction")]
        : [poPermission(category, "candidate-correction")];
    return <div className="flex flex-wrap items-center gap-2">{pill}
        <Can anyOf={keys}>
            <Button size="sm" variant="outline" className="h-7 px-2 text-xs" aria-label={`Approve atau koreksi Work Order ${row.rm_name}`} onClick={() => onReview(row)}>
                <ClipboardCheck className="size-3.5" aria-hidden /> Review
            </Button>
        </Can>
    </div>;
}

/** "Cadangan Prodev" shows only when at least one row holds a reservation above 0 (BR8). */
export const hasProdevReservation = (rows: readonly ResponseForecastRmDTO[] | undefined): boolean =>
    rows?.some((row) => (row.prodev_reservation ?? 0) > 0) ?? false;

export function getRmRecommendationColumns(options: Parameters<typeof getForecastRmColumns>[0] & {
    onEditHorizon: (row: ResponseForecastRmDTO) => void;
    onReviewWorkOrder?: (row: ResponseForecastRmDTO) => void;
    group?: string;
    /** Adds the "Cadangan Prodev" column. The list sets it from `hasProdevReservation`. */
    showProdevReservation?: boolean;
    /** Failure note of the last bulk WO approval by Work Order id (wo-single-approval AC25), shown in Status WO. */
    approvalFailures?: ReadonlyMap<number, string>;
}): ColumnDef<ResponseForecastRmDTO>[] {
    const isTester = options.group === "TESTER";
    // TESTER tab: the anchor group name and the member yield only (user decision 2026-11-12).
    const anchorLeadingColumns: ColumnDef<ResponseForecastRmDTO>[] = isTester ? [
        { id: "anchor_group", header: "Grup", cell: ({ row }) => <span className="text-xs font-semibold">{row.original.planning?.anchor?.group_name ?? "—"}</span> },
    ] : [];
    const recommendationTitle = isTester ? "Final Rekomendasi" : "Rekomendasi";
    // anchor-group BR19: the member Base before the rounding to whole sheets; the anchor row has none.
    const testerBaseColumns: ColumnDef<ResponseForecastRmDTO>[] = isTester ? [
        { id: "recommendation_base", meta: { label: "Rekomendasi Base" }, header: () => <FormulaHeader title="Rekomendasi Base" formula={RECOMMENDATION_FORMULA} description={RECOMMENDATION_DESCRIPTION} />,
            cell: ({ row }) => <Quantity value={row.original.planning?.anchor?.base_recommendation_quantity ?? null} /> },
    ] : [];
    const anchorMetricColumns: ColumnDef<ResponseForecastRmDTO>[] = isTester ? [
        // Member rows only: the group yield (pcs per anchor unit). The anchor row has none.
        { id: "anchor_yield", header: "Yield (pcs/unit)", cell: ({ row }) => <Quantity value={row.original.planning?.anchor?.yield_per_anchor_unit ?? null} /> },
    ] : [];

    const columns: ColumnDef<ResponseForecastRmDTO>[] = [
        ...anchorLeadingColumns,
        { id: "rm_name", enableHiding: false, header: "Material", size: 220, cell: ({ row }) => <div className="w-52 max-w-52 whitespace-normal [overflow-wrap:anywhere]">
            <Can perm={PERMISSIONS.forecastRecipe.read} fallback={<p className="text-sm font-bold text-foreground">{row.original.rm_name}</p>}>
                <Link to="/forecast/recipe/materials/$rm_slug" params={{ rm_slug: row.original.rm_slug }}
                    search={{ tab: "recipes", start_month: options.periods[0]?.month, start_year: options.periods[0]?.year, horizon: Math.max(4, options.periods.length) }}
                    className="text-sm font-bold text-primary underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    aria-label={`Detail BOM ${row.original.rm_name}`}>
                    {row.original.rm_name}
                </Link>
            </Can>
            <p className="text-[9px] text-muted-foreground">{row.original.rm_code ?? "Tanpa kode"}</p>
            {row.original.planning && !row.original.planning.supplier_priority_valid && <p className="text-[9px] text-destructive">Supplier prioritas tidak valid</p>}
        </div> },
        { id: "moq", header: "MOQ", cell: ({ row }) => <Quantity value={row.original.moq} /> },
        { id: "recipe_safety_stock_avg", meta: { label: "Safety Stock" }, header: () => <span className="flex items-center text-[9px] uppercase">Safety Stock<FormulaHint title="Safety Stock" formula="FG Forecast aktif: Kontribusi resep = Σ (safety FG × resep BOM)" description="Aturan ini berlaku saat FG Forecast aktif untuk FG Model biasa, yaitu FG selain FG Others yang tidak dihitung sebagai anggota grup anchor. Bagian safety M1 adalah Base M1 dikali jumlah % Safety sistem dan % Safety manual, minimal 0, pada bulan pertama run. Tanpa baris Safety Stock FC, bagian ini 0. Kebutuhan M1 bahan memakai Final M1 FG dikurangi bagian itu, minimal 0. Bagian itu, dibulatkan ke unit FG, menjadi safety FG. Pada bulan lain, safety FG memakai Safety Stock FC bulan itu. Kasus lain memakai aturan yang sudah ada. Bahan anchor juga menambah sisa safety anggota grup setelah cakupan stok dan suplai, dalam satuan stok. Nilai berasal dari backend." /></span>, cell: ({ row }) => <span className="text-sm font-bold tabular-nums text-foreground">{formatRmQuantity(row.original.planning?.safety_stock ?? row.original.effective_safety_stock)}</span> },
        { id: "net_stock", meta: { label: "Net Stock" }, header: () => <FormulaHeader title="Net Stock" formula="Net Stock = Stok fisik − Safety Stock" description="Stok yang tersedia setelah menyisihkan Safety Stock. Nilainya dapat negatif." />, cell: ({ row }) => <div><Quantity value={row.original.net_stock} danger={row.original.net_stock < 0} /><p className="text-[9px] text-muted-foreground">{stockLineText(row.original)}</p><StockCountNote lastBalance={row.original.stock_last_balance} fgStock={row.original.paired_fg_stock?.fg_stock ?? 0} /></div> },
        { id: "in_qc", meta: { label: "Di QC" }, header: () => <FormulaHeader title="Di QC" formula="Di QC = HOLD + GOOD di gudang QC (bulan ini)" description="Barang yang sudah diterima tetapi belum diserahkan dari QC. REJECT tidak dihitung. Tidak termasuk Stok fisik, tetapi mengurangi rekomendasi supaya tidak dibeli lagi. Kertas Tester: hanya lot yang akan masuk stok FG." />, cell: ({ row }) => <Quantity value={row.original.in_qc_quantity ?? 0} /> },
        { id: "current_stock_open_po", meta: { label: "Stok + Open PO" }, header: () => <FormulaHeader title="Stok + Open PO" formula="Stok + Open PO = Net Stock + Total Open PO" description="Menggunakan stok setelah dikurangi Safety Stock, ditambah kuantitas Open PO yang masih terbuka." />, cell: ({ row }) => <span className="text-sm font-bold tabular-nums text-foreground">{formatRmQuantity(row.original.available_stock)}</span> },
        ...(options.showProdevReservation ? [{ id: "prodev_reservation", meta: { label: "Cadangan Prodev" }, header: () => <FormulaHeader title="Cadangan Prodev" formula="Suplai General = Stok + Di QC + Open PO − Cadangan Prodev + Suplai selesai" description="Bagian Open PO yang ditahan Work Order Prodev dari Proyeksi yang masih Open. Nilai berasal dari backend dan sudah dikurangkan dari suplai General." />, cell: ({ row }) => <Quantity value={(row.original.prodev_reservation ?? 0) > 0 ? row.original.prodev_reservation ?? null : null} /> } satisfies ColumnDef<ResponseForecastRmDTO>] : []),
        { id: "sales-history", meta: { label: "Sales History" }, header: ({ table }) => <div><span className="text-[9px] font-bold uppercase">Sales History</span><p className="text-[9px] font-normal text-muted-foreground">{options.salesHistoryMonths ?? 3} bulan terakhir · diatur di Forecast FG</p><MonthLabels periods={(table.options.data[0]?.sales_history ?? []).slice(-(options.salesHistoryMonths ?? 3))} /></div>, cell: ({ row, table }) => <div className="flex gap-2">{(table.options.data[0]?.sales_history ?? []).slice(-(options.salesHistoryMonths ?? 3)).map(period => {
            const actual = row.original.sales_history.find(item => item.month === period.month && item.year === period.year)?.actual_sales;
            return <span key={`${period.year}-${period.month}`} aria-label={`Sales ${row.original.rm_name} ${formatForecastPeriod(period.month, period.year)}`} className="flex h-9 w-20 shrink-0 items-center justify-center rounded-md border border-border bg-muted/50 text-sm font-bold tabular-nums text-foreground">{actual === undefined ? "—" : formatRmQuantity(actual)}</span>;
        })}</div> },
        { id: "lead_time", header: "LT", cell: ({ row }) => <div><Quantity value={row.original.lead_time} /><p className="text-[9px] text-muted-foreground">Hari</p></div> },
        { id: "forecast-values", meta: { label: "Needs Buy" }, header: () => <div><span className="text-[9px] font-bold uppercase">Needs Buy</span><p className="text-[9px] font-normal text-muted-foreground">{options.periods.length} bulan{!options.readOnly && <Can perm={PERMISSIONS.forecastRm.adjust}> · klik untuk ubah</Can>}</p><MonthLabels periods={options.periods} /></div>, size: options.periods.length * 88, cell: ({ row }) => (
            <ForecastModelSummary showModel={Boolean(options.showModel) && row.original.planning?.source === "RM_ENGINE"} months={row.original.monthly_data}>
                <NeedCells row={row.original} periods={options.periods} readOnly={options.readOnly} onEdit={options.readOnly ? undefined : options.onEditNeed} />
            </ForecastModelSummary>
        ) },
        ...anchorMetricColumns,
        { id: "total_need", enableHiding: false, meta: { label: "Total Need" }, header: () => <FormulaHeader title="Total Need" formula="Total Need = Σ kebutuhan efektif dalam horizon RM" description="Menjumlahkan kebutuhan dari periode mulai sesuai horizon yang dipilih per RM. Override manual, termasuk nol, menggantikan kebutuhan sumber." />, cell: ({ row }) => {
            const planning = row.original.planning;
            if (!planning) return <span className="text-xs text-muted-foreground">Tidak tersedia</span>;
            const value = <span className="inline-flex items-center gap-2 whitespace-nowrap"><span className="text-sm font-bold tabular-nums text-foreground">{formatRmQuantity(planning.total_need)}</span><span className="rounded-full border border-border bg-muted px-2 py-0.5 text-[9px] font-semibold text-muted-foreground">{planning.effective_horizon} bln</span></span>;
            const anchor = options.periods[0];
            const locked = anchor && planning.monthly.find(month => month.month === anchor.month && month.year === anchor.year)?.locked;
            if (options.readOnly) return value;
            return <Tooltip>
                <Can perm={PERMISSIONS.forecastRm.adjust} fallback={<TooltipTrigger asChild><span tabIndex={0} className="inline-flex h-9 items-center">{value}</span></TooltipTrigger>}>
                    <TooltipTrigger asChild><Button variant="ghost" className="h-9 px-1.5" disabled={locked} aria-label={`Ubah horizon Total Need ${row.original.rm_name}`} onClick={() => options.onEditHorizon(row.original)}>{value}</Button></TooltipTrigger>
                </Can>
                <TooltipContent variant="light" sideOffset={6} collisionPadding={12} className="w-64 max-w-[calc(100vw-1.5rem)] space-y-2 whitespace-normal px-3 py-2.5 text-left text-xs leading-5">
                    <p>Total Need: kebutuhan selama {planning.effective_horizon} bulan dari periode mulai.</p>
                    <p className="border-t border-border pt-2"><span className="text-muted-foreground">Pembanding 2 bulan pertama: </span><span className="font-bold tabular-nums">{formatRmQuantity(planning.total_need_two_months)}</span></p>
                    <p className="text-muted-foreground">Rekomendasi memakai Total Need sesuai horizon RM, kemudian memperhitungkan Safety Stock, stok, dan Open PO.</p>
                </TooltipContent>
            </Tooltip>;
        } },
        ...testerBaseColumns,
        { id: "recommendation", meta: { label: recommendationTitle }, header: () => isTester
            ? <FormulaHeader title="Final Rekomendasi" formula="Final Rekomendasi = ROUNDUP(Rekomendasi Base ÷ Yield) × Yield" description="Dibulatkan ke atas ke lembar utuh. Yield desimal: hasilnya dibulatkan lagi ke atas ke 2 desimal (skala Work Order). Baris anchor (KA) tidak dibulatkan." />
            : <FormulaHeader title="Rekomendasi" formula={RECOMMENDATION_FORMULA} description={RECOMMENDATION_DESCRIPTION} />, cell: ({ row }) => {
            if (!row.original.planning) return <span className="text-xs text-muted-foreground">Tidak tersedia</span>;
            const quantity = row.original.planning.recommendation_quantity;
            return <div className="flex flex-wrap items-center gap-2"><FinalRecommendationValue row={row.original} quantity={quantity} /><span className={cn("whitespace-nowrap rounded-full border px-2 py-0.5 text-[9px] font-black uppercase tracking-widest", quantity > 0 ? "border-warning/25 bg-warning/10 text-warning" : "border-success/25 bg-success/10 text-success")}>{quantity > 0 ? "Perlu beli" : "Cukup"}</span></div>;
        } },
        { id: "open_po_monthly", meta: { label: "Open PO" }, header: () => <div><span>Open PO</span><MonthLabels periods={options.openPoPeriods ?? []} /></div>, cell: ({ row }) => <div className="flex gap-2">{(options.openPoPeriods ?? []).map(period => {
            const quantity = row.original.open_po_monthly.find(item => item.month === period.month && item.year === period.year)?.quantity ?? 0;
            const gap = findWorkOrderPoGap(row.original, period);
            const baseLabel = `Open PO ${row.original.rm_name} ${formatForecastPeriod(period.month, period.year)}: ${formatRmQuantity(quantity)}`;
            const button = <Button variant="ghost" key={`${period.year}-${period.month}`} type="button" disabled={!options.onOpenPoCell} aria-label={gap ? `${baseLabel}. ${workOrderPoGapLabel(gap)}` : baseLabel} onClick={() => options.onOpenPoCell?.(row.original, period)} className={cn("relative flex h-9 w-20 shrink-0 items-center justify-center rounded-md border bg-card px-2 py-1.5 text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", gap ? "border-warning/50" : "border-border")}><span className="text-sm font-bold tabular-nums">{formatRmQuantity(quantity)}</span>{gap && <span aria-hidden className="absolute -top-2 right-0.5 rounded-full border border-warning/25 bg-card px-1 text-[8px] font-black leading-3 text-warning">≠ WO</span>}</Button>;
            if (!gap) return button;
            return <Tooltip key={`${period.year}-${period.month}`}>
                <TooltipTrigger asChild><span className="inline-flex">{button}</span></TooltipTrigger>
                <TooltipContent variant="light" sideOffset={6} className="whitespace-normal px-3 py-2 text-xs tabular-nums">{workOrderPoGapLabel(gap)}</TooltipContent>
            </Tooltip>;
        })}</div> },
        { id: "total_po", header: "Total Open PO", cell: ({ row }) => <Quantity value={row.original.open_po_quantity} /> },
        // rm-notes: the note of the read month (periods[0], plan N8).
        { id: "note", meta: { label: "Catatan" }, header: "Catatan", cell: ({ row }) => <RmNoteCell rmSlug={row.original.rm_slug} rmName={row.original.rm_name} rmCode={row.original.rm_code} period={options.periods[0]} note={row.original.note} readOnly={options.readOnly} /> },
    ];
    const workOrderColumns: ColumnDef<ResponseForecastRmDTO>[] = [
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
                <WorkOrderReviewCell row={row.original} readOnly={options.readOnly} onReview={options.onReviewWorkOrder} />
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
    return [...columns.map(withMeta), { id: "work_order", header: "Work Order", meta: { headerClassName: "px-3 py-1.5 text-[9px] uppercase" }, columns: workOrderColumns.map(withMeta) }];
}
