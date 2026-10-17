import { useEffect, useState, useRef } from "react";
import { useSetAtom } from "jotai";
import { errorAtom } from "@/shared/store";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Loader2, Package, Save, Upload, X } from "lucide-react";
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogDescription,
    DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Form as BaseForm } from "@/components/ui/form/main";

// reason: Form spreads ...rest to native <form> but FormProps omits standard form attributes
const Form = BaseForm as React.ComponentType<
    React.ComponentProps<typeof BaseForm> & { noValidate?: boolean }
>;
import { InputForm } from "@/components/ui/form/input";
import { TextareaForm } from "@/components/ui/form/text.area";
import { DatePickerForm } from "@/components/ui/form/date-picker";
import { SelectForm } from "@/components/ui/form/select";
import { Badge } from "@/components/ui/badge";
import { handleApiFormError } from "@/lib/utils/error";
import { useFormRejectFG, useActionRejectFG, useRejectFGLocationOptions } from "../use.reject";
import { validateRejectAttachment } from "./reject-guards";
import { RequestRejectFGSchema, type ResponseRejectFGDTO } from "@erp/shared/inventory/fg/stock/reject/reject.schema";

export interface RejectTarget {
    fgSlug: string;
    fgName?: string;
    fgCode?: string;
    locationType?: "WAREHOUSE" | "OUTLET";
    locationSlug?: string;
    locationName?: string;
    goodQty?: number;
}

interface Props {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    target: RejectTarget | null;
    onSuccess?: (doc: ResponseRejectFGDTO) => void;
}

const RejectFormSchema = RequestRejectFGSchema;

type RejectFormValues = z.input<typeof RejectFormSchema>;

