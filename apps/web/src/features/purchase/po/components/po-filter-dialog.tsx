import { useState } from "react";
import { SlidersHorizontal, Check, RotateCcw } from "lucide-react";
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogFooter,
    DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { SelectFilter } from "@/components/ui/form/select";
import { usePermissions } from "@/features/auth/use.permissions";
import { purchaseCapabilityPermissions } from "@erp/shared/rbac/purchase-capabilities";
import type { PurchaseOrderTableState } from "../use.po";
import type { PurchaseOrderPaymentStatusDTO } from "@erp/shared/enums";
import { usePurchaseOrderSupplierOptions } from "../use.po-supplier-options";

interface FilterDraft {
    supplierSlug: string | undefined;
    poMonth: number | undefined;
    poYear: number | undefined;
    paymentStatus: PurchaseOrderPaymentStatusDTO | undefined;
}

export function POFilterDialog({ table }: { table: PurchaseOrderTableState }) {
    const [open, setOpen] = useState(false);
    const category = table.queryParams.category;
    const permissions = usePermissions();
    const canReadSupplierMaster = category !== undefined
        && permissions.hasAll(purchaseCapabilityPermissions(category, "read"));
    const suppliers = usePurchaseOrderSupplierOptions(category, undefined, open && canReadSupplierMaster);
    const supplierOptions = suppliers.options.map((s) => ({
        value: s.slug,
        label: s.name,
    }));

    const initial = (): FilterDraft => ({
        supplierSlug: table.supplierSlug,
        poMonth: table.poMonth,
        poYear: table.poYear,
        paymentStatus: table.paymentStatus,
    });

    const [draft, setDraft] = useState<FilterDraft>(initial);

    const handleOpenChange = (next: boolean) => {
        if (next) setDraft(initial());
        setOpen(next);
    };

    const handleApply = () => {
        table.applyFilters({
            supplierSlug: draft.supplierSlug ?? null,
            poMonth: draft.poMonth ?? null,
            poYear: draft.poYear ?? null,
            ...(table.mode === "draft" && draft.paymentStatus ? { paymentStatus: draft.paymentStatus } : {}),
        });
        setOpen(false);
    };

    const handleResetAll = () => {
        setDraft({ supplierSlug: undefined, poMonth: undefined, poYear: undefined, paymentStatus: undefined });
        table.applyFilters({ supplierSlug: null, poMonth: null, poYear: null, ...(table.mode === "draft" ? { paymentStatus: null } : {}) });
        setOpen(false);
    };

    const activeCount = [
        table.supplierSlug,
        table.poMonth,
        table.poYear,
        ...(table.mode === "draft" ? [table.paymentStatus] : []),
    ].filter((v) => v !== undefined && v !== null).length;

    return (
        <Dialog open={open} onOpenChange={handleOpenChange}>
            <DialogTrigger asChild>
                <Button
                    variant={activeCount > 0 ? "default" : "outline"}
                    size="sm"
                    className={
                        activeCount > 0
                            ? "h-9 font-bold bg-primary hover:bg-primary/90 text-primary-foreground shadow-none"
                            : "h-9 font-bold border-border"
                    }
                >
                    <SlidersHorizontal className="h-4 w-4 mr-2" />
                    Filter
                    {activeCount > 0 && (
                        <Badge
                            variant="secondary"
                            className="ml-2 h-5 min-w-5 px-1.5 bg-card text-primary border border-primary/30 font-black text-[10px]"
                        >
                            {activeCount}
                        </Badge>
                    )}
                </Button>
            </DialogTrigger>
            <DialogContent className="max-w-lg">
                <DialogHeader className="flex flex-row items-center gap-3">
                    <div className="p-2.5 bg-primary/10 rounded-md">
                        <SlidersHorizontal className="w-5 h-5 text-primary" />
                    </div>
                    <div>
                        <DialogTitle className="text-base font-bold text-foreground">
                            Filter Purchase Order
                        </DialogTitle>
                        <p className="text-[11px] text-muted-foreground">
                            Saring berdasarkan supplier
                        </p>
                    </div>
                </DialogHeader>

                <div className="flex flex-col gap-4 py-4">
                    {category && (
                        <div className="flex flex-col gap-1.5">
                            <label className="uppercase text-[10px] font-extrabold text-muted-foreground">
                                Supplier
                            </label>
                            <SelectFilter
                                placeholder="Semua supplier"
                                className="h-9 text-xs font-bold w-full"
                                value={draft.supplierSlug ?? null}
                                isLoading={suppliers.isLoading}
                                canSearching
                                onChange={(val) =>
                                    setDraft({ ...draft, supplierSlug: val ? String(val) : undefined })
                                }
                                onReset={() => setDraft({ ...draft, supplierSlug: undefined })}
                                options={supplierOptions}
                            />
                        </div>
                    )}
                    {table.mode === "draft" && <div className="flex flex-col gap-1.5"><label className="uppercase text-[10px] font-extrabold text-muted-foreground">Status Pembayaran</label><SelectFilter placeholder="Status pembayaran" value={draft.paymentStatus ?? null} onChange={(value) => setDraft({ ...draft, paymentStatus: value ? String(value) as PurchaseOrderPaymentStatusDTO : undefined })} onReset={() => setDraft({ ...draft, paymentStatus: undefined })} options={[{ value: "UNPAID", label: "Belum Dibayar" }, { value: "PARTIALLY_PAID", label: "Dibayar Sebagian" }, { value: "PAID", label: "Lunas" }]} /></div>}
                </div>

                <DialogFooter className="flex flex-row items-center justify-between gap-2 border-t pt-4 mt-2 sm:justify-between">
                    <Button
                        variant="ghost"
                        size="sm"
                        onClick={handleResetAll}
                        disabled={activeCount === 0}
                        className="h-9 font-bold text-muted-foreground hover:text-foreground disabled:opacity-40"
                    >
                        <RotateCcw className="h-4 w-4 mr-2" /> Reset Semua
                    </Button>
                    <div className="flex items-center gap-2">
                        <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setOpen(false)}
                            className="h-9 font-bold text-muted-foreground"
                        >
                            Batal
                        </Button>
                        <Button
                            size="sm"
                            onClick={handleApply}
                            className="h-9 font-bold bg-success hover:bg-success text-success-foreground shadow-none px-6"
                        >
                            <Check className="h-4 w-4 mr-2" /> Terapkan
                        </Button>
                    </div>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
