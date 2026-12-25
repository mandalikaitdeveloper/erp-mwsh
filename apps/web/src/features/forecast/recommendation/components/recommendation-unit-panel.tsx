import { useRef, useState, type ReactNode } from "react";
import { useQueryClient, type QueryKey } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { recommendationUnitKey, type QueryRecommendationUnitDTO } from "@erp/shared/forecast/recommendation/recommendation.schema";
import { ApproverBoxes, MakerBox } from "@/components/signature/signature-panel";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { Skeleton } from "@/components/ui/skeleton";
import { isActAsAtom } from "@/features/auth/auth.store";
import { usePermissions } from "@/features/auth/use.permissions";
import { formatSignOffPeriod } from "@/lib/utils/print-signature";
import { PERMISSIONS } from "@/shared/permissions";
import { recommendationKeys } from "../recommendation.queries";
import { recommendationCommandUnits, useRecommendationCommandSlot, useRecommendationUnit, type RecommendationCommandSlot } from "../use.recommendation";
import { RecommendationBlockerStrip } from "./recommendation-blocker-strip";
import {
    OTHER_UNIT_ATTEMPT_REASON,
    recommendationPanelButtons,
    type NewFlowUnitView,
    type RecommendationPanelAction,
    type RecommendationPanelButton,
} from "./recommendation-unit-actions";
import { RecommendationStagePill } from "./recommendation-stage-pill";
import { UNCERTAIN_TITLE } from "./recommendation-result";
import { RecommendationUnitTabs } from "./recommendation-unit-tabs";
import { TotalPurchaseLink } from "./total-purchase-link";

/** What the host gives to the dialogs of T55 and T56: the unit read, the open action, and the attempt slot that outlives them. */
export interface RecommendationPanelDialogContext {
    /** The dialog that the user opened, or null while every dialog is closed. */
    action: RecommendationPanelAction | null;
    /** The unit read of the moment the dialog opened: a later read never changes or removes an open dialog (R1-R1-F2). */
    view: NewFlowUnitView;
    /** The attempt slot of the signed hooks (T18). It belongs to the host, never to a dialog (L547). */
    slot: RecommendationCommandSlot;
    onClose: () => void;
    /** Reads the unit again ("Muat Ulang" of a stale answer). */
    onReload: () => void;
    /** The unit read that stays mounted after the dialog closes: a failed refresh of it makes the saved-but-stale notice (FQ08). */
    refreshQueryKeys: readonly QueryKey[];
    onRefreshResult: (fresh: boolean) => void;
    /** True after a commit whose refresh failed. The open dialog shows the notice, and the panel shows it once no dialog is open. */
    savedStale: boolean;
    onRetryRefresh: () => void;
}

export interface RecommendationUnitPanelProps {
    unit: QueryRecommendationUnitDTO;
    /** The old signature panel of the screen, for `flow = LEGACY` (BR20). `legacyFinished` hides its approval controls (BR27, AC59). */
    renderLegacy: (legacyFinished: boolean) => ReactNode;
    /** The dialogs of the signed actions. The host stays mounted, so they stay mounted with it. */
    renderDialog?: (context: RecommendationPanelDialogContext) => ReactNode;
}

/** The dialog the user opened with the unit read of that moment. The panel keeps the last one for "Buka Dialog". */
interface OpenedDialog {
    action: RecommendationPanelAction;
    view: NewFlowUnitView;
    /** The slot of the pool that this open uses: a request of another unit holds another slot (R1-R2-F4). */
    slotIndex: number;
}

/** The slots of the host: one command at a time for each, and a unit uses the slot that holds its request. */
const SLOT_POOL_SIZE = 3;

const attemptTouchesUnit = (slot: RecommendationCommandSlot, unit: NewFlowUnitView["unit"]): boolean =>
    slot.attempt !== null && recommendationCommandUnits(slot.attempt.payload).some((candidate) => recommendationUnitKey(candidate) === recommendationUnitKey(unit));

/** The slot for a unit: the one that holds its request, else the first free one, else none (every slot waits for another unit). */
const slotIndexFor = (slots: readonly RecommendationCommandSlot[], unit: NewFlowUnitView["unit"]): number => {
    const own = slots.findIndex((slot) => attemptTouchesUnit(slot, unit));
    return own >= 0 ? own : slots.findIndex((slot) => slot.attempt === null);
};

function PanelSkeleton() {
    return (
        <div aria-label="Memuat rekomendasi" aria-busy="true" className="grid gap-3 sm:grid-cols-3">
            <Skeleton className="h-28 w-full" />
            <Skeleton className="h-28 w-full" />
            <Skeleton className="h-28 w-full" />
        </div>
    );
}

