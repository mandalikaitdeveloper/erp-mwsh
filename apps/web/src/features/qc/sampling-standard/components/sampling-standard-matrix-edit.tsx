import { useController, useFieldArray, useFormContext, useWatch } from "react-hook-form";
import { Loader2 } from "lucide-react";
import { QCInspectionLevel } from "@erp/shared";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn, formatNumber } from "@/lib/utils";
import { formatLotRange } from "../sampling-standard.labels";
import type { SamplingStandardFormValues } from "../sampling-standard.schema";

type CellPath = `ranges.${number}.cells.${number}.${"sample_size" | "ac"}`;

type CellFieldProps = { name: CellPath; label: string; min: number; readOnly: boolean };

/**
 * One value of a matrix cell. The input stays the same element when the cell turns read-only, so a save started by Enter
 * keeps the operator's focus (FU05). DS-M06: a read-only cell shows its value without a validation state. The form keeps
 * the error, so the editable cell shows it again, for example after a refused save or a failed ISO read. InputForm has
 * no read-only state without its error, so the cell renders the Input primitive with the same classes.
 */
function CellField({ name, label, min, readOnly }: CellFieldProps) {
    const { control } = useFormContext<SamplingStandardFormValues>();
    const { field: { value, onChange, ...field }, fieldState: { error } } = useController({ control, name });
    const message = readOnly ? undefined : error?.message;
    return <div className="w-full space-y-1.5">
        <Label htmlFor={name} className="block text-[10px] font-extrabold uppercase text-muted-foreground">{label}</Label>
        <Input {...field} id={name} type="number" min={min} value={value ?? ""} readOnly={readOnly}
            onChange={event => onChange(event.target.value === "" ? null : Number(event.target.value))}
            onWheel={event => event.currentTarget.blur()}
            className={cn("h-9 border-border text-right text-sm shadow-none focus-visible:ring-1 focus-visible:ring-primary/40",
                message && "border-destructive/25")} />
        {message && <p role="alert" className="mt-1 text-xs text-destructive">{message}</p>}
    </div>;
}

type CellInputsProps = { row: number; index: number; locked: boolean };

function CellInputs({ row, index, locked }: CellInputsProps) {
    const { control } = useFormContext<SamplingStandardFormValues>();
    const path = `ranges.${row}.cells.${index}` as const;
    const ac = useWatch({ control, name: `${path}.ac` });
    return <div className="min-w-24 space-y-1">
        <CellField name={`${path}.sample_size`} label="n" min={1} readOnly={locked} />
        <CellField name={`${path}.ac`} label="Ac" min={0} readOnly={locked} />
        <span className="text-xs text-muted-foreground">Re {Number.isInteger(ac) && ac >= 0 ? formatNumber(ac + 1) : "—"}</span>
    </div>;
}

type RangeCellProps = { index: number; last: boolean };

/** BR4: the ranges are fixed, so a range is text. A lot issue from the server shows in its range cell. */
function RangeCell({ index, last }: RangeCellProps) {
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

type Props = {
    locked: boolean;
    /** BR6, DS-M04: a confirmed refill reads the ISO cells; the cells stay read-only, so no correction is lost to it. */
    refilling: boolean;
    /** BR19: a refilled legacy draft saves only the exact ISO cells of its AQL value, so its cells take no correction. */
    isoOnly: boolean;
};

export function SamplingStandardMatrixEdit({ locked, refilling, isoOnly }: Props) {
    const { control, formState: { errors } } = useFormContext<SamplingStandardFormValues>();
    const { fields } = useFieldArray({ control, name: "ranges" });
    const level = useWatch({ control, name: "default_level" });
    const readOnly = locked || refilling || isoOnly;
    return <Card className="min-w-0">
        <CardHeader><h2 id="sampling-matrix-edit-title" className="text-base font-semibold">Matriks AQL</h2></CardHeader>
        <CardContent className="min-w-0 overflow-x-auto">
            {refilling && <p role="status" className="flex items-center gap-2 text-xs text-muted-foreground">
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />Memuat matriks ISO...
            </p>}
            {isoOnly && !refilling && <p className="text-xs text-muted-foreground">
                Draf lama memakai matriks ISO tanpa koreksi. Untuk mengoreksi sel, buat versi baru.
            </p>}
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
                        return <TableCell key={item} className="text-right">{index >= 0 && <CellInputs row={i} index={index} locked={readOnly} />}</TableCell>;
                    })}
                </TableRow>)}</TableBody>
            </Table>
        </CardContent>
    </Card>;
}
