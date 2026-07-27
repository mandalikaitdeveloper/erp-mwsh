import { useState } from "react";
import { Lock } from "lucide-react";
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
            <DialogContent className="max-w-md">
                <DialogHeader className="flex flex-row items-center gap-3">
                    <div className="p-2.5 bg-amber-50 rounded-md">
                        <Lock className="w-5 h-5 text-amber-600" />
                    </div>
                    <div>
                        <DialogTitle className="text-base font-bold text-slate-800">
                            Finalize Periode Forecast
                        </DialogTitle>
                        <p className="text-[11px] text-slate-500">
                            Lock semua forecast DRAFT/ADJUSTED — tidak bisa di-run ulang.
                        </p>
                    </div>
                </DialogHeader>
                <p className="text-sm text-slate-500">
                    Mengunci semua forecast DRAFT/ADJUSTED pada periode ini — tidak bisa di-run ulang atau
                    di-adjust manual sampai periode di-reopen (hapus periode).
                </p>
                <div className="grid grid-cols-2 gap-4">
                    <div>
                        <Label htmlFor="fin-month" className="uppercase text-[10px] font-extrabold text-muted-foreground">
                            Bulan
                        </Label>
                        <Input
                            id="fin-month" type="number" min={1} max={12}
                            value={month} onChange={(e) => setMonth(Number(e.target.value))}
                        />
                    </div>
                    <div>
                        <Label htmlFor="fin-year" className="uppercase text-[10px] font-extrabold text-muted-foreground">
                            Tahun
                        </Label>
                        <Input
                            id="fin-year" type="number"
                            value={year} onChange={(e) => setYear(Number(e.target.value))}
                        />
                    </div>
                </div>
                <div className="flex gap-2 pt-2">
                    <Button type="button" variant="ghost" size="sm" className="w-1/4 font-bold text-slate-500" onClick={() => onOpenChange(false)}>
                        Batal
                    </Button>
                    <Button onClick={onConfirm} disabled={finalize.isPending} variant="destructive" size="sm" className="w-1/2 font-bold">
                        {finalize.isPending ? "Memproses..." : "Finalize Periode"}
                    </Button>
                </div>
            </DialogContent>
        </Dialog>
    );
}
