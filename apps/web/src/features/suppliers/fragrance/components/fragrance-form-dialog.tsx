import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { FlaskConical, Pencil, Save, Loader2 } from "lucide-react";
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogFooter,
} from "@/components/ui/dialog";
import { useSetAtom } from "jotai";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form/main";
import { InputForm } from "@/components/ui/form/input";
import { TextareaForm } from "@/components/ui/form/text.area";
import { cn } from "@/lib/utils";
import { ApiClientError } from "@/lib/api";
import { errorAtom } from "@/shared/store";
import { handleApiFormError } from "@/lib/utils/error";
import { useFragranceForm } from "../use.fragrance";
import {
    RequestFragranceSchema,
    FRAGRANCE_SOURCE_VALUES,
    FRAGRANCE_CURRENCY_VALUES,
    type RequestFragranceDTO,
    type ResponseFragranceDTO,
} from "../fragrance.schema";

interface Props {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    /** Null/undefined → create mode; a fragrance supplier → edit mode. */
    fragrance?: ResponseFragranceDTO | null;
    onSuccess?: (data: ResponseFragranceDTO) => void;
}

const DEFAULTS: RequestFragranceDTO = {
    code: "",
    name: "",
    addresses: "",
    country: "",
    phone: "",
    source: "LOCAL",
    currency: "IDR",
};

