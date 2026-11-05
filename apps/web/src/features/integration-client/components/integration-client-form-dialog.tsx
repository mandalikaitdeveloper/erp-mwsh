import { useEffect, useRef } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { PlugZap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Form } from "@/components/ui/form/main";
import { InputForm } from "@/components/ui/form/input";
import { TextareaForm } from "@/components/ui/form/text.area";
import { handleApiFormError } from "@/lib/utils/error";
import { INTEGRATION_PURCHASE_ORDER_SCOPES, INTEGRATION_SCOPES, type IntegrationScopeDTO } from "@erp/shared/integration/scope";
import type { ResponseIntegrationClientDetailDTO } from "@erp/shared/integration/client/client.schema";
import { PurchaseOrderCategory, type PurchaseOrderCategoryDTO } from "@erp/shared/enums";
import {
    IntegrationClientFormSchema, formErrorMessage, stockOutletErrorMessage, toIntegrationClientFormValues, toIntegrationClientRequest,
    withPurchaseOrderGroup, type IntegrationClientFormValues,
} from "../integration-client-form.schema";
import { INTEGRATION_SCOPE_LABELS } from "../integration-client.labels";
import { useFormIntegrationClient } from "../use.integration-client";
import { StockOutletPicker } from "./stock-outlet-picker";

interface Props {
    client: ResponseIntegrationClientDetailDTO | null;
    open: boolean;
    onOpenChange: (open: boolean) => void;
}

const STOCK_WRITE_SCOPE = "integration:stock:write";
const PURCHASE_ORDER_SCOPES: readonly IntegrationScopeDTO[] = Object.values(INTEGRATION_PURCHASE_ORDER_SCOPES);
const FLAT_SCOPES = INTEGRATION_SCOPES.filter((scope) => !PURCHASE_ORDER_SCOPES.includes(scope));
// Sub check boxes of the "Purchase order (baca)" group: the Purchase Order menu names (ui.md → Scope labels).
const PURCHASE_ORDER_CATEGORY_LABELS: Record<PurchaseOrderCategoryDTO, string> = { FRAGRANCE: "Fragrance", IMPORT: "Import", LOCAL: "Local" };

