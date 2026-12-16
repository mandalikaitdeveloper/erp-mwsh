import type { ResponseProdevRecommendationDTO } from "@erp/shared/prodev/recommendation.schema";
import { Checkbox } from "@/components/ui/checkbox";
import { StatusPill } from "@/components/ui/status-pill";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatQuantity } from "@/lib/utils";
import { formatLaunchPeriod, PRODEV_WORK_ORDER_STATUS_LABELS } from "@/features/prodev/prodev.labels";
import { DiscardDraft } from "./discard-draft";

interface Props {
    id: string;
    rows: ResponseProdevRecommendationDTO[];
    /** Selection checkboxes and the discard button show only when the user may edit. */
    canEdit: boolean;
    /** The unit is submitted or released: the discard button is disabled (BR22). */
    locked: boolean;
    selected: ReadonlySet<string>;
    onToggle: (itemId: string) => void;
    onConflict: () => void;
}

/**
 * The Prodev Recommendation per component item (BR9, BR10). It has no stock, "Di QC", or Open PO column:
 * stock and PO belong to the General Recommendation (BR13). The SKU is the first data column (DS-G02).
 */
export function RecommendationTable({ id, rows, canEdit, locked, selected, onToggle, onConflict }: Props) {
    return (
        <Table>
            <TableHeader>
                <TableRow>
                    <TableHead className="w-10">{canEdit ? <span className="sr-only">Pilih</span> : null}</TableHead>
                    <TableHead>SKU</TableHead>
                    <TableHead>Nama</TableHead>
                    <TableHead>Satuan</TableHead>
                    <TableHead className="text-right">Kebutuhan Proyeksi</TableHead>
                    <TableHead className="text-right">Safety</TableHead>
                    <TableHead className="text-right">Target (koreksi)</TableHead>
                    <TableHead className="text-right">Sudah dipesan</TableHead>
                    <TableHead className="text-right">Rekomendasi</TableHead>
                    <TableHead>WO Prodev</TableHead>
                    <TableHead className="w-12">{canEdit ? <span className="sr-only">Buang draft</span> : null}</TableHead>
                </TableRow>
            </TableHeader>
            <TableBody>
                {rows.map((row) => (
                    <TableRow key={row.item_id}>
                        <TableCell>
                            {canEdit && (
                                <Checkbox
                                    aria-label={`Pilih ${row.sku}`}
                                    checked={selected.has(row.item_id)}
                                    onCheckedChange={() => onToggle(row.item_id)}
                                />
                            )}
                        </TableCell>
                        <TableCell className="text-sm font-bold">{row.sku}</TableCell>
                        <TableCell>
                            <div className="flex flex-wrap items-center gap-2">
                                <span className="text-sm">{row.name}</span>
                                <StatusPill className="border-border bg-muted text-muted-foreground">{row.item_type}</StatusPill>
                            </div>
                        </TableCell>
                        <TableCell className="text-sm">{row.uom ?? "—"}</TableCell>
                        <TableCell className="text-right text-sm tabular-nums">{formatQuantity(row.need_quantity)}</TableCell>
                        <TableCell className="text-right text-sm tabular-nums">{formatQuantity(row.safety_quantity)}</TableCell>
                        <TableCell className="text-right text-sm tabular-nums">
                            <div className="flex flex-col items-end gap-1">
                                <span>{formatQuantity(row.target_quantity)}</span>
                                {row.correction?.quantity != null && (
                                    <StatusPill className="border-info/25 bg-info/10 text-info">Koreksi</StatusPill>
                                )}
                            </div>
                        </TableCell>
                        <TableCell className="text-right text-sm tabular-nums">{formatQuantity(row.approved_quantity)}</TableCell>
                        <TableCell className="text-right text-sm font-bold tabular-nums">
                            {formatQuantity(row.recommendation_quantity)}
                        </TableCell>
                        <TableCell>
                            <ul className="flex flex-col gap-1">
                                {row.work_orders.map((wo) => (
                                    <li key={wo.id} className="flex items-center gap-2 text-xs tabular-nums">
                                        <span>{`${formatLaunchPeriod(wo.month, wo.year)} · ${formatQuantity(wo.quantity)}`}</span>
                                        <StatusPill className={PRODEV_WORK_ORDER_STATUS_LABELS[wo.status].className}>
                                            {PRODEV_WORK_ORDER_STATUS_LABELS[wo.status].label}
                                        </StatusPill>
                                    </li>
                                ))}
                            </ul>
                        </TableCell>
                        <TableCell>{canEdit && <DiscardDraft id={id} row={row} locked={locked} onConflict={onConflict} />}</TableCell>
                    </TableRow>
                ))}
            </TableBody>
        </Table>
    );
}
