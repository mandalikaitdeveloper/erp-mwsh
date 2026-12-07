import { useFieldArray, useFormContext, useWatch } from "react-hook-form";
import { MoreHorizontal } from "lucide-react";
import { QCInspectionLevel } from "@erp/shared";
import { QC_SAMPLING_MAX_RANGES } from "@erp/shared/qc/sampling-standard/sampling-standard.schema";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { InputForm } from "@/components/ui/form/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatNumber } from "@/lib/utils";
import { removeRange, splitRange } from "../sampling-standard-form";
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

function NextRangeStart({ previous }: { previous: number }) {
    const { control } = useFormContext<SamplingStandardFormValues>();
    const end = useWatch({ control, name: `ranges.${previous}.lot_max` });
    return end == null ? "—" : formatNumber(end + 1);
}

export function SamplingStandardMatrixEdit({ locked }: { locked: boolean }) {
    const { control, getValues, formState: { errors } } = useFormContext<SamplingStandardFormValues>();
    const { fields, replace } = useFieldArray({ control, name: "ranges" });
    const level = useWatch({ control, name: "default_level" });
    return <Card className="min-w-0">
        <CardHeader><h2 id="sampling-matrix-edit-title" className="text-base font-semibold">Matriks AQL</h2></CardHeader>
        <CardContent className="min-w-0">
            {errors.ranges?.root?.message && <p role="alert">{errors.ranges.root.message}</p>}
            <Table aria-labelledby="sampling-matrix-edit-title" className="tabular-nums [&_td]:border [&_th]:border">
                <TableHeader><TableRow>
                    <TableHead className="sticky left-0 z-10 bg-muted text-right">Dari</TableHead>
                    <TableHead className="text-right">Sampai</TableHead>
                    {QCInspectionLevel.map(item => <TableHead key={item} className="text-right">{item}{item === level && " · Default"}</TableHead>)}
                    <TableHead><span className="sr-only">Aksi baris</span></TableHead>
                </TableRow></TableHeader>
                <TableBody>{fields.map((row, i) => <TableRow key={row.id}>
                    <TableCell className="sticky left-0 z-10 min-w-24 bg-card text-right">
                        {i === 0 ? <InputForm control={control} type="number" aria-label="Dari" name="first_lot_min"
                            min={1} readOnly={locked} blankNumberValue={null} className="text-right" /> : <NextRangeStart previous={i - 1} />}
                    </TableCell>
                    <TableCell className="min-w-28 text-right">{i === fields.length - 1 ? "dan seterusnya"
                        : <InputForm control={control} type="number" name={`ranges.${i}.lot_max`} aria-label="Sampai"
                            min={1} blankNumberValue={null} readOnly={locked} className="text-right" />}</TableCell>
                    {QCInspectionLevel.map(item => {
                        const index = row.cells.findIndex(cell => cell.level === item);
                        return <TableCell key={item} className="text-right">{index >= 0 && <CellInputs row={i} index={index} locked={locked} />}</TableCell>;
                    })}
                    <TableCell><DropdownMenu>
                        <DropdownMenuTrigger asChild><Button type="button" variant="ghost" size="icon" disabled={locked} aria-label="Aksi baris">
                            <MoreHorizontal aria-hidden />
                        </Button></DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                            <DropdownMenuItem disabled={fields.length >= QC_SAMPLING_MAX_RANGES}
                                onSelect={() => replace(splitRange(getValues("ranges"), i))}>Pecah Rentang</DropdownMenuItem>
                            {fields.length > 1 && <><DropdownMenuSeparator /><DropdownMenuItem
                                onSelect={() => replace(removeRange(getValues("ranges"), i))}>Keluarkan Rentang</DropdownMenuItem></>}
                        </DropdownMenuContent>
                    </DropdownMenu></TableCell>
                </TableRow>)}</TableBody>
            </Table>
        </CardContent>
    </Card>;
}
