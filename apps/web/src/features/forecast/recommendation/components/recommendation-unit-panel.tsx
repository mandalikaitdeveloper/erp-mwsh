import { useRef, useState, type ReactNode } from "react";
import { useQueryClient, type QueryKey } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { recommendationUnitKey, type QueryRecommendationUnitDTO, type ResponseRecommendationUnitDTO } from "@erp/shared/forecast/recommendation/recommendation.schema";
import { StagePill } from "@/components/signature/stage-pill";
import { ApproverBoxes, MakerBox, SignatureCardActions, SignatureGrid } from "@/components/signature/signature-panel";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { Skeleton } from "@/components/ui/skeleton";
import { isActAsAtom } from "@/features/auth/auth.store";
import { usePermissions } from "@/features/auth/use.permissions";
import { formatSignOffPeriod } from "@/lib/utils/print-signature";
import { PERMISSIONS } from "@/shared/permissions";
import { recommendationKeys } from "../recommendation.queries";
import { recommendationCommandUnits, useRecommendationUnit, type RecommendationCommandAttempt, type RecommendationCommandSlot } from "../use.recommendation";
import { useRecommendationSlotFamily, type RecommendationSlotFamily } from "../use.recommendation-slots";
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

/** What the host gives to the dialogs of T55 and T56: the unit read, the open action, and the attempt slot that outlives them. */
export interface RecommendationPanelDialogContext {
    responsive?: boolean;
    /** The dialog that the user opened, or null while every dialog is closed. */
    action: RecommendationPanelAction | null;
    /** The unit read of the moment the dialog opened: a later read never changes or removes an open dialog (R1-R1-F2). */
    view: NewFlowUnitView;
    /** The attempt slot of the signed hooks (T18). It belongs to the host, never to a dialog (L547). */
    slot: RecommendationCommandSlot;
    onClose: () => void;
    /** Reads the unit again ("Muat Ulang" of a stale answer). */
    onReload: () => void;
    /** The unit read that stays mounted after the dialog closes. A failed refresh of it is a failed unit read: the panel shows its standard error state (R5-F2). */
    refreshQueryKeys: readonly QueryKey[];
}

export interface RecommendationUnitPanelProps {
    responsive?: boolean;
    unit: QueryRecommendationUnitDTO;
    /** The read-only signature view of the screen, for `flow = LEGACY` (BR12, D15). It has no sign, revoke, or approver control. */
    renderLegacy: (legacyFinished: boolean) => ReactNode;
    /** The dialogs of the signed actions. The host stays mounted, so they stay mounted with it. */
    renderDialog?: (context: RecommendationPanelDialogContext) => ReactNode;
}

/** The dialog the user opened with the unit read of that moment. The panel keeps the last one for "Buka Dialog". */
interface OpenedDialog {
    action: RecommendationPanelAction;
    view: NewFlowUnitView;
}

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
function AttemptNotice({ attempt, unitKey, unit, onOpen }: { attempt: RecommendationCommandAttempt; unitKey: string; unit: NewFlowUnitView["unit"]; onOpen: (action: RecommendationPanelAction, unitKey: string) => void }) {
    if (!ATTEMPT_NOTICE_KINDS.includes(attempt.target.kind)) return null;
    const units = recommendationCommandUnits(attempt.payload);
    if (unitKey !== recommendationUnitKey(unit)) {
        // Only the dialog of its own open recovers the request: this unit keeps its own actions (R1-R2-F4).
        const origin = units[0];
        return (
            <MutationOutcomeNotice
                title={OTHER_UNIT_ATTEMPT_REASON}
                description={origin ? `Kembali ke ${formatSignOffPeriod(origin.month, origin.year)} untuk memeriksa hasilnya.` : undefined}
            />
        );
    }
    return <MutationOutcomeNotice title={ATTEMPT_TITLES[attempt.phase]} actionLabel="Buka Dialog" onAction={() => onOpen(attempt.target.kind, unitKey)} />;
}

