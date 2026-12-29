import type { useForecastRmTableState } from "../use.rm";
import type { RmBulkAction } from "./bulk-material-dialog";
import { UnitLockHint } from "@/components/signature/unit-lock-hint";
import type { UnitStage } from "@/components/signature/unit-stage";
import { Can } from "@/components/auth/can";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { RmMenu } from "./rm-filter-row";
import { PRIORITY_OPTIONS } from "./priority-labels";
import { priorityReason, type PriorityTarget, type RmPriority } from "./priority-controls";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ChevronDown, ChevronRight, Download, Printer, Flag, Play, Lock, LockOpen, CalendarRange, Eye, EyeOff, RotateCcw } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";

export function PlanningToolbar({ selectedCount, actionCount = selectedCount, reportActions, approvalAction, priorityAction, hideCount, unhideCount, onHorizon, onVisibility, onClear, onReset, resetLocked = false, isPending = false, planningActions = true }: {
  selectedCount: number; hideCount: number; unhideCount: number;
  actionCount?: number; reportActions?: ReactNode;
  /** Bulk WO approval of the selection (wo-single-approval AC24); the action gates itself by permission. */
  approvalAction?: ReactNode;
  /** The selection menu "Aksi" with "Atur Priority" (recommendation-approval AC3); it gates itself by permission. */
  priorityAction?: ReactNode;
  onHorizon: () => void; onVisibility: (hidden: boolean) => void; onClear: () => void; onReset?: () => void; /** The unit is submitted: the server refuses a reset (BR22). */ resetLocked?: boolean; isPending?: boolean; planningActions?: boolean;
}) {
  if (!selectedCount) return null;
  return <div aria-label="Aksi RM terpilih" className="flex flex-wrap items-center gap-2 rounded-md border border-primary/20 bg-primary/5 p-3">
    <span className="mr-auto text-xs font-bold text-primary">{selectedCount} RM dipilih</span>
    {reportActions}
    <Can perm={PERMISSIONS.forecastRm.adjust}>
      {planningActions && <Button size="sm" variant="outline" disabled={isPending || !actionCount || actionCount > 500} onClick={onHorizon}>Atur horizon</Button>}
      {planningActions && <Button size="sm" variant="outline" disabled={isPending || !hideCount || hideCount > 500} onClick={() => onVisibility(true)}>Hide RM ({hideCount})</Button>}
      {planningActions && unhideCount > 0 && <Button size="sm" variant="outline" disabled={isPending || unhideCount > 500} onClick={() => onVisibility(false)}>Tampilkan RM ({unhideCount})</Button>}
      {onReset && <Button size="sm" variant="ghost" className="text-destructive hover:bg-destructive/10" disabled={resetLocked || isPending || !actionCount} onClick={onReset}>Bulk Reset</Button>}
    </Can>
    {approvalAction}
    {priorityAction}
    <Button size="sm" variant="ghost" onClick={onClear}>Batal pilih</Button>
  </div>;
}

export function RecommendationDownloads({count, csv, print, busy}: {
    count: number; csv?: () => void; print?: () => void; busy: boolean;
}) {
    return <RmMenu name="Unduh" selected={!!count}>{close => <>
        <strong>{count ? `${count} RM terpilih · Semua halaman` : "Semua hasil filter"}</strong>
        <Button variant="ghost" className="justify-start" disabled={!csv || busy} onClick={() => { csv?.(); close(); }}>
            <Download/>Unduh CSV
        </Button>
        <Button variant="ghost" className="justify-start" disabled={!print || busy} onClick={() => { print?.(); close(); }}>
            <Printer/>Cetak PDF
        </Button>
    </>}</RmMenu>;
}

type SelectedActions = Pick<React.ComponentProps<typeof PlanningToolbar>, "hideCount" | "unhideCount" | "onHorizon" | "onVisibility" | "onReset" | "resetLocked" | "isPending" | "approvalAction">;

