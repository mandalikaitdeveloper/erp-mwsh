import { createContext, useContext, useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import type { LucideIcon } from "lucide-react";
import type { PoActionBlockerDTO } from "@erp/shared/purchase/po/po-action.schema";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { BlockerStrip } from "@/components/ui/blocker-strip";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { Skeleton } from "@/components/ui/skeleton";
import { usePermissions } from "@/features/auth/use.permissions";
import { blockerStripItems } from "@/features/purchase/po/draft-action/blocker-rows";
import { formatPoNumberLabel } from "@/features/purchase/po/po-number-label";
import { poPermission } from "@/features/purchase/po/po-permissions";
import { usePurchaseOrderDetail } from "@/features/purchase/po/use.po";
import type { PanelGuard } from "@/hooks/use-panel-guard";
import { DraftActionWarningStrip, draftActionReason } from "./draft-action-footer";

const LOST_CLOSE = { title: "Tutup tanpa memastikan status?", description: "Periksa detail PO sebelum mengulang aksi ini agar tidak ganda.", confirmLabel: "Tutup" };
const DISCARD = { title: "Buang perubahan?", description: "Perubahan yang belum disimpan akan hilang.", confirmLabel: "Buang", variant: "destructive" as const };

/** The close request of the mounted form (Esc, an outside click, and the X). Without a form the panel closes at once. */
const CloseRequestContext = createContext<RefObject<(() => void) | null> | null>(null);

interface DraftActionPanelProps {
    /** The draft that the panel acts on. */
    slug: string;
    title: string;
    icon: LucideIcon;
    onClose: () => void;
    /** The control that opened the panel. It gets the focus back when it is still on the screen (DS-A02). */
    opener?: HTMLElement | null;
    /** The line under the title. Default: the draft, its supplier, and its currency. */
    describe?: (po: ResponsePurchaseOrderDTO) => string;
    /** The form, given the loaded draft. Shown only for a `DRAFT` that the user may write. */
    children: (po: ResponsePurchaseOrderDTO) => ReactNode;
}

/** `relative` keeps the hidden inputs of the checkboxes and radios inside the scrolling body; without it they make the dialog itself scroll. */
function PanelBody({ children }: { children: ReactNode }) {
    return <div className="relative flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-4 md:p-6">{children}</div>;
}

const describeDraft = (po: ResponsePurchaseOrderDTO): string => `${formatPoNumberLabel(po)} · ${po.supplier.name} · ${po.currency}`;

/**
 * The dialog of a draft action (draft-move-panel ui.md U2, States): the header, and the loading, read error, no-permission,
 * and not-`DRAFT` states. The caller mounts it to open it, so a form and its guard end with the panel (L511). The `:write` check
 * is UX only (FS01).
 */
export function DraftActionPanel({ slug, title, icon: Icon, onClose, opener, describe = describeDraft, children }: DraftActionPanelProps) {
    const { has } = usePermissions();
    const { data: po, isError, isFetching, refetch } = usePurchaseOrderDetail(slug);
    const requestClose = useRef<(() => void) | null>(null);

    let body: ReactNode;
    if (po && !has(poPermission(po.category, "write"))) {
        body = <PanelBody><Alert variant="destructive"><AlertDescription>Anda tidak memiliki akses untuk mengubah draft ini</AlertDescription></Alert></PanelBody>;
    } else if (po && po.status !== "DRAFT") {
        body = <PanelBody><Alert variant="warning"><AlertDescription>Hanya draft yang dapat diubah</AlertDescription></Alert></PanelBody>;
    } else if (po) {
        body = <CloseRequestContext.Provider value={requestClose}>{children(po)}</CloseRequestContext.Provider>;
    } else if (isError && !isFetching) {
        body = (
            <PanelBody>
                <Alert variant="destructive">
                    <AlertDescription className="flex flex-wrap items-center gap-3">
                        Draft gagal dimuat.
                        <Button type="button" size="sm" variant="outline" onClick={() => void refetch()}>Coba Lagi</Button>
                    </AlertDescription>
                </Alert>
            </PanelBody>
        );
    } else {
        body = (
            <PanelBody>
                <p role="status" className="sr-only">Memuat draft...</p>
                <Skeleton className="h-24 w-full" />
                <Skeleton className="h-9 w-full" />
                <Skeleton className="h-32 w-full" />
            </PanelBody>
        );
    }

    return (
        <Dialog open onOpenChange={(open) => { if (!open) (requestClose.current ?? onClose)(); }}>
            <DialogContent
                closeLabel="Tutup"
                className="flex flex-col gap-0 overflow-hidden border-border p-0 shadow-elevated max-sm:h-dvh max-sm:max-h-dvh max-sm:max-w-none max-sm:rounded-none max-sm:border-0 sm:max-h-[90dvh] sm:max-w-[min(56rem,calc(100%-2rem))]"
                onCloseAutoFocus={(event) => {
                    event.preventDefault();
                    if (opener?.isConnected) opener.focus({ preventScroll: true });
                }}
            >
                <DialogHeader className="shrink-0 flex-row items-center gap-3 border-b border-border p-4 pr-12 text-left md:p-6 md:pr-14">
                    <div className="shrink-0 rounded-md bg-primary/10 p-2.5"><Icon aria-hidden className="size-5 text-primary" /></div>
                    <div className="min-w-0">
                        <DialogTitle className="text-base font-bold text-foreground">{title}</DialogTitle>
                        <DialogDescription className="mt-1 text-xs text-muted-foreground [overflow-wrap:anywhere]">
                            {po ? describe(po) : "Draft PO"}
                        </DialogDescription>
                    </div>
                </DialogHeader>
                {body}
            </DialogContent>
        </Dialog>
    );
}

interface DraftActionPanelFormProps {
    /** The guard of the form (`usePanelGuard`): dirty also while an answer is lost. */
    guard: PanelGuard;
    uncertain: boolean;
    /** A request runs: the panel stays open. */
    saving: boolean;
    /** Drops the key of a lost answer. `false` (a send still runs) keeps the panel (FS12). */
    onDiscardKey: () => boolean;
    onClose: () => void;
    /** Refusing causes of the preview or of a 422. One of them disables the primary action. */
    blockers: readonly PoActionBlockerDTO[];
    warnings: readonly PoActionBlockerDTO[];
    /** A reason of the form itself. It also disables the primary action. */
    disabledReason?: string | null;
    previewLoading?: boolean;
    /** The one primary action (DS-B01). Without `onClick` it submits the form around the panel. */
    primary: { label: string; pendingLabel: string; variant?: "default" | "success"; onClick?: () => void };
    /** The answer of a save that did not finish: a refusal or a lost answer. It stays beside the primary action, outside the scrolling body (DS-M01, L553). */
    outcome?: ReactNode;
    /** The note or reason field, after the strips. */
    noteSlot: ReactNode;
    children: ReactNode;
}

/** The scrolling body, the strips, and the footer of a draft action panel, with the questions before a close (DS-O05, DS-M07). */
export function DraftActionPanelForm({
    guard, uncertain, saving, onDiscardKey, onClose, blockers, warnings, disabledReason, previewLoading, primary, outcome, noteSlot, children,
}: DraftActionPanelFormProps) {
    const requestClose = useContext(CloseRequestContext);
    const [askLostClose, setAskLostClose] = useState(false);
    const close = () => {
        if (saving) return;
        if (uncertain) setAskLostClose(true);
        else guard.requestClose();
    };
    const closeRef = useRef(close);
    closeRef.current = close;
    useEffect(() => {
        if (!requestClose) return;
        requestClose.current = () => closeRef.current();
        return () => { requestClose.current = null; };
    }, [requestClose]);
    const closeLost = () => {
        if (!onDiscardKey()) return;
        guard.allowLeave();
        onClose();
    };
    const reason = draftActionReason(blockers, disabledReason);
    return (
        <>
            <PanelBody>
                {children}
                <BlockerStrip items={blockerStripItems(blockers)} />
                <DraftActionWarningStrip warnings={warnings} />
                {noteSlot}
            </PanelBody>
            <DialogFooter className="shrink-0 flex-col gap-3 sm:flex-col border-t border-border bg-card p-4 md:px-6">
                <div className="flex max-h-[40dvh] flex-col gap-3 overflow-y-auto empty:hidden">{outcome}</div>
                {reason !== null && <p className="text-right text-sm text-muted-foreground">{reason}</p>}
                <div className="flex justify-end gap-2">
                    <Button type="button" variant="outline" disabled={saving} onClick={close}>Batal</Button>
                    <Button
                        type={primary.onClick ? "button" : "submit"} variant={primary.variant}
                        disabled={reason !== null || previewLoading === true || saving} onClick={primary.onClick}
                    >
                        {saving && !uncertain ? primary.pendingLabel : primary.label}
                    </Button>
                </div>
            </DialogFooter>
            <ConfirmDialog open={guard.discard.open} onOpenChange={guard.discard.onOpenChange} onConfirm={guard.discard.onConfirm} {...DISCARD} />
            <ConfirmDialog open={askLostClose} onOpenChange={setAskLostClose} onConfirm={closeLost} {...LOST_CLOSE} />
            <ConfirmDialog open={guard.leave.open} onOpenChange={guard.leave.onOpenChange} onConfirm={guard.leave.onConfirm} {...(uncertain ? LOST_CLOSE : DISCARD)} />
        </>
    );
}