/** The label of a finished unit of the old flow: the unit stays as read-only history (BR12, AC10, D15). */
function LegacyFlowLabel() {
    return <Badge variant="outline" className="text-muted-foreground">Alur lama</Badge>;
}

interface UnitLayoutProps {
    view: ResponseRecommendationUnitDTO;
    unit: QueryRecommendationUnitDTO;
    responsive?: boolean;
    readStale: boolean;
    onReload: () => void;
    notices?: ReactNode;
    children: ReactNode;
}

function UnitLayout({ view, unit, responsive, readStale, onReload, notices, children }: UnitLayoutProps) {
    return (
        <section aria-label="Rekomendasi unit" className={responsive ? "min-w-0 rounded-md border bg-card" : "flex flex-col gap-3"}>
            <div className={responsive ? "grid min-w-0 grid-cols-1 items-center gap-3 p-4 lg:grid-cols-[minmax(0,1fr)_auto]" : "contents"}>
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <h3 className="text-sm font-semibold text-foreground [overflow-wrap:anywhere]">{view.label}</h3>
                    {view.flow === "LEGACY" ? <StagePill stage={view.stage} /> : <RecommendationStagePill responsive={responsive} stage={view.stage} />}
                    {view.flow === "LEGACY" && view.legacy_finished ? <LegacyFlowLabel /> : null}
                </div>
                <div className={responsive ? "col-span-full grid min-w-0 grid-cols-1 gap-2 [overflow-wrap:anywhere]" : "contents"}>
                    {readStale && (
                        <MutationOutcomeNotice title="Data terbaru gagal dimuat" description="Angka dan tombol di bawah memakai data lama." actionLabel="Coba Lagi" onAction={onReload} />
                    )}
                    {notices}
                    <RecommendationBlockerStrip blockers={view.blockers} rejectNote={view.reject_note} />
                    <div className={responsive ? "flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground" : "flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground"}>
                        <span className="font-medium text-foreground">{view.totals.work_order_count} WO</span>
                        <span>{responsive ? "Prioritas" : "Priority"} {view.totals.priority_count}</span>
                        <span>{responsive ? "Nonprioritas" : "Non-Priority"} {view.totals.non_priority_count}</span>
                        {readStale && <span className="text-xs">(data lama)</span>}
                    </div>
                </div>
                {children}
            </div>
            <RecommendationUnitTabs key={responsive ? recommendationUnitKey(unit) : undefined} responsive={responsive} unit={unit} />
        </section>
    );
}

interface NewFlowPanelProps {
    responsive?: boolean;
    view: NewFlowUnitView;
    unit: QueryRecommendationUnitDTO;
    slots: RecommendationSlotFamily;
    lastOpened: { current: Map<string, OpenedDialog> };
    /** The last read failed after an earlier answer: the numbers are old and the actions wait (FD05, FU04). */
    readStale: boolean;
    onReload: () => void;
    renderDialog?: RecommendationUnitPanelProps["renderDialog"];
}

/** The unit identity of a dialog: the fields of the read of its open, which may not be the unit on screen now (R1-R2-F3). */
const dialogUnitOf = ({ kind, key, month, year }: NewFlowUnitView["unit"]): QueryRecommendationUnitDTO => ({ kind, key, month, year });

