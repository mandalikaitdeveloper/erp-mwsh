import type { Control } from "react-hook-form";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { InputForm } from "@/components/ui/form/input";
import { formatQuantityWithUnit } from "@/lib/utils";
import { lineItemName, lineUnitName } from "@/features/purchase/po/po-item-display";
import { RM_WORK_ORDER_PRIORITY_LABELS } from "@/features/purchase/po/po.labels";
import type { MoveRow, SupplierChangeFormValues } from "../supplier-change-form.schema";

type PurchaseOrderLine = NonNullable<ResponsePurchaseOrderDTO["items"]>[number];

interface SupplierChangeLinesSectionProps {
    po: ResponsePurchaseOrderDTO;
    lines: readonly PurchaseOrderLine[];
    /** One form row per line: its check and its quantity. */
    rows: readonly MoveRow[];
    control: Control<SupplierChangeFormValues>;
    disabled: boolean;
    error?: string;
    /** The checked line slugs after a change of a checkbox. */
    onCheck: (slugs: string[]) => void;
}

/** What stays in the origin draft (BR4); null while the quantity is not valid. */
function restOf(orderedQty: number, quantity: number | null): number | null {
    if (quantity === null || quantity <= 0 || quantity > orderedQty) return null;
    // Two decimals (Decimal(18,2)): a float difference never shows its tail.
    return Math.round((orderedQty - quantity) * 100) / 100;
}

/** "Item yang dipindah" (ui.md): one checkbox per line, "Semua item", and the quantity to move of each checked line. */
export function SupplierChangeLinesSection({ po, lines, rows, control, disabled, error, onCheck }: SupplierChangeLinesSectionProps) {
    const checked = rows.filter((row) => row.checked).map((row) => row.line_slug);
    const all = rows.length > 0 && checked.length === rows.length;
    const toggle = (slug: string, on: boolean) => onCheck(rows.map((row) => row.line_slug).filter((entry) => (entry === slug ? on : checked.includes(entry))));
    return (
        <section aria-labelledby="supplier-change-lines" className="flex flex-col gap-3">
            <h3 id="supplier-change-lines" className="text-sm font-semibold">Item yang dipindah</h3>
            <div className="flex items-center gap-2">
                <Checkbox
                    id="supplier-change-all-lines"
                    checked={all ? true : checked.length > 0 ? "indeterminate" : false}
                    disabled={disabled}
                    onCheckedChange={(on) => onCheck(on === true ? rows.map((row) => row.line_slug) : [])}
                />
                <label htmlFor="supplier-change-all-lines" className="text-sm font-medium">Semua item ({rows.length})</label>
            </div>
            <ul className="flex flex-col divide-y divide-border rounded-md border border-border">
                {rows.map((row, index) => {
                    const line = lines.find((entry) => entry.slug === row.line_slug);
                    if (!line) return null;
                    const priority = po.recommendation_lines?.[line.slug]?.priority;
                    const id = `supplier-change-line-${line.slug}`;
                    const name = lineItemName(line);
                    const unit = lineUnitName(line);
                    const rest = restOf(line.ordered_qty, row.quantity);
                    return (
                        <li key={line.slug} className="flex flex-col gap-3 p-3 sm:flex-row sm:items-start sm:justify-between">
                            <div className="flex min-w-0 items-start gap-2">
                                <Checkbox id={id} className="mt-0.5" checked={row.checked} disabled={disabled} onCheckedChange={(on) => toggle(line.slug, on === true)} aria-label={name} />
                                <div className="flex min-w-0 flex-col gap-1">
                                    <label htmlFor={id} className="text-sm font-medium [overflow-wrap:anywhere]">{name}</label>
                                    <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                                        <span className="tabular-nums">Dipesan {formatQuantityWithUnit(line.ordered_qty, unit)}</span>
                                        {priority !== undefined && <Badge variant="outline">{RM_WORK_ORDER_PRIORITY_LABELS[priority]}</Badge>}
                                    </div>
                                </div>
                            </div>
                            {row.checked && (
                                <div className="flex w-full flex-col gap-1 sm:w-44 sm:shrink-0">
                                    <InputForm
                                        name={`lines.${index}.quantity`} control={control} type="number" inputMode="decimal" step="any" min={0} blankNumberValue={null}
                                        label="Qty pindah" aria-label={`Qty pindah ${name}`} disabled={disabled} className="text-right tabular-nums"
                                    />
                                    {rest !== null && <p className="text-right text-xs text-muted-foreground tabular-nums">Sisa {formatQuantityWithUnit(rest, unit)}</p>}
                                </div>
                            )}
                        </li>
                    );
                })}
            </ul>
            {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
        </section>
    );
}
