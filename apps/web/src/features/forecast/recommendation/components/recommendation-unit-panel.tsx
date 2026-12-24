import { useState, type ReactNode } from "react";
import type { QueryRecommendationUnitDTO } from "@erp/shared/forecast/recommendation/recommendation.schema";
import { ApproverBoxes, MakerBox } from "@/components/signature/signature-panel";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { useRecommendationCommandSlot, useRecommendationUnit, type RecommendationCommandSlot } from "../use.recommendation";
import { RecommendationBlockerStrip } from "./recommendation-blocker-strip";
import { recommendationPanelButtons, type NewFlowUnitView, type RecommendationPanelAction, type RecommendationPanelButton } from "./recommendation-unit-actions";
import { RecommendationStagePill } from "./recommendation-stage-pill";
import { RecommendationUnitTabs } from "./recommendation-unit-tabs";
import { TotalPurchaseLink } from "./total-purchase-link";

/** What the host gives to the dialogs of T55 and T56: the unit read, the open action, and the attempt slot that outlives them. */
export interface RecommendationPanelDialogContext {
    /** The dialog that the user opened, or null while every dialog is closed. */
    action: RecommendationPanelAction | null;
    view: NewFlowUnitView;
    /** The attempt slot of the signed hooks (T18). It belongs to the host, never to a dialog (L547). */
    slot: RecommendationCommandSlot;
    onClose: () => void;
}

export interface RecommendationUnitPanelProps {
    unit: QueryRecommendationUnitDTO;
    /** The old signature panel of the screen, for `flow = LEGACY` (BR20). `legacyFinished` hides its approval controls (BR27, AC59). */
    renderLegacy: (legacyFinished: boolean) => ReactNode;
    /** The dialogs of the signed actions. The host stays mounted, so they stay mounted with it. */
    renderDialog?: (context: RecommendationPanelDialogContext) => ReactNode;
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

function NewFlowPanel({ view, unit, onReload, renderDialog }: { view: NewFlowUnitView; unit: QueryRecommendationUnitDTO; onReload: () => void; renderDialog?: RecommendationUnitPanelProps["renderDialog"] }) {
    const { has } = usePermissions();
    const slot = useRecommendationCommandSlot();
    const [action, setAction] = useState<RecommendationPanelAction | null>(null);
    const buttons = recommendationPanelButtons(view, { canSubmit: has(PERMISSIONS.forecastRm.submit), canApprove: has(PERMISSIONS.forecastRm.approve) });
    const maker = view.maker;
    const approver = view.approver;

    return (
        <section aria-label="Rekomendasi unit" className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-semibold text-foreground">{view.label}</h3>
                <RecommendationStagePill stage={view.stage} />
            </div>
            <RecommendationBlockerStrip blockers={view.blockers} rejectNote={view.reject_note} />
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
                <span className="font-medium text-foreground">{view.totals.work_order_count} WO</span>
                <span>Priority {view.totals.priority_count}</span>
                <span>Non-Priority {view.totals.non_priority_count}</span>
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
                    {buttons.map((button) => <PanelButton key={button.action} button={button} onOpen={setAction} />)}
                </div>
            ) : null}
            <RecommendationUnitTabs unit={unit} />
            {renderDialog?.({ action, view, slot, onClose: () => setAction(null) })}
        </section>
    );
}

/**
 * The unit panel host of the three Recommendation screens (ui.md → Unit panel). It reads the unit and picks the flow: a
 * legacy unit renders the old panel of its screen (BR20), a unit of the new flow renders the stage, the strip, the totals,
 * the three boxes, the buttons, and the two tabs. The host stays mounted while the dialogs open and close, so it owns the
 * attempt slot of the signed hooks (T18).
 */
export function RecommendationUnitPanel({ unit, renderLegacy, renderDialog }: RecommendationUnitPanelProps) {
    const query = useRecommendationUnit(unit);
    const view = query.data;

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
    return <NewFlowPanel view={view} unit={unit} onReload={() => void query.refetch()} renderDialog={renderDialog} />;
}
