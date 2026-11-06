import type { ResponseProdevRecommendationDTO } from "@erp/shared/prodev/recommendation.schema";
import { Checkbox } from "@/components/ui/checkbox";
import { StatusPill } from "@/components/ui/status-pill";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatQuantity } from "@/lib/utils";
import { formatLaunchPeriod } from "../../prodev.labels";
import { DiscardDraft } from "./discard-draft";

interface Props {
    id: string;
    rows: ResponseProdevRecommendationDTO[];
    /** Selection checkboxes and the discard button show only when the user may edit. */
    canEdit: boolean;
    selected: ReadonlySet<string>;
    onToggle: (rmSlug: string) => void;
    onConflict: () => void;
}

const WORK_ORDER_STATUS = {
    DRAFT: { label: "Draft", className: "border-warning/25 bg-warning/10 text-warning" },
    APPROVED: { label: "Approved", className: "border-success/25 bg-success/10 text-success" },
} as const;

/**
 * The Prodev Recommendation per RM (BR5, BR7). It has no stock, "Di QC", or Open PO column:
 * stock and PO belong to the General Recommendation (BR6).
 */
export function RecommendationTable({ id, rows, canEdit, selected, onToggle, onConflict }: Props) {
    return (
        <Table>
            <TableHeader>
                <TableRow>
                    <TableHead className="w-10">{canEdit ? <span className="sr-only">Pilih</span> : null}</TableHead>
                    <TableHead>RM</TableHead>
                    <TableHead className="text-right">Kebutuhan Proyeksi</TableHead>
                    <TableHead className="text-right">Safety</TableHead>
                    <TableHead className="text-right">Target</TableHead>
                    <TableHead className="text-right">Sudah dipesan</TableHead>
                    <TableHead className="text-right">Rekomendasi</TableHead>
                    <TableHead>WO Prodev</TableHead>
                    <TableHead className="w-12">{canEdit ? <span className="sr-only">Buang draft</span> : null}</TableHead>
                </TableRow>
            </TableHeader>
            <TableBody>
                {rows.map((row) => (
                    <TableRow key={row.rm_slug}>
                        <TableCell>
                            {canEdit && (
                                <Checkbox
                                    aria-label={`Pilih ${row.rm_name}`}
                                    checked={selected.has(row.rm_slug)}
                                    onCheckedChange={() => onToggle(row.rm_slug)}
                                />
                            )}
                        </TableCell>
                        <TableCell>
                            <span className="block text-sm font-medium">{row.rm_name}</span>
                            {row.rm_code && <span className="block text-xs text-muted-foreground">{row.rm_code}</span>}
                        </TableCell>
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
                                        <StatusPill className={WORK_ORDER_STATUS[wo.status].className}>
                                            {WORK_ORDER_STATUS[wo.status].label}
                                        </StatusPill>
                                    </li>
                                ))}
                            </ul>
                        </TableCell>
                        <TableCell>{canEdit && <DiscardDraft id={id} row={row} onConflict={onConflict} />}</TableCell>
                    </TableRow>
                ))}
            </TableBody>
        </Table>
    );
}
