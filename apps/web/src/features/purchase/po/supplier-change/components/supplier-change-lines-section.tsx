import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { formatQuantityWithUnit } from "@/lib/utils";
import { lineItemName, lineUnitName } from "@/features/purchase/po/po-item-display";
import { RM_WORK_ORDER_PRIORITY_LABELS } from "@/features/purchase/po/po.labels";

type PurchaseOrderLine = NonNullable<ResponsePurchaseOrderDTO["items"]>[number];

interface SupplierChangeLinesSectionProps {
    po: ResponsePurchaseOrderDTO;
    lines: readonly PurchaseOrderLine[];
    /** The checked line slugs. */
    checked: readonly string[];
    disabled: boolean;
    error?: string;
    onChange: (slugs: string[]) => void;
}

/** "Baris yang dipindah" (ui.md): one checkbox per line and "Semua baris". All checked is the whole-draft change (BR1). */
export function SupplierChangeLinesSection({ po, lines, checked, disabled, error, onChange }: SupplierChangeLinesSectionProps) {
    const all = lines.length > 0 && checked.length === lines.length;
    const toggle = (slug: string, on: boolean) => onChange(lines.map((line) => line.slug).filter((entry) => (entry === slug ? on : checked.includes(entry))));
    return (
        <section aria-labelledby="supplier-change-lines" className="flex flex-col gap-3">
            <h2 id="supplier-change-lines" className="text-sm font-semibold">Baris yang dipindah</h2>
            <div className="flex items-center gap-2">
                <Checkbox
                    id="supplier-change-all-lines"
                    checked={all ? true : checked.length > 0 ? "indeterminate" : false}
                    disabled={disabled}
                    onCheckedChange={(on) => onChange(on === true ? lines.map((line) => line.slug) : [])}
                    aria-label={`Semua baris (${lines.length})`}
                />
                <label htmlFor="supplier-change-all-lines" className="text-sm font-medium">Semua baris ({lines.length})</label>
            </div>
            <ul className="flex flex-col gap-2 pl-6">
                {lines.map((line) => {
                    const priority = po.recommendation_lines?.[line.slug]?.priority;
                    const id = `supplier-change-line-${line.slug}`;
                    return (
                        <li key={line.slug} className="flex flex-wrap items-center gap-2">
                            <Checkbox id={id} checked={checked.includes(line.slug)} disabled={disabled} onCheckedChange={(on) => toggle(line.slug, on === true)} />
                            <label htmlFor={id} className="text-sm">{`${lineItemName(line)} ${formatQuantityWithUnit(line.ordered_qty, lineUnitName(line))}`}</label>
                            {priority !== undefined && <Badge variant="outline">{RM_WORK_ORDER_PRIORITY_LABELS[priority]}</Badge>}
                        </li>
                    );
                })}
            </ul>
            {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
        </section>
    );
}
