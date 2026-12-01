// apps/web/src/features/forecast/rm/components/columns.tsx
import { RmNoteCell } from "@/features/forecast/rm/note/components/rm-note-cell";
import type { ColumnDef } from "@tanstack/react-table";
import { SortableHeader } from "@/components/ui/table/sortable";
import { Can } from "@/components/auth/can";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { PERMISSIONS } from "@/shared/permissions";
import { ForecastMonthCell } from "./forecast-month-cell";
import { ForecastModelSummary } from "../../components/forecast-model-summary";
import { FormulaHint, RowActions, SkuCell } from "./column-cells";
import { getPlanningColumns } from "./planning-columns";
import { getSafetyRatioColumn } from "./safety-ratio-column";
import {
  formatForecastPeriod,
  formatQty,
} from "@/features/forecast/components/period-label";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import type { OpenPoPeriod } from "./open-po-columns";
import { isMasterRmColumn } from "../master-columns";

type Period = { month: number; year: number };
type SalesHistoryItem = ResponseForecastRmDTO["sales_history"][number];

// BR10: one total per month; a hover shows the RM Issuance part and the BOM part.
// Without both parts the cell shows the total alone: no tooltip, no invented value.
function UsageHistoryValue({ item }: { item: SalesHistoryItem }) {
  const total = (
    <span className="text-[10px] font-bold tabular-nums text-info">{formatQty(item.actual_sales)}</span>
  );
  if (item.rm_issuance === undefined || item.bom_usage === undefined) {
    return <div className="flex h-9 w-full items-center justify-center rounded-md border border-info/25 bg-info/10">{total}</div>;
  }
  const period = formatForecastPeriod(item.month, item.year);
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          aria-label={`Rincian pemakaian ${period}`}
          className="h-9 w-full rounded-md border border-info/25 bg-info/10 px-0 hover:bg-info/15"
        >
          {total}
        </Button>
      </TooltipTrigger>
      <TooltipContent variant="light" side="top" className="space-y-1 p-2">
        <p className="text-[10px] font-bold uppercase text-primary">{period}</p>
        <p className="font-mono text-[10px] tabular-nums">{`RM Issuance ${formatQty(item.rm_issuance)}`}</p>
        <p className="font-mono text-[10px] tabular-nums">{`BOM ${formatQty(item.bom_usage)}`}</p>
      </TooltipContent>
    </Tooltip>
  );
}

