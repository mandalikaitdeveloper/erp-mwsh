import { useEffect, useMemo, useRef } from "react";
import { useForm, useFieldArray, Controller, type Path } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Trash2, Plus } from "lucide-react";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form/main";
import { InputForm } from "@/components/ui/form/input";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { RmPicker, type RmPickerQueryParams } from "@/features/inventory/rm/components/rm-picker";
import { ApiClientError } from "@/lib/api";
import { handleApiFormError } from "@/lib/utils/error";
import { anchorGroupQueries } from "@/features/forecast/settings/anchor-group.queries";
import { useFormAnchorGroup } from "@/features/forecast/settings/use.anchor-group";
import {
    AnchorGroupFormSchema,
    formatConversionPreview,
    toAnchorGroupRequest,
    type AnchorGroupFormValues,
} from "@/features/forecast/settings/anchor-group-form.schema";
import type { ResponseRmAnchorGroupDTO } from "@erp/shared/forecast/rm/anchor-group.schema";

interface ConflictIssue {
    path?: string | (string | number)[];
    message: string;
}

function isValidConflictPath(path: unknown): path is string | (string | number)[] | undefined {
    if (path === undefined) return true;
    if (typeof path === "string") return true;
    if (Array.isArray(path)) {
        return path.every((segment) => typeof segment === "string" || typeof segment === "number");
    }
    return false;
}

function isConflictDetailsBody(body: unknown): body is { details?: ConflictIssue[] } {
    if (typeof body !== "object" || body === null) return false;
    if (!("details" in body)) return true;
    const details = (body as { details?: unknown }).details;
    if (details === undefined || details === null) return true;
    if (!Array.isArray(details)) return false;
    return details.every(
        (item) =>
            typeof item === "object" &&
            item !== null &&
            "message" in item &&
            typeof item.message === "string" &&
            isValidConflictPath((item as { path?: unknown }).path),
    );
}

interface AnchorGroupFormDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    initialData?: ResponseRmAnchorGroupDTO | null;
}

const DEFAULT_VALUES: AnchorGroupFormValues = {
    name: "",
    anchor_rm_slug: "",
    anchor_unit_label: "lembar",
    units_per_pack: "100",
    reference_packs: "1",
    reference_stock_quantity: "",
    minimum_order_packs: "",
    safety_percentage: "25",
    members: [],
};

