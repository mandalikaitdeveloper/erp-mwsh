import { Check, Loader2, Pencil, Play, RotateCcw, Send, XCircle } from "lucide-react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Stepper } from "@/components/ui/stepper";
import { NextStepCard } from "@/features/warehouse/components/next-step-card";
import type { NextStepFinal } from "@/features/warehouse/next-step.labels";
import { usePermissions } from "@/features/auth/use.permissions";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { cn, formatQuantity, formatWib } from "@/lib/utils";
import type { ResponseStockOpnameDTO } from "@erp/shared/warehouse/stock-opname/stock-opname.schema";
import type { WarehouseNextStepDTO } from "@erp/shared/warehouse/next-step.schema";
import { STOCK_OPNAME_STATUS_LABELS, STOCK_OPNAME_STATUS_STYLES } from "../../stock-opname.labels";
import { formatYearMonthLabel } from "../../stock-opname.schema";
import { formatOpnameDate } from "../../stock-opname.format";
import type { StockOpnameDetailModal } from "./dialogs";

interface Props {
    opname: ResponseStockOpnameDTO;
    isPjActor: boolean;
    pendingAction: string | null;
    onEditPlan: () => void;
    onCancelClick: () => void;
    onStartCorrection?: () => void;
    isPjAccount?: boolean;
}