export function IntegrationClientFormDialog({ client, open, onOpenChange }: Props) {
    const isEdit = client !== null;
    const { create, update } = useFormIntegrationClient();
    const form = useForm<IntegrationClientFormValues>({ resolver: zodResolver(IntegrationClientFormSchema), defaultValues: toIntegrationClientFormValues(null) });
    const scopes = useWatch({ control: form.control, name: "scopes" });
    const purchaseOrderEnabled = useWatch({ control: form.control, name: "purchase_order_enabled" });

    // Reset hanya saat dialog baru dibuka: refetch di latar (last_used_at berubah tiap menit) tidak boleh menimpa ketikan admin.
    const wasOpen = useRef(false);
    useEffect(() => {
        if (open && !wasOpen.current) {
            form.reset(toIntegrationClientFormValues(client));
        }
        wasOpen.current = open;
    }, [open, client, form]);

    const onSubmit = async (values: IntegrationClientFormValues) => {
        const body = toIntegrationClientRequest(IntegrationClientFormSchema.parse(values));
        try {
            if (client) {
                const { code: _code, ...rest } = body;
                await update.mutateAsync({ code: client.code, body: rest });
            } else {
                await create.mutateAsync(body);
            }
            onOpenChange(false);
        } catch (error) {
            if (handleApiFormError(error, form.setError)) return;
            const outletMessage = stockOutletErrorMessage(error);
            if (outletMessage) form.setError("stock_outlet_codes", { type: "server", message: outletMessage });
            else form.setError("root", { type: "server", message: formErrorMessage(error) });
        }
    };
    const pending = create.isPending || update.isPending;

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-lg">
                <DialogHeader className="flex flex-row items-center gap-3">
                    <div className="rounded-md bg-primary/10 p-2.5"><PlugZap className="size-5 text-primary" /></div>
                    <div className="text-left">
                        <DialogTitle className="text-base font-bold text-foreground">{isEdit ? "Ubah Client" : "Tambah Client"}</DialogTitle>
                        <DialogDescription className="text-[11px] text-muted-foreground">Domain hanya label identitas, bukan kontrol akses.</DialogDescription>
                    </div>
                </DialogHeader>
                <Form methods={form} onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col gap-4">
                    <InputForm name="code" control={form.control} label="Kode" placeholder="pos_main" readOnly={isEdit} error={form.formState.errors.code} />
                    <InputForm name="name" control={form.control} label="Nama" placeholder="POS Toko" error={form.formState.errors.name} />
                    <InputForm name="domain" control={form.control} label="Domain (label)" placeholder="pos.contoh.co.id" error={form.formState.errors.domain} />
                    <TextareaForm name="description" control={form.control} label="Deskripsi" maxLength={500} error={form.formState.errors.description} />
                    <Controller
                        control={form.control}
                        name="scopes"
                        render={({ field, fieldState }) => (
                            <fieldset className="flex flex-col gap-2">
                                <legend className="mb-1 text-[10px] font-extrabold uppercase text-muted-foreground">Scope</legend>
                                {FLAT_SCOPES.map((scope) => (
                                    <div key={scope} className="flex items-start gap-2">
                                        <Checkbox
                                            className="mt-0.5"
                                            id={`scope-${scope}`}
                                            checked={field.value.includes(scope)}
                                            onCheckedChange={(checked) => {
                                                field.onChange(checked === true ? [...field.value, scope] : field.value.filter((s) => s !== scope));
                                                // Unticking the stock write scope clears the outlet chips (ui.md).
                                                if (scope === STOCK_WRITE_SCOPE && checked !== true) form.setValue("stock_outlet_codes", []);
                                            }}
                                        />
                                        <Label htmlFor={`scope-${scope}`} className="flex flex-col items-start gap-0.5 text-sm font-bold text-foreground">
                                            <span>{INTEGRATION_SCOPE_LABELS[scope].label}</span>
                                            <span className="text-[11px] font-normal text-muted-foreground">{INTEGRATION_SCOPE_LABELS[scope].description}</span>
                                        </Label>
                                    </div>
                                ))}
                                <div className="flex items-start gap-2">
                                    <Checkbox
                                        className="mt-0.5"
                                        id="scope-purchase-order"
                                        checked={purchaseOrderEnabled}
                                        onCheckedChange={(checked) => {
                                            const enabled = checked === true;
                                            form.setValue("purchase_order_enabled", enabled, { shouldValidate: form.formState.isSubmitted });
                                            field.onChange(withPurchaseOrderGroup(field.value, enabled));
                                        }}
                                    />
                                    <Label htmlFor="scope-purchase-order" className="flex flex-col items-start gap-0.5 text-sm font-bold text-foreground">
                                        <span>Purchase order (baca)</span>
                                        <span className="text-[11px] font-normal text-muted-foreground">Baca PO terbuka beserta baris RM dan qty sisa, per jenis PO</span>
                                    </Label>
                                </div>
                                {purchaseOrderEnabled && (
                                    <div className="ml-6 flex flex-wrap gap-4">
                                        {PurchaseOrderCategory.map((category) => {
                                            const scope = INTEGRATION_PURCHASE_ORDER_SCOPES[category];
                                            return (
                                                <div key={scope} className="flex items-center gap-2">
                                                    <Checkbox
                                                        id={`scope-${scope}`}
                                                        checked={field.value.includes(scope)}
                                                        onCheckedChange={(checked) => {
                                                            field.onChange(checked === true ? [...field.value, scope] : field.value.filter((s) => s !== scope));
                                                            if (form.formState.isSubmitted) void form.trigger("purchase_order_enabled");
                                                        }}
                                                    />
                                                    <Label htmlFor={`scope-${scope}`} className="text-sm font-bold text-foreground">{PURCHASE_ORDER_CATEGORY_LABELS[category]}</Label>
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}
                                {form.formState.errors.purchase_order_enabled?.message && (
                                    <p className="text-[11px] text-destructive">{form.formState.errors.purchase_order_enabled.message}</p>
                                )}
                                {fieldState.error?.message && <p className="text-[11px] text-destructive">{fieldState.error.message}</p>}
                            </fieldset>
                        )}
                    />
                    {scopes.includes(STOCK_WRITE_SCOPE) && (
                        <Controller
                            control={form.control}
                            name="stock_outlet_codes"
                            render={({ field, fieldState }) => (
                                <StockOutletPicker
                                    value={field.value}
                                    onChange={field.onChange}
                                    clientCode={client?.code ?? null}
                                    initialOutlets={client?.stock_outlets ?? []}
                                    error={fieldState.error?.message}
                                />
                            )}
                        />
                    )}
                    {form.formState.errors.root?.message && <p role="alert" className="text-[11px] text-destructive">{form.formState.errors.root.message}</p>}
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Batal</Button>
                        <Button type="submit" variant="success" disabled={pending}>{pending ? "Menyimpan..." : isEdit ? "Simpan" : "Tambah"}</Button>
                    </DialogFooter>
                </Form>
            </DialogContent>
        </Dialog>
    );
}
