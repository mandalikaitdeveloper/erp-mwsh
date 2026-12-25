import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { lineItemName, lineSku } from "../po-item-display";
import { RM_WORK_ORDER_PRIORITY_LABELS } from "../po.labels";

interface PurchaseOrderCancelledSourcesProps {
    po: ResponsePurchaseOrderDTO;
}

/**
 * The Recommendation source of a cancelled PO, read-only (BR22, F1-R1-F1). The compact summary of a cancelled PO has no line table,
 * so a PO that a full cancel closed keeps its source unit and its Priority snapshot per line here. Nothing without a source line.
 */
export function PurchaseOrderCancelledSources({ po }: PurchaseOrderCancelledSourcesProps) {
    const sources = po.recommendation_lines ?? {};
    const lines = (po.items ?? []).flatMap((item) => {
        const source = sources[item.slug];
        return source === undefined ? [] : [{ item, source }];
    });
    if (lines.length === 0) return null;
    return (
        <Card role="region" aria-label="Sumber Rekomendasi" className="rounded-md border-border shadow-none">
            <CardHeader>
                <CardTitle className="text-sm font-bold">Sumber Rekomendasi</CardTitle>
            </CardHeader>
            <CardContent>
                <Table>
                    <TableHeader>
                        <TableRow>
                            <TableHead>SKU</TableHead>
                            <TableHead>Nama</TableHead>
                            <TableHead>Sumber</TableHead>
                            <TableHead>Priority</TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {lines.map(({ item, source }) => (
                            <TableRow key={item.slug}>
                                <TableCell className="font-mono text-xs font-bold">{lineSku(item)}</TableCell>
                                <TableCell className="text-sm font-bold text-foreground">{lineItemName(item)}</TableCell>
                                <TableCell className="whitespace-normal text-xs">
                                    {source.source_units.map((unit) => <span key={unit.label} className="block font-semibold text-foreground">{unit.label}</span>)}
                                </TableCell>
                                <TableCell className="text-xs">{RM_WORK_ORDER_PRIORITY_LABELS[source.priority]}</TableCell>
                            </TableRow>
                        ))}
                    </TableBody>
                </Table>
            </CardContent>
        </Card>
    );
}
