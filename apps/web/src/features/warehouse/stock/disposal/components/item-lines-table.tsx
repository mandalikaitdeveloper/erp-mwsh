import type { ReactNode } from "react";
import { useFieldArray, useFormContext } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { InputForm } from "@/components/ui/form/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatQuantity } from "@/lib/utils";
import type { ItemFormLine, ItemLinesFormValues } from "../item-line-form.schema";

export interface ItemLinePick { item_id: string; sku: string; name: string; sisa?: number }
interface Props {
    disabled: boolean;
    /** The keyboard of the quantity: whole numbers for an FG line, decimals for an RM line. */
    quantityMode?: "numeric" | "decimal";
    /** The "Tambah barang" control of the screen. It decides which items it offers; the table never offers an item twice. */
    renderPicker: (picker: { taken: ReadonlySet<string>; onPick: (item: ItemLinePick) => void; disabled: boolean }) => ReactNode;
}

/**
 * The item table of a document with several items (ui.md S7e): SKU, Nama, Jumlah, and a remove action per line, one line
 * per item. A line that knows its Sisa shows "Sisa: n" under the quantity. Reads the `lines` array of the surrounding form.
 */
export function ItemLinesTable({ disabled, renderPicker, quantityMode = "numeric" }: Props) {
    const { control, formState: { errors } } = useFormContext<ItemLinesFormValues>();
    const { fields, append, remove } = useFieldArray({ control, name: "lines" });
    const listError = errors.lines?.message ?? errors.lines?.root?.message;
    return (
        <section className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-3">
                <h2 className="text-lg font-semibold">Barang</h2>
                {renderPicker({ taken: new Set(fields.map((field) => field.item_id)), disabled, onPick: (item) => append({ ...item, qty: "" } satisfies ItemFormLine) })}
            </div>
            <Table>
                <TableHeader>
                    <TableRow>
                        <TableHead>SKU</TableHead>
                        <TableHead>Nama</TableHead>
                        <TableHead className="w-40 text-right">Jumlah</TableHead>
                        <TableHead className="w-24"><span className="sr-only">Aksi</span></TableHead>
                    </TableRow>
                </TableHeader>
                <TableBody>
                    {fields.length === 0 && <TableRow><TableCell colSpan={4} className="text-muted-foreground">Belum ada barang. Pilih Tambah barang.</TableCell></TableRow>}
                    {fields.map((field, index) => (
                        <TableRow key={field.item_id}>
                            <TableCell className="font-semibold">{field.sku}</TableCell>
                            <TableCell>{field.name}</TableCell>
                            <TableCell>
                                <InputForm name={`lines.${index}.qty`} control={control} aria-label={`Jumlah ${field.sku}`} inputMode={quantityMode} className="text-right tabular-nums" disabled={disabled} error={errors.lines?.[index]?.qty ?? errors.lines?.[index]?.item_id} />
                                {field.sisa !== undefined && <p className="mt-1 text-right text-xs text-muted-foreground tabular-nums">Sisa: {formatQuantity(field.sisa)}</p>}
                            </TableCell>
                            <TableCell className="text-right">
                                <Button type="button" variant="ghost" size="sm" disabled={disabled} aria-label={`Hapus ${field.sku}`} onClick={() => remove(index)}>Hapus</Button>
                            </TableCell>
                        </TableRow>
                    ))}
                </TableBody>
            </Table>
            {listError && <p role="alert" className="text-sm text-destructive">{listError}</p>}
        </section>
    );
}
