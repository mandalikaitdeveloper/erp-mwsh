import { useState } from "react";
import { useFieldArray, useFormContext, useWatch } from "react-hook-form";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { InputForm } from "@/components/ui/form/input";
import type { Option } from "@/components/ui/form/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { ProjectionFormBomLine, ProjectionFormValues } from "@/features/prodev/projection-form.schema";
import { useProdevRmOptions } from "@/features/prodev/use.option";
import { RowCheckbox, RowSelect } from "./row-fields";

const DIRTY = { shouldDirty: true } as const;

// A new line is invalid until the user picks an RM and a quantity.
const BLANK_LINE: ProjectionFormBomLine = { rm_slug: "", rm_name: "", quantity: 0, use_size_calc: false };

const rmLabel = (rm: { name: string; barcode: string | null }) => (rm.barcode ? `${rm.name} · ${rm.barcode}` : rm.name);

interface LineProps {
    memberIndex: number;
    lineIndex: number;
    onRemove: () => void;
}

function BomLineRow({ memberIndex, lineIndex, onRemove }: LineProps) {
    const { control, setValue } = useFormContext<ProjectionFormValues>();
    const [search, setSearch] = useState("");
    const { data, isLoading } = useProdevRmOptions(search);
    const prefix = `members.${memberIndex}.bom.${lineIndex}` as const;
    const line = useWatch({ control, name: prefix });

    const items = data?.items ?? [];
    const options: Option[] = items.map((rm) => ({ value: rm.slug, label: rmLabel(rm) }));
    // The saved RM may be outside the first page of the search result.
    if (line?.rm_slug && !items.some((rm) => rm.slug === line.rm_slug)) {
        options.unshift({ value: line.rm_slug, label: line.rm_name });
    }

    const pickRm = (slug: string) => {
        const rm = items.find((item) => item.slug === slug);
        if (!rm) return false;
        setValue(`${prefix}.rm_name`, rm.name, DIRTY);
    };

    return (
        <TableRow>
            <TableCell className="align-top">
                <RowSelect
                    name={`${prefix}.rm_slug`}
                    control={control}
                    options={options}
                    ariaLabel={`RM baris ${lineIndex + 1}`}
                    placeholder="Pilih RM"
                    isLoading={isLoading}
                    onSearchChange={setSearch}
                    onPick={pickRm}
                />
            </TableCell>
            <TableCell className="w-36 align-top">
                <InputForm
                    name={`${prefix}.quantity`}
                    control={control}
                    type="number"
                    step="any"
                    min={0}
                    aria-label={`Qty baris ${lineIndex + 1}`}
                />
            </TableCell>
            <TableCell className="align-top">
                <RowCheckbox
                    name={`${prefix}.use_size_calc`}
                    control={control}
                    ariaLabel={`Hitung per ukuran baris ${lineIndex + 1}`}
                />
            </TableCell>
            <TableCell className="align-top">
                <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    aria-label={`Hapus baris RM ${lineIndex + 1}`}
                    onClick={onRemove}
                >
                    <Trash2 className="size-4 text-destructive" aria-hidden="true" />
                </Button>
            </TableCell>
        </TableRow>
    );
}

interface Props {
    memberIndex: number;
}

/** The BOM lines of one member: RM, quantity, "Hitung per ukuran", remove, and add (BR15). */
export function BomLines({ memberIndex }: Props) {
    const { control, formState } = useFormContext<ProjectionFormValues>();
    const { fields, append, remove } = useFieldArray({ control, name: `members.${memberIndex}.bom` });
    const bomError = formState.errors.members?.[memberIndex]?.bom;
    const bomMessage = bomError?.root?.message ?? bomError?.message;

    return (
        <div className="flex flex-col gap-2">
            <Table>
                <TableHeader>
                    <TableRow>
                        <TableHead>RM</TableHead>
                        <TableHead>Qty</TableHead>
                        <TableHead>Hitung per ukuran</TableHead>
                        <TableHead>
                            <span className="sr-only">Hapus</span>
                        </TableHead>
                    </TableRow>
                </TableHeader>
                <TableBody>
                    {fields.length === 0 ? (
                        <TableRow>
                            <TableCell colSpan={4} className="py-6 text-center text-sm text-muted-foreground">
                                BOM masih kosong. Tambah RM atau salin dari referensi.
                            </TableCell>
                        </TableRow>
                    ) : (
                        fields.map((field, lineIndex) => (
                            <BomLineRow
                                key={field.id}
                                memberIndex={memberIndex}
                                lineIndex={lineIndex}
                                onRemove={() => remove(lineIndex)}
                            />
                        ))
                    )}
                </TableBody>
            </Table>
            {bomMessage && (
                <p role="alert" className="text-xs text-destructive">
                    {bomMessage}
                </p>
            )}
            <Button
                type="button"
                size="sm"
                variant="outline"
                className="w-fit"
                onClick={() => append({ ...BLANK_LINE })}
            >
                <Plus className="mr-1 size-4" aria-hidden="true" /> Tambah RM
            </Button>
        </div>
    );
}