export function RecommendationActions({priority, targets, count, elsewhere, hideCount, unhideCount, onHorizon, onVisibility,
    onReset, resetLocked, isPending, approvalAction, onSuccess, picker, canAdjust}: SelectedActions & {
    priority: RmPriority; targets: PriorityTarget[]; count: number; elsewhere: number; onSuccess: () => void; picker: (close: () => void) => ReactNode; canAdjust:boolean;
}) {
    const [open, setOpen] = useState(false);
    const [expanded, setExpanded] = useState(false);
    const reason = priorityReason(priority,targets.length);
    const disabled = !count || !(priority.allowed || canAdjust || approvalAction);
    const run = (action: () => void) => { setOpen(false); action(); };
    return <Popover open={open && !disabled} onOpenChange={setOpen}>
        <PopoverTrigger asChild><Button disabled={disabled} className="h-11 gap-1 px-3 text-xs lg:h-9 lg:px-5">Aksi<ChevronDown/></Button></PopoverTrigger>
        <PopoverContent align="end" aria-label="Aksi RM terpilih" className="grid max-h-[min(80dvh,var(--radix-popover-content-available-height))] w-[min(20rem,90vw)] gap-1 overflow-auto p-3 text-xs [&>button]:justify-start">
            {priority.allowed && <>
                <strong>Prioritas · {targets.length} WO di halaman ini</strong>
                <p className="pb-1 text-muted-foreground">{count-targets.length} RM tanpa WO atau versi dan {elsewhere} RM di halaman lain dilewati.</p>
                {reason && <p className="text-warning">{reason}</p>}
                {PRIORITY_OPTIONS.map(option => <Button key={option.value} variant="ghost" disabled={!!reason || priority.pending}
                    onClick={() => run(() => priority.apply(targets,option.value,onSuccess))}>
                    <Flag/>{option.value === "PRIORITY" ? "Prioritaskan" : "Hapus Prioritas"}
                </Button>)}
            </>}
            {canAdjust && <>
                <strong className="border-t pt-3">{count} RM di halaman ini</strong>
                {count > 500 && <p>Maksimal 500 RM per aksi.</p>}
                <Button variant="ghost" disabled={isPending || count > 500} onClick={() => run(onHorizon)}>Atur horizon</Button>
                {hideCount > 0 && <Button variant="ghost" disabled={isPending || hideCount > 500} onClick={() => run(() => onVisibility(true))}>Sembunyikan RM ({hideCount})</Button>}
                {unhideCount > 0 && <Button variant="ghost" disabled={isPending || unhideCount > 500} onClick={() => run(() => onVisibility(false))}>Tampilkan RM ({unhideCount})</Button>}
                {onReset && <Button variant="ghost" disabled={isPending || resetLocked || count > 500} onClick={() => run(onReset)}>Hapus Forecast</Button>}
                {onReset && resetLocked && <p>Periode terkunci</p>}
            </>}
            {approvalAction}
            {canAdjust && <div className="border-t pt-2"><Button variant="ghost" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>Pilih RM lain secara terpisah</Button>
                {expanded && picker(() => setOpen(false))}
            </div>}
        </PopoverContent>
    </Popover>;
}

/** The monthly actions are independent of the visible rows and approval stage. */
export function RmPeriodActions({responsive, dialogOpen, onFinalize, onUnfinalize}: {
    responsive: boolean; dialogOpen: boolean; onFinalize: () => void; onUnfinalize: () => void;
}) {
    const {has} = usePermissions();
    const trigger = useRef<HTMLButtonElement>(null);
    const wasOpen = useRef(false);
    useEffect(() => {
        if (wasOpen.current && !dialogOpen) trigger.current?.focus({preventScroll:true});
        wasOpen.current = dialogOpen;
    }, [dialogOpen]);
    const actions = [
        {perm: PERMISSIONS.forecastRm.finalize, label: responsive ? "Kunci Periode" : "Finalize Periode", Icon: Lock, open: onFinalize},
        {perm: PERMISSIONS.forecastRm.unfinalize, label: responsive ? "Buka Kunci" : "Unfinalize Periode", Icon: LockOpen, open: onUnfinalize},
    ];
    const triggerClass = "h-11 gap-1.5 text-xs lg:h-9";
    if (responsive && actions.every(action => has(action.perm))) {
        return <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button ref={trigger} type="button" size="sm" variant="outline" className={triggerClass + " max-sm:size-11 max-sm:px-0"}>
                    <Lock/><span className="max-sm:sr-only">Kunci</span><ChevronDown className="max-sm:hidden"/>
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" collisionPadding={10}>
                {actions.map(({perm, label, Icon, open}) =>
                    <DropdownMenuItem key={perm} className="min-h-11 lg:min-h-9" onSelect={open}>
                        <Icon/>{label}
                    </DropdownMenuItem>)}
            </DropdownMenuContent>
        </DropdownMenu>;
    }
    return actions.map(({perm, label, Icon, open}) =>
        <Can key={perm} perm={perm}>
            <Button ref={responsive ? trigger : undefined} type="button" size="sm" variant="outline" onClick={open}
                className={responsive ? triggerClass : "font-bold shadow-none text-warning hover:bg-warning/10 border-warning/25"}>
                <Icon className={responsive ? undefined : "h-4 w-4 mr-2"}/>{label}
            </Button>
        </Can>);
}

