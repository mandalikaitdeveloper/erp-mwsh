import type { QueryDiscontinuePeriodDTO } from "@erp/shared/forecast/discontinue/discontinue.schema";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatForecastPeriod } from "@/features/forecast/components/period-label";
import { DISCONTINUE_SKIP_LABELS } from "../discontinue.labels";
import { useActionDiscontinueWorkOrderSave } from "../use.discontinue-material";

interface Props {
    period: QueryDiscontinuePeriodDTO;
    onClose: () => void;
}

/**
 * Confirms the save of the Discontinue Work Orders of one month (BR9), then lists the result. The
 * caller mounts the dialog per open, so the hook holds one idempotency key per open (FS10, S11).
 */
export function WorkOrderSaveDialog({ period, onClose }: Props) {
    const save = useActionDiscontinueWorkOrderSave(true);
    const result = save.data;
    const periodLabel = formatForecastPeriod(period.month, period.year);

    return (
        <Dialog open onOpenChange={(open) => !open && onClose()}>
            <DialogContent className="sm:max-w-lg">
                <DialogHeader>
                    <DialogTitle>{result ? "Work Order Discontinue Tersimpan" : "Simpan Work Order Discontinue?"}</DialogTitle>
                    <DialogDescription>{periodLabel}</DialogDescription>
                </DialogHeader>
                {result ? (
                    <div className="flex flex-col gap-3 text-sm">
                        {result.replayed && (
                            <p role="status" className="rounded border border-info/25 bg-info/10 px-3 py-2 text-xs font-medium text-info">
                                Permintaan ini sudah tersimpan sebelumnya. Hasil di bawah adalah hasil pertama.
                            </p>
                        )}
                        <p>{`${result.created} dibuat, ${result.updated} diperbarui, ${result.deleted} dihapus, ${result.skipped.length} dilewati.`}</p>
                        {result.skipped.length > 0 && (
                            <ul aria-label="RM yang dilewati" className="max-h-48 list-disc overflow-auto pl-5 text-xs text-muted-foreground">
                                {result.skipped.map((item) => (
                                    <li key={item.rm_slug}>{`${item.rm_slug}: ${DISCONTINUE_SKIP_LABELS[item.code]}`}</li>
                                ))}
                            </ul>
                        )}
                    </div>
                ) : (
                    <p className="text-sm text-muted-foreground">
                        {`Draft Work Order dibuat atau diperbarui untuk setiap RM sesuai rekomendasi ${periodLabel}. Draft dengan rekomendasi 0 dihapus. Work Order yang sudah disetujui atau dialokasikan ke PO tidak diubah.`}
                    </p>
                )}
                <DialogFooter className="gap-2 sm:gap-0">
                    {result ? (
                        <Button type="button" size="sm" onClick={onClose}>Tutup</Button>
                    ) : (
                        <>
                            <Button type="button" variant="outline" size="sm" disabled={save.isPending} onClick={onClose}>Batal</Button>
                            <Button type="button" size="sm" variant="success" disabled={save.isPending} onClick={() => save.mutate(period)}>
                                {save.isPending ? "Menyimpan..." : "Simpan"}
                            </Button>
                        </>
                    )}
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
