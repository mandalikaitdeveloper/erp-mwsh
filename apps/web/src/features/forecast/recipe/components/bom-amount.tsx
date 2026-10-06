import type { ResponseFGRecipeBOMDTO } from "@erp/shared/forecast/recipe/recipe.schema";

export const bomQuantity = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 6 });

export function BomAmount({ amount, missingLabel = "Belum ada Forecast" }: {
  amount?: ResponseFGRecipeBOMDTO["safety_stock"];
  missingLabel?: string;
}) {
  return amount?.available
    ? <span className="tabular-nums">{bomQuantity.format(amount.value)}</span>
    : <span className="text-xs text-muted-foreground">{missingLabel}</span>;
}
