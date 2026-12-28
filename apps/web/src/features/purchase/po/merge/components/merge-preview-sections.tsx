import type { SupplierCurrencyDTO } from "@erp/shared";
import type { ResponseMergePreviewDTO } from "@erp/shared/purchase/po/merge/merge.schema";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatNumber, formatQuantity } from "@/lib/utils";
import { formatCurrencyAmount } from "@/lib/utils/currency";
import { RM_WORK_ORDER_PRIORITY_LABELS } from "@/features/purchase/po/po.labels";
import { differenceItems, periodsText, summaryText } from "./merge-text";

interface SectionProps {
    preview: ResponseMergePreviewDTO;
    currency: SupplierCurrencyDTO;
}

/** "Perbedaan" (BR8, BR24): each header or line value that differs, and the value that the merge keeps. Nothing differs: no section. */
export function MergeDifferences({ preview, currency, itemNameOf }: SectionProps & { itemNameOf?: (lineSlug: string) => string | undefined }) {
    const items = differenceItems(preview, currency, itemNameOf);
    if (items.length === 0) return null;
    return (
        <section aria-label="Perbedaan" className="flex flex-col gap-2">
            <h2 className="text-sm font-semibold">Perbedaan</h2>
            <ul className="flex flex-col gap-1.5 text-sm">
                {items.map((item) => (
                    <li key={item.key}>
                        <span className="font-medium">{item.label}</span>
                        {": "}
                        {item.values.map((value, index) => (
                            <span key={`${index}-${value}`}>{index > 0 ? " / " : ""}{value}</span>
                        ))}
                        <span className="text-muted-foreground">{` → ${item.result}`}</span>
                    </li>
                ))}
            </ul>
        </section>
    );
}

/** "Hasil" (BR8, BR9, BR23): the lines of the main draft after the merge, its totals and terms, and its periods. A blocker leaves no result. */
export function MergeResult({ preview, currency }: SectionProps) {
    const { result } = preview;
    if (result === null) return null;
    const labelOf = new Map(preview.drafts.map((draft) => [draft.slug, draft.label]));
    const summary = summaryText(preview, currency);
    return (
        <section aria-label="Hasil" className="flex flex-col gap-3">
            <h2 className="text-sm font-semibold">Hasil</h2>
            <Table aria-label="Hasil penggabungan">
                <TableHeader>
                    <TableRow>
                        <TableHead>RM</TableHead>
                        <TableHead>Satuan</TableHead>
                        <TableHead className="text-right">Qty</TableHead>
                        <TableHead>Dari draft</TableHead>
                        <TableHead>WO</TableHead>
                        <TableHead>Priority</TableHead>
                    </TableRow>
                </TableHeader>
                <TableBody>
                    {result.lines.map((line, index) => (
                        <TableRow key={`${line.item_name}-${line.unit}-${index}`}>
                            <TableCell className="font-medium">{line.item_name}</TableCell>
                            <TableCell>{line.unit}</TableCell>
                            <TableCell className="text-right tabular-nums">
                                {formatQuantity(line.ordered_qty)}
                                {line.manual_qty > 0 && line.allocated_qty > 0 && (
                                    <span className="block text-xs text-muted-foreground">Alokasi {formatQuantity(line.allocated_qty)}, manual {formatQuantity(line.manual_qty)}</span>
                                )}
                            </TableCell>
                            <TableCell>{line.origin_slugs.map((slug) => labelOf.get(slug) ?? slug).join(", ")}</TableCell>
                            <TableCell className="tabular-nums">{line.work_order_ids.map((id) => formatNumber(id)).join(", ") || "–"}</TableCell>
                            <TableCell>{RM_WORK_ORDER_PRIORITY_LABELS[line.priority]}</TableCell>
                        </TableRow>
                    ))}
                </TableBody>
            </Table>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
                <dt className="text-muted-foreground">Periode</dt>
                <dd>{periodsText(result.periods)}</dd>
                <dt className="text-muted-foreground">Total ke supplier</dt>
                <dd className="tabular-nums">{formatCurrencyAmount(result.supplier_payable_amount, currency)}</dd>
            </dl>
            {summary !== null && <section aria-label="Ringkasan"><p className="text-sm font-medium">{summary}</p></section>}
        </section>
    );
}
