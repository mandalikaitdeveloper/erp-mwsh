import type { ColumnDef } from "@tanstack/react-table";
import type { ResponseProductionRecipeListItemDTO } from "@erp/shared/production/recipe/recipe.schema";
import { BomAmount, IneligiblePill, SalesMonthPill } from "./bom-amount";

type RecipeItem = ResponseProductionRecipeListItemDTO;

function BomHeader({ title, caption }: { title: string; caption: string }) {
  return (
    <span className="flex flex-col items-end gap-0.5 text-right">
      <span>{title}</span>
      <span className="text-[9px] font-normal normal-case text-muted-foreground">{caption}</span>
    </span>
  );
}

/**
 * The three calculated columns of the tab "Sudah Ada Resep" (BR28). An FG item that is not ACTIVE
 * shows the label "FG tidak memenuhi syarat" in each of them (ui.md, List).
 */
export function recipeBomColumns(horizon: number): ColumnDef<RecipeItem>[] {
  return [
    {
      id: "sales",
      meta: { label: "Sales" },
      enableSorting: false,
      header: () => <BomHeader title="Sales" caption="4 bulan terakhir" />,
      cell: ({ row }) => row.original.calculation.eligible
        ? (
          <div className="flex flex-wrap justify-end gap-1">
            {row.original.calculation.history.map((month) => (
              <SalesMonthPill key={`${month.year}-${month.month}`} month={month} />
            ))}
          </div>
        )
        : <div className="flex justify-end"><IneligiblePill /></div>,
    },
    {
      id: "forecast",
      meta: { label: "Forecast" },
      enableSorting: false,
      header: () => <BomHeader title="Forecast" caption={`${horizon} bulan ke depan`} />,
      cell: ({ row }) => row.original.calculation.eligible
        ? <div className="flex justify-end"><BomAmount amount={row.original.calculation.forecast} /></div>
        : <div className="flex justify-end"><IneligiblePill /></div>,
    },
    {
      id: "safety_stock",
      meta: { label: "Safety Stock" },
      enableSorting: false,
      header: () => <BomHeader title="Safety Stock" caption={`${horizon} bulan ke depan`} />,
      cell: ({ row }) => row.original.calculation.eligible
        ? <div className="flex justify-end"><BomAmount amount={row.original.calculation.safety_stock} /></div>
        : <div className="flex justify-end"><IneligiblePill /></div>,
    },
  ];
}
