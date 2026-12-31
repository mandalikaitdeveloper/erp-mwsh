import type { ResponseSupplierChangePreviewDTO } from "@erp/shared/purchase/po/supplier-change/supplier-change.schema";
import type { SupplierCurrencyDTO } from "@erp/shared";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatQuantity } from "@/lib/utils";
import { formatCurrencyAmount, formatUnitPrice } from "@/lib/utils/currency";
import { RM_WORK_ORDER_PRIORITY_LABELS } from "@/features/purchase/po/po.labels";
import { draftRowLabel } from "../draft-row-label";

type PreviewDraft = ResponseSupplierChangePreviewDTO["drafts"][number];

const priceText = (price: number | null, currency: SupplierCurrencyDTO): string => (price === null || price === 0 ? "Belum ada harga" : formatUnitPrice(price, currency));

/** The table of "Dampak" (ui.md; the panel holds the heading): per moved line the quantity, the price before and after, the line total, the WO references, and the Priority. */
export function SupplierChangeImpactSection({ lines, currency, beforeCurrency }: {
    lines: ResponseSupplierChangePreviewDTO["lines"];
    /** The currency of the draft that holds the lines after the change. */
    currency: SupplierCurrencyDTO;
    /** The currency of the draft now: the price before is in it. */
    beforeCurrency: SupplierCurrencyDTO;
}) {
    return (
        <>
            <Table>
                <TableHeader>
                    <TableRow>
                        <TableHead>Item</TableHead>
                        <TableHead className="text-right">Qty pindah</TableHead>
                        <TableHead className="text-right">Harga</TableHead>
                        <TableHead className="text-right">Total</TableHead>
                        <TableHead>WO</TableHead>
                        <TableHead>Priority</TableHead>
                    </TableRow>
                </TableHeader>
                <TableBody>
                    {lines.map((line) => (
                        <TableRow key={line.line_slug}>
                            <TableCell>{line.item_name}</TableCell>
                            <TableCell className="text-right tabular-nums">{formatQuantity(line.ordered_qty)}</TableCell>
                            <TableCell className="text-right tabular-nums">{`${formatUnitPrice(line.unit_price_before, beforeCurrency)} → ${priceText(line.unit_price_after, currency)}`}</TableCell>
                            <TableCell className="text-right tabular-nums">{formatCurrencyAmount(line.line_total_after, currency)}</TableCell>
                            <TableCell>{line.work_order_ids.length > 0 ? line.work_order_ids.map((id) => `WO ${id}`).join(", ") : "—"}</TableCell>
                            <TableCell><Badge variant="outline">{RM_WORK_ORDER_PRIORITY_LABELS[line.priority]}</Badge></TableCell>
                        </TableRow>
                    ))}
                </TableBody>
            </Table>
        </>
    );
}

/**
 * The body of "Ringkasan" (ui.md; the panel holds the heading): the totals, the category change, and the currency of each touched draft.
 * The preview has no currency before. The origin draft keeps its total before in the origin currency; a target draft keeps its currency (CURRENCY_MISMATCH).
 */
export function SupplierChangeSummarySection({ drafts, originSlug, originCurrency }: {
    drafts: readonly PreviewDraft[];
    /** The slug of the draft the lines leave. */
    originSlug: string;
    /** The currency of that draft now. */
    originCurrency: SupplierCurrencyDTO;
}) {
    return (
        <>
            <ul className="flex flex-col gap-3">
                {drafts.map((draft) => {
                    const currencyBefore = draft.slug === originSlug ? originCurrency : draft.currency_after;
                    return (
                        <li key={draft.slug ?? "new"} className="flex flex-col gap-1 text-sm">
                            <span className="font-medium">{draftRowLabel(draft)}</span>
                            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
                                <dt className="text-muted-foreground">Total sebelum</dt>
                                <dd className="tabular-nums">{draft.total_before === null ? "—" : formatCurrencyAmount(draft.total_before, currencyBefore)}</dd>
                                <dt className="text-muted-foreground">Total sesudah</dt>
                                <dd className="tabular-nums">{formatCurrencyAmount(draft.total_after, draft.currency_after)}</dd>
                                <dt className="text-muted-foreground">Kategori</dt>
                                <dd>{draft.category_before === null || draft.category_before === draft.category_after ? draft.category_after : `${draft.category_before} → ${draft.category_after}`}</dd>
                                <dt className="text-muted-foreground">Currency</dt>
                                <dd>{currencyBefore === draft.currency_after ? draft.currency_after : `${currencyBefore} → ${draft.currency_after}`}</dd>
                            </dl>
                        </li>
                    );
                })}
            </ul>
        </>
    );
}