export function FGRejectDialog({ open, onOpenChange, target, onSuccess }: Props) {
    const { create } = useFormRejectFG();
    const { uploadAttachment } = useActionRejectFG();
    const setError = useSetAtom(errorAtom);

    const [idempotencyKey, setIdempotencyKey] = useState<string>(() => crypto.randomUUID());
    const [attachment, setAttachment] = useState<File | null>(null);
    const [attachmentError, setAttachmentError] = useState<string | null>(null);
    const [serverError, setServerError] = useState<string | null>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);

    const todayJakarta = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date()); // YYYY-MM-DD format

    const form = useForm<RejectFormValues>({
        resolver: zodResolver(RejectFormSchema),
        defaultValues: {
            fg_slug: target?.fgSlug ?? "",
            location_type: target?.locationType ?? "WAREHOUSE",
            location_slug: target?.locationSlug ?? "",
            occurred_on: todayJakarta,
            qty: 1,
            reason: "",
            notes: "",
            idempotency_key: idempotencyKey,
        },
    });

    const locationType = form.watch("location_type");
    const { options: locationOptions, isLoading: locationsLoading } = useRejectFGLocationOptions(locationType);

    const prevLocationTypeRef = useRef<string | undefined>(target?.locationType ?? "WAREHOUSE");
    useEffect(() => {
        if (prevLocationTypeRef.current !== locationType) {
            prevLocationTypeRef.current = locationType;
            form.setValue("location_slug", "");
        }
    }, [locationType, form]);

    useEffect(() => {
        if (!open) {
            form.reset();
            setAttachment(null);
            setAttachmentError(null);
            setServerError(null);
            return;
        }

        const newKey = crypto.randomUUID();
        setIdempotencyKey(newKey);
        prevLocationTypeRef.current = target?.locationType ?? "WAREHOUSE";
        form.reset({
            fg_slug: target?.fgSlug ?? "",
            location_type: target?.locationType ?? "WAREHOUSE",
            location_slug: target?.locationSlug ?? "",
            occurred_on: todayJakarta,
            qty: 1,
            reason: "",
            notes: "",
            idempotency_key: newKey,
        });
        setAttachment(null);
        setAttachmentError(null);
        setServerError(null);
    }, [open, target, form, todayJakarta]);

    const isSubmitting = create.isPending || uploadAttachment.isPending;

    const onSubmit = async (values: RejectFormValues) => {
        setServerError(null);
        try {
            const res = await create.mutateAsync({
                fg_slug: values.fg_slug,
                location_type: values.location_type,
                location_slug: values.location_slug,
                occurred_on: values.occurred_on,
                qty: values.qty,
                reason: values.reason,
                notes: values.notes ? values.notes.trim() : undefined,
                idempotency_key: idempotencyKey,
            });

            if (attachment) {
                try {
                    const fd = new FormData();
                    fd.append("file", attachment);
                    fd.append("title", attachment.name.substring(0, 120));
                    fd.append("expected_version", String(res.version));
                    fd.append("idempotency_key", crypto.randomUUID());
                    await uploadAttachment.mutateAsync({
                        slug: res.slug,
                        formData: fd,
                    });
                } catch {
                    setError({
                        message: "Dokumen reject berhasil disimpan, namun file lampiran gagal diunggah",
                    });
                }
            }

            onSuccess?.(res);
            onOpenChange(false);
        } catch (err) {
            const handled = handleApiFormError(err, form.setError);
            if (!handled && err && typeof err === "object" && "message" in err) {
                setServerError(String(err.message));
            }
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-lg">
                <DialogHeader>
                    <DialogTitle className="text-base font-bold text-foreground">
                        Reject Stok Finish Good
                    </DialogTitle>
                    <DialogDescription className="text-xs text-muted-foreground">
                        Pindahkan saldo dari kondisi GOOD ke REJECT.
                    </DialogDescription>
                </DialogHeader>

                <Form methods={form} onSubmit={form.handleSubmit(onSubmit)} noValidate>
                    <div className="space-y-4 py-2">
                        {target && (
                            <div className="flex flex-col gap-1.5 p-3 bg-muted rounded-md border border-border">
                                <div className="flex items-center gap-2">
                                    <Package className="h-4 w-4 text-muted-foreground shrink-0" />
                                    <span className="text-sm font-bold text-foreground truncate">
                                        {target.fgName ?? target.fgSlug}
                                    </span>
                                    {target.fgCode && (
                                        <Badge variant="outline" className="text-[10px] font-mono">
                                            {target.fgCode}
                                        </Badge>
                                    )}
                                </div>
                                {target.goodQty !== undefined && (
                                    <p className="text-xs text-muted-foreground">
                                        Saldo GOOD saat ini:{" "}
                                        <span className="font-mono font-bold text-foreground">
                                            {target.goodQty}
                                        </span>
                                    </p>
                                )}
                            </div>
                        )}

                        {!target?.locationSlug ? (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <SelectForm
                                    control={form.control}
                                    name="location_type"
                                    label="TIPE LOKASI"
                                    options={[
                                        { value: "WAREHOUSE", label: "Gudang (WAREHOUSE)" },
                                        { value: "OUTLET", label: "Outlet (OUTLET)" },
                                    ]}
                                    required
                                />
                                <SelectForm
                                    control={form.control}
                                    name="location_slug"
                                    label="LOKASI"
                                    placeholder="Pilih lokasi"
                                    options={locationOptions}
                                    isLoading={locationsLoading}
                                    canSearching
                                    required
                                />
                            </div>
                        ) : (
                            <div className="text-xs text-muted-foreground p-2 rounded-md bg-muted/40 border border-border">
                                Lokasi:{" "}
                                <span className="font-bold text-foreground">
                                    {target.locationName ?? target.locationSlug}
                                </span>{" "}
                                ({target.locationType ?? "WAREHOUSE"})
                            </div>
                        )}

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <DatePickerForm
                                control={form.control}
                                name="occurred_on"
                                label="TANGGAL KEJADIAN"
                                required
                            />
                            <InputForm
                                control={form.control}
                                name="qty"
                                label="JUMLAH REJECT"
                                type="number"
                                step="1"
                                min="1"
                                required
                            />
                        </div>

                        <TextareaForm
                            control={form.control}
                            name="reason"
                            label="ALASAN REJECT"
                            placeholder="Tuliskan alasan penolakan..."
                            required
                        />

                        <TextareaForm
                            control={form.control}
                            name="notes"
                            label="CATATAN (OPSIONAL)"
                            placeholder="Catatan tambahan bila ada..."
                        />

                        <div>
                            <label className="text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground mb-1 block">
                                LAMPIRAN (OPSIONAL)
                            </label>
                            <input
                                ref={fileInputRef}
                                type="file"
                                id="reject-file-input"
                                className="hidden"
                                accept="application/pdf,image/jpeg,image/png,image/webp,.pdf,.jpg,.jpeg,.png,.webp"
                                onChange={(e) => {
                                    const f = e.target.files?.[0];
                                    if (f) {
                                        const valResult = validateRejectAttachment(f);
                                        if (!valResult.valid) {
                                            setAttachmentError(valResult.error);
                                            setAttachment(null);
                                            e.target.value = "";
                                        } else {
                                            setAttachmentError(null);
                                            setAttachment(f);
                                        }
                                    }
                                }}
                            />
                            {attachmentError && (
                                <p className="text-destructive text-xs font-medium mb-1.5">
                                    {attachmentError}
                                </p>
                            )}
                            {attachment ? (
                                <div className="flex items-center justify-between p-2 rounded-md border border-border bg-muted/30">
                                    <span className="text-xs font-medium text-foreground truncate max-w-[300px]">
                                        {attachment.name}
                                    </span>
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        size="xs"
                                        onClick={() => {
                                            setAttachment(null);
                                            setAttachmentError(null);
                                            if (fileInputRef.current) fileInputRef.current.value = "";
                                        }}
                                        aria-label="Hapus lampiran"
                                    >
                                        <X className="h-3.5 w-3.5" />
                                    </Button>
                                </div>
                            ) : (
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    className="border-dashed"
                                    onClick={() => fileInputRef.current?.click()}
                                >
                                    <Upload className="h-3.5 w-3.5 mr-1.5" />
                                    Pilih File Dokumen
                                </Button>
                            )}
                        </div>

                        {serverError && (
                            <div className="p-2.5 rounded-md border border-destructive/25 bg-destructive/10 text-xs font-medium text-destructive">
                                {serverError}
                            </div>
                        )}
                    </div>

                    <DialogFooter className="mt-4 gap-2 sm:gap-0 border-t pt-4">
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => onOpenChange(false)}
                            disabled={isSubmitting}
                        >
                            Batal
                        </Button>
                        <Button
                            type="submit"
                            size="sm"
                            disabled={isSubmitting}
                            className="bg-destructive hover:bg-destructive/90 text-destructive-foreground font-bold shadow-none"
                        >
                            {isSubmitting ? (
                                <>
                                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                    Menyimpan...
                                </>
                            ) : (
                                <>
                                    <Save className="mr-2 h-4 w-4" />
                                    Simpan Reject
                                </>
                            )}
                        </Button>
                    </DialogFooter>
                </Form>
            </DialogContent>
        </Dialog>
    );
}