function PanelButton({ button, onOpen }: { button: RecommendationPanelButton; onOpen: (action: RecommendationPanelAction) => void }) {
    const reasonId = `recommendation-reason-${button.action}`;
    return (
        <div className="flex flex-col gap-1">
            <Button
                type="button"
                variant={button.variant}
                size="sm"
                disabled={Boolean(button.reason)}
                aria-describedby={button.reason ? reasonId : undefined}
                onClick={() => onOpen(button.action)}
            >
                {button.label}
            </Button>
            {button.reason ? <span id={reasonId} className="text-xs text-muted-foreground">{button.reason}</span> : null}
        </div>
    );
}

// The actions whose dialog the panel opens: the four signed actions of T55 and "Setujui" of T56 (one unit, scope "selection").
const ATTEMPT_NOTICE_KINDS: readonly RecommendationPanelAction[] = ["submit", "revise", "reject", "confirm-empty", "approve"];

const ATTEMPT_TITLES = {
    sending: "Permintaan sedang dikirim",
    uncertain: UNCERTAIN_TITLE,
    failed: "Permintaan ditolak server",
} as const;

/**
 * A request whose dialog is gone leaves its outcome on the panel (FQ08, L547): the slot of the panel still holds the
 * attempt, and "Buka Dialog" opens the dialog of its action again over that attempt. The slot outlives a change of
 * period, so a request of another unit is named here with its month and holds the actions until it has an answer (R1-R1-F3).
 */
function AttemptNotice({ slot, slotIndex, unit, onOpen }: { slot: RecommendationCommandSlot; slotIndex: number; unit: NewFlowUnitView["unit"]; onOpen: (action: RecommendationPanelAction, slotIndex: number) => void }) {
    const attempt = slot.attempt;
    if (!attempt || !ATTEMPT_NOTICE_KINDS.includes(attempt.target.kind)) return null;
    const units = recommendationCommandUnits(attempt.payload);
    if (!attemptTouchesUnit(slot, unit)) {
        // Only the dialog of its own open recovers the request: this unit keeps its own actions (R1-R2-F4).
        const origin = units[0];
        return (
            <MutationOutcomeNotice
                title={OTHER_UNIT_ATTEMPT_REASON}
                description={origin ? `Kembali ke ${formatSignOffPeriod(origin.month, origin.year)} untuk memeriksa hasilnya.` : undefined}
            />
        );
    }
    return <MutationOutcomeNotice title={ATTEMPT_TITLES[attempt.phase]} actionLabel="Buka Dialog" onAction={() => onOpen(attempt.target.kind, slotIndex)} />;
}

interface NewFlowPanelProps {
    view: NewFlowUnitView;
    unit: QueryRecommendationUnitDTO;
    slots: readonly RecommendationCommandSlot[];
    lastOpened: { current: Array<OpenedDialog | null> };
    /** The last read failed after an earlier answer: the numbers are old and the actions wait (FD05, FU04). */
    readStale: boolean;
    onReload: () => void;
    renderDialog?: RecommendationUnitPanelProps["renderDialog"];
}

/** The unit identity of a dialog: the fields of the read of its open, which may not be the unit on screen now (R1-R2-F3). */
const dialogUnitOf = ({ kind, key, month, year }: NewFlowUnitView["unit"]): QueryRecommendationUnitDTO => ({ kind, key, month, year });

