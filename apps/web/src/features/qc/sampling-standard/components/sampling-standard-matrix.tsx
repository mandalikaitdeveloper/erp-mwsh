import { QCInspectionLevel } from "@erp/shared";
import type { ResponseQCSamplingStandardDTO } from "@erp/shared/qc/sampling-standard/sampling-standard.schema";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { formatNumber } from "@/lib/utils";
import { QCStatusBadge } from "@/features/qc/components/qc-ui";
import { formatLotRange, standardText } from "../sampling-standard.labels";

type Cell = ResponseQCSamplingStandardDTO["ranges"][number]["cells"][number];

/** AC3: a cell that differs from ISO 2859-1 shows "Dikoreksi"; focus or hover shows the ISO value it replaced. */
function CorrectedMark({ cell }: { cell: Cell }) {
    return <Tooltip>
        <TooltipTrigger asChild>
            <span tabIndex={0} className="ml-1 inline-flex rounded-full focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
                <QCStatusBadge label="Dikoreksi" tone="warning" />
            </span>
        </TooltipTrigger>
        <TooltipContent>Nilai ISO: n {formatNumber(cell.iso_sample_size ?? 0)} · Ac {formatNumber(cell.iso_ac ?? 0)}</TooltipContent>
    </Tooltip>;
}

export function SamplingStandardMatrix({ version }: { version: ResponseQCSamplingStandardDTO }) {
    const ranges = version.ranges ?? [];
    return (
        <Card className="min-w-0">
            <CardHeader className="space-y-1">
                <h2 id="sampling-matrix-title" className="text-base font-semibold">Matriks AQL</h2>
                {/* BR19: a legacy version has no ISO comparison, so it shows no corrected mark either. */}
                <p className="text-sm text-muted-foreground">{version.iso_based ? standardText.isoLegend(version.aql) : standardText.legacy}</p>
            </CardHeader>
            <CardContent className="min-w-0 overflow-x-auto">
                <Table aria-labelledby="sampling-matrix-title" className="tabular-nums [&_td]:border [&_th]:border">
                    <TableHeader>
                        <TableRow>
                            <TableHead scope="col" className="sticky left-0 z-10 bg-muted">Rentang Lot</TableHead>
                            {QCInspectionLevel.map(level => (
                                <TableHead key={level} scope="col" className="text-right">
                                    {level}{level === version.default_level && " · Default"}
                                </TableHead>
                            ))}
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {ranges.length === 0 && <TableRow>
                            <TableCell colSpan={1 + QCInspectionLevel.length} className="text-center text-muted-foreground">Belum ada rentang lot</TableCell>
                        </TableRow>}
                        {ranges.map(range => (
                            <TableRow key={range.lot_min}>
                                <TableCell className="sticky left-0 z-10 bg-card font-bold">{formatLotRange(range.lot_min, range.lot_max)}</TableCell>
                                {QCInspectionLevel.map(level => {
                                    const cell = range.cells.find(item => item.level === level);
                                    return <TableCell key={level} className="text-right whitespace-nowrap">
                                        {cell ? `${formatNumber(cell.sample_size)} · ${formatNumber(cell.ac)} / ${formatNumber(cell.re)}` : "—"}
                                        {cell && version.iso_based && cell.is_corrected && <CorrectedMark cell={cell} />}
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
