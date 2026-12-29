import { LockOpen } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { formatForecastPeriod } from "./period-label";

type Props = { responsive?: boolean;
    open: boolean;
    onOpenChange: (open: boolean) => void;
    /** Scope label shown in the title, e.g. "Forecast FG", "Forecast Others", "Forecast RM". */
    scopeLabel: string;
    month: number;
    year: number;
    isPending: boolean;
    onConfirm: () => void;
};

/** Shared confirmation for reopening a FINALIZED forecast period. */
export function UnfinalizeForecastDialog({ responsive, open, onOpenChange, scopeLabel, month, year, isPending, onConfirm }: Props) {
    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-md">
                <DialogHeader className="flex flex-row items-center gap-3">
                    <div className="rounded-md bg-warning/10 p-2.5">
                        <LockOpen className="h-5 w-5 text-warning" />
                    </div>
                    <div>
                        <DialogTitle className="text-base font-bold text-foreground">
                            {responsive ? "Buka Kunci Forecast RM" : `Unfinalize ${scopeLabel}`}
                        </DialogTitle>
                        <p className="text-[11px] text-muted-foreground">
                            Periode {formatForecastPeriod(month, year)}
                        </p>
                    </div>
                </DialogHeader>
                <Alert className="border-warning/25 bg-warning/10 text-warning">
                    <LockOpen className="h-4 w-4" />
                    <AlertDescription className="text-xs">
                        {responsive ? "Semua forecast RM yang terkunci pada periode ini dapat diubah kembali. Status kembali ke Adjusted jika pernah disesuaikan, atau Draft jika belum. Kunci kembali setelah selesai." : "Semua forecast FINALIZED pada periode ini dibuka kembali (kembali ke Adjusted bila pernah disesuaikan, selain itu Draft) sehingga dapat di-update atau di-run ulang. Finalize lagi setelah selesai."}
                    </AlertDescription>
                </Alert>
                <div className="flex justify-end gap-2 border-t pt-4">
                    <Button type="button" variant="ghost" size="sm" className="w-1/4 font-bold text-muted-foreground" onClick={() => onOpenChange(false)}>
                        Batal
                    </Button>
                    <Button type="button" variant="destructive" size="sm" className="w-1/2 font-bold" disabled={isPending} onClick={onConfirm}>
                        {isPending ? "Memproses..." : responsive ? "Buka Kunci" : "Unfinalize Periode"}
                    </Button>
                </div>
            </DialogContent>
        </Dialog>
    );
}