function NewFlowPanel({ view, unit, slots, lastOpened, readStale, onReload, renderDialog }: NewFlowPanelProps) {
    const { has } = usePermissions();
    const actAs = useAtomValue(isActAsAtom);
    const queryClient = useQueryClient();
    const [opened, setOpened] = useState<OpenedDialog | null>(null);
    const [savedStale, setSavedStale] = useState(false);
    // "Periksa Data", "Muat Ulang", and the refresh after a replay follow the unit of the dialog, never the unit now on screen.
    const dialogUnit = dialogUnitOf(opened?.view.unit ?? view.unit);
    const dialogUnitKey = recommendationKeys.unit(dialogUnit);
    const reloadDialogUnit = () => void queryClient.refetchQueries({ queryKey: dialogUnitKey });
    const retryRefresh = () => void queryClient.refetchQueries({ queryKey: dialogUnitKey }).then(() => setSavedStale(queryClient.getQueryState(dialogUnitKey)?.status === "error"));
    // Only a pool that every request of another unit fills holds this unit's actions; one slot of another unit holds nothing of it.
    const ownSlotIndex = slotIndexFor(slots, view.unit);
    const buttons = recommendationPanelButtons(view, {
        canSubmit: has(PERMISSIONS.forecastRm.submit),
        canApprove: has(PERMISSIONS.forecastRm.approve),
        actAs, readStale, otherUnitAttempt: ownSlotIndex < 0,
    });
    const maker = view.maker;
    const approver = view.approver;
    // A new open takes the latest read; "Buka Dialog" restores the read of the first open, so the held attempt keeps its identity.
    const openAction = (action: RecommendationPanelAction) => {
        const next = { action, view, slotIndex: ownSlotIndex };
        lastOpened.current[ownSlotIndex] = next;
        setOpened(next);
    };
    const reopen = (action: RecommendationPanelAction, slotIndex: number) => {
        const last = lastOpened.current[slotIndex];
        setOpened(last && last.action === action ? last : { action, view, slotIndex });
    };
    const dialogSlot = slots[opened?.slotIndex ?? Math.max(0, ownSlotIndex)]!;

    return (
        <section aria-label="Rekomendasi unit" className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-semibold text-foreground">{view.label}</h3>
                <RecommendationStagePill stage={view.stage} />
            </div>
            {readStale && !savedStale && (
                <MutationOutcomeNotice title="Data terbaru gagal dimuat" description="Angka dan tombol di bawah memakai data lama." actionLabel="Coba Lagi" onAction={onReload} />
            )}
            {savedStale && opened === null && (
                <MutationOutcomeNotice title="Tersimpan, tetapi data gagal dimuat ulang" actionLabel="Coba Lagi" onAction={retryRefresh} />
            )}
            {opened === null && slots.map((slot, index) => <AttemptNotice key={index} slot={slot} slotIndex={index} unit={view.unit} onOpen={reopen} />)}
            <RecommendationBlockerStrip blockers={view.blockers} rejectNote={view.reject_note} />
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
                <span className="font-medium text-foreground">{view.totals.work_order_count} WO</span>
                <span>Priority {view.totals.priority_count}</span>
                <span>Non-Priority {view.totals.non_priority_count}</span>
                {readStale && <span className="text-xs">(data lama)</span>}
                <TotalPurchaseLink unit={view.unit} />
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
                <MakerBox
                    view={maker
                        ? { status: "VALID", signer_name: maker.signer_name, signer_email: maker.signer_email, signature_url: maker.signature_url, signed_at: maker.signed_at }
                        : { status: "UNSIGNED", signer_name: null, signature_url: null, signed_at: null }}
                    onImageRefetch={onReload}
                />
                <ApproverBoxes
                    approverSignOff={approver ? { signer_name: approver.signer_name, signature_url: approver.signature_url, signed_at: approver.signed_at } : null}
                    onImageRefetch={onReload}
                />
            </div>
            {approver?.is_empty_confirmation ? <p className="text-xs font-medium text-muted-foreground">Kosong dikonfirmasi</p> : null}
            {buttons.length > 0 ? (
                <div className="flex flex-wrap items-start gap-2">
                    {buttons.map((button) => <PanelButton key={button.action} button={button} onOpen={openAction} />)}
                </div>
            ) : null}
            <RecommendationUnitTabs unit={unit} />
            {renderDialog?.({
                action: opened?.action ?? null, view: opened?.view ?? view, slot: dialogSlot, onClose: () => setOpened(null), onReload: reloadDialogUnit,
                refreshQueryKeys: [dialogUnitKey],
                onRefreshResult: (fresh) => setSavedStale(!fresh),
                savedStale, onRetryRefresh: retryRefresh,
            })}
        </section>
    );
}

/**
 * The unit panel host of the three Recommendation screens (ui.md → Unit panel). It reads the unit and picks the flow: a
 * legacy unit renders the old panel of its screen (BR20), a unit of the new flow renders the stage, the strip, the totals,
 * the three boxes, the buttons, and the two tabs. The host stays mounted while the dialogs open and close and while the
 * period changes, so it owns the attempt slot of the signed hooks (T18).
 */
export function RecommendationUnitPanel({ unit, renderLegacy, renderDialog }: RecommendationUnitPanelProps) {
    const query = useRecommendationUnit(unit);
    // A fixed pool (hooks cannot be counted at run time): each unit with a request in flight uses its own slot.
    const slots = [useRecommendationCommandSlot(), useRecommendationCommandSlot(), useRecommendationCommandSlot()];
    const lastOpened = useRef<Array<OpenedDialog | null>>(Array.from({ length: SLOT_POOL_SIZE }, () => null));
    const view = query.data;
    // A failed read after an answer keeps the old data: the screen says so and holds the actions (FD05).
    const readStale = query.isError && view !== undefined;

    if (query.isError && !view) {
        return (
            <Alert variant="destructive">
                <AlertDescription className="flex items-center justify-between gap-3">
                    <span>Rekomendasi tidak dapat dimuat</span>
                    <Button type="button" variant="outline" size="sm" onClick={() => void query.refetch()}>Coba Lagi</Button>
                </AlertDescription>
            </Alert>
        );
    }
    if (!view) return <PanelSkeleton />;
    if (view.flow === "LEGACY") {
        const finished = view.legacy_finished;
        return (
            <>
                {finished ? <RecommendationBlockerStrip blockers={view.blockers.filter((blocker) => blocker.cause === "LEGACY_FINISHED")} rejectNote={null} /> : null}
                {renderLegacy(finished)}
            </>
        );
    }
    return (
        <NewFlowPanel
            view={view} unit={unit} slots={slots} lastOpened={lastOpened} readStale={readStale}
            onReload={() => void query.refetch()} renderDialog={renderDialog}
        />
    );
}
