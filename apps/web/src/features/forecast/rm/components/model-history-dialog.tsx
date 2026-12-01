import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatForecastPeriod } from "@/features/forecast/components/period-label";
import { formatForecastModelName } from "@/features/forecast/model-label";
import { ApiClientError } from "@/lib/api";
import { formatPercent, formatQuantity } from "@/lib/utils";
import { MODEL_DECISION_REASON_LABELS } from "../model-history.labels";
import { useForecastRmModelHistory } from "../use.rm";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import type { ResponseRmModelHistoryItemDTO } from "@erp/shared/forecast/rm/rm-model-history.schema";

export type ModelHistoryTarget = Pick<ResponseForecastRmDTO, "rm_slug" | "rm_code" | "rm_name">;

const NONE = "–";
const SKELETON_ROWS = 3;

const modelName = (model: string): string => formatForecastModelName(model) ?? model;

type ModelWithMapeProps = { model: string | null; mape: number | null };

function ModelWithMape({ model, mape }: ModelWithMapeProps) {
    if (model === null) return <>{NONE}</>;
    return (
        <div className="flex items-baseline justify-between gap-3">
            <span>{modelName(model)}</span>
            <span className="text-right font-mono tabular-nums">{formatPercent(mape)}</span>
        </div>
    );
}

type DecisionRowProps = { item: ResponseRmModelHistoryItemDTO };

function DecisionRow({ item }: DecisionRowProps) {
    return (
        <TableRow>
            <TableCell className="whitespace-nowrap font-semibold">{formatForecastPeriod(item.month, item.year)}</TableCell>
            <TableCell><ModelWithMape model={item.previous_model} mape={item.previous_mape} /></TableCell>
            <TableCell><ModelWithMape model={item.best_model} mape={item.best_mape} /></TableCell>
            <TableCell className="font-semibold"><ModelWithMape model={item.chosen_model} mape={item.chosen_mape} /></TableCell>
            <TableCell>{MODEL_DECISION_REASON_LABELS[item.reason]}</TableCell>
            <TableCell className="text-right font-mono tabular-nums">{formatQuantity(item.margin_used, 2)}</TableCell>
            <TableCell className="text-right font-mono tabular-nums">{formatPercent(item.threshold_used)}</TableCell>
        </TableRow>
    );
}

function LoadingRows() {
    return (
        <TableRow role="status" aria-label="Memuat riwayat model">
            <TableCell colSpan={7} className="space-y-2">
                {Array.from({ length: SKELETON_ROWS }, (_, index) => <Skeleton key={index} className="h-5 w-full" />)}
            </TableCell>
        </TableRow>
    );
}

type ModelHistoryDialogProps = {
    row: ModelHistoryTarget | null;
    onOpenChange: (open: boolean) => void;
};

export function ModelHistoryDialog({ row, onOpenChange }: ModelHistoryDialogProps) {
    const query = useForecastRmModelHistory(row?.rm_slug ?? "", row !== null);
    if (!row) return null;

    const items = query.data?.items ?? [];
    const notFound = query.error instanceof ApiClientError && query.error.status === 404;
    const code = row.rm_code ? ` (${row.rm_code})` : "";

    return (
        <Dialog open onOpenChange={onOpenChange}>
            <DialogContent className="max-w-5xl">
                <DialogHeader>
                    <DialogTitle>Riwayat Model · {row.rm_name}{code}</DialogTitle>
                    <DialogDescription>Model yang dipakai Forecast RM per periode, dipilih Auto atau manual.</DialogDescription>
                </DialogHeader>
                {query.isError ? (
                    <Alert variant="destructive">
                        <AlertDescription>
                            {notFound ? "RM tidak ditemukan atau sudah dihapus." : "Riwayat model gagal dimuat. Tutup dialog lalu coba lagi."}
                        </AlertDescription>
                    </Alert>
                ) : !query.isLoading && items.length === 0 ? (
                    <p className="py-8 text-center text-sm text-muted-foreground">
                        Belum ada riwayat model untuk RM ini. Riwayat tercatat saat Forecast RM dijalankan dengan FG Forecast tidak aktif.
                    </p>
                ) : (
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead className="text-[9px] uppercase">Periode</TableHead>
                                <TableHead className="text-[9px] uppercase">Model Lama (MAPE)</TableHead>
                                <TableHead className="text-[9px] uppercase">Model Terbaik (MAPE)</TableHead>
                                <TableHead className="text-[9px] uppercase">Model Dipakai</TableHead>
                                <TableHead className="text-[9px] uppercase">Alasan</TableHead>
                                <TableHead className="text-right text-[9px] uppercase">Margin</TableHead>
                                <TableHead className="text-right text-[9px] uppercase">Ambang</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {query.isLoading ? <LoadingRows /> : items.map((item) => <DecisionRow key={`${item.year}-${item.month}`} item={item} />)}
                        </TableBody>
                    </Table>
                )}
                <DialogFooter>
                    <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Tutup</Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