export function rmCommands({table, fgForecastActive, responsive, unitLocked, unitStage, setBulkAction,
    onRun, unavailable, pending, empty}: {
    table: ReturnType<typeof useForecastRmTableState>;
    fgForecastActive: boolean; responsive: boolean; unitLocked: boolean; unitStage?: UnitStage;
    setBulkAction: (action: RmBulkAction) => void;
    onRun: () => void;
    unavailable: boolean; pending: boolean; empty: boolean;
}, close?: () => void) {
    const run = (command: () => void) => () => { close?.(); command(); };
    const runAction = !fgForecastActive && <Can perm={PERMISSIONS.forecastRm.run}>
        <Button size="sm" className="font-bold bg-primary hover:bg-primary/90 text-primary-foreground shadow-none" onClick={run(onRun)}>
            <Play className="h-4 w-4 mr-2" /> Run Forecast
        </Button>
    </Can>;
    if (responsive && table.group) {
        const hidden = table.visibility === "HIDDEN";
        const actionClass = "h-auto min-h-11 w-full justify-start gap-2 whitespace-normal px-2 text-left text-xs text-primary lg:min-h-9";
        const horizonAction = <Can perm={PERMISSIONS.forecastRm.adjust}>
            <Button variant="ghost" className={actionClass} disabled={unavailable || empty} onClick={run(() => setBulkAction("horizon"))}>
                <CalendarRange/>Atur horizon beberapa RM<ChevronRight className="ml-auto"/>
            </Button>
        </Can>;
        const materialActions = <Can perm={PERMISSIONS.forecastRm.adjust}>
            <div role="group" aria-label="Aksi bulk RM" className="grid gap-1">
                <Button variant="ghost" className={actionClass} disabled={unavailable || pending} onClick={run(() => setBulkAction(hidden ? "show" : "hide"))}>
                    {hidden ? <Eye/> : <EyeOff/>}{hidden ? "Tampilkan kembali RM" : "Sembunyikan RM"}<ChevronRight className="ml-auto"/>
                </Button>
                {!fgForecastActive && <>
                    <Button size="sm" variant="outline" disabled={unitLocked || unavailable || empty} onClick={run(() => setBulkAction("reset"))}>
                        <RotateCcw/>Hapus Forecast
                    </Button>
                    <UnitLockHint locked={unitLocked} stage={unitStage}/>
                </>}
            </div>
        </Can>;
        return {runAction, horizonAction, materialActions};
    }
    const materialActions = <>
        {(table.group || !fgForecastActive) && <div className={responsive ? "grid gap-2" : "flex flex-col gap-3 border-t border-border pt-3 sm:flex-row sm:items-center sm:justify-between"}>
            {table.group && <Button size="sm" variant="ghost" className="h-9 self-start px-2 text-xs font-semibold" onClick={run(() => table.setVisibility(table.visibility === "HIDDEN" ? "VISIBLE" : "HIDDEN"))}>
                {table.visibility === "HIDDEN" ? <Eye className="size-4" aria-hidden /> : <EyeOff className="size-4" aria-hidden />}
                {table.visibility === "HIDDEN" ? "Kembali ke rekomendasi" : "Lihat RM tersembunyi"}
            </Button>}
            <div role="group" aria-label="Aksi bulk RM" className="flex flex-wrap items-center gap-2 sm:ml-auto sm:justify-end">
                <Can perm={PERMISSIONS.forecastRm.adjust}>
                    {table.group && <>
                        <Button size="sm" variant="outline" className="h-9 bg-card text-xs font-bold" disabled={unavailable || empty} onClick={run(() => setBulkAction("horizon"))}><CalendarRange className="size-4" aria-hidden />Bulk horizon</Button>
                        <Button size="sm" variant="outline" className="h-9 bg-card text-xs font-bold" disabled={unavailable || pending} onClick={run(() => setBulkAction(table.visibility === "HIDDEN" ? "show" : "hide"))}>
                            {table.visibility === "HIDDEN" ? <Eye className="size-4" aria-hidden /> : <EyeOff className="size-4" aria-hidden />}
                            {table.visibility === "HIDDEN" ? "Tampilkan RM" : "Hide RM"}
                        </Button>
                    </>}
                    {!fgForecastActive && <Button size="sm" variant="outline" className="h-9 border-destructive/25 bg-card text-xs font-bold text-destructive hover:bg-destructive/10 hover:text-destructive" disabled={unitLocked || unavailable || empty} onClick={run(() => setBulkAction("reset"))}><RotateCcw className="size-4" aria-hidden />Bulk Reset</Button>}
                    {!fgForecastActive && <UnitLockHint locked={unitLocked} stage={unitStage} />}
                </Can>
            </div>
        </div>}
    </>;
    return {runAction, materialActions};
}
