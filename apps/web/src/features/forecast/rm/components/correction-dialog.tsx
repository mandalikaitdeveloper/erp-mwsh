import { useEffect, useState } from "react";
import { Edit3, RotateCcw } from "lucide-react";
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
import { formatForecastPeriod } from "@/features/forecast/components/period-label";
import { formatRmQuantity } from "../recommendation-state";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { useFormForecastRmCorrection } from "../use.rm";

export function CorrectionDialog({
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
    const mutation = useFormForecastRmCorrection();
    const [quantity, setQuantity] = useState("");
    const [reason, setReason] = useState("");

    useEffect(() => {
        if (row) {
            const corr = row.recommendation_correction;
            setQuantity(corr?.quantity !== null && corr?.quantity !== undefined ? String(corr.quantity) : "");
            setReason(corr?.reason ?? "");
        }
    }, [row]);

    if (!row) return null;

    const trimmedQty = quantity.trim();
    const parsedQuantity = Number(trimmedQty);
    const validQuantity = trimmedQty !== "" && Number.isFinite(parsedQuantity) && parsedQuantity >= 0;
    const expectedVersion = row.recommendation_correction?.version ?? 0;
    const hasExistingCorrection = row.recommendation_correction?.quantity !== null && row.recommendation_correction?.quantity !== undefined;

    const handleSave = () => {
        if (!validQuantity) return;
        mutation.mutate(
            {
                rm_slug: row.rm_slug,
                body: {
                    month,
                    year,
                    quantity: parsedQuantity,
                    reason: reason.trim() || null,
                    expected_version: expectedVersion,
                },
            },
            { onSuccess: () => onOpenChange(false) },
        );
    };

    const handleClear = () => {
        mutation.mutate(
            {
                rm_slug: row.rm_slug,
                body: {
                    month,
                    year,
                    quantity: null,
                    reason: reason.trim() || null,
                    expected_version: expectedVersion,
                },
            },
            { onSuccess: () => onOpenChange(false) },
        );
    };

    return (
        <Dialog open onOpenChange={onOpenChange}>
            <DialogContent className="max-w-md">
                <DialogHeader className="flex flex-row items-center gap-3">
                    <div className="rounded-md bg-primary/10 p-2.5">
                        <Edit3 className="size-5 text-primary" />
                    </div>
                    <div>
                        <DialogTitle className="text-base font-bold text-foreground">Usulan Koreksi Rekomendasi</DialogTitle>
                        <DialogDescription className="text-[11px] text-muted-foreground">
                            {row.rm_name} · {formatForecastPeriod(month, year)}
                        </DialogDescription>
                        <p className="mt-0.5 text-[9px] text-muted-foreground">{row.rm_code ?? "Tanpa kode"}</p>
                    </div>
                </DialogHeader>

                <div className="rounded-md border border-border bg-muted/50 p-3">
                    <p className="text-[9px] font-black uppercase text-muted-foreground">Rekomendasi Terhitung</p>
                    <p className="font-mono text-sm font-bold tabular-nums text-foreground">
                        {formatRmQuantity(row.recommendation_quantity)}
                    </p>
                    <p className="mt-1 text-[10px] text-muted-foreground">
                        Usulan koreksi adalah nilai independen untuk pertimbangan planner. Mengubah usulan tidak otomatis mengubah kuantitas Work Order.
                    </p>
                </div>

                <div className="space-y-3">
                    <div className="space-y-1.5">
                        <Label htmlFor="correction-quantity" className="text-[10px] font-extrabold uppercase text-muted-foreground">
                            Kuantitas Koreksi
                        </Label>
                        <Input
                            id="correction-quantity"
                            type="number"
                            min={0}
                            step="0.01"
                            placeholder="Masukkan kuantitas usulan..."
                            value={quantity}
                            onChange={(e) => setQuantity(e.target.value)}
                        />
                        {trimmedQty !== "" && !validQuantity && (
                            <p className="text-xs text-destructive">Kuantitas harus berupa angka non-negatif.</p>
                        )}
                    </div>

                    <div className="space-y-1.5">
                        <Label htmlFor="correction-reason" className="text-[10px] font-extrabold uppercase text-muted-foreground">
                            Alasan Koreksi (Opsional)
                        </Label>
                        <Input
                            id="correction-reason"
                            type="text"
                            maxLength={500}
                            placeholder="Contoh: Buffer tambahan rencana promo"
                            value={reason}
                            onChange={(e) => setReason(e.target.value)}
                        />
                    </div>
                </div>

                <DialogFooter className="border-t border-border pt-4 sm:justify-between">
                    {hasExistingCorrection ? (
                        <Can perm={PERMISSIONS.forecastRm.workOrderCorrection}>
                            <Button
                                type="button"
                                variant="outline"
                                className="border-destructive/25 text-destructive hover:bg-destructive/10"
                                onClick={handleClear}
                                disabled={mutation.isPending}
                            >
                                <RotateCcw className="size-4" /> Kosongkan
                            </Button>
                        </Can>
                    ) : <div />}

                    <div className="flex flex-wrap justify-end gap-2">
                        <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                            Batal
                        </Button>
                        <Can perm={PERMISSIONS.forecastRm.workOrderCorrection}>
                            <Button
                                type="button"
                                onClick={handleSave}
                                disabled={!validQuantity || mutation.isPending}
                            >
                                Simpan Koreksi
                            </Button>
                        </Can>
                    </div>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
