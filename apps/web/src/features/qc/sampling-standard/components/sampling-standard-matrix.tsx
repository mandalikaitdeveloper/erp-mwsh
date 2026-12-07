import { QCInspectionLevel } from "@erp/shared";
import type { ResponseQCSamplingStandardDTO } from "@erp/shared/qc/sampling-standard/sampling-standard.schema";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatNumber } from "@/lib/utils";

export function SamplingStandardMatrix({ version }: { version: ResponseQCSamplingStandardDTO }) {
    const ranges = version.ranges ?? [];
    return (
        <Card className="min-w-0">
            <CardHeader><h2 id="sampling-matrix-title" className="text-base font-semibold">Matriks AQL</h2></CardHeader>
            <CardContent className="min-w-0">
                <Table aria-labelledby="sampling-matrix-title" className="tabular-nums [&_td]:border [&_th]:border">
                    <TableHeader>
                        <TableRow>
                            <TableHead scope="col" className="sticky left-0 bg-muted text-right">Dari</TableHead>
                            <TableHead scope="col" className="text-right">Sampai</TableHead>
                            {QCInspectionLevel.map(level => (
                                <TableHead key={level} scope="col" className="text-right">
                                    {level}{level === version.default_level && " · Default"}
                                </TableHead>
                            ))}
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {ranges.length === 0 && <TableRow>
                            <TableCell colSpan={2 + QCInspectionLevel.length} className="text-center text-muted-foreground">Belum ada rentang lot</TableCell>
                        </TableRow>}
                        {ranges.map(range => (
                            <TableRow key={range.lot_min}>
                                <TableCell className="sticky left-0 bg-card text-right font-bold">{formatNumber(range.lot_min)}</TableCell>
                                <TableCell className="text-right">{range.lot_max === null ? "dan seterusnya" : formatNumber(range.lot_max)}</TableCell>
                                {QCInspectionLevel.map(level => {
                                    const cell = range.cells.find(item => item.level === level);
                                    return <TableCell key={level} className="text-right">
                                        {cell ? `${formatNumber(cell.sample_size)} · ${formatNumber(cell.ac)} / ${formatNumber(cell.re)}` : "—"}
                                    </TableCell>;
                                })}
                            </TableRow>
                        ))}
                    </TableBody>
                </Table>
            </CardContent>
        </Card>
    );
}
