import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useSetAtom } from "jotai";
import type { QueryDiscontinuePeriodDTO, ResponseDiscontinueFgDTO } from "@erp/shared/forecast/discontinue/discontinue.schema";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Form } from "@/components/ui/form/main";
import { InputForm } from "@/components/ui/form/input";
import { SelectForm } from "@/components/ui/form/select";
import { formatQuantity } from "@/lib/utils";
import { handleApiFormError } from "@/lib/utils/error";
import { errorAtom } from "@/shared/store";
import { formatForecastPeriod } from "@/features/forecast/components/period-label";
import { AnchorFormSchema, formatAnchorQuantity, toAnchorRequest, type AnchorFormValues } from "../anchor-form.schema";
import { useFormDiscontinueAnchor } from "../use.discontinue";

interface Props {
    row: ResponseDiscontinueFgDTO;
    period: QueryDiscontinuePeriodDTO;
    onClose: () => void;
}

/**
 * Sets the anchor material and quantity of one Discontinue FG item in the chosen month (BR4). The caller mounts
 * the dialog per open. The server computes the equivalent FG and every need (S10).
 */
export function AnchorDialog({ row, period, onClose }: Props) {
    const setErrorToast = useSetAtom(errorAtom);
    const { save } = useFormDiscontinueAnchor();
    const form = useForm<AnchorFormValues>({
        resolver: zodResolver(AnchorFormSchema),
        defaultValues: {
            fg_item_id: row.item_id,
            month: period.month,
            year: period.year,
            // An invalid anchor material is no longer in the recipe: the user picks a new one.
            anchor_item_id: row.anchor?.valid ? row.anchor.item_id : "",
            quantity: row.anchor ? formatAnchorQuantity(row.anchor.quantity) : "",
        },
    });
    const options = row.recipe_materials.map((material) => ({
        value: material.item_id,
        label: `${material.sku} · ${material.name}${material.uom ? ` (${material.uom})` : ""}`,
        description: `Kuantitas resep ${formatQuantity(material.effective_quantity, 4)} ${material.uom ?? ""}`.trim(),
    }));
    // The anchor quantity is in the stock unit of the chosen material (BR4): the field shows that unit.
    const chosenId = form.watch("anchor_item_id");
    const chosenUnit = row.recipe_materials.find((material) => material.item_id === chosenId)?.uom ?? null;

    const submit = form.handleSubmit(async (values) => {
        try {
            await save.mutateAsync(toAnchorRequest(values));
            onClose();
        } catch (error) {
            const handled = handleApiFormError(error, form.setError, { onUnmappedIssue: (message) => setErrorToast({ message }) });
            if (!handled) setErrorToast({ message: error instanceof Error ? error.message : "Gagal menyimpan anchor" });
        }
    });

    return (
        <Dialog open onOpenChange={(open) => !open && onClose()}>
            <DialogContent className="sm:max-w-lg">
                <DialogHeader>
                    <DialogTitle>{row.anchor ? "Ubah Anchor" : "Atur Anchor"}</DialogTitle>
                    <DialogDescription>
                        {`${row.sku} · ${row.name} — ${formatForecastPeriod(period.month, period.year)}`}
                    </DialogDescription>
                </DialogHeader>
                {row.anchor && !row.anchor.valid && (
                    <p role="alert" className="rounded border border-destructive/25 bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive">
                        Anchor tidak valid: {row.anchor.name} tidak ada lagi di resep. Pilih material anchor yang baru.
                    </p>
                )}
                <Form methods={form} onSubmit={submit} className="flex flex-col gap-4">
                    <SelectForm
                        name="anchor_item_id"
                        control={form.control}
                        label="Material Anchor"
                        placeholder="Pilih material anchor"
                        options={options}
                        canSearching
                        error={form.formState.errors.anchor_item_id}
                    />
                    <InputForm
                        name="quantity"
                        control={form.control}
                        label="Kuantitas material yang dihabiskan"
                        inputMode="decimal"
                        autoComplete="off"
                        suffix={chosenUnit ? <span className="text-xs text-muted-foreground">{chosenUnit}</span> : undefined}
                        className={chosenUnit ? "pr-14" : undefined}
                        error={form.formState.errors.quantity}
                    />
                    <p className="text-[11px] text-muted-foreground">
                        Setara FG dan kebutuhan material lain dihitung server setelah anchor disimpan.
                    </p>
                    <DialogFooter>
                        <Button type="button" variant="outline" size="sm" onClick={onClose}>
                            Batal
                        </Button>
                        <Button type="submit" size="sm" variant="success" disabled={save.isPending}>
                            {save.isPending ? "Menyimpan..." : "Simpan"}
                        </Button>
                    </DialogFooter>
                </Form>
            </DialogContent>
        </Dialog>
    );
}
