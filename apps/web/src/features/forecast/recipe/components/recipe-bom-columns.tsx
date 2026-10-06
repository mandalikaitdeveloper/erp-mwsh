import type { ColumnDef } from "@tanstack/react-table";
import type { QueryFGRecipeBOMDTO, ResponseFGRecipeDTO } from "@erp/shared/forecast/recipe/recipe.schema";
import { BomAmount } from "./bom-amount";

export function bomPeriods(period: QueryFGRecipeBOMDTO, history = false): { month: number; year: number }[] {
  const anchor = period.start_year * 12 + period.start_month - 1;
  return Array.from({ length: history ? 4 : period.horizon }, (_, index) => {
    const absolute = anchor + (history ? index - 4 : index);
    return { month: absolute % 12 + 1, year: Math.floor(absolute / 12) };
  });
}

export function recipeBomColumns(period: QueryFGRecipeBOMDTO): ColumnDef<ResponseFGRecipeDTO>[] {
  const columns: ColumnDef<ResponseFGRecipeDTO>[] = [true, false].flatMap(history =>
    bomPeriods(period, history).map(({ month, year }) => ({
      id: `${history ? "history" : "forecast"}:${year}-${month}`,
      header: `${history ? "Pengeluaran" : "Forecast"} ${month}/${year}`,
      enableSorting: false,
      cell: ({ row }) => {
        const calculation = row.original.calculation;
        const amount = (history ? calculation?.history : calculation?.forecast)?.find(entry => entry.month === month && entry.year === year)?.amount;
        return <BomAmount amount={amount} missingLabel={!calculation ? "Perhitungan belum tersedia" : !calculation.eligible ? "FG tidak memenuhi syarat" : history ? "Belum ada pengeluaran" : "Belum ada Forecast"} />;
      },
    })),
  );
  columns.push({
    id: "bom-safety-stock", header: `Safety Stock ${period.start_month}/${period.start_year}`, enableSorting: false,
    cell: ({ row }) => <BomAmount amount={row.original.calculation?.safety_stock} missingLabel={!row.original.calculation ? "Perhitungan belum tersedia" : !row.original.calculation.eligible ? "FG tidak memenuhi syarat" : "Belum ada Safety Stock"} />,
  });
  return columns;
}
