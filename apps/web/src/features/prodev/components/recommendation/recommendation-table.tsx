import type { ResponseProdevRecommendationDTO } from "@erp/shared/prodev/recommendation.schema";
import { Checkbox } from "@/components/ui/checkbox";
import { StatusPill } from "@/components/ui/status-pill";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatQuantity } from "@/lib/utils";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { formatLaunchPeriod, PRODEV_WORK_ORDER_STATUS_LABELS } from "@/features/prodev/prodev.labels";
import { PriorityCell, PriorityMenu } from "@/features/forecast/rm/components/priority-controls";
import { DiscardDraft } from "./discard-draft";

/** "Atur Priority" of one item row: the WO of the chosen period; a row with no WO there has no menu (ui.md:141). */
function RowPriorityMenu({ id, row, period }: { id: string; row: ResponseProdevRecommendationDTO; period: { month: number; year: number } }) {
    const workOrder = workOrderOfPeriod(row, period);
    if (!workOrder) return null;
    return <PriorityMenu variant="row" subject={row.sku} unit={{ kind: "PRODEV", key: id, ...period }}
        targets={[{ work_order_id: workOrder.id, expected_version: workOrder.version }]} />;
}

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
    /** The chosen Work Order period: the Priority column and the row menu read the WO of this month (api.md → Changed behavior). */
    period: { month: number; year: number };
}

/** The WO of the chosen period in one item row, or undefined. */
export const workOrderOfPeriod = (row: ResponseProdevRecommendationDTO, period: { month: number; year: number }) =>
    row.work_orders.find((wo) => wo.month === period.month && wo.year === period.year);

/**
 * The Prodev Recommendation per component item (BR9, BR10). It has no stock, "Di QC", or Open PO column:
 * stock and PO belong to the General Recommendation (BR13). The SKU is the first data column (DS-G02).
 */
export function RecommendationTable({ id, rows, canEdit, locked, selected, onToggle, onConflict, period }: Props) {
    // The Priority needs `forecast:rm:submit`; the edit and the discard need `prodev:manage`. A holder of one key keeps its own controls (FS01, BR3).
    const canPriority = usePermissions().has(PERMISSIONS.forecastRm.submit);
    const canSelect = canEdit || canPriority;
    return (
        <Table>
            <TableHeader>
                <TableRow>
                    <TableHead className="w-10">{canSelect ? <span className="sr-only">Pilih</span> : null}</TableHead>
                    <TableHead>SKU</TableHead>
                    <TableHead>Nama</TableHead>
                    <TableHead>Satuan</TableHead>
                    <TableHead className="text-right">Kebutuhan Proyeksi</TableHead>
                    <TableHead className="text-right">Safety</TableHead>
                    <TableHead className="text-right">Target (koreksi)</TableHead>
                    <TableHead className="text-right">Sudah dipesan</TableHead>
                    <TableHead className="text-right">Rekomendasi</TableHead>
                    <TableHead>WO Prodev</TableHead>
                    <TableHead>Priority</TableHead>
                    <TableHead className="w-12">{canSelect ? <span className="sr-only">Aksi baris</span> : null}</TableHead>
                </TableRow>
            </TableHeader>
            <TableBody>
                {rows.map((row) => (
                    <TableRow key={row.item_id}>
                        <TableCell>
                            {canSelect && (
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
                        <TableCell><PriorityCell priority={workOrderOfPeriod(row, period)?.work_order_priority} /></TableCell>
                        <TableCell>
                            <div className="flex items-center gap-1">
                                <RowPriorityMenu id={id} row={row} period={period} />
                                {canEdit && <DiscardDraft id={id} row={row} locked={locked} onConflict={onConflict} />}
                            </div>
                        </TableCell>
                    </TableRow>
                ))}
            </TableBody>
        </Table>
    );
}
