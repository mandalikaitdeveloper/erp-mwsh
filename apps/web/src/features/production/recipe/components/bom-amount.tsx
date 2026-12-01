import { StatusPill } from "@/components/ui/status-pill";
import type { ProductionRecipeAmountDTO, ProductionRecipeMonthlyDTO } from "@erp/shared/production/recipe/recipe.schema";

// Copied from the legacy forecast recipe folder and adapted (N12). Indonesian locale: a decimal comma.
export const bomQuantity = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 6 });

/** The label of a calculated cell with no source yet (BR28, DS-G06). One pill per column. */
export function NotAvailablePill() {
  return <StatusPill className="border-border bg-muted text-muted-foreground">Belum tersedia</StatusPill>;
}

/** The label of an FG item that is not ACTIVE (BR28). */
export function IneligiblePill() {
  return <StatusPill className="border-border bg-muted text-muted-foreground">FG tidak memenuhi syarat</StatusPill>;
}

/** One calculated number, or the pill when the source has no value yet. */
export function BomAmount({ amount }: { amount: ProductionRecipeAmountDTO }) {
  return amount.available
    ? <span className="tabular-nums">{bomQuantity.format(amount.value)}</span>
    : <NotAvailablePill />;
}

/** One history month of the "Sales" cell, as "7/26 120" (ui.md, List). */
export function SalesMonthPill({ month }: { month: ProductionRecipeMonthlyDTO }) {
  const value = month.amount.available ? bomQuantity.format(month.amount.value) : "–";
  return (
    <StatusPill className="border-border bg-card tabular-nums text-foreground">
      {`${month.month}/${String(month.year).slice(-2)} ${value}`}
    </StatusPill>
  );
}
