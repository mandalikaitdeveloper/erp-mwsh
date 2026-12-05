import { useFieldArray, useFormContext } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { InputForm } from "@/components/ui/form/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { OutletReturnFormValues } from "../outlet-return-form.schema";
import { OutletReturnItemPicker } from "./outlet-return-item-picker";

/** The item table of the receipt: SKU, Nama, Jumlah, and a remove action per line (ui.md S7e). One line per item. */
export function OutletReturnLines({ disabled }: { disabled: boolean }) {
    const { control, formState: { errors } } = useFormContext<OutletReturnFormValues>();
    const { fields, append, remove } = useFieldArray({ control, name: "lines" });
    const listError = errors.lines?.message ?? errors.lines?.root?.message;
    return (
        <section className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-3">
                <h2 className="text-lg font-semibold">Barang</h2>
                <OutletReturnItemPicker taken={new Set(fields.map((field) => field.item_id))} disabled={disabled} onPick={(item) => append({ ...item, qty: "" })} />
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
                                <InputForm name={`lines.${index}.qty`} control={control} aria-label={`Jumlah ${field.sku}`} inputMode="numeric" className="text-right tabular-nums" disabled={disabled} error={errors.lines?.[index]?.qty ?? errors.lines?.[index]?.item_id} />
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
