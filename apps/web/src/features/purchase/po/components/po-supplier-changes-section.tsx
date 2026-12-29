import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { formatWib } from "@/lib/utils";
import { formatUnitPrice } from "@/lib/utils/currency";

type Change = NonNullable<ResponsePurchaseOrderDTO["supplier_changes"]>[number];
type Currency = Change["currency_before"];

const priceText = (amount: number | null, currency: Currency): string => (amount === null || amount === 0 ? "Belum ada harga" : formatUnitPrice(amount, currency));

/** A moved-out line has no price after: the row text already says where it went, so the line shows the price before only (LQ1). */
function lineText(change: Change, line: Change["lines"][number]): string {
    if (change.moved_to !== null && line.unit_price_after === null) return `${line.item_name} ${priceText(line.unit_price_before, change.currency_before)}`;
    return `${line.item_name} ${priceText(line.unit_price_before, change.currency_before)} → ${priceText(line.unit_price_after, change.currency_after)}`;
}

/** "<n> baris dipindah ke <draft>" on the origin of a line move, "… dari <draft>" on its target (BR2); null for a change of the whole draft. */
function movedText(change: Change): string | null {
    const count = change.lines.length;
    if (change.moved_to !== null) return `${count} baris dipindah ke ${change.moved_to}`;
    if (change.moved_from !== null) return `${count} baris dipindah dari ${change.moved_from}`;
    return null;
}

/**
 * The detail section "Perubahan Supplier" (BR21, AC31): one block per supplier change, oldest first, shown in every status
 * while the PO has such a row. The approver reads the suppliers, the line prices before and after, the note, the actor, and the time.
 * Nothing without a change, or when an old server does not send the key.
 */
export function PoSupplierChangesSection({ changes }: { changes: ResponsePurchaseOrderDTO["supplier_changes"] }) {
    if (changes === undefined || changes.length === 0) return null;
    return (
        <Card className="rounded-md border-warning/25 shadow-none">
            <CardHeader>
                <CardTitle className="text-sm font-bold"><h2>Perubahan Supplier</h2></CardTitle>
            </CardHeader>
            <CardContent>
                <ol className="flex flex-col gap-3">
                    {changes.map((change, index) => {
                        const moved = movedText(change);
                        return (
                            <li key={`${change.created_at.toString()}-${index}`} className="flex flex-col gap-1 rounded-md border border-border p-3">
                                <p className="text-sm font-semibold">{`${change.from_supplier.name} → ${change.to_supplier.name}`}</p>
                                {moved !== null && <p className="text-xs text-muted-foreground">{moved}</p>}
                                <ul className="flex flex-col gap-0.5 text-xs">
                                    {change.lines.map((line) => (
                                        <li key={line.line_slug}>{lineText(change, line)}</li>
                                    ))}
                                </ul>
                                <p className="text-xs text-foreground">{change.note}</p>
                                <p className="text-xs text-muted-foreground">{`Oleh ${change.actor_name ?? change.actor} · ${formatWib(change.created_at)}`}</p>
                            </li>
                        );
                    })}
                </ol>
            </CardContent>
        </Card>
    );
}
