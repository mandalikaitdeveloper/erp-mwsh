import { format, parseISO } from "date-fns";
import { id as idLocale } from "date-fns/locale";
import { Check, Loader2, Pencil, Play, RotateCcw, Send, XCircle } from "lucide-react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { cn, formatQuantity, formatWib } from "@/lib/utils";
import type { ResponseStockOpnameDTO } from "@erp/shared/warehouse/stock-opname/stock-opname.schema";
import { STOCK_OPNAME_STATUS_LABELS, STOCK_OPNAME_STATUS_STYLES } from "../../stock-opname.labels";
import { formatYearMonthLabel } from "../../stock-opname.schema";

function todayJakartaYmd(): string {
    return new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Jakarta",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
    }).format(new Date());
}

interface Props {
    opname: ResponseStockOpnameDTO;
    hasWrite: boolean;
    hasApprove: boolean;
    canActAsPj: boolean;
    canApproveOrReturn: boolean;
    unsavedCount: number;
    pendingAction: string | null;
    onEditPlan: () => void;
    onStartClick: () => void;
    onFinishClick: () => void;
    onPostClick: () => void;
    onApproveClick: () => void;
    onReturnClick: () => void;
    onCancelClick: () => void;
}

export function StockOpnameDetailHeader({
    opname,
    hasWrite,
    hasApprove,
    canActAsPj,
    canApproveOrReturn,
    unsavedCount,
    pendingAction,
    onEditPlan,
    onStartClick,
    onFinishClick,
    onPostClick,
    onApproveClick,
    onReturnClick,
    onCancelClick,
}: Props) {
    const canStartToday = todayJakartaYmd() >= opname.scheduled_on;
    const scheduledLabel = format(parseISO(opname.scheduled_on), "dd MMM yyyy", { locale: idLocale });
    const canCancelStarted = canActAsPj || hasApprove;
    const hasUnsaved = unsavedCount > 0;
    const isBusy = pendingAction !== null;

    return (
        <Card className="rounded-md border-border shadow-none">
            <CardHeader className="p-4 md:p-6">
                <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                    <div className="flex flex-col gap-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                            <h1 className="font-mono text-2xl font-bold tracking-tight text-primary">
                                {opname.document_number}
                            </h1>
                            <span
                                className={cn(
                                    "inline-flex items-center rounded-full border px-2 py-0.5 text-[9px] font-black uppercase tracking-widest",
                                    STOCK_OPNAME_STATUS_STYLES[opname.status],
                                )}
                            >
                                {STOCK_OPNAME_STATUS_LABELS[opname.status]}
                            </span>
                        </div>
                        <p className="text-sm text-muted-foreground">{opname.warehouse.name}</p>
                    </div>

                    <div className="flex flex-col items-start gap-1.5 md:items-end shrink-0">
                        <div className="flex flex-wrap items-center gap-2">
                            {opname.status === "PLANNED" && (
                                <>
                                    {canActAsPj && (
                                        <Button
                                            size="sm"
                                            disabled={!canStartToday || isBusy}
                                            onClick={onStartClick}
                                            className="font-bold"
                                        >
                                            {pendingAction === "start" ? (
                                                <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden="true" />
                                            ) : (
                                                <Play className="mr-1.5 h-4 w-4" aria-hidden="true" />
                                            )}
                                            Mulai hitung
                                        </Button>
                                    )}
                                    {hasWrite && (
                                        <Button
                                            variant="outline"
                                            size="sm"
                                            disabled={isBusy}
                                            onClick={onEditPlan}
                                            className="border-info/25 text-info hover:bg-info/10 font-bold"
                                        >
                                            <Pencil className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                                            Edit plan
                                        </Button>
                                    )}
                                    {hasWrite && (
                                        <Button
                                            variant="destructive"
                                            size="sm"
                                            disabled={isBusy}
                                            onClick={onCancelClick}
                                            className="font-bold"
                                        >
                                            <XCircle className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                                            Batalkan
                                        </Button>
                                    )}
                                </>
                            )}

                            {opname.status === "COUNTING" && (
                                <>
                                    {canActAsPj && (
                                        <Button
                                            size="sm"
                                            disabled={hasUnsaved || isBusy}
                                            onClick={onFinishClick}
                                            className="font-bold"
                                        >
                                            {pendingAction === "finish" ? (
                                                <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden="true" />
                                            ) : (
                                                <Check className="mr-1.5 h-4 w-4" aria-hidden="true" />
                                            )}
                                            Selesai hitung
                                        </Button>
                                    )}
                                    {canCancelStarted && (
                                        <Button
                                            variant="destructive"
                                            size="sm"
                                            disabled={isBusy}
                                            onClick={onCancelClick}
                                            className="font-bold"
                                        >
                                            <XCircle className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                                            Batalkan
                                        </Button>
                                    )}
                                </>
                            )}

                            {opname.status === "COUNTED" && (
                                <>
                                    {canActAsPj && (
                                        <Button
                                            size="sm"
                                            disabled={isBusy}
                                            onClick={onPostClick}
                                            className="font-bold"
                                        >
                                            {pendingAction === "post" ? (
                                                <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden="true" />
                                            ) : (
                                                <Send className="mr-1.5 h-4 w-4" aria-hidden="true" />
                                            )}
                                            Posting
                                        </Button>
                                    )}
                                    {canCancelStarted && (
                                        <Button
                                            variant="destructive"
                                            size="sm"
                                            disabled={isBusy}
                                            onClick={onCancelClick}
                                            className="font-bold"
                                        >
                                            <XCircle className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                                            Batalkan
                                        </Button>
                                    )}
                                </>
                            )}

                            {opname.status === "WAITING_APPROVAL" && (
                                <>
                                    {canApproveOrReturn && (
                                        <Button
                                            size="sm"
                                            disabled={isBusy}
                                            onClick={onApproveClick}
                                            className="font-bold"
                                        >
                                            {pendingAction === "approve" ? (
                                                <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden="true" />
                                            ) : (
                                                <Check className="mr-1.5 h-4 w-4" aria-hidden="true" />
                                            )}
                                            Approve
                                        </Button>
                                    )}
                                    {canApproveOrReturn && (
                                        <Button
                                            variant="outline"
                                            size="sm"
                                            disabled={isBusy}
                                            onClick={onReturnClick}
                                            className="font-bold"
                                        >
                                            <RotateCcw className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                                            Kembalikan
                                        </Button>
                                    )}
                                    {canCancelStarted && (
                                        <Button
                                            variant="destructive"
                                            size="sm"
                                            disabled={isBusy}
                                            onClick={onCancelClick}
                                            className="font-bold"
                                        >
                                            <XCircle className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                                            Batalkan
                                        </Button>
                                    )}
                                </>
                            )}
                        </div>

                        {opname.status === "PLANNED" && canActAsPj && !canStartToday && (
                            <p className="text-xs text-muted-foreground">
                                Bisa dimulai mulai {scheduledLabel}
                            </p>
                        )}
                        {opname.status === "COUNTING" && canActAsPj && hasUnsaved && (
                            <p className="text-xs font-medium text-warning">Simpan hitungan dulu.</p>
                        )}
                    </div>
                </div>
            </CardHeader>

            <CardContent className="grid grid-cols-2 gap-4 border-t border-border p-4 sm:grid-cols-3 lg:grid-cols-6 md:p-6">
                <div>
                    <p className="text-[10px] font-extrabold uppercase text-muted-foreground">Gudang</p>
                    <p className="text-sm font-medium text-foreground">{opname.warehouse.name}</p>
                </div>
                <div>
                    <p className="text-[10px] font-extrabold uppercase text-muted-foreground">Tanggal jadwal</p>
                    <p className="text-sm font-medium text-foreground tabular-nums">{scheduledLabel}</p>
                </div>
                <div>
                    <p className="text-[10px] font-extrabold uppercase text-muted-foreground">Periode stok</p>
                    <p className="text-sm font-medium text-foreground capitalize">
                        {formatYearMonthLabel(opname.stock_period)}
                    </p>
                </div>
                <div>
                    <p className="text-[10px] font-extrabold uppercase text-muted-foreground">Bulan hitung</p>
                    <p className="text-sm font-medium text-foreground capitalize">
                        {opname.count_month ? formatYearMonthLabel(opname.count_month) : "—"}
                    </p>
                </div>
                <div>
                    <p className="text-[10px] font-extrabold uppercase text-muted-foreground">PJ SO</p>
                    <p className="text-sm font-medium text-foreground">{opname.pj.name}</p>
                </div>
                <div>
                    <p className="text-[10px] font-extrabold uppercase text-muted-foreground">Toleransi</p>
                    <p className="font-mono text-sm font-medium text-foreground tabular-nums">
                        {formatQuantity(opname.tolerance_pct, 2)} %
                    </p>
                </div>

                {opname.started_at && (
                    <div>
                        <p className="text-[10px] font-extrabold uppercase text-muted-foreground">Mulai hitung</p>
                        <p className="text-xs text-muted-foreground tabular-nums">{formatWib(opname.started_at)}</p>
                    </div>
                )}
                {opname.posted_at && (
                    <div>
                        <p className="text-[10px] font-extrabold uppercase text-muted-foreground">Diposting</p>
                        <p className="text-xs text-muted-foreground tabular-nums">{formatWib(opname.posted_at)}</p>
                    </div>
                )}
                {opname.cancel_reason && (
                    <div className="col-span-2 sm:col-span-3">
                        <p className="text-[10px] font-extrabold uppercase text-muted-foreground">Alasan pembatalan</p>
                        <p className="text-xs font-medium text-destructive">{opname.cancel_reason}</p>
                    </div>
                )}
            </CardContent>
        </Card>
    );
}