function NewFlowPanel({ responsive, view, unit, slots, lastOpened, readStale, onReload, renderDialog }: NewFlowPanelProps) {
    const { has } = usePermissions();
    const actAs = useAtomValue(isActAsAtom);
    const queryClient = useQueryClient();
    const [opened, setOpened] = useState<OpenedDialog | null>(null);
    // "Periksa Data", "Muat Ulang", and the refresh after a replay follow the unit of the open dialog (R1-R2-F3).
    // A failed refresh is a failed read of that unit query: the panel of that unit shows the standard error state (R5-F2, R5-F3).
    const dialogUnit = dialogUnitOf(opened?.view.unit ?? view.unit);
    const dialogUnitKey = recommendationKeys.unit(dialogUnit);
    const reloadDialogUnit = () => void queryClient.refetchQueries({ queryKey: dialogUnitKey });
    // A request holds only the actions of its own unit: each unit has its own slot, so no count of held requests limits another unit (S1-R3-F2).
    const unitKey = recommendationUnitKey(view.unit);
    const buttons = recommendationPanelButtons(view, {
        canSubmit: has(PERMISSIONS.forecastRm.submit),
        canApprove: has(PERMISSIONS.forecastRm.approve),
        actAs, readStale,
    });
    const maker = view.maker;
    const approver = view.approver;
    // A new open takes the latest read; "Buka Dialog" restores the read of the first open, so the held attempt keeps its identity.
    const openAction = (action: RecommendationPanelAction) => {
        const next = { action, view };
        lastOpened.current.set(unitKey, next);
        setOpened(next);
    };
    const reopen = (action: RecommendationPanelAction, heldUnitKey: string) => {
        const last = lastOpened.current.get(heldUnitKey);
        setOpened(last && last.action === action ? last : { action, view });
    };
    const dialogSlot = slots.slotFor(opened ? recommendationUnitKey(opened.view.unit) : unitKey);

    const controls = buttons.map((button) => (
        <PanelButton key={button.action} button={button} onOpen={openAction} />
    ));

    return (
        <>
            <UnitLayout view={view} unit={unit} responsive={responsive} readStale={readStale} onReload={onReload}
                notices={opened === null && slots.held().map(({ unitKey: heldKey, attempt }) => (
                    <AttemptNotice key={heldKey} attempt={attempt} unitKey={heldKey} unit={view.unit} onOpen={reopen} />
                ))}>
                <SignatureGrid compact={responsive}>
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
                </SignatureGrid>
                {approver?.is_empty_confirmation ? <p className="col-span-full text-xs font-medium text-muted-foreground">Kosong dikonfirmasi</p> : null}
                {buttons.length > 0 && (responsive
                    ? <SignatureCardActions header={buttons.length === 1 && !buttons[0]?.reason}>{controls}</SignatureCardActions>
                    : <div className="flex flex-wrap items-start gap-2">{controls}</div>)}
            </UnitLayout>
            {renderDialog?.({
                responsive, action: opened?.action ?? null, view: opened?.view ?? view, slot: dialogSlot, onClose: () => setOpened(null), onReload: reloadDialogUnit,
                refreshQueryKeys: [dialogUnitKey],
            })}
        </>
    );
}

/**
 * The unit panel host of the three Recommendation screens (ui.md → Unit panel). It reads the unit and picks the flow: a
 * legacy unit renders the old panel of its screen (BR20), a unit of the new flow renders the stage, the strip, the totals,
 * the three boxes, the buttons, and the two tabs. The host stays mounted while the dialogs open and close and while the
 * period changes, so it owns the attempt slot of the signed hooks (T18).
 */
export function RecommendationUnitPanel({ responsive, unit, renderLegacy, renderDialog }: RecommendationUnitPanelProps) {
    const query = useRecommendationUnit(unit);
    // Each unit with a request in flight has its own slot, whatever the number of units (S1-R3-F2).
    const slots = useRecommendationSlotFamily();
    const lastOpened = useRef(new Map<string, OpenedDialog>());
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
        if (responsive && unit.kind === "RM_GROUP") {
            return (
                <UnitLayout view={view} unit={unit} responsive readStale={readStale} onReload={() => query.refetch()}>
                    {renderLegacy(finished)}
                </UnitLayout>
            );
        }
        return (
            <>
                {finished ? <LegacyFlowLabel /> : null}
                {finished ? <RecommendationBlockerStrip blockers={view.blockers.filter((blocker) => blocker.cause === "LEGACY_FINISHED")} rejectNote={null} /> : null}
                {renderLegacy(finished)}
            </>
        );
    }
    return (
        <NewFlowPanel
            responsive={responsive} view={view} unit={unit} slots={slots} lastOpened={lastOpened} readStale={readStale}
            onReload={() => query.refetch()} renderDialog={renderDialog}
        />
    );
}
