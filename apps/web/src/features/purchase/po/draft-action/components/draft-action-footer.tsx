import { useState, type ReactNode } from "react";
import { TriangleAlert } from "lucide-react";
import type { PoActionBlockerDTO } from "@erp/shared/purchase/po/po-action.schema";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { BlockerStrip } from "@/components/ui/blocker-strip";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { Skeleton } from "@/components/ui/skeleton";
import { blockerStripItems } from "@/features/purchase/po/draft-action/blocker-rows";

interface DraftActionFooterProps {
    /** Refusing causes of the preview or of a 422. One of them disables the primary action (ui.md U7, U9). */
    blockers: readonly PoActionBlockerDTO[];
    /** Causes that do not block (a missing supplier price, a currency adjustment). */
    warnings: readonly PoActionBlockerDTO[];
    /** The reason field of the action (BR15, BR21), as the page builds it. */
    reasonSlot?: ReactNode;
    /** A reason of the page itself, such as "Isi jumlah di minimal satu bagian". A text here also disables the primary action. */
    disabledReason?: string | null;
    /** The preview reloads: the action waits for its answer. */
    previewLoading?: boolean;
    /** The one primary action of the page (DS-B01). */
    primary: { label: string; pendingLabel: string; onClick: () => void; pending?: boolean; hidden?: boolean };
    /**
     * The one Batal of the page (ui.md Batal; DS-B01 ghost). Unchanged, it calls `onLeave`. Changed, it asks "Buang perubahan?".
     * While an answer is lost (`uncertain`), it asks "Tutup tanpa memastikan status?" and calls `onDiscardKey` on confirm: a
     * `false` answer (a send still runs) keeps the page (FS12).
     */
    cancel?: {
        dirty: boolean;
        uncertain: boolean;
        onLeave: () => void;
        onDiscardKey?: () => boolean;
        /** A request runs: Batal waits. */
        disabled?: boolean;
    };
}

function CancelAction({ cancel }: { cancel: NonNullable<DraftActionFooterProps["cancel"]> }) {
    const [open, setOpen] = useState(false);
    const request = () => (cancel.dirty || cancel.uncertain ? setOpen(true) : cancel.onLeave());
    const confirm = () => {
        if (cancel.uncertain && cancel.onDiscardKey && !cancel.onDiscardKey()) return setOpen(false);
        cancel.onLeave();
    };
    return (
        <>
            <Button type="button" variant="ghost" disabled={cancel.disabled} onClick={request}>Batal</Button>
            <ConfirmDialog
                open={open} onOpenChange={setOpen}
                title={cancel.uncertain ? "Tutup tanpa memastikan status?" : "Buang perubahan?"}
                description={cancel.uncertain ? "Periksa detail PO sebelum mengulang aksi ini agar tidak ganda." : "Perubahan yang belum disimpan akan hilang."}
                confirmLabel={cancel.uncertain ? "Tutup" : "Buang"} onConfirm={confirm}
            />
        </>
    );
}

/** The warning strip: same rows as the blocker strip, `warning` tone, never disables the action (ui.md U9). */
export function DraftActionWarningStrip({ warnings }: { warnings: readonly PoActionBlockerDTO[] }) {
    if (warnings.length === 0) return null;
    return (
        <Alert variant="warning" data-testid="draft-action-warning-strip">
            <TriangleAlert aria-hidden />
            <AlertDescription>
                <ul className="flex flex-col gap-2">
                    {blockerStripItems(warnings).map((item) => (
                        <li key={item.key} className="flex flex-col gap-0.5">
                            {item.lines.map((line) => <span key={line} className="font-medium">{line}</span>)}
                            {(item.details ?? []).map((detail) => <span key={detail}>{detail}</span>)}
                            <span>Pemilik: {item.owners}. Aksi: {item.action}.</span>
                        </li>
                    ))}
                </ul>
            </AlertDescription>
        </Alert>
    );
}

/** Why the primary action is disabled: the reason of the screen first, then the count of refusing causes. */
export const draftActionReason = (blockers: readonly PoActionBlockerDTO[], disabledReason: string | null | undefined): string | null =>
    disabledReason ?? (blockers.length > 0 ? `Ada ${blockers.length} penyebab yang harus diselesaikan` : null);

/**
 * The footer of a draft action page (ui.md U7, U9; DS-B01, DS-B02): the blocker strip, the warning strip, the reason field,
 * and the one primary action. The action is disabled with its reason beside it while a refusing cause, a page reason, a
 * reloading preview, or a pending request holds it. A warning does not disable it. The server decides (FS01).
 */
export function DraftActionFooter({ blockers, warnings, reasonSlot, disabledReason, previewLoading, primary, cancel }: DraftActionFooterProps) {
    const reason = draftActionReason(blockers, disabledReason);
    const disabled = reason !== null || previewLoading === true || primary.pending === true;
    return (
        <div className="flex flex-col gap-3">
            <BlockerStrip items={blockerStripItems(blockers)} />
            <DraftActionWarningStrip warnings={warnings} />
            {reasonSlot}
            <div className="flex flex-wrap items-center justify-end gap-3">
                {reason !== null && <span className="text-sm text-muted-foreground">{reason}</span>}
                {cancel && <CancelAction cancel={cancel} />}
                {primary.hidden !== true && (
                    <Button type="button" disabled={disabled} onClick={primary.onClick}>
                        {primary.pending ? primary.pendingLabel : primary.label}
                    </Button>
                )}
            </div>
        </div>
    );
}

interface DraftActionPreviewRegionProps {
    isLoading: boolean;
    /** Accessible name of the region, e.g. "Dampak". */
    label: string;
    children: ReactNode;
}

/** A preview region with its own `Skeleton` while the preview reloads; the rest of the page stays (DS-M04). */
export function DraftActionPreviewRegion({ isLoading, label, children }: DraftActionPreviewRegionProps) {
    return (
        <section aria-label={label} aria-busy={isLoading} className="flex flex-col gap-3">
            {isLoading ? (
                <div className="flex flex-col gap-2">
                    <Skeleton className="h-8 w-full" />
                    <Skeleton className="h-8 w-full" />
                    <Skeleton className="h-8 w-2/3" />
                </div>
            ) : children}
        </section>
    );
}
