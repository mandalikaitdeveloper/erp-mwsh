import { InfoCard } from "@/components/ui/info-card";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { ResponseProductionRecipeComponentDTO, ProductionRecipeMonthlyDTO } from "@erp/shared/production/recipe/recipe.schema";
import { BomAmount, bomQuantity } from "./bom-amount";

const monthLabel = (month: ProductionRecipeMonthlyDTO) => `${month.month}/${String(month.year).slice(-2)}`;

const amountText = (month: ProductionRecipeMonthlyDTO) => (month.amount.available ? bomQuantity.format(month.amount.value) : "–");

/** The right card of the component detail: the FG items that use the component (BR28, ui.md). */
export function ComponentAllocations({ detail }: { detail: ResponseProductionRecipeComponentDTO }) {
  const label = "Alokasi material ke produk";
  if (detail.allocations.length === 0) {
    return (
      <InfoCard label={label}>
        <p className="text-sm text-muted-foreground">Material belum digunakan oleh produk yang memenuhi syarat.</p>
      </InfoCard>
    );
  }

  return (
    <InfoCard label={label} className="min-w-0">
      <div className="overflow-x-auto">
        <Table aria-label={`Alokasi material ${detail.component.sku}`}>
          <TableHeader>
            <TableRow>
              <TableHead className="text-[9px] uppercase">Kode</TableHead>
              <TableHead className="text-[9px] uppercase">Nama produk</TableHead>
              {detail.totals.history.map((month) => (
                <TableHead key={`${month.year}-${month.month}`} className="text-right text-[9px] uppercase">{monthLabel(month)}</TableHead>
              ))}
              <TableHead className="text-right text-[9px] uppercase">Kebutuhan dari Forecast</TableHead>
              <TableHead className="text-right text-[9px] uppercase">Safety Stock × BOM</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {detail.allocations.map((row) => (
              <TableRow key={row.item_id}>
                <TableCell className="font-mono text-xs font-bold">{row.sku}</TableCell>
                <TableCell className="text-sm">{row.name}</TableCell>
                {row.history.map((month) => (
                  <TableCell key={`${month.year}-${month.month}`} className="text-right tabular-nums">{amountText(month)}</TableCell>
                ))}
                <TableCell className="text-right"><div className="flex justify-end"><BomAmount amount={row.monthly} /></div></TableCell>
                <TableCell className="text-right"><div className="flex justify-end"><BomAmount amount={row.safety_stock} /></div></TableCell>
              </TableRow>
            ))}
          </TableBody>
          <TableFooter>
            <TableRow className="font-bold">
              <TableCell colSpan={2}>Total alokasi material</TableCell>
              {detail.totals.history.map((month) => (
                <TableCell key={`${month.year}-${month.month}`} className="text-right tabular-nums">{amountText(month)}</TableCell>
              ))}
              <TableCell />
              <TableCell />
            </TableRow>
          </TableFooter>
        </Table>
      </div>
    </InfoCard>
  );
}