export function AnchorGroupFormDialog({
    open,
    onOpenChange,
    initialData,
}: AnchorGroupFormDialogProps) {
    const { create, update } = useFormAnchorGroup();
    const isPending = create.isPending || update.isPending;
    const sessionRef = useRef(0);

    const form = useForm<AnchorGroupFormValues>({
        resolver: zodResolver(AnchorGroupFormSchema),
        defaultValues: DEFAULT_VALUES,
    });

    const { fields, append, remove } = useFieldArray({
        control: form.control,
        name: "members",
    });

    useEffect(() => {
        if (!open) return;
        sessionRef.current += 1;
        if (initialData) {
            const anchorItem = initialData.items.find((i) => i.role === "ANCHOR");
            const memberItems = initialData.items.filter((i) => i.role === "MEMBER");
            form.reset({
                name: initialData.name,
                anchor_rm_slug: anchorItem?.rm_slug ?? "",
                anchor_unit_label: initialData.anchor_unit_label,
                units_per_pack: String(initialData.units_per_pack),
                reference_packs: String(initialData.reference_packs),
                reference_stock_quantity: String(initialData.reference_stock_quantity),
                minimum_order_packs: initialData.minimum_order_packs === null ? "" : String(initialData.minimum_order_packs),
                safety_percentage: String(initialData.safety_percentage ?? 25),
                members: memberItems.map((m) => ({
                    rm_slug: m.rm_slug,
                    yield_per_anchor_unit: m.yield_per_anchor_unit != null ? String(m.yield_per_anchor_unit) : "",
                })),
            });
        } else {
            form.reset(DEFAULT_VALUES);
        }
    }, [open, initialData, form]);

    const selectedMemberSlugs = useMemo(() => {
        const members = form.watch("members") || [];
        return members.map((m) => m?.rm_slug).filter(Boolean);
    }, [form.watch("members")]);

    const anchorRmSlug = form.watch("anchor_rm_slug");
    const [anchorUnitLabel, unitsPerPack, referencePacks, referenceStockQuantity] = form.watch([
        "anchor_unit_label",
        "units_per_pack",
        "reference_packs",
        "reference_stock_quantity",
    ]);
    const conversionPreview = formatConversionPreview({
        anchor_unit_label: anchorUnitLabel,
        units_per_pack: unitsPerPack,
        reference_packs: referencePacks,
        reference_stock_quantity: referenceStockQuantity,
    });

    const handleOpenChange = (nextOpen: boolean) => {
        if (isPending) return;
        onOpenChange(nextOpen);
    };

    const onSubmit = async (values: AnchorGroupFormValues) => {
        const submitSession = sessionRef.current;
        try {
            const body = toAnchorGroupRequest(values);
            if (initialData) {
                await update.mutateAsync({ id: initialData.id, body });
            } else {
                await create.mutateAsync(body);
            }
            if (sessionRef.current === submitSession) {
                onOpenChange(false);
            }
        } catch (err: unknown) {
            if (err instanceof ApiClientError) {
                const handled = handleApiFormError(err, form.setError, {
                    onUnmappedIssue: (message) => {
                        form.setError("root", { type: "server", message });
                    },
                });
                if (!handled) {
                    if (err.status === 409 && isConflictDetailsBody(err.body)) {
                        const details = err.body?.details;
                        if (details && details.length > 0) {
                            for (const issue of details) {
                                const rawPath = Array.isArray(issue.path) ? issue.path.join(".") : (issue.path ?? "");
                                const targetPath = (rawPath.match(/^members\.\d+$/) ? `${rawPath}.rm_slug` : rawPath) as Path<AnchorGroupFormValues>;
                                if (targetPath) {
                                    form.setError(targetPath, { type: "server", message: issue.message });
                                } else {
                                    form.setError("root", { type: "server", message: issue.message });
                                }
                            }
                        } else {
                            form.setError("root", { type: "server", message: err.message || "Konflik data grup anchor" });
                        }
                    } else {
                        form.setError("root", { type: "server", message: err.message || "Gagal menyimpan grup anchor" });
                    }
                }
            } else if (err instanceof Error) {
                form.setError("root", { type: "server", message: err.message || "Terjadi kesalahan" });
            } else {
                form.setError("root", { type: "server", message: "Terjadi kesalahan" });
            }
        }
    };

    const isEdit = Boolean(initialData);

    return (
        <Dialog open={open} onOpenChange={handleOpenChange}>
            <DialogContent className="max-h-[90vh] max-w-3xl grid-cols-1 overflow-x-hidden overflow-y-auto">
                <DialogHeader>
                    <DialogTitle className="text-base font-bold text-foreground">
                        {isEdit ? "Edit Grup Anchor" : "Tambah Grup Anchor"}
                    </DialogTitle>
                    <DialogDescription className="text-xs text-muted-foreground">
                        {isEdit ? `Edit konfigurasi ${initialData?.name}` : "Lengkapi konfigurasi grup anchor baru"}
                    </DialogDescription>
                </DialogHeader>

                <Form methods={form} onSubmit={form.handleSubmit(onSubmit)} className="min-w-0 space-y-4">

                    <div className="grid min-w-0 grid-cols-1 gap-4 md:grid-cols-2">
                        <InputForm
                            name="name"
                            label="Nama Grup"
                            placeholder="Contoh: Kertas Absorb 0.6MM"
                            required
                        />

                        <div className="flex min-w-0 flex-col gap-1.5">
                            <Label className="text-[10px] font-extrabold uppercase text-muted-foreground">
                                Anchor RM <span className="text-destructive">*</span>
                            </Label>
                            <Controller
                                control={form.control}
                                name="anchor_rm_slug"
                                render={({ field, fieldState }) => (
                                    <>
                                        <RmPicker
                                            value={field.value}
                                            onChange={field.onChange}
                                            placeholder="Pilih Anchor RM"
                                            excludeSlugs={selectedMemberSlugs}
                                            selectedLabel={
                                                initialData?.items.find((i) => i.role === "ANCHOR" && i.rm_slug === field.value)?.rm_name
                                            }
                                            queryOptions={(params: RmPickerQueryParams) => anchorGroupQueries.materials({
                                                search: params.search,
                                                page: params.page,
                                                take: params.take,
                                            })}
                                        />
                                        {fieldState.error && (
                                            <p className="text-xs text-destructive">{fieldState.error.message}</p>
                                        )}
                                    </>
                                )}
                            />
                        </div>
                    </div>

                    <div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                        <InputForm
                            name="anchor_unit_label"
                            label="Satuan Anchor"
                            placeholder="Contoh: lembar"
                            required
                        />
                        <InputForm
                            name="units_per_pack"
                            label="Isi Per Pack"
                            placeholder="Contoh: 100"
                            required
                        />
                        <InputForm
                            name="safety_percentage"
                            label="% Safety"
                            placeholder="Contoh: 25"
                            required
                        />
                        <InputForm
                            name="minimum_order_packs"
                            label="Minimum beli (pack per tipe)"
                            placeholder="Kosong = tanpa minimum"
                        />
                    </div>

                    <div className="space-y-1.5">
                        <div className="grid min-w-0 grid-cols-1 items-start gap-2 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
                            <InputForm
                                name="reference_packs"
                                label="Jumlah pack"
                                placeholder="Contoh: 140"
                                required
                            />
                            <span className="pt-7 text-xs font-semibold text-muted-foreground">pack =</span>
                            <InputForm
                                name="reference_stock_quantity"
                                label="Berat (satuan stok RM)"
                                placeholder="Contoh: 5000"
                                required
                            />
                        </div>
                        {conversionPreview && (
                            <p className="text-[11px] text-muted-foreground">{conversionPreview}</p>
                        )}
                    </div>

                    <div className="space-y-3 pt-2">
                        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 border-b border-border pb-2">
                            <div>
                                <h4 className="text-xs font-bold text-foreground">Member RM (FG Pasangan)</h4>
                                <p className="text-[11px] text-muted-foreground">
                                    RM yang dihasilkan dari anchor ini beserta nilai yield (pcs/unit)
                                </p>
                            </div>
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => append({ rm_slug: "", yield_per_anchor_unit: "" })}
                                className="h-7 text-xs"
                            >
                                <Plus className="mr-1 size-3" />
                                Tambah member
                            </Button>
                        </div>

                        {form.formState.errors.members?.root && (
                            <p className="text-xs text-destructive">
                                {form.formState.errors.members.root.message}
                            </p>
                        )}
                        {typeof form.formState.errors.members?.message === "string" && (
                            <p className="text-xs text-destructive">
                                {form.formState.errors.members.message}
                            </p>
                        )}

                        {fields.length === 0 ? (
                            <div className="rounded-md border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
                                Belum ada member RM ditambahkan. Klik &quot;Tambah member&quot; di atas.
                            </div>
                        ) : (
                            <div className="space-y-2">
                                {fields.map((field, idx) => {
                                    const existingItem = initialData?.items.find((i) => i.role === "MEMBER" && i.rm_slug === field.rm_slug);
                                    return (
                                        <div
                                            key={field.id}
                                            className="flex min-w-0 flex-col gap-2 rounded-md border border-border bg-card p-2 md:flex-row md:items-start"
                                        >
                                            <div className="min-w-0 flex-1">
                                                <Controller
                                                    control={form.control}
                                                    name={`members.${idx}.rm_slug`}
                                                    render={({ field: mField, fieldState }) => (
                                                        <>
                                                            <RmPicker
                                                                value={mField.value}
                                                                onChange={mField.onChange}
                                                                placeholder="Pilih Member RM"
                                                                excludeSlugs={[anchorRmSlug, ...selectedMemberSlugs.filter((s) => s !== mField.value)]}
                                                                selectedLabel={existingItem?.rm_name}
                                                                queryOptions={(params: RmPickerQueryParams) => anchorGroupQueries.materials({
                                                                    search: params.search,
                                                                    page: params.page,
                                                                    take: params.take,
                                                                })}
                                                            />
                                                            {fieldState.error && (
                                                                <p className="text-xs text-destructive">{fieldState.error.message}</p>
                                                            )}
                                                        </>
                                                    )}
                                                />
                                            </div>

                                            <div className="w-full shrink-0 md:w-36">
                                                <Controller
                                                    control={form.control}
                                                    name={`members.${idx}.yield_per_anchor_unit`}
                                                    render={({ field: yField, fieldState }) => (
                                                        <div>
                                                            <Input
                                                                aria-label="Yield"
                                                                placeholder="Yield (pcs/unit)"
                                                                value={yField.value}
                                                                onChange={yField.onChange}
                                                                className="h-9 text-xs"
                                                            />
                                                            {fieldState.error && (
                                                                <p className="text-xs text-destructive">{fieldState.error.message}</p>
                                                            )}
                                                        </div>
                                                    )}
                                                />
                                            </div>

                                            <Button
                                                type="button"
                                                variant="ghost"
                                                size="icon"
                                                aria-label="Hapus member"
                                                onClick={() => remove(idx)}
                                                className="size-9 shrink-0 self-end text-destructive hover:bg-destructive/10 md:self-start"
                                            >
                                                <Trash2 className="size-4" />
                                            </Button>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>

                    {form.formState.errors.root && (
                        <div role="alert" className="rounded-md border border-destructive/20 bg-destructive/10 p-3 text-xs text-destructive">
                            {form.formState.errors.root.message}
                        </div>
                    )}

                    <DialogFooter className="pt-2">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => handleOpenChange(false)}
                            disabled={isPending}
                        >
                            Batal
                        </Button>
                        <Button type="submit" disabled={isPending}>
                            {isPending ? "Menyimpan…" : "Simpan"}
                        </Button>
                    </DialogFooter>
                </Form>
            </DialogContent>
        </Dialog>
    );
}
