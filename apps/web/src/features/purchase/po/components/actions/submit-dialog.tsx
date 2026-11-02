import { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Circle, Send } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { cn } from "@/lib/utils";
import { usePermissions } from "@/features/auth/use.permissions";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { useActionPurchaseOrder, useDecisionIdempotencyKey, usePurchaseSettings } from "../../use.po";
import { poPermission } from "../../po-permissions";
import { buildSubmitChecklist, incompleteKeyMessage, parseIncompleteKeys } from "../../po-incomplete";
import { PoConflictNotice } from "../form/po-conflict-notice";
import { useConflictReload } from "./use-conflict-reload";

/**
 * "Ajukan Approval" with the approval flag on, "Terbitkan PO" with it off (BR3). The checklist reads
 * `completeness_missing` of the PO detail and is UX only: the server gate decides at submit (BR5), and a 422
 * `PO_INCOMPLETE` replaces the checklist with the keys it returned.
 */
export function SubmitDialog({ open, onOpenChange, po }: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    po: ResponsePurchaseOrderDTO;
}) {
    const { submit: submitPurchaseOrder, refreshAfterConflict } = useActionPurchaseOrder();
    const { currentVersion, isStale, isReloading, markStale, reload } = useConflictReload({ open, slug: po.slug, version: po.version, refreshAfterConflict });
    const decisionKey = useDecisionIdempotencyKey(open);
    const { has } = usePermissions();
    const canPublish = has(poPermission(po.category, "publish"));
    // Submit or publish depends on the server mode: the fallback only draws the dialog, it never decides the action (s2-F4).
    // The dialog opens only for a user who can order this PO, so the read permission is implied.
    const settings = usePurchaseSettings(true);
    const { poApprovalEnabled } = settings;
    const [errorMessage, setErrorMessage] = useState<string | null>(null);
    const [serverMissing, setServerMissing] = useState<string[] | null>(null);
    useEffect(() => {
        if (open) {
            setErrorMessage(null);
            setServerMissing(null);
        }
    }, [open, po.slug, po.version]);

    const publishing = !poApprovalEnabled;
    const missing = serverMissing ?? po.completeness_missing ?? [];
    const checklist = buildSubmitChecklist(missing);
    const complete = missing.length === 0;
    const hasWarehouse = Boolean(po.destination_warehouse?.slug);
    // Flag off: a Role with `order` but no `publish` cannot publish (BR16). The server answers 403 either way.
    const blockedByPublishKey = settings.isReady && publishing && !canPublish;
    const actionLabel = publishing ? "Terbitkan PO" : "Ajukan approval";

    const submit = () => {
        submitPurchaseOrder.mutate(
            { slug: po.slug, body: { expected_version: currentVersion, idempotency_key: decisionKey.keyFor(`${po.slug}:${currentVersion}`) } },
            {
                onSuccess: () => {
                    decisionKey.reset();
                    onOpenChange(false);
                },
                onError: (error) => {
                    const keys = parseIncompleteKeys(error);
                    if (keys !== null) {
                        // Refetch the detail so the editor opens with the server's `completeness_missing`, not a stale list (s1-F3).
                        void refreshAfterConflict(po.slug).catch(() => undefined);
                        setServerMissing(keys);
                        setErrorMessage(keys.length > 0 ? null : error.message);
                    } else if (error.status === 409) markStale();
                    else setErrorMessage(error.message);
                },
            },
        );
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-md">
                <DialogHeader className="flex flex-row items-center gap-3">
                    <div className="rounded-md bg-primary/10 p-2.5">
                        <Send className="size-5 text-primary" aria-hidden />
                    </div>
                    <div>
                        <DialogTitle className="text-base font-bold text-foreground">
                            {publishing ? "Terbitkan PO" : "Ajukan Approval"}
                        </DialogTitle>
                        <DialogDescription className="text-[11px] text-muted-foreground">
                            {publishing
                                ? "Nomor PO terbit setelah PO lengkap. Approval Work Order sudah menjadi persetujuan kuantitas."
                                : "Ajukan draft PO ini ke Kepala Purchasing. Nomor PO terbit setelah approval."}
                        </DialogDescription>
                    </div>
                </DialogHeader>
                {isStale && <PoConflictNotice reloading={isReloading} onReload={() => void reload().catch(() => undefined)} />}
                <section aria-label="Kelengkapan PO" className="flex flex-col gap-1.5 rounded-md border border-border p-3">
                    <p className="text-[10px] font-extrabold uppercase text-muted-foreground">Kelengkapan PO</p>
                    <ul className="flex flex-col gap-1">
                        {checklist.map((row) => (
                            <li key={row.label} data-testid={`checklist-${row.label}`} data-done={row.done} className={cn("flex items-center gap-2 text-xs", row.done ? "text-foreground" : "font-semibold text-destructive")}>
                                {row.done ? <CheckCircle2 className="size-3.5 text-success" aria-hidden /> : <Circle className="size-3.5" aria-hidden />}
                                <span>{row.label}</span>
                                <span className="sr-only">{row.done ? "lengkap" : "belum lengkap"}</span>
                            </li>
                        ))}
                    </ul>
                    {missing.length > 0 && (
                        <ul className="mt-1 flex flex-col gap-0.5 border-t border-border pt-2 text-[11px] text-destructive">
                            {[...new Set(missing.map(incompleteKeyMessage))].map((message) => <li key={message}>{message}</li>)}
                        </ul>
                    )}
                </section>
                {publishing && canPublish && (
                    <p className="text-[11px] text-muted-foreground">Setelah terbit, PO hanya dapat diubah oleh pengguna dengan akses "Ubah PO".</p>
                )}
                {blockedByPublishKey && (
                    <Alert variant="destructive" className="py-2.5">
                        <AlertCircle className="size-4" aria-hidden />
                        <AlertDescription className="text-xs">Anda tidak punya akses menerbitkan PO</AlertDescription>
                    </Alert>
                )}
                {!hasWarehouse && (
                    <Alert variant="destructive" className="py-2.5">
                        <AlertCircle className="size-4" aria-hidden />
                        <AlertDescription className="text-xs">
                            Pilih gudang tujuan sebelum {publishing ? "menerbitkan PO" : "mengajukan approval"}.
                        </AlertDescription>
                    </Alert>
                )}
                {errorMessage && <p role="alert" className="text-sm text-destructive">{errorMessage}</p>}
                {settings.isError && !settings.isReady && (
                    <Alert variant="destructive" className="py-2.5">
                        <AlertCircle className="size-4" aria-hidden />
                        <AlertDescription className="text-xs">Pengaturan PO gagal dimuat. Aksi belum bisa dijalankan.</AlertDescription>
                    </Alert>
                )}
                <div className="flex items-center justify-end gap-2">
                    <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
                        Batal
                    </Button>
                    {settings.isError && !settings.isReady && (
                        <Button size="sm" onClick={() => void settings.refetch()}>Coba lagi</Button>
                    )}
                    {!blockedByPublishKey && !(settings.isError && !settings.isReady) && (
                        <Button size="sm" disabled={!settings.isReady || submitPurchaseOrder.isPending || isReloading || !hasWarehouse || !complete} onClick={submit}>
                            {!settings.isReady ? "Memuat pengaturan..." : submitPurchaseOrder.isPending ? "Memproses..." : actionLabel}
                        </Button>
                    )}
                </div>
            </DialogContent>
        </Dialog>
    );
}
