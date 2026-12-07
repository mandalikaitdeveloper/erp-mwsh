import { Link } from "@tanstack/react-router";
import { StatusPill } from "@/components/ui/status-pill";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatWib } from "@/lib/utils";
import {
  PRODUCTION_RECIPE_INVALID_REASONS,
  type ResponseProductionRecipeLineDTO,
  type ResponseProductionRecipeListItemDTO,
} from "@erp/shared/production/recipe/recipe.schema";
import { itemUnitValueText } from "../recipe-unit";
import { NotAvailablePill, bomQuantity } from "./bom-amount";

// BR11: the text under a line whose component is no longer eligible (ui.md, Edit sheet).
export const INVALID_REASON_TEXT: Record<(typeof PRODUCTION_RECIPE_INVALID_REASONS)[number], string> = {
  TRASHED: "Bahan ini ada di Sampah.",
  OTHERS: "Bahan ini bertanda Others.",
  NOT_BOUGHT: "Produk ini tidak lagi direncanakan dibeli.",
};

function MaterialCell({ line }: { line: ResponseProductionRecipeLineDTO }) {
  return (
    <div className="flex min-w-44 flex-col gap-1 py-1">
      <span className="font-mono text-[11px] font-bold text-muted-foreground">{line.component_sku}</span>
      {line.valid
        ? (
          <Link to="/production/recipe/materials/$item_id" params={{ item_id: line.component_item_id }}
            className="text-sm font-semibold text-primary hover:underline">
            {line.component_name}
          </Link>
        )
        : <span className="text-sm font-semibold text-foreground">{line.component_name}</span>}
      <div className="flex flex-wrap items-center gap-1">
        <StatusPill className="border-border bg-card text-muted-foreground">{line.component_type}</StatusPill>
        <span className="text-xs text-muted-foreground">{line.component_unit}</span>
        {!line.valid && <StatusPill className="border-destructive/25 bg-destructive/10 text-destructive">Tidak valid</StatusPill>}
      </div>
      {!line.valid && line.invalid_reason && (
        <p className="text-xs text-destructive">{INVALID_REASON_TEXT[line.invalid_reason]}</p>
      )}
    </div>
  );
}

/** BR43: the quantity with the unit of the line; a second muted line shows the value in the item unit when the units differ. */
function BomQuantityCell({ line }: { line: ResponseProductionRecipeLineDTO }) {
  const itemUnitValue = itemUnitValueText(line);
  return (
    <div className="flex flex-col items-end">
      <span>{`${bomQuantity.format(line.quantity)} ${line.unit ?? line.component_unit}`}</span>
      {itemUnitValue && <span className="text-[10px] text-muted-foreground">{`= ${itemUnitValue}`}</span>}
      <span className="text-[10px] text-muted-foreground">{line.use_size_calc ? "× ukuran FG" : "per FG"}</span>
    </div>
  );
}

/** The expanded row of the list: the description, the count, the last update, and the lines in saved order (BR14). */
export function RecipeItemRow({ item }: { item: ResponseProductionRecipeListItemDTO }) {
  return (
    <div className="flex flex-col gap-3 bg-muted/40 p-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span className="font-semibold text-foreground">Komposisi bahan</span>
        <span>{`${item.line_count} baris bahan`}</span>
        <span>{`Deskripsi: ${item.description ?? "—"}`}</span>
        <span>{`Terakhir update: ${formatWib(item.updated_at)}${item.updated_by ? ` oleh ${item.updated_by}` : ""}`}</span>
      </div>
      <Table aria-label={`Bahan resep ${item.sku}`} className="bg-card">
        <TableHeader>
          <TableRow>
            <TableHead className="text-[9px] uppercase">Material</TableHead>
            <TableHead className="text-right text-[9px] uppercase">BOM Qty</TableHead>
            <TableHead className="text-right text-[9px] uppercase">Needs Buy</TableHead>
            <TableHead className="text-right text-[9px] uppercase">Safety Stock × BOM</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {/* BR35: one component may have several lines and a line has no id, so the key is its saved position plus the component. */}
          {item.lines.map((line, index) => (
            <TableRow key={`${index}:${line.component_item_id}`}>
              <TableCell><MaterialCell line={line} /></TableCell>
              <TableCell className="text-right tabular-nums">
                <BomQuantityCell line={line} />
              </TableCell>
              <TableCell className="text-right"><NotAvailablePill /></TableCell>
              <TableCell className="text-right"><NotAvailablePill /></TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
