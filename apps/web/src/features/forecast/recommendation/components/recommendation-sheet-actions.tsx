import { Button } from "@/components/ui/button";
import { SheetFooter } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import type { SheetBulkState } from "./recommendation-sheet-rows";

/** A bulk button that explains itself: disabled by `aria-disabled`, so a click or a pointer on it names the reason (DS-G05). */
export function BulkButton({ showCount = true, reject, label, state, variant, onPress, onPoint }: {
    showCount?: boolean;
    reject?: boolean;
    label: string;
    state: SheetBulkState;
    variant: "default" | "outline" | "success" | "destructive";
    onPress: () => void;
    onPoint: () => void;
}) {
    return (
        <Button
            type="button"
            size="sm"
            variant={state.enabled ? variant : "outline"}
            aria-disabled={!state.enabled}
            className={cn(!showCount && "h-11 px-2 text-xs", !state.enabled && "cursor-not-allowed opacity-50", reject && state.enabled && "border-destructive text-destructive hover:bg-destructive/10 hover:text-destructive")}
            onClick={() => { onPoint(); if (state.enabled) onPress(); }}
            onMouseEnter={onPoint}
            onFocus={onPoint}
        >
            {label}{showCount && ` (${state.count})`}
        </Button>
    );
}

type SelectionAction = "approve" | "reject" | "confirmEmpty";

export function RecommendationSelectionFooter({ count, clear, bulk, press, point, reason }: {
    count: number;
    clear: () => void;
    bulk: Record<SelectionAction, SheetBulkState>;
    press: Record<SelectionAction, () => void>;
    point: (action: SelectionAction) => void;
    reason: string | null;
}) {
    const props = (action: SelectionAction) => ({
        state: bulk[action], onPress: press[action], onPoint: () => point(action),
    });
    return (
        <SheetFooter role="group" aria-label="Aksi unit terpilih"
            className={cn("shrink-0 flex-row flex-wrap items-center gap-x-3 gap-y-1 border-t bg-card py-2 max-sm:px-3",
                import.meta.env.DEV && "max-sm:pb-18 sm:pr-18")}>
            {reason && <p role="status" className="w-full text-xs text-muted-foreground">{reason}</p>}
            <div className="mr-auto flex items-center justify-between gap-3 text-xs font-semibold max-sm:w-full">
                <span aria-live="polite">{count} dipilih</span>
                <Button type="button" variant="link" size="sm" className="h-11 px-0 text-xs" disabled={!count} onClick={clear}>Batalkan</Button>
            </div>
            <div className="grid grid-cols-[1.35fr_1fr_1fr] gap-1.5 max-sm:w-full sm:flex [&_button]:min-h-11 [&_button]:h-auto [&_button]:whitespace-normal [&_button]:text-xs max-sm:[&_button]:px-1">
                <BulkButton label="Konfirmasi Kosong" variant="outline" showCount={bulk.confirmEmpty.count > 0} {...props("confirmEmpty")} />
                <BulkButton label="Tolak" variant="outline" reject {...props("reject")} />
                <BulkButton label="Setujui" variant="success" {...props("approve")} />
            </div>
        </SheetFooter>
    );
}
