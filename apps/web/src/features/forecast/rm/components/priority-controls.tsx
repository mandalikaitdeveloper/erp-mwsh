import { createContext, useContext, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useSetAtom } from "jotai";
import { cn } from "@/lib/utils";
import { RECOMMENDATION_MAX_PRIORITY_ROWS } from "@erp/shared/forecast/recommendation/recommendation.schema";
import { ChevronDown, Flag, MoreHorizontal } from "lucide-react";
import type { ResponseRecommendationUnitDTO, RecommendationUnitDTO } from "@erp/shared/forecast/recommendation/recommendation.schema";
import { Button } from "@/components/ui/button";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSub,
    DropdownMenuSubContent,
    DropdownMenuSubTrigger,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SelectFilter } from "@/components/ui/form/select";
import { Label } from "@/components/ui/label";
import { StatusPill } from "@/components/ui/status-pill";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { isUnitLocked } from "@/components/signature/unit-stage";
import { errorAtom, notificationAtom } from "@/shared/store";
import { recommendationErrorMessage } from "@/features/forecast/recommendation/recommendation.errors";
import { useActionRecommendationPriority, useRecommendationUnit } from "@/features/forecast/recommendation/use.recommendation";
import { RM_PRIORITY_LABELS, PRIORITY_LABELS, PRIORITY_OPTIONS, PRIORITY_REASONS, type WorkOrderPriority } from "./priority-labels";

/** The unit stages whose WOs the PPIC may change (BR3). Any other stage of the new flow is locked. */
const EDITABLE_STAGES: readonly string[] = ["DRAFT", "REVISION_REQUIRED", "CONFIRMED_EMPTY"];

export type PriorityGate = { allowed: true } | { allowed: false; reason: string };

/** UX only: the server answers 409 `RECOMMENDATION_LOCKED` or `RECOMMENDATION_LEGACY_UNIT` (api.md → Errors). */
export function priorityGate(unit: ResponseRecommendationUnitDTO | undefined): PriorityGate {
    if (!unit) return { allowed: false, reason: PRIORITY_REASONS.loading };
    if (unit.flow === "LEGACY") return { allowed: false, reason: PRIORITY_REASONS.legacy };
    return EDITABLE_STAGES.includes(unit.stage) ? { allowed: true } : { allowed: false, reason: PRIORITY_REASONS.submitted };
}

/**
 * The reason that disables "Reset" or "Hapus" of a WO (BR16, BR22, DS-G05): the WO holds an allocation, or the maker has
 * signed the unit. UX only: the server answers 409. A unit that is not read yet leaves the item live; the server decides.
 */
export function workOrderWriteReason(unit: ResponseRecommendationUnitDTO | undefined, hasAllocation: boolean | undefined): string | undefined {
    if (hasAllocation) return PRIORITY_REASONS.allocated;
    return isUnitLocked(unit?.stage) ? PRIORITY_REASONS.submitted : undefined;
}

/** The Priority of a row: the label, or "–" when the row has no WO (ui.md → Table columns and row actions). */
export function PriorityCell({ priority, responsive }: { responsive?: boolean; priority: WorkOrderPriority | null | undefined }) {
    if (!priority) return <span className="text-sm text-muted-foreground">–</span>;
    return (
        <StatusPill className={priority === "PRIORITY" ? "border-warning/25 bg-warning/10 text-warning" : "border-border bg-muted text-muted-foreground"}>
            {(responsive ? RM_PRIORITY_LABELS : PRIORITY_LABELS)[priority]}
        </StatusPill>
    );
}

/** The filter "Priority" of a list screen: the value comes from the URL, a change goes back to page 1 (FD04). */
export function PriorityFilter({ value, onChange, responsive }: { responsive?: boolean; value: WorkOrderPriority | undefined; onChange: (next: WorkOrderPriority | undefined) => void }) {
    return (
        <div className="w-full">
            <Label className="mb-1 block uppercase text-[10px] font-extrabold text-muted-foreground">{responsive ? "Prioritas" : "Priority"}</Label>
            <SelectFilter
                aria-label={responsive ? "Filter Prioritas" : "Filter Priority"}
                value={value}
                options={responsive ? PRIORITY_OPTIONS.map(({ value }) => ({ value, label: RM_PRIORITY_LABELS[value] })) : PRIORITY_OPTIONS}
                placeholder="Semua"
                onChange={(next) => onChange(next as WorkOrderPriority)}
                onReset={() => onChange(undefined)}
            />
        </div>
    );
}

/** One WO of the unit with the version the user read (the guard of the write, api.md:77). */
export interface PriorityTarget {
    work_order_id: number;
    expected_version: number;
}

/** The state of the unit that a menu item can read: the unit read the menu already holds (undefined while it loads). */
export interface PriorityMenuContext {
    unit: ResponseRecommendationUnitDTO | undefined;
}

