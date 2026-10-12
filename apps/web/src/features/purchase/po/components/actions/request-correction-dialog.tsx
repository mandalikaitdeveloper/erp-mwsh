import { useEffect } from "react";
import { XCircle, Plus, Trash2 } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useActionPurchaseOrder } from "../../use.po";
import { PoConflictNotice } from "../form/po-conflict-notice";
import { useConflictReload } from "./use-conflict-reload";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { RequestPurchaseOrderLegacyCorrectionSchema } from "@erp/shared/purchase/approval/approval.schema";
import { useForm, useFieldArray } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { z } from "zod";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PurchaseApprovalCorrectionScopeEnumSchema } from "@erp/shared/enums";

type FormType = z.infer<typeof RequestPurchaseOrderLegacyCorrectionSchema>;

export function RequestCorrectionDialog({
    open,
    onOpenChange,
    po,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    po: ResponsePurchaseOrderDTO;
}) {
    const { requestCorrection, refreshAfterConflict } = useActionPurchaseOrder();
    const { currentVersion, isStale, isReloading, markStale, reload } = useConflictReload({ open, slug: po.slug, version: po.version, refreshAfterConflict });
    
    const form = useForm<FormType>({
        resolver: zodResolver(RequestPurchaseOrderLegacyCorrectionSchema),
        defaultValues: {
            expected_version: currentVersion,
            reason: "",
            corrections: [],
        },
    });

    const { fields, append, remove } = useFieldArray({
        control: form.control,
        name: "corrections",
    });

    useEffect(() => {
        if (open) {
            form.reset({ expected_version: currentVersion, reason: "", corrections: [] });
        }
    }, [open, currentVersion, form]);

    const onSubmit = (data: FormType) => {
        requestCorrection.mutate(
            { slug: po.slug, body: data },
            {
                onSuccess: () => onOpenChange(false),
                onError: (error) => {
                    if (error.status === 409) markStale();
                    else form.setError("root", { message: error.message });
                },
            },
        );
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
                <DialogHeader className="flex flex-row items-center gap-3">
                    <div className="rounded-md bg-destructive/10 p-2.5">
                        <XCircle className="size-5 text-destructive" />
                    </div>
                    <div>
                        <DialogTitle className="text-base font-bold text-foreground">
                            Minta Koreksi PO
                        </DialogTitle>
                        <DialogDescription className="text-[11px] text-muted-foreground">
                            Kembalikan draft ini ke pembuat untuk diperbaiki. Status akan kembali menjadi DRAFT.
                        </DialogDescription>
                    </div>
                </DialogHeader>
                {isStale && <PoConflictNotice reloading={isReloading} onReload={() => void reload().catch(() => undefined)} />}
                
                <Form {...form}>
                    <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
                        <FormField
                            control={form.control}
                            name="reason"
                            render={({ field }) => (
                                <FormItem>
                                    <FormLabel>Alasan Koreksi <span className="text-destructive">*</span></FormLabel>
                                    <FormControl>
                                        <Textarea placeholder="Berikan alasan detail kenapa PO ini perlu dikoreksi..." {...field} />
                                    </FormControl>
                                    <FormMessage />
                                </FormItem>
                            )}
                        />

                        <div className="space-y-3 pt-4 border-t border-border">
                            <div className="flex items-center justify-between">
                                <div>
                                    <h4 className="text-sm font-semibold">Saran Perbaikan (Opsional)</h4>
                                    <p className="text-[11px] text-muted-foreground">Tambahkan saran terstruktur untuk bagian tertentu.</p>
                                </div>
                                <Button type="button" variant="outline" size="sm" onClick={() => append({ scope: "PO_HEADER", reason: "" })}>
                                    <Plus className="size-3.5 mr-1" /> Tambah Saran
                                </Button>
                            </div>

                            {fields.map((field, index) => (
                                <div key={field.id} className="grid grid-cols-[1fr_1fr_auto] gap-2 p-3 border border-border rounded-md items-start bg-muted/20 relative">
                                    <FormField
                                        control={form.control}
                                        name={`corrections.${index}.scope`}
                                        render={({ field }) => (
                                            <FormItem>
                                                <FormLabel className="text-[11px]">Bagian</FormLabel>
                                                <Select value={field.value} onValueChange={field.onChange}>
                                                    <FormControl>
                                                        <SelectTrigger className="h-8 text-xs">
                                                            <SelectValue />
                                                        </SelectTrigger>
                                                    </FormControl>
                                                    <SelectContent>
                                                        {PurchaseApprovalCorrectionScopeEnumSchema.options.map(o => (
                                                            <SelectItem key={o} value={o}>{o}</SelectItem>
                                                        ))}
                                                    </SelectContent>
                                                </Select>
                                                <FormMessage />
                                            </FormItem>
                                        )}
                                    />
                                    
                                    <FormField
                                        control={form.control}
                                        name={`corrections.${index}.target_id`}
                                        render={({ field }) => (
                                            <FormItem>
                                                <FormLabel className="text-[11px]">ID Target (Item/Term/Charge)</FormLabel>
                                                <FormControl>
                                                    <Input className="h-8 text-xs" {...field} value={field.value ?? ""} onChange={(e) => field.onChange(e.target.value || null)} />
                                                </FormControl>
                                                <FormMessage />
                                            </FormItem>
                                        )}
                                    />

                                    <Button type="button" variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground mt-6 self-start hover:text-destructive" onClick={() => remove(index)}>
                                        <Trash2 className="size-4" />
                                    </Button>

                                    <div className="col-span-full">
                                        <FormField
                                            control={form.control}
                                            name={`corrections.${index}.reason`}
                                            render={({ field }) => (
                                                <FormItem>
                                                    <FormLabel className="text-[11px]">Saran / Penjelasan <span className="text-destructive">*</span></FormLabel>
                                                    <FormControl>
                                                        <Input className="h-8 text-xs" placeholder="Misal: Ubah jumlah menjadi 10" {...field} />
                                                    </FormControl>
                                                    <FormMessage />
                                                </FormItem>
                                            )}
                                        />
                                    </div>
                                </div>
                            ))}
                        </div>

                        {form.formState.errors.root && (
                            <p role="alert" className="text-sm text-destructive">{form.formState.errors.root.message}</p>
                        )}
                        <div className="flex items-center justify-end gap-2 pt-2">
                            <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>
                                Batal
                            </Button>
                            <Button type="submit" size="sm" variant="destructive" disabled={requestCorrection.isPending || isReloading}>
                                {requestCorrection.isPending ? "Memproses..." : "Minta Koreksi"}
                            </Button>
                        </div>
                    </form>
                </Form>
            </DialogContent>
        </Dialog>
    );
}
