import type { SupplierCurrencyDTO } from "@erp/shared";
import type { ResponseMergePreviewDTO } from "@erp/shared/purchase/po/merge/merge.schema";
import { Button } from "@/components/ui/button";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn, formatNumber } from "@/lib/utils";
import { formatCurrencyAmount } from "@/lib/utils/currency";
import { PURCHASE_ORDER_PRIORITY_SUMMARY_STYLES } from "@/features/purchase/po/po.labels";
import { periodsText, prioritySummaryText } from "./merge-text";

interface MergeDraftTableProps {
    drafts: ResponseMergePreviewDTO["drafts"];
    mainSlug: string;
    currency: SupplierCurrencyDTO;
    onMainChange: (slug: string) => void;
    onRemove: (slug: string) => void;
}

/** The fewest drafts a merge takes (BR7): "Keluarkan" stops at this many rows. */
export const MERGE_DRAFTS_MIN = 2;

/** The drafts of the merge with the "Draft utama" radio and "Keluarkan" per row (ui.md Gabung Draft, Elements). */
export function MergeDraftTable({ drafts, mainSlug, currency, onMainChange, onRemove }: MergeDraftTableProps) {
    const canRemove = drafts.length > MERGE_DRAFTS_MIN;
    return (
        <RadioGroup value={mainSlug} onValueChange={onMainChange} aria-label="Draft utama" className="gap-0">
            <Table aria-label="Draft yang digabung">
                <TableHeader>
                    <TableRow>
                        <TableHead>Draft utama</TableHead>
                        <TableHead>Draft</TableHead>
                        <TableHead>Priority</TableHead>
                        <TableHead className="text-right">RM</TableHead>
                        <TableHead className="text-right">Total</TableHead>
                        <TableHead>Periode</TableHead>
                        <TableHead>WO</TableHead>
                        <TableHead><span className="sr-only">Aksi</span></TableHead>
                    </TableRow>
                </TableHeader>
                <TableBody>
                    {drafts.map((draft) => {
                        const priority = prioritySummaryText(draft.priority_summary);
                        return (
                            <TableRow key={draft.slug} data-state={draft.slug === mainSlug ? "selected" : undefined}>
                                <TableCell><RadioGroupItem value={draft.slug} aria-label={`Draft utama ${draft.label}`} /></TableCell>
                                <TableCell className="font-medium">{draft.label}</TableCell>
                                <TableCell>
                                    {priority !== null && draft.priority_summary !== null && (
                                        <span className={cn("inline-flex rounded-full border px-2 py-0.5 text-xs font-medium", PURCHASE_ORDER_PRIORITY_SUMMARY_STYLES[draft.priority_summary])}>{priority}</span>
                                    )}
                                </TableCell>
                                <TableCell className="text-right tabular-nums">{draft.item_count}</TableCell>
                                <TableCell className="text-right tabular-nums">{formatCurrencyAmount(draft.total_amount, currency)}</TableCell>
                                <TableCell>{periodsText(draft.periods)}</TableCell>
                                <TableCell className="tabular-nums">
                                    <ul className="flex flex-wrap gap-x-2">
                                        {draft.work_order_ids.map((id) => <li key={id}>{formatNumber(id)}</li>)}
                                    </ul>
                                </TableCell>
                                <TableCell className="text-right">
                                    <Button type="button" variant="ghost" size="sm" disabled={!canRemove} aria-label={`Keluarkan ${draft.label}`} onClick={() => onRemove(draft.slug)}>Keluarkan</Button>
                                </TableCell>
                            </TableRow>
                        );
                    })}
                </TableBody>
            </Table>
        </RadioGroup>
    );
}
