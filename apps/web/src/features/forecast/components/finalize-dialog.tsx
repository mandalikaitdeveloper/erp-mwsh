import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useActionFinalizeForecast } from "../use.forecast";

type Props = { open: boolean; onOpenChange: (open: boolean) => void; defaultMonth: number; defaultYear: number };

export function FinalizeForecastDialog({ open, onOpenChange, defaultMonth, defaultYear }: Props) {
    const finalize = useActionFinalizeForecast();
    const [month, setMonth] = useState(defaultMonth);
    const [year, setYear] = useState(defaultYear);

    const onConfirm = () => {
        finalize.mutate({ month, year }, { onSuccess: () => onOpenChange(false) });
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>Finalize Periode Forecast</DialogTitle>
                </DialogHeader>
                <p className="text-sm text-zinc-500">
                    Mengunci semua forecast DRAFT/ADJUSTED pada periode ini — tidak bisa di-run ulang atau
                    di-adjust manual sampai periode di-reopen (hapus periode).
                </p>
                <div className="grid grid-cols-2 gap-4">
                    <div>
                        <Label htmlFor="fin-month">Bulan</Label>
                        <Input id="fin-month" type="number" min={1} max={12} value={month} onChange={(e) => setMonth(Number(e.target.value))} />
                    </div>
                    <div>
                        <Label htmlFor="fin-year">Tahun</Label>
                        <Input id="fin-year" type="number" value={year} onChange={(e) => setYear(Number(e.target.value))} />
                    </div>
                </div>
                <Button onClick={onConfirm} disabled={finalize.isPending} variant="destructive">
                    {finalize.isPending ? "Memproses..." : "Finalize Periode"}
                </Button>
            </DialogContent>
        </Dialog>
    );
}
