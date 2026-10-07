import { Lock } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { formatForecastPeriod } from "@/features/forecast/components/period-label";
import { useActionFinalizeForecastOthers } from "../use.others";

export function FinalizeOthersDialog({
    open,
    onOpenChange,
    month,
    year,
    defaultHorizon = 4,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    month: number;
    year: number;
    defaultHorizon?: number;
}) {
    const finalize = useActionFinalizeForecastOthers();
    const handleFinalize = () => {
        finalize.mutate({ month, year, horizon: defaultHorizon }, { onSuccess: () => onOpenChange(false) });
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-md">
                <DialogHeader className="flex flex-row items-center gap-3">
                    <div className="rounded-md bg-warning/10 p-2.5">
                        <Lock className="h-5 w-5 text-warning" />
                    </div>
                    <div>
                        <DialogTitle className="text-base font-bold text-foreground">
                            Finalize Forecast Others
                        </DialogTitle>
                        <p className="text-[11px] text-muted-foreground">
                            Periode {formatForecastPeriod(month, year)}
                        </p>
                    </div>
                </DialogHeader>
                <p className="text-sm text-muted-foreground">
                    Arsip menyimpan seluruh scope FG Others dan semua halaman untuk {defaultHorizon} bulan. Anchor ini dikunci; anchor bulan berikutnya tetap dapat diedit.
                </p>
                <div className="flex justify-end gap-2 border-t pt-4">
                    <Button type="button" variant="ghost" size="sm" onClick={() => onOpenChange(false)}>
                        Batal
                    </Button>
                    <Button
                        type="button"
                        variant="destructive"
                        size="sm"
                        disabled={finalize.isPending}
                        onClick={handleFinalize}
                    >
                        {finalize.isPending ? "Memproses..." : "Finalize Others"}
                    </Button>
                </div>
            </DialogContent>
        </Dialog>
    );
}
