import { useState } from "react";
import { Controller, useFieldArray, useFormContext, useWatch } from "react-hook-form";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { InputForm } from "@/components/ui/form/input";
import { SelectFilter, type Option } from "@/components/ui/form/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
    lineUnitValue,
    unitIdFromPick,
    type ProjectionFormBomLine,
    type ProjectionFormValues,
} from "@/features/prodev/projection-form.schema";
import { useProdevComponentOptions } from "@/features/prodev/use.option";
import { RowCheckbox, RowSelect } from "./row-fields";

const DIRTY = { shouldDirty: true } as const;

// A new line is invalid until the user picks a material and a quantity.
const BLANK_LINE: ProjectionFormBomLine = {
    component_item_id: "",
    component_sku: "",
    component_name: "",
    component_unit: "",
    unit_options: [],
    quantity: 0,
    unit_id: null,
    use_size_calc: false,
};

/** "BTL-100 · Botol 100 (PCS)": the SKU first, then the name and the item unit of the component (DS-G02). */
const materialLabel = (material: { sku: string; name: string; unit: string }): string =>
    material.unit ? `${material.sku} · ${material.name} (${material.unit})` : `${material.sku} · ${material.name}`;

interface LineProps {
    memberIndex: number;
    lineIndex: number;
    onRemove: () => void;
}

/** The unit of a line: a select from the conversion of the component; the item unit is the default (F1, BR37). */
function UnitCell({ prefix, lineIndex }: { prefix: `members.${number}.bom.${number}`; lineIndex: number }) {
    const { control } = useFormContext<ProjectionFormValues>();
    const line = useWatch({ control, name: prefix });
    if (!line) return null;

    // A component without a unit list has only its item unit.
    if (line.unit_options.length === 0) {
        return <span className="text-sm text-muted-foreground">{line.component_unit || "—"}</span>;
    }
    const options: Option[] = line.unit_options.map((unit) => ({ value: unit.unit_id, label: unit.name }));
    return (
        <Controller
            name={`${prefix}.unit_id`}
            control={control}
            render={({ field }) => (
                <SelectFilter
                    value={lineUnitValue(line)}
                    options={options}
                    placeholder="Satuan"
                    aria-label={`Satuan baris ${lineIndex + 1}`}
                    onChange={(picked) => field.onChange(unitIdFromPick(line.unit_options, String(picked)))}
                />
            )}
        />
    );
}

function BomLineRow({ memberIndex, lineIndex, onRemove }: LineProps) {
    const { control, setValue } = useFormContext<ProjectionFormValues>();
    const [search, setSearch] = useState("");
    const { data, isLoading } = useProdevComponentOptions(search);
    const prefix = `members.${memberIndex}.bom.${lineIndex}` as const;
    const line = useWatch({ control, name: prefix });

    const items = data?.items ?? [];
    const options: Option[] = items.map((material) => ({ value: material.item_id, label: materialLabel({ ...material }) }));
    // The saved material may be outside the first page of the search result.
    if (line?.component_item_id && !items.some((material) => material.item_id === line.component_item_id)) {
        options.unshift({
            value: line.component_item_id,
            label: materialLabel({ sku: line.component_sku, name: line.component_name, unit: line.component_unit }),
        });
    }

    const pickMaterial = (itemId: string) => {
        const material = items.find((item) => item.item_id === itemId);
        if (!material) return false;
        setValue(`${prefix}.component_sku`, material.sku, DIRTY);
        setValue(`${prefix}.component_name`, material.name, DIRTY);
        setValue(`${prefix}.component_unit`, material.unit, DIRTY);
        setValue(`${prefix}.unit_options`, material.unit_options ?? [], DIRTY);
        // A new material starts in its item unit.
        setValue(`${prefix}.unit_id`, null, DIRTY);
    };

    return (
        <TableRow>
            <TableCell className="align-top">
                <RowSelect
                    name={`${prefix}.component_item_id`}
                    control={control}
                    options={options}
                    ariaLabel={`Material baris ${lineIndex + 1}`}
                    placeholder="Pilih material"
                    isLoading={isLoading}
                    onSearchChange={setSearch}
                    onPick={pickMaterial}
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
            <TableCell className="w-32 align-top">
                <UnitCell prefix={prefix} lineIndex={lineIndex} />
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
                    aria-label={`Hapus baris material ${lineIndex + 1}`}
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

/** The BOM lines of one member: material, quantity, unit, "Hitung per ukuran", remove, and add (BR7). */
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
                        <TableHead>Material</TableHead>
                        <TableHead>Qty</TableHead>
                        <TableHead>Satuan</TableHead>
                        <TableHead>Hitung per ukuran</TableHead>
                        <TableHead>
                            <span className="sr-only">Hapus</span>
                        </TableHead>
                    </TableRow>
                </TableHeader>
                <TableBody>
                    {fields.length === 0 ? (
                        <TableRow>
                            <TableCell colSpan={5} className="py-6 text-center text-sm text-muted-foreground">
                                BOM masih kosong. Tambah material atau salin dari referensi.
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
                <Plus className="mr-1 size-4" aria-hidden="true" /> Tambah material
            </Button>
        </div>
    );
}
