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
 * Sets the anchor RM and quantity of one Discontinue FG in the chosen month (BR4). The caller mounts
 * the dialog per open. The server computes the equivalent FG and every need (S10).
 */
export function AnchorDialog({ row, period, onClose }: Props) {
    const setErrorToast = useSetAtom(errorAtom);
    const { save } = useFormDiscontinueAnchor();
    const form = useForm<AnchorFormValues>({
        resolver: zodResolver(AnchorFormSchema),
        defaultValues: {
            fg_slug: row.fg_slug,
            month: period.month,
            year: period.year,
            // An invalid anchor RM is no longer in the recipe: the user picks a new one.
            anchor_rm_slug: row.anchor?.valid ? row.anchor.rm_slug : "",
            quantity: row.anchor ? formatAnchorQuantity(row.anchor.quantity) : "",
        },
    });
    const options = row.recipe_rms.map((rm) => ({
        value: rm.rm_slug,
        label: `${rm.rm_code ?? "—"} · ${rm.rm_name}`,
        description: `Kuantitas resep ${formatQuantity(rm.effective_quantity, 4)} ${rm.uom ?? ""}`.trim(),
    }));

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
                        {`${row.fg_code} · ${row.fg_name} — ${formatForecastPeriod(period.month, period.year)}`}
                    </DialogDescription>
                </DialogHeader>
                {row.anchor && !row.anchor.valid && (
                    <p role="alert" className="rounded border border-destructive/25 bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive">
                        Anchor tidak valid: {row.anchor.rm_name} tidak ada lagi di resep. Pilih RM anchor yang baru.
                    </p>
                )}
                <Form methods={form} onSubmit={submit} className="flex flex-col gap-4">
                    <SelectForm
                        name="anchor_rm_slug"
                        control={form.control}
                        label="RM Anchor"
                        placeholder="Pilih RM anchor"
                        options={options}
                        canSearching
                        error={form.formState.errors.anchor_rm_slug}
                    />
                    <InputForm
                        name="quantity"
                        control={form.control}
                        label="Kuantitas RM yang dihabiskan"
                        inputMode="decimal"
                        autoComplete="off"
                        error={form.formState.errors.quantity}
                    />
                    <p className="text-[11px] text-muted-foreground">
                        Setara FG dan kebutuhan RM lain dihitung server setelah anchor disimpan.
                    </p>
                    <DialogFooter className="gap-2 sm:gap-0">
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