export function StockOpnameDetailHeader({ opname, isPjActor, pendingAction, onEditPlan, onCancelClick, isPjAccount = false, onStartCorrection }: Props) {
    const scheduledLabel = formatOpnameDate(opname.scheduled_on);
    const isBusy = pendingAction !== null;

    const cancelStartedButton = (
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
    );

    const cancelStartedControl = isPjActor ? (
        <Can anyOf={[PERMISSIONS.warehouse.opnameWrite, PERMISSIONS.warehouse.opnameApprove]}>
            {cancelStartedButton}
        </Can>
    ) : (
        <Can perm={PERMISSIONS.warehouse.opnameApprove}>{cancelStartedButton}</Can>
    );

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
                            {opname.stock_domain === "ITEM" && isPjAccount && (opname.status === "COUNTED" || opname.status === "WAITING_APPROVAL") && (
                                <Can perm={PERMISSIONS.warehouse.opnameWrite}>
                                    <Button variant="outline" size="sm" disabled={isBusy} onClick={onStartCorrection}>Koreksi hitungan</Button>
                                </Can>
                            )}
                            {opname.status === "PLANNED" && (
                                <>
                                    <Can perm={PERMISSIONS.warehouse.opnameWrite}>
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
                                    </Can>
                                    <Can perm={PERMISSIONS.warehouse.opnameWrite}>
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
                                    </Can>
                                </>
                            )}

                            {(opname.status === "COUNTING" ||
                                opname.status === "COUNTED" ||
                                opname.status === "WAITING_APPROVAL") &&
                                cancelStartedControl}
                        </div>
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
                {opname.stock_domain !== "ITEM" && (
                    <>
                        <div>
                            <p className="text-[10px] font-extrabold uppercase text-muted-foreground">Periode stok</p>
                            <p className="text-sm font-medium text-foreground capitalize">
                                {opname.stock_period ? formatYearMonthLabel(opname.stock_period) : "–"}
                            </p>
                        </div>
                        <div>
                            <p className="text-[10px] font-extrabold uppercase text-muted-foreground">Bulan hitung</p>
                            <p className="text-sm font-medium text-foreground capitalize">
                                {opname.count_month ? formatYearMonthLabel(opname.count_month) : "—"}
                            </p>
                        </div>
                    </>
                )}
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

// Steps of the stepper (ui.md → Stock Opname detail). Index 2 is the approval step.
const OPNAME_STEPS = [
    { id: "PLANNED", label: "Direncanakan" },
    { id: "COUNTING", label: "Penghitungan" },
    { id: "WAITING_APPROVAL", label: "Persetujuan" },
    { id: "POSTED", label: "Diposting" },
] as const;
const APPROVAL_STEP = 2;
const POSTED_STEP = 3;

interface OpnameStepper {
    current: number;
    skipped: readonly number[];
    stoppedLabel?: string;
}

// A cancelled opname stops at the step it reached. The status before the cancel is not in the response, so
// the stop step comes from the timestamps (ASSUMPTION): no start → Direncanakan, no finish → Penghitungan.
function cancelledStep(opname: ResponseStockOpnameDTO): number {
    if (opname.started_at === null) return 0;
    if (opname.finished_at === null) return 1;
    return APPROVAL_STEP;
}

// Current step and skipped steps. "Persetujuan" is skipped on the COUNTED path and on a POSTED opname without an APPROVE decision.
function opnameStepper(opname: ResponseStockOpnameDTO): OpnameStepper {
    switch (opname.status) {
        case "PLANNED":
            return { current: 0, skipped: [] };
        case "COUNTING":
            return { current: 1, skipped: [] };
        case "WAITING_APPROVAL":
            return { current: APPROVAL_STEP, skipped: [] };
        case "COUNTED":
            return { current: POSTED_STEP, skipped: [APPROVAL_STEP] };
        case "POSTED": {
            const approved = opname.decisions.some((decision) => decision.type === "APPROVE");
            return { current: POSTED_STEP, skipped: approved ? [] : [APPROVAL_STEP] };
        }
        case "CANCELLED":
            return { current: cancelledStep(opname), skipped: [], stoppedLabel: "Dibatalkan" };
    }
}

// Final status of the card "Menunggu" for a closed opname.
function opnameFinal(opname: ResponseStockOpnameDTO): NextStepFinal | null {
    if (opname.status === "POSTED") return { status: "POSTED" };
    if (opname.status === "CANCELLED") return { status: "CANCELLED", kind: "OPNAME", reason: opname.cancel_reason };
    return null;
}

interface StepsProps {
    opname: ResponseStockOpnameDTO;
    hasUnsaved: boolean;
    pendingAction: string | null;
    onOpen: (modal: StockOpnameDetailModal) => void;
    isPjActor: boolean;
}

// Stepper and card "Menunggu" (BR21). The card holds the step actions (N8); each action shows by can_act only.
export function StockOpnameSteps({ opname, hasUnsaved, pendingAction, onOpen, isPjActor }: StepsProps) {
    const permissions = usePermissions();
    const isBusy = pendingAction !== null;
    const stepper = opnameStepper(opname);

    const renderStepAction = (step: WarehouseNextStepDTO) => {
        switch (step.code) {
            case "START":
                return (
                    <Can perm={PERMISSIONS.warehouse.opnameWrite}>
                        <Button size="sm" disabled={isBusy} onClick={() => onOpen("start")} className="font-bold">
                            {pendingAction === "start" ? (
                                <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden="true" />
                            ) : (
                                <Play className="mr-1.5 h-4 w-4" aria-hidden="true" />
                            )}
                            Mulai hitung
                        </Button>
                    </Can>
                );
            case "COUNT":
                return (
                    <Can perm={PERMISSIONS.warehouse.opnameWrite}>
                        <div className="flex flex-col items-end gap-1">
                            <Button
                                size="sm"
                                disabled={hasUnsaved || isBusy}
                                onClick={() => onOpen("finish")}
                                className="font-bold"
                            >
                                {pendingAction === "finish" ? (
                                    <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden="true" />
                                ) : (
                                    <Check className="mr-1.5 h-4 w-4" aria-hidden="true" />
                                )}
                                Selesai hitung
                            </Button>
                            {hasUnsaved && <p className="text-xs font-medium text-warning">Simpan hitungan dulu.</p>}
                        </div>
                    </Can>
                );
            case "POST":
                return (
                    <Can perm={PERMISSIONS.warehouse.opnameWrite}>
                        <Button size="sm" disabled={isBusy} onClick={() => onOpen("post")} className="font-bold">
                            {pendingAction === "post" ? (
                                <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden="true" />
                            ) : (
                                <Send className="mr-1.5 h-4 w-4" aria-hidden="true" />
                            )}
                            Posting
                        </Button>
                    </Can>
                );
            case "DECIDE":
                return (
                    <Can perm={PERMISSIONS.warehouse.opnameApprove}>
                        <div className="flex flex-wrap items-center gap-2">
                            <Button size="sm" disabled={isBusy} onClick={() => onOpen("approve")} className="font-bold">
                                {pendingAction === "approve" ? (
                                    <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden="true" />
                                ) : (
                                    <Check className="mr-1.5 h-4 w-4" aria-hidden="true" />
                                )}
                                Approve
                            </Button>
                            {(opname.stock_domain !== "ITEM" || !isPjActor) && (
                                <Button variant="outline" size="sm" disabled={isBusy} onClick={() => onOpen("return")} className="font-bold">
                                    <RotateCcw className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                                    Kembalikan
                                </Button>
                            )}
                        </div>
                    </Can>
                );
            default:
                return null;
        }
    };

    return (
        <>
            <div className="overflow-x-auto">
                <Stepper
                    aria-label="Langkah stock opname"
                    steps={OPNAME_STEPS}
                    current={stepper.current}
                    skipped={stepper.skipped}
                    stoppedLabel={stepper.stoppedLabel}
                />
            </div>
            <NextStepCard
                steps={(opname.next_steps ?? []).map((step) =>
                    opname.stock_domain === "ITEM" && step.code === "DECIDE" && isPjActor &&
                    permissions.has(PERMISSIONS.warehouse.opnameApprove) && step.reason === "ACTOR_RULE"
                        ? { ...step, can_act: true, reason: null }
                        : step,
                )}
                final={opnameFinal(opname)}
                scheduledOn={formatOpnameDate(opname.scheduled_on)}
                renderAction={renderStepAction}
            />
        </>
    );
}