export function FragranceFormDialog({ open, onOpenChange, fragrance, onSuccess }: Props) {
    const { create, update } = useFragranceForm();
    const setError = useSetAtom(errorAtom);
    const isEdit = !!fragrance;
    const isPending = create.isPending || update.isPending;

    const form = useForm<RequestFragranceDTO>({
        resolver: zodResolver(RequestFragranceSchema),
        defaultValues: DEFAULTS,
    });

    // Re-seed on open so the dialog reflects the current row (or a clean slate).
    useEffect(() => {
        if (!open) return;
        form.reset(
            fragrance
                ? {
                      code: fragrance.code,
                      name: fragrance.name,
                      addresses: fragrance.addresses ?? "",
                      country: fragrance.country ?? "",
                      phone: fragrance.phone ?? "",
                      source: fragrance.source,
                      currency: fragrance.currency,
                  }
                : DEFAULTS,
        );
    }, [open, fragrance, form]);

    const onSubmit = async (data: RequestFragranceDTO) => {
        try {
            const res = isEdit
                ? await update.mutateAsync({ slug: fragrance.slug, body: data })
                : await create.mutateAsync(data);
            form.reset(DEFAULTS);
            onSuccess?.(res);
            onOpenChange(false);
        } catch (error) {
            // handleApiFormError only wires 400-with-details onto fields; any
            // other failure (422 duplicate slug, 500, network) returns false and
            // would otherwise vanish — surface it as a toast so the form never
            // fails silently with the dialog stuck open.
            const handled = handleApiFormError(error, form.setError);
            if (!handled) {
                setError({
                    message:
                        error instanceof ApiClientError
                            ? error.message
                            : "Gagal menyimpan supplier fragrance",
                });
            }
        }
    };

    const source = form.watch("source");
    const currency = form.watch("currency");

    return (
        <Dialog
            open={open}
            onOpenChange={(v) => {
                if (!v) form.reset(DEFAULTS);
                onOpenChange(v);
            }}
        >
            <DialogContent className="sm:max-w-lg">
                <DialogHeader className="flex flex-row items-center gap-3">
                    <div
                        className={cn(
                            "p-2.5 rounded-md",
                            isEdit ? "bg-info/10" : "bg-primary/10",
                        )}
                    >
                        {isEdit ? (
                            <Pencil className="w-5 h-5 text-info" />
                        ) : (
                            <FlaskConical className="w-5 h-5 text-primary" />
                        )}
                    </div>
                    <div>
                        <DialogTitle className="text-base font-bold text-foreground">
                            {isEdit ? "Edit Supplier Fragrance" : "Tambah Supplier Fragrance"}
                        </DialogTitle>
                        <p className="text-[11px] text-muted-foreground font-medium">
                            {isEdit
                                ? "Perbarui data master supplier fragrance."
                                : "Daftarkan supplier fragrance baru ke dalam sistem."}
                        </p>
                    </div>
                </DialogHeader>

                <Form methods={form} onSubmit={form.handleSubmit(onSubmit)}>
                    <div className="py-2 flex flex-col gap-3">
                        <InputForm
                            required
                            control={form.control}
                            name="name"
                            label="NAMA SUPPLIER"
                            placeholder="PT. Aroma Nusantara"
                            error={form.formState.errors.name}
                        />
                        <InputForm
                            control={form.control}
                            name="code"
                            label="KODE (opsional — auto jika kosong)"
                            placeholder="Auto-generate"
                            error={form.formState.errors.code}
                        />
                        <TextareaForm
                            control={form.control}
                            name="addresses"
                            label="ALAMAT"
                            placeholder="Jl. Industri No. 1, Jakarta"
                            error={form.formState.errors.addresses}
                            className="h-[72px]"
                        />
                        <div className="grid grid-cols-2 gap-3">
                            <InputForm
                                control={form.control}
                                name="country"
                                label="NEGARA"
                                placeholder="Indonesia"
                                error={form.formState.errors.country}
                            />
                            <InputForm
                                control={form.control}
                                name="phone"
                                label="TELEPON"
                                placeholder="+62 21 1234567"
                                error={form.formState.errors.phone}
                            />
                        </div>

                        <div>
                            <label className="text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground mb-1 block">
                                SUMBER
                            </label>
                            <div className="flex gap-2">
                                {FRAGRANCE_SOURCE_VALUES.map((s) => (
                                    <button
                                        key={s}
                                        type="button"
                                        className={cn(
                                            "flex-1 py-2 text-[10px] font-black uppercase tracking-widest rounded-md border transition-all",
                                            source === s
                                                ? "bg-primary text-primary-foreground border-primary"
                                                : "bg-card text-muted-foreground border-border hover:border-primary/40",
                                        )}
                                        onClick={() => form.setValue("source", s, { shouldDirty: true })}
                                    >
                                        {s}
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div>
                            <label className="text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground mb-1 block">
                                CURRENCY
                            </label>
                            <div className="grid grid-cols-4 gap-2">
                                {FRAGRANCE_CURRENCY_VALUES.map((c) => (
                                    <button
                                        key={c}
                                        type="button"
                                        className={cn(
                                            "py-2 text-[10px] font-black uppercase tracking-widest rounded-md border transition-all",
                                            currency === c
                                                ? "bg-primary text-primary-foreground border-primary"
                                                : "bg-card text-muted-foreground border-border hover:border-primary/40",
                                        )}
                                        onClick={() => form.setValue("currency", c, { shouldDirty: true })}
                                    >
                                        {c}
                                    </button>
                                ))}
                            </div>
                        </div>
                    </div>

                    <DialogFooter className="mt-4 gap-2 sm:gap-0">
                        <Button
                            variant="outline"
                            size="sm"
                            type="button"
                            className="font-bold"
                            onClick={() => {
                                form.reset(DEFAULTS);
                                onOpenChange(false);
                            }}
                        >
                            Batal
                        </Button>
                        <Button
                            size="sm"
                            type="submit"
                            disabled={isPending}
                            className={cn(
                                "min-w-[130px] font-black uppercase tracking-widest text-primary-foreground transition-all shadow-none",
                                isEdit
                                    ? "bg-info hover:bg-info"
                                    : "bg-success hover:bg-success",
                            )}
                        >
                            {isPending ? (
                                <>
                                    <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Proses...
                                </>
                            ) : (
                                <>
                                    <Save className="mr-2 h-4 w-4" />
                                    {isEdit ? "Update" : "Simpan"}
                                </>
                            )}
                        </Button>
                    </DialogFooter>
                </Form>
            </DialogContent>
        </Dialog>
    );
}