export function getForecastRmColumns({
  periods,
  onEditSafetyRatio,
  onRunRow,
  onResetRow,
  onModelHistory,
  onWorkOrder,
  sortBy,
  sortOrder,
  onSort,
  fgForecastActive,
  showModel = false,
  safetyWindowMonths = 4,
  salesHistoryMonths = 3,
  openPoPeriods = [],
  onOpenPoCell,
  planningMode = false,
  onEditNeed,
  readOnly = false,
}: {
  readOnly?: boolean;
  planningMode?: boolean;
  onEditNeed?: (row: ResponseForecastRmDTO, period: Period) => void;
  periods: Period[];
  onEditSafetyRatio: (row: ResponseForecastRmDTO) => void;
  onRunRow: (row: ResponseForecastRmDTO) => void;
  onResetRow: (row: ResponseForecastRmDTO) => void;
  /** Opens the model history of a row. Master RM passes it only while FG Forecast is inactive (ui.md). */
  onModelHistory?: (row: ResponseForecastRmDTO) => void;
  onWorkOrder: (row: ResponseForecastRmDTO) => void;
  sortBy?: string;
  sortOrder?: "asc" | "desc";
  onSort?: (key: string) => void;
  fgForecastActive: boolean;
  showModel?: boolean;
  safetyWindowMonths?: number;
  salesHistoryMonths?: number;
  openPoPeriods?: OpenPoPeriod[];
  onOpenPoCell?: (row: ResponseForecastRmDTO, period: OpenPoPeriod) => void;
}): ColumnDef<ResponseForecastRmDTO>[] {
  const showModelHistory = !fgForecastActive && onModelHistory !== undefined;
  const sortProps = {
    activeSortBy: sortBy,
    activeSortOrder: sortOrder,
    onSort: onSort ?? (() => {}),
  };
  const columns: ColumnDef<ResponseForecastRmDTO>[] = [
    {
      id: "rm_code",
      enableHiding: false,
      meta: { label: "Kode" },
      header: () => (
        <span className="flex items-center gap-1">
          <SortableHeader label="Kode" sortKey="code" {...sortProps} />
        </span>
      ),
      // BR15: an Others RM is forecast by hand; no run computes it, so its row has no Run action.
      cell: ({ row }) => (
        <SkuCell
          row={row.original}
          onRun={readOnly || fgForecastActive || row.original.is_others === true ? undefined : onRunRow}
        />
      ),
    },
    {
      id: "rm_name",
      enableHiding: false,
      meta: { label: "Nama RM" },
      header: () => <span className="text-[9px] uppercase">Nama RM</span>,
      cell: ({ row }) => (
        <span className="block w-52 max-w-52 whitespace-normal [overflow-wrap:anywhere] font-medium text-foreground">
          {row.original.rm_name}
        </span>
      ),
    },
    {
      id: "lead_time",
      meta: { label: "Lead Time" },
      header: () => <span className="text-[9px] uppercase">Lead Time</span>,
      cell: ({ row }) => (
        <span className="text-[10px] font-semibold tabular-nums text-foreground">
          {row.original.lead_time != null
            ? `${row.original.lead_time} hari`
            : "-"}
        </span>
      ),
    },
    {
      id: "moq",
      meta: { label: "MOQ" },
      header: () => <span className="text-[9px] uppercase">MOQ</span>,
      cell: ({ row }) => (
        <span className="text-[10px] font-semibold tabular-nums text-foreground">
          {row.original.moq > 0 ? formatQty(row.original.moq) : "-"}
        </span>
      ),
    },
    {
      id: "sales-history",
      meta: { label: `Riwayat Pemakaian (${salesHistoryMonths} bln)` },
      header: () => (
        <span className="text-[9px] uppercase">
          Riwayat Pemakaian ({salesHistoryMonths} bln)
          <span className="block text-[8px] font-medium normal-case text-muted-foreground">Jumlah bulan diatur di Forecast FG</span>
        </span>
      ),
      cell: ({ row }) => (
        <div className="flex items-center gap-2">
          {row.original.sales_history.slice(-salesHistoryMonths).map((h) => (
            <div
              key={`${h.year}-${h.month}`}
              className="flex min-w-[64px] flex-col items-center gap-1"
            >
              <span className="text-[9px] font-medium text-muted-foreground">
                {formatForecastPeriod(h.month, h.year)}
              </span>
              <UsageHistoryValue item={h} />
            </div>
          ))}
        </div>
      ),
    },
    {
      id: "forecast-values",
      meta: { label: "Forecast" },
      header: () => <span className="text-[9px] uppercase">Forecast</span>,
      cell: ({ row }) => {
        if (planningMode && (row.original.planning || fgForecastActive)) {
          const planning = row.original.planning;
          if (!planning) return <span className="text-muted-foreground">Planning tidak tersedia</span>;
          return <div className="flex gap-2">{periods.map((period) => {
            const month = planning.monthly.find((item) => item.month === period.month && item.year === period.year);
            const overridden = month ? month.override_need !== null : false;
            const inHorizon = periods.indexOf(period) < planning.effective_horizon;
            return <div key={`${period.year}-${period.month}`} className="flex min-w-20 flex-col gap-1 rounded-md border border-border p-2">
              {!fgForecastActive && <ForecastMonthCell period={period} row={row.original} readOnly={readOnly} fgForecastActive={false} inTotalNeedHorizon={inHorizon} needBuy={row.original.monthly_data.find((item) => item.month === period.month && item.year === period.year)?.need_buy ?? false} />}
              <div className="flex items-center justify-between gap-1">
                <span className="text-[9px] text-muted-foreground">{formatForecastPeriod(period.month, period.year)}{overridden ? " *" : ""}</span>
                {month?.locked && <span className="text-[8px] font-bold uppercase text-muted-foreground">Kunci</span>}
              </div>
              <span
                className={`font-mono text-sm font-bold ${month ? (overridden ? "text-warning" : "text-foreground") : "text-muted-foreground"}`}
                title={month ? `Sumber: ${formatQty(month.source_need)}${overridden ? " · Override manual" : " · Mengikuti sumber"}` : "Tidak tersedia"}
              >
                {month ? formatQty(month.effective_need) : "—"}
              </span>
              {!readOnly && month && !month.locked && onEditNeed && <Can perm={PERMISSIONS.forecastRm.adjust}><button type="button" className="text-left text-[10px] font-bold text-primary" aria-label={`Ubah kebutuhan ${row.original.rm_name} ${formatForecastPeriod(period.month, period.year)}`} onClick={() => onEditNeed(row.original, period)}>Ubah</button></Can>}
            </div>;
          })}</div>;
        }
        const rowHorizon = row.original.total_need_horizon_effective;
        return (
          <ForecastModelSummary showModel={showModel && !planningMode} months={row.original.monthly_data}>
            <div className="flex items-center gap-2">
              {planningMode && <span className="text-muted-foreground">Planning tidak tersedia</span>}
              {periods.map((p, i) => (
                <ForecastMonthCell
                  key={`${p.year}-${p.month}`}
                  period={p}
                  row={row.original}
                  readOnly={readOnly}
                  fgForecastActive={fgForecastActive}
                  inTotalNeedHorizon={i < rowHorizon}
                  needBuy={row.original.monthly_data.find((month) => month.month === p.month && month.year === p.year)?.need_buy ?? false}
                />
              ))}
            </div>
          </ForecastModelSummary>
        );
      },
    },
    {
      id: "mape",
      meta: { label: "MAPE" },
      header: () => (
        <span className="flex items-center gap-1 text-[9px] uppercase">
          MAPE
          <FormulaHint
            title="Mean Absolute Percentage Error"
            formula="MAPE = AVG(|Aktual - Prediksi| ÷ |Aktual|) × 100%"
            description="Periode dengan aktual 0 tidak dimasukkan. Nilai lebih kecil menunjukkan error relatif yang lebih rendah."
          />
        </span>
      ),
      cell: ({ row }) => {
        const { mape } = row.original;
        return (
          <span className="font-mono text-sm tabular-nums">
            {mape == null ? "-" : `${mape.toFixed(2)}%`}
          </span>
        );
      },
    },
    ...(!readOnly && fgForecastActive && !planningMode
      ? [getSafetyRatioColumn({ periods, onEditSafetyRatio })]
      : []),
    {
      id: "total_forecast",
      meta: { label: "Total Fc" },
      header: () => (
        <span className="flex items-center gap-1 text-[9px] uppercase">
          Total Fc
          <FormulaHint
            title="Total Forecast"
            formula="Total Fc = Σ Final Forecast (sepanjang horizon)"
            description="Akumulasi seluruh forecast bulanan sepanjang horizon yang ditampilkan."
          />
        </span>
      ),
      cell: ({ row }) => (
        <span className="font-mono text-sm tabular-nums">
          {formatQty(row.original.total_forecast)}
        </span>
      ),
    },
    ...(fgForecastActive
      ? ([
          {
            id: "safety_stock",
            meta: { label: "Safety Stok" },
            header: () => (
              <span className="flex items-center gap-1 text-[9px] uppercase">
                Safety Stok
                <FormulaHint
                  title="Safety Stock"
                  formula="Safety Stock = Σ (Safety Stock FC FG × resep BOM)"
                  description="Safety Stock FC dari Forecast FG periode M1; FG tanpa Safety Stock FC memberi 0. Metode Model sudah memuat Safety Stock FC di Forecast M1, jadi tidak ditambahkan lagi di sini. Safety Stock Toko dan Gudang masuk lewat Forecast M1, bukan di sini. Anggota grup anchor memakai % safety grup."
                />
              </span>
            ),
            cell: ({ row }) => (
              <span className="font-mono text-sm tabular-nums">
                {planningMode ? (row.original.planning ? formatQty(row.original.planning.safety_stock) : "Tidak tersedia") : formatQty(row.original.planning?.safety_stock ?? row.original.safety_stock)}
              </span>
            ),
          },
        ] satisfies ColumnDef<ResponseForecastRmDTO>[])
      : []),
    {
      id: "total_demand",
      meta: { label: "Total Demand" },
      header: () => (
        <span className="flex items-center gap-1 text-[9px] uppercase">
          Total Demand
          <FormulaHint
            title="Total Demand"
            formula="Total Demand = Total Forecast + Safety Stock"
            description="Angka acuan kebutuhan total: total forecast ditambah Safety Stock."
          />
        </span>
      ),
      cell: ({ row }) => (
        <span className="font-mono text-sm font-bold tabular-nums text-destructive">
          {formatQty(row.original.total_demand)}
        </span>
      ),
    },
    ...getPlanningColumns({ readOnly, planningMode, periodsLength: periods.length, onWorkOrder, openPoPeriods, onOpenPoCell }).filter((column) => planningMode || !column.id || isMasterRmColumn(column.id)),
    {
      id: "need_produce",
      meta: { label: "Need Purch." },
      header: () => (
        <span className="flex items-center gap-1">
          <SortableHeader
            label="Need Purch."
            sortKey="need_produce"
            {...sortProps}
          />
          <FormulaHint
            title="Need Purchase"
            formula={planningMode ? "Need Purchase dari perencanaan backend" : "Need Purchase = Final Forecast Bulan 1 − Stok Saat Ini"}
            description={planningMode ? "Nilai kebutuhan mengikuti hasil backend sesuai mode dan periode pilihan." : "Nilai positif menunjukkan kebutuhan pembelian; nilai negatif menunjukkan stok masih tersisa."}
          />
        </span>
      ),
      cell: ({ row }) => {
        const anchor = periods[0] ? row.original.monthly_data.find((month) => month.month === periods[0]?.month && month.year === periods[0]?.year) : undefined;
        const needProduce = readOnly || planningMode ? row.original.need_produce : anchor ? (anchor.final_forecast ?? anchor.base_forecast) - row.original.current_stock : row.original.need_produce;
        const label = needProduce > 0
          ? `Pembelian ${formatQty(needProduce)}`
          : needProduce < 0
            ? `Sisa ${formatQty(Math.abs(needProduce))}`
            : "0";
        return (
          <span className={`inline-flex items-center rounded-md border px-2 py-1 font-mono text-xs font-bold tabular-nums ${needProduce > 0 ? "border-destructive/20 bg-destructive/5 text-destructive" : needProduce < 0 ? "border-success/20 bg-success/5 text-success" : "border-border bg-muted text-muted-foreground"}`}>
            {label}
          </span>
        );
      },
    },
    ...(!fgForecastActive
      ? ([
          {
            id: "recipe_safety_stock_avg",
            meta: { label: `Safety Stok (Avg ${safetyWindowMonths}Bln)` },
            header: () => (
              <span className="flex items-center gap-1 text-[9px] uppercase">
                Safety Stok (Avg {safetyWindowMonths}Bln)
                <FormulaHint
                  title={`Safety Stock — Avg ${safetyWindowMonths} Bulan`}
                  formula={`Safety Stock = AVG(pemakaian RM: RM Issuance + BOM, ${safetyWindowMonths} bulan terakhir)`}
                  description={`Safety Stock dasar — rata-rata pemakaian RM ${safetyWindowMonths} bulan terakhir: pengeluaran RM (RM Issuance) ditambah kebutuhan RM yang diturunkan dari pemakaian FG melalui resep (BOM). RM grup anchor memakai Safety Stock dari resep BOM: anggota memakai % safety grup; FG lain pada RM anchor memakai rata-rata pengeluaran FG ${safetyWindowMonths} bulan terakhir × %Safety FG.`}
                />
              </span>
            ),
            cell: ({ row }) => (
              <span className="font-mono text-sm tabular-nums text-muted-foreground">
                {formatQty(row.original.planning?.safety_stock ?? row.original.effective_safety_stock)}
              </span>
            ),
          },
        ] satisfies ColumnDef<ResponseForecastRmDTO>[])
      : []),
    // rm-notes: the note of the read month (periods[0], plan N8).
    { id: "note", meta: { label: "Catatan" }, header: "Catatan", cell: ({ row }) => <RmNoteCell rmSlug={row.original.rm_slug} rmName={row.original.rm_name} rmCode={row.original.rm_code} period={periods[0]} note={row.original.note} readOnly={readOnly} /> },
    {
      id: "actions",
      header: "AKSI",
      cell: ({ row }) => planningMode && fgForecastActive ? null : <RowActions row={row.original} onReset={readOnly ? undefined : onResetRow} onModelHistory={showModelHistory ? onModelHistory : undefined} />,
    },
  ];
    return columns.filter((column) => column.id !== "actions" || !readOnly || showModelHistory);
}
