import { useState } from "react";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import type { ResponsePurchaseRejectFollowupDTO } from "@erp/shared/purchase/po/reject-followup/reject-followup.schema";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatQuantity, formatWib } from "@/lib/utils";
import { lineItemName, lineSku } from "../po-item-display";
import { canFollowUpReject, rejectFollowupLabel } from "../po-reject-followup";
import { PoRejectFollowupDialog } from "./po-reject-followup-dialog";

const HEAD = "border border-border bg-muted px-2 py-1.5 text-[9px] uppercase text-muted-foreground";
const CELL = "border border-border px-2 py-1.5 text-xs";

export type PoRejectFollowupsProps = {
    po: ResponsePurchaseOrderDTO;
    /** Reloads the PO detail after a conflict. */
    onReload: () => Promise<unknown>;
};

/** "Tindak Lanjut REJECT" section of the PO detail. Hidden when the PO has no REJECT (ui.md → States). */
export function PoRejectFollowups({ po, onReload }: PoRejectFollowupsProps) {
    const [target, setTarget] = useState<ResponsePurchaseRejectFollowupDTO | null>(null);
    const rows = po.reject_followups ?? [];
    if (rows.length === 0) return null;
    const itemOf = (slug: string) => (po.items ?? []).find((item) => item.slug === slug);
    const unit = target === null ? null : (itemOf(target.po_item_slug)?.unit?.name ?? null);

    return (
        <Card className="rounded-md border-border shadow-none">
            <CardHeader>
                <CardTitle className="text-sm font-bold">Tindak Lanjut REJECT</CardTitle>
            </CardHeader>
            <CardContent>
                <div className="overflow-x-auto rounded-md border border-border">
                    <Table>
                        <TableHeader>
                            <TableRow>
                                {["SKU", "Nama", "Lot", "Qty REJECT", "Catatan QC", "Status", "Aksi"].map((label) => <TableHead key={label} className={HEAD}>{label}</TableHead>)}
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {rows.map((row) => {
                                const item = itemOf(row.po_item_slug);
                                return (
                                    <TableRow key={row.slug}>
                                        <TableCell className={`${CELL} font-mono font-bold`}>{item ? lineSku(item) : row.po_item_slug}</TableCell>
                                        <TableCell className={`${CELL} font-bold`}>{item ? lineItemName(item) : "—"}</TableCell>
                                        <TableCell className={`${CELL} font-mono`}>{row.lot_code}</TableCell>
                                        <TableCell className={`${CELL} text-right tabular-nums`}>{formatQuantity(row.reject_qty)}{item?.unit?.name ? ` ${item.unit.name}` : ""}</TableCell>
                                        <TableCell className={CELL}>{row.qc_reason ?? "—"}</TableCell>
                                        <TableCell className={CELL}>
                                            <span className="font-bold">{rejectFollowupLabel(row)}</span>
                                            {row.status === "DONE" && row.reason && <span className="block text-muted-foreground">{row.reason}</span>}
                                            {row.status === "DONE" && row.decided_by && row.decided_at && <span className="block text-muted-foreground">Diputuskan oleh {row.decided_by} · {formatWib(row.decided_at)}</span>}
                                            {row.status === "VOIDED" && row.voided_reason && <span className="block text-muted-foreground">{row.voided_reason}</span>}
                                            {row.status === "VOIDED" && row.voided_by && row.voided_at && <span className="block text-muted-foreground">Dibatalkan oleh {row.voided_by} · {formatWib(row.voided_at)}</span>}
                                        </TableCell>
                                        <TableCell className={CELL}>
                                            {canFollowUpReject(row) && (
                                                <Button type="button" size="sm" variant="outline" aria-label={`Tindak lanjut ${row.lot_code}`} onClick={() => setTarget(row)}>Tindak lanjut</Button>
                                            )}
                                        </TableCell>
                                    </TableRow>
                                );
                            })}
                        </TableBody>
                    </Table>
                </div>
            </CardContent>
            {target !== null && (
                <PoRejectFollowupDialog open onOpenChange={(open) => { if (!open) setTarget(null); }} poSlug={po.slug} poVersion={po.version} followup={target} unit={unit} onReload={onReload} />
            )}
        </Card>
    );
}
