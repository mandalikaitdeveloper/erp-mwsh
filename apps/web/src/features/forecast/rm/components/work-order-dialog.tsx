import { useEffect, useState } from "react";
import { CheckCircle2, ClipboardList, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { formatQty } from "@/features/forecast/components/period-label";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { useActionForecastRmWorkOrder } from "../use.rm";

export function WorkOrderDialog({
    row,
    month,
    year,
    onOpenChange,
}: {
    row: ResponseForecastRmDTO | null;
    month: number;
    year: number;
    onOpenChange: (open: boolean) => void;
}) {
    const actions = useActionForecastRmWorkOrder();
    const [quantity, setQuantity] = useState("0");

    useEffect(() => {
        if (row) setQuantity(String(Math.round(row.work_order_quantity ?? row.recommendation_quantity)));
    }, [row]);

    if (!row) return null;
    const parsedQuantity = Number(quantity);
    const validQuantity = Number.isFinite(parsedQuantity) && parsedQuantity >= 0;
    const key = { rm_slug: row.rm_slug, month, year };

    const save = () => {
        if (!validQuantity) return;
        actions.save.mutate(
            { ...key, work_order_quantity: parsedQuantity },
            { onSuccess: () => onOpenChange(false) },
        );
    };
    const approve = () => actions.approve.mutate(key, { onSuccess: () => onOpenChange(false) });
    const reset = () => actions.reset.mutate(key, { onSuccess: () => onOpenChange(false) });

    return (
        <Dialog open onOpenChange={onOpenChange}>
            <DialogContent className="max-w-lg">
                <DialogHeader className="flex flex-row items-center gap-3">
                    <div className="rounded-md bg-primary/10 p-2.5">
                        <ClipboardList className="size-5 text-primary" />
                    </div>
                    <div>
                        <DialogTitle className="text-base font-bold text-foreground">Workorder RM</DialogTitle>
                        <DialogDescription className="text-[11px] text-muted-foreground">
                            {row.rm_name} · {row.rm_code ?? "Tanpa kode"}
                        </DialogDescription>
                    </div>
                </DialogHeader>

                <div className="grid grid-cols-3 gap-2">
                    <div className="rounded-md border border-border bg-muted/50 p-3">
                        <p className="text-[9px] font-black uppercase text-muted-foreground">Rekomendasi</p>
                        <p className="font-mono text-sm font-bold tabular-nums text-foreground">
                            {formatQty(row.recommendation_quantity)}
                        </p>
                    </div>
                    <div className="rounded-md border border-border bg-muted/50 p-3">
                        <p className="text-[9px] font-black uppercase text-muted-foreground">Net Stock</p>
                        <p className="font-mono text-sm font-bold tabular-nums text-foreground">{formatQty(row.net_stock)}</p>
                        <p className="mt-0.5 text-[9px] font-semibold uppercase text-muted-foreground">Phys: {formatQty(row.current_stock)}</p>
                    </div>
                    <div className="rounded-md border border-border bg-muted/50 p-3">
                        <p className="text-[9px] font-black uppercase text-muted-foreground">MOQ / Lead Time</p>
                        <p className="font-mono text-sm font-bold tabular-nums text-foreground">
                            {formatQty(row.moq)} / {row.lead_time ?? 0} hari
                        </p>
                    </div>
                </div>

                <div className="space-y-2">
                    <Label htmlFor="work-order-quantity" className="text-[10px] font-extrabold uppercase text-muted-foreground">
                        Quantity Workorder
                    </Label>
                    <Input
                        id="work-order-quantity"
                        type="number"
                        min={0}
                        step="0.01"
                        value={quantity}
                        onChange={(event) => setQuantity(event.target.value)}
                        disabled={row.work_order_status === "APPROVED"}
                    />
                    {!validQuantity && <p className="text-xs text-destructive">Quantity harus berupa angka non-negatif.</p>}
                    {validQuantity && parsedQuantity > 0 && parsedQuantity < row.moq && (
                        <p className="text-xs text-warning">Quantity di bawah MOQ {formatQty(row.moq)}.</p>
                    )}
                </div>

                <p className="text-xs text-muted-foreground">Hapus Work Order hanya menghapus pesanan kerja periode ini; forecast tetap tersimpan. Work Order yang digunakan PO, termasuk draft, tidak dapat dihapus.</p>
                <DialogFooter className="sm:justify-between">
                    {row.work_order_status && (
                        <Can perm={PERMISSIONS.forecastRm.adjust}>
                            <Button type="button" variant="destructive" onClick={reset} disabled={actions.reset.isPending}>
                                <Trash2 className="size-4" /> Hapus Work Order
                            </Button>
                        </Can>
                    )}
                    <div className="flex gap-2 sm:ml-auto">
                        {row.work_order_status !== "APPROVED" && (
                            <Can perm={PERMISSIONS.forecastRm.adjust}>
                                <Button type="button" variant="outline" onClick={save} disabled={!validQuantity || actions.save.isPending}>
                                    Simpan Draft
                                </Button>
                            </Can>
                        )}
                        {row.work_order_status === "DRAFT" && (
                            <Can perm={PERMISSIONS.forecastRm.finalize}>
                                <Button type="button" onClick={approve} disabled={actions.approve.isPending}>
                                    <CheckCircle2 className="size-4" /> Approve
                                </Button>
                            </Can>
                        )}
                    </div>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