interface PriorityMenuProps {
    unit: RecommendationUnitDTO;
    /** The WOs to change. A row without a WO is left out by the caller. */
    targets: readonly PriorityTarget[];
    /** `row` is the row menu, `bulk` the selection menu "Aksi". */
    variant: "row" | "bulk";
    /** The label of the trigger for a screen reader, for example the SKU of the row. */
    subject?: string;
    /**
     * More items of the same menu, rendered after "Atur Priority". They follow their own permission, never the Priority
     * key (FS01): the caller passes them only when the user may use them, and a function reads the unit gate (T61 r1, R1-R1-F6).
     */
    children?: ReactNode | ((context: PriorityMenuContext) => ReactNode);
    /** Refresh after the write, for the caller that keeps its own selection (a bulk menu clears it). */
    onDone?: () => void;
    /** Selected rows of other pages that this action leaves out: the targets are the WOs of the page on screen (R1-R1-F8). */
    offPageCount?: number;
    /** Selected rows on the page that have no WO: the action skips them (R1-R2-F5). */
    noWorkOrderCount?: number;
}

/**
 * "Atur Priority" in the row menu and in the selection menu "Aksi" (ui.md:29, :141-142). It saves at once: no field and no
 * dialog. The request names the unit and the WOs of that unit only (AB7). The server is the authority; the gate only
 * disables the item with its reason (DS-G05).
 */
export function PriorityMenu(props: PriorityMenuProps) {
    const { has } = usePermissions();
    const canPriority = has(PERMISSIONS.forecastRm.submit);
    // The gate sits above the hooks, so a reader with no item to show sends no unit read for the menu.
    if (!canPriority && !props.children) return null;
    return <PriorityMenuBody {...props} canPriority={canPriority} />;
}

function PriorityMenuBody({ unit, targets, variant, subject, children, onDone, offPageCount = 0, noWorkOrderCount = 0, canPriority }: PriorityMenuProps & { canPriority: boolean }) {
    // Every partial run names the WO count that it changes and what it skips, before it runs (DS-G05, R1-R2-F5).
    const skippedNote = offPageCount > 0 || noWorkOrderCount > 0
        ? [
            `Hanya ${targets.length} WO yang diubah.`,
            noWorkOrderCount > 0 ? `${noWorkOrderCount} pilihan tanpa WO dilewati.` : null,
            offPageCount > 0 ? `${offPageCount} pilihan di halaman lain tidak ikut.` : null,
        ].filter(Boolean).join(" ")
        : null;
    const setError = useSetAtom(errorAtom);
    const setNotification = useSetAtom(notificationAtom);
    const unitRead = useRecommendationUnit(unit).data;
    const gate = priorityGate(unitRead);
    const save = useActionRecommendationPriority();
    const none = targets.length === 0;
    const disabledReason = !gate.allowed ? gate.reason : none ? "Pilih baris yang punya WO" : undefined;

    const apply = (priority: WorkOrderPriority) => {
        if (disabledReason || save.isPending) return;
        save.mutate(
            { unit, rows: targets.map((target) => ({ ...target })), priority },
            {
                onSuccess: (result) => {
                    setNotification({ title: "Priority", message: `${result.updated_count} WO diubah menjadi ${PRIORITY_LABELS[priority]}` });
                    onDone?.();
                },
                onError: (error) => setError({ message: recommendationErrorMessage(error, "priority") }),
            },
        );
    };

    return (
        <>
            <DropdownMenu>
                <DropdownMenuTrigger asChild>
                    {variant === "bulk" ? (
                        <Button size="sm" variant="outline" aria-label="Aksi">
                            Aksi
                        </Button>
                    ) : (
                        <Button size="icon" variant="ghost" className="size-8" aria-label={`Aksi ${subject ?? "baris"}`}>
                            <MoreHorizontal className="size-4" aria-hidden />
                        </Button>
                    )}
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                    {canPriority && (
                        <DropdownMenuSub>
                            <DropdownMenuSubTrigger disabled={Boolean(disabledReason) || save.isPending}>
                                <span className="flex flex-col">
                                    <span>Atur Priority</span>
                                    {disabledReason && <span className="text-xs text-muted-foreground">{disabledReason}</span>}
                                </span>
                            </DropdownMenuSubTrigger>
                            <DropdownMenuSubContent>
                                {PRIORITY_OPTIONS.map((option) => (
                                    <DropdownMenuItem key={option.value} onSelect={() => apply(option.value)}>
                                        {option.label}
                                    </DropdownMenuItem>
                                ))}
                            </DropdownMenuSubContent>
                        </DropdownMenuSub>
                    )}
                    {canPriority && skippedNote !== null && (
                        <p className="px-2 py-1.5 text-xs text-muted-foreground">{skippedNote}</p>
                    )}
                    {typeof children === "function" ? children({ unit: unitRead }) : children}
                </DropdownMenuContent>
            </DropdownMenu>
        </>
    );
}

