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
import { formatRmQuantity } from "../recommendation-state";
import { formatForecastPeriod } from "@/features/forecast/components/period-label";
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
        if (row) setQuantity(String(Number((row.work_order_quantity ?? row.recommendation_quantity).toFixed(2))));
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
                            {row.rm_name} · {formatForecastPeriod(month, year)}
                        </DialogDescription>
                        <p className="mt-1 text-[9px] text-muted-foreground">{row.rm_code ?? "Tanpa kode"} · {row.work_order_status ?? "Belum ada Work Order"}</p>
                    </div>
                </DialogHeader>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div className="rounded-md border border-border bg-muted/50 p-3">
                        <p className="text-[9px] font-black uppercase text-muted-foreground">Rekomendasi</p>
                        <p className="font-mono text-sm font-bold tabular-nums text-foreground">
                            {formatRmQuantity(row.recommendation_quantity)}
                        </p>
                    </div>
                    <div className="rounded-md border border-border bg-muted/50 p-3">
                        <p className="text-[9px] font-black uppercase text-muted-foreground">Net Stock</p>
                        <p className="font-mono text-sm font-bold tabular-nums text-foreground">{formatRmQuantity(row.net_stock)}</p>
                        <p className="mt-0.5 text-[9px] font-semibold uppercase text-muted-foreground">Phys: {formatRmQuantity(row.current_stock)}</p>
                    </div>
                    <div className="rounded-md border border-border bg-muted/50 p-3">
                        <p className="text-[9px] font-black uppercase text-muted-foreground">MOQ / Lead Time</p>
                        <p className="font-mono text-sm font-bold tabular-nums text-foreground">
                            {formatRmQuantity(row.moq)} / {row.lead_time ?? 0} hari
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
                        aria-describedby="work-order-help"
                        value={quantity}
                        onChange={(event) => setQuantity(event.target.value)}
                        disabled={row.work_order_status === "APPROVED"}
                    />
                    <p id="work-order-help" className="text-xs text-muted-foreground">Nilai awal mengikuti rekomendasi atau Work Order tersimpan. Quantity dapat disesuaikan sebelum draft disimpan.</p>
                    {!validQuantity && <p className="text-xs text-destructive">Quantity harus berupa angka non-negatif.</p>}
                    {validQuantity && parsedQuantity > 0 && parsedQuantity < row.moq && (
                        <p className="text-xs text-warning">Quantity di bawah MOQ {formatRmQuantity(row.moq)}.</p>
                    )}
                </div>

                <p className="text-xs text-muted-foreground">Hapus Work Order hanya menghapus pesanan kerja periode ini; forecast tetap tersimpan. Work Order yang digunakan PO, termasuk draft, tidak dapat dihapus.</p>
                <DialogFooter className="border-t border-border pt-4 sm:justify-between">
                    {row.work_order_status && (
                        <Can perm={PERMISSIONS.forecastRm.adjust}>
                            <Button type="button" variant="destructive" onClick={reset} disabled={actions.reset.isPending}>
                                <Trash2 className="size-4" /> Hapus Work Order
                            </Button>
                        </Can>
                    )}
                    <div className="flex flex-wrap justify-end gap-2 sm:ml-auto">
                        <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Batal</Button>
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
