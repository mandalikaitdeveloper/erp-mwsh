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
import { useQuery } from "@tanstack/react-query";
import { supplierQueries } from "@/features/suppliers/supplier.queries";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { MONTH_OPTIONS, YEAR_OPTIONS } from "@/features/forecast/components/period-label";
import { PURCHASE_ORDER_STATUS } from "@erp/shared/purchase/po/po.schema";
import type { PurchaseOrderTableState } from "../use.po";

const STATUS_LABELS: Record<(typeof PURCHASE_ORDER_STATUS)[number], string> = {
    DRAFT: "Draft",
    ORDERED: "Ordered",
    PARTIALLY_RECEIVED: "Sebagian Diterima",
    RECEIVED: "Diterima",
    CANCELLED: "Dibatalkan",
};

// DRAFT punya halamannya sendiri (/purchase/draft), jadi tidak lagi bisa
// dipilih dari filter halaman PO open.
const STATUS_OPTIONS = PURCHASE_ORDER_STATUS.filter((status) => status !== "DRAFT").map((status) => ({
    value: status,
    label: STATUS_LABELS[status],
}));

interface FilterDraft {
    status: PurchaseOrderTableState["status"];
    supplierSlug: string | undefined;
    poMonth: number | undefined;
    poYear: number | undefined;
}

export function POFilterDialog({ table }: { table: PurchaseOrderTableState }) {
    const [open, setOpen] = useState(false);
    const { has } = usePermissions();
    const canReadSupplier = has(PERMISSIONS.supplier.read);
    const suppliers = useQuery({
        ...supplierQueries.list({ take: 100, sortBy: "name", sortOrder: "asc" }),
        enabled: canReadSupplier,
    });
    const supplierOptions = (suppliers.data?.items ?? []).map((s) => ({
        value: s.slug,
        label: s.name,
    }));

    const initial = (): FilterDraft => ({
        status: table.status,
        supplierSlug: table.supplierSlug,
        poMonth: table.poMonth,
        poYear: table.poYear,
    });

    const [draft, setDraft] = useState<FilterDraft>(initial);

    const handleOpenChange = (next: boolean) => {
        if (next) setDraft(initial());
        setOpen(next);
    };

    const handleApply = () => {
        table.applyFilters({
            status: draft.status,
            supplierSlug: draft.supplierSlug ?? null,
            poMonth: draft.poMonth ?? null,
            poYear: draft.poYear ?? null,
        });
        setOpen(false);
    };

    const handleResetAll = () => {
        setDraft({ status: undefined, supplierSlug: undefined, poMonth: undefined, poYear: undefined });
        table.applyFilters({ status: null, supplierSlug: null, poMonth: null, poYear: null });
        setOpen(false);
    };

    const activeCount = [
        table.mode === "open" ? table.status : undefined,
        table.supplierSlug,
        table.poMonth,
        table.poYear,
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
                            Saring berdasarkan status, supplier, atau periode PO
                        </p>
                    </div>
                </DialogHeader>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 py-4">
                    {table.mode === "open" && (
                        <div className="flex flex-col gap-1.5">
                            <label className="uppercase text-[10px] font-extrabold text-muted-foreground">
                                Status
                            </label>
                            <SelectFilter
                                placeholder="Semua status"
                                className="h-9 text-xs font-bold w-full"
                                value={draft.status ?? null}
                                onChange={(val) =>
                                    setDraft({ ...draft, status: val as PurchaseOrderTableState["status"] })
                                }
                                onReset={() => setDraft({ ...draft, status: undefined })}
                                options={STATUS_OPTIONS}
                            />
                        </div>
                    )}

                    {canReadSupplier && (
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

                    <div className="flex flex-col gap-1.5">
                        <label className="uppercase text-[10px] font-extrabold text-muted-foreground">
                            Bulan PO
                        </label>
                        <SelectFilter
                            placeholder="Semua bulan"
                            className="h-9 text-xs font-bold w-full"
                            value={draft.poMonth ?? null}
                            onChange={(val) =>
                                setDraft({ ...draft, poMonth: val ? Number(val) : undefined })
                            }
                            onReset={() => setDraft({ ...draft, poMonth: undefined })}
                            options={MONTH_OPTIONS}
                        />
                    </div>

                    <div className="flex flex-col gap-1.5">
                        <label className="uppercase text-[10px] font-extrabold text-muted-foreground">
                            Tahun PO
                        </label>
                        <SelectFilter
                            placeholder="Semua tahun"
                            className="h-9 text-xs font-bold w-full"
                            value={draft.poYear ?? null}
                            canSearching
                            onChange={(val) =>
                                setDraft({ ...draft, poYear: val ? Number(val) : undefined })
                            }
                            onReset={() => setDraft({ ...draft, poYear: undefined })}
                            options={YEAR_OPTIONS}
                        />
                    </div>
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