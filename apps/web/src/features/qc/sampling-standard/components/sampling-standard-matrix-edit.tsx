import { useFieldArray, useFormContext, useWatch } from "react-hook-form";
import { QCInspectionLevel } from "@erp/shared";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { InputForm } from "@/components/ui/form/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatNumber } from "@/lib/utils";
import { formatLotRange } from "../sampling-standard.labels";
import type { SamplingStandardFormValues } from "../sampling-standard.schema";

function CellInputs({ row, index, locked }: { row: number; index: number; locked: boolean }) {
    const { control } = useFormContext<SamplingStandardFormValues>();
    const path = `ranges.${row}.cells.${index}` as const;
    const ac = useWatch({ control, name: `${path}.ac` });
    return <div className="min-w-24 space-y-1">
        <InputForm control={control} name={`${path}.sample_size`} type="number" label="n" min={1}
            blankNumberValue={null} readOnly={locked} className="text-right" />
        <InputForm control={control} name={`${path}.ac`} type="number" label="Ac" min={0}
            blankNumberValue={null} readOnly={locked} className="text-right" />
        <span className="text-xs text-muted-foreground">Re {Number.isInteger(ac) && ac >= 0 ? formatNumber(ac + 1) : "—"}</span>
    </div>;
}

/** BR4: the ranges are fixed, so a range is text. A lot issue from the server shows in its range cell. */
function RangeCell({ index, last }: { index: number; last: boolean }) {
    const { control, formState: { errors } } = useFormContext<SamplingStandardFormValues>();
    const first = useWatch({ control, name: "first_lot_min" });
    const previousEnd = useWatch({ control, name: `ranges.${Math.max(index - 1, 0)}.lot_max` });
    const end = useWatch({ control, name: `ranges.${index}.lot_max` });
    const start = index === 0 ? first : previousEnd == null ? null : previousEnd + 1;
    const issue = (index === 0 ? errors.first_lot_min?.message : undefined) ?? errors.ranges?.[index]?.lot_max?.message;
    return <TableCell className="sticky left-0 z-10 min-w-28 bg-card font-bold">
        {formatLotRange(start, last ? null : end)}
        {issue && <p role="alert" className="text-xs font-normal text-destructive">{issue}</p>}
    </TableCell>;
}

export function SamplingStandardMatrixEdit({ locked }: { locked: boolean }) {
    const { control, formState: { errors } } = useFormContext<SamplingStandardFormValues>();
    const { fields } = useFieldArray({ control, name: "ranges" });
    const level = useWatch({ control, name: "default_level" });
    return <Card className="min-w-0">
        <CardHeader><h2 id="sampling-matrix-edit-title" className="text-base font-semibold">Matriks AQL</h2></CardHeader>
        <CardContent className="min-w-0 overflow-x-auto">
            {errors.ranges?.root?.message && <p role="alert">{errors.ranges.root.message}</p>}
            <Table aria-labelledby="sampling-matrix-edit-title" className="tabular-nums [&_td]:border [&_th]:border">
                <TableHeader><TableRow>
                    <TableHead className="sticky left-0 z-10 bg-muted">Rentang Lot</TableHead>
                    {QCInspectionLevel.map(item => <TableHead key={item} className="text-right">{item}{item === level && " · Default"}</TableHead>)}
                </TableRow></TableHeader>
                <TableBody>{fields.map((row, i) => <TableRow key={row.id}>
                    <RangeCell index={i} last={i === fields.length - 1} />
                    {QCInspectionLevel.map(item => {
                        const index = row.cells.findIndex(cell => cell.level === item);
                        return <TableCell key={item} className="text-right">{index >= 0 && <CellInputs row={i} index={index} locked={locked} />}</TableCell>;
                    })}
                </TableRow>)}</TableBody>
            </Table>
        </CardContent>
    </Card>;
}