/** A menu item that stays disabled with its reason on the same item (DS-G05); `reason` undefined makes it live. */
export function ReasonMenuItem({ label, reason, onSelect }: { label: string; reason?: string; onSelect: () => void }) {
    return (
        <DropdownMenuItem disabled={Boolean(reason)} onSelect={onSelect}>
            <span className="flex flex-col">
                <span>{label}</span>
                {reason && <span className="text-xs text-muted-foreground">{reason}</span>}
            </span>
        </DropdownMenuItem>
    );
}

/** The list stays mounted while a menu, row, card or item sheet can disappear during a write. */
export function useRmPriority(unit: RecommendationUnitDTO | null, read: ResponseRecommendationUnitDTO | undefined,
    scope: string, refresh: () => Promise<boolean>) {
    const { has } = usePermissions();
    const save = useActionRecommendationPriority();
    const notify = useSetAtom(notificationAtom);
    const error = useSetAtom(errorAtom);
    const active = useRef(scope);
    const sending = useRef(false);
    const [blocked, setBlocked] = useState<string>();
    const [checking, setChecking] = useState(false);
    useLayoutEffect(() => {
        active.current = scope;
        return () => { active.current = ""; };
    }, [scope]);
    const gate = priorityGate(read);
    const allowed = has(PERMISSIONS.forecastRm.submit);
    const reason = !gate.allowed ? gate.reason : blocked === scope ? "Muat ulang data WO" : undefined;
    const pending = save.isPending || checking;
    async function reload() {
        setChecking(true);
        try {
            if (await refresh() && active.current === scope) setBlocked(undefined);
        } finally { setChecking(false); }
    }
    function apply(rows: readonly PriorityTarget[], priority: WorkOrderPriority, onSuccess?: () => void) {
        if (!allowed || !unit || reason || pending || sending.current || active.current !== scope ||
            !rows.length || rows.length > RECOMMENDATION_MAX_PRIORITY_ROWS) return;
        sending.current = true;
        save.mutate({ unit, rows: [...rows], priority }, {
            onSuccess: result => {
                if (active.current !== scope) return;
                notify({ title: "Prioritas", message: `${result.updated_count} WO diubah menjadi ${RM_PRIORITY_LABELS[priority]}` });
                onSuccess?.();
            },
            onError: async failure => {
                if (active.current !== scope) return;
                error({message: recommendationErrorMessage(failure, "priority")});
                if (failure.status === 409 || failure.status === 404) {
                    setBlocked(scope);
                    await reload();
                }
            },
            onSettled: () => { sending.current = false; },
        });
    }
    return { allowed, reason, pending, apply, retry: blocked === scope ? reload : undefined };
}

export type RmPriority = ReturnType<typeof useRmPriority>;

export function priorityReason(action: RmPriority, count: number) {
    if (count > RECOMMENDATION_MAX_PRIORITY_ROWS) return "Maksimal 500 WO sekali ubah";
    if (!count) return "Pilih baris yang punya WO";
    return action.reason;
}

export const PriorityContext = createContext<RmPriority | undefined>(undefined);

export function DirectPriority({action: supplied, subject, priority, targets}: {
    action?: RmPriority; subject: string; priority: WorkOrderPriority | null | undefined; targets: PriorityTarget[];
}) {
    const [opened, setOpened] = useState<string>();
    const snapshot = JSON.stringify(targets);
    const inherited = useContext(PriorityContext);
    const action = supplied ?? inherited;
    if (!action?.allowed) return <PriorityCell responsive priority={priority} />;
    const reason = priorityReason(action, targets.length);
    return <><DropdownMenu open={!reason && !action.pending && opened === snapshot} onOpenChange={show => setOpened(show ? snapshot : undefined)}>
        <DropdownMenuTrigger asChild>
            <Button type="button" size="sm" variant="outline" aria-label={`Prioritas ${subject}`}
                disabled={!!reason || action.pending}
                className={cn("h-11 justify-between gap-1 px-2 text-xs lg:h-8", priority === "PRIORITY" && "border-warning/40 bg-warning/10 text-warning")}>
                {priority === "PRIORITY" && <Flag aria-hidden className="size-3 fill-current" />}
                {priority ? RM_PRIORITY_LABELS[priority] : "Tanpa WO"}<ChevronDown aria-hidden className="size-3"/>
            </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
            {PRIORITY_OPTIONS.map(option => <DropdownMenuItem key={option.value}
                onSelect={() => action.apply(targets,option.value)}>{RM_PRIORITY_LABELS[option.value]}</DropdownMenuItem>)}
        </DropdownMenuContent>
    </DropdownMenu>
    {reason && <span className="block max-w-32 whitespace-normal text-[10px] text-muted-foreground">{reason}</span>}</>;
}
