import type { ReactNode } from "react";
import { formatRatio, quantityInItemUnit } from "@erp/shared/lib/unit-ratio";
import type { PurchaseItemRefDTO, PurchaseRatioTextDTO, PurchaseUnitRefDTO } from "@erp/shared/purchase/po/item-options.schema";
import { PoItemTypeChip } from "@/features/purchase/po/components/po-item-type-chip";
import { cn, formatQuantity } from "@/lib/utils";
import { qty } from "../qc-format";

/** The item fields every QC row carries (BR29, AC35). Optional in the transition contract until plan T32. */
export type QCItemFields = {
  item?: PurchaseItemRefDTO | undefined;
  unit?: PurchaseUnitRefDTO | undefined;
  item_unit?: PurchaseUnitRefDTO | undefined;
  item_unit_ratio?: PurchaseRatioTextDTO | undefined;
};

/** SKU of a QC row: the identifier of every item row (DS-G02). */
export const qcSku = (row: QCItemFields): string => row.item?.sku ?? "—";

/** Name of a QC row: the item name, shown with the type chip. */
export const qcItemName = (row: QCItemFields): string => row.item?.name ?? "—";

/** Line unit name: the unit of every quantity of the row (BR6). Null when the API sends none. */
export const qcLineUnit = (row: QCItemFields): string | null => row.unit?.name ?? null;

/** A quantity in the line unit as text, "3 ROLL". */
export const qcQty = (row: QCItemFields, value: number | null | undefined): string => qty(value, qcLineUnit(row));

/**
 * "= 1.500 PCS": the line quantity in the item unit, exact through the frozen factor (BR8). Null while the line unit
 * is the item unit, or when the row has no factor (UX only; the API stays the authority).
 */
export function qcItemUnitText(row: QCItemFields, value: number | null | undefined): string | null {
  if (value === null || value === undefined || !row.unit || !row.item_unit || !row.item_unit_ratio) return null;
  if (row.unit.id === row.item_unit.id) return null;
  try {
    return `= ${formatQuantity(Number(formatRatio(quantityInItemUnit(value, row.item_unit_ratio))))} ${row.item_unit.name}`;
  } catch {
    return null;
  }
}

/** Name of the item with its type chip, after the SKU. */
export function QCItemName({ row, className }: { row: QCItemFields; className?: string }) {
  return <span className={cn("break-words", className)}>{qcItemName(row)}{" "}<PoItemTypeChip type={row.item?.type} /></span>;
}

/** SKU, then the name with its chip: the identity line of a lot or a dialog row. */
export function QCItemIdentity({ row }: { row: QCItemFields }): ReactNode {
  return <><span className="font-mono text-xs font-bold">{qcSku(row)}</span>{" "}<QCItemName row={row} /></>;
}

/** "3 ROLL" with "= 1.500 PCS" under it when the units differ. */
export function QCItemQty({ row, value, className }: { row: QCItemFields; value: number | null | undefined; className?: string }) {
  const equivalent = qcItemUnitText(row, value);
  return (
    <span className={className}>
      <span className="font-mono tabular-nums">{qcQty(row, value)}</span>
      {equivalent && <span className="block text-xs text-muted-foreground">{equivalent}</span>}
    </span>
  );
}
