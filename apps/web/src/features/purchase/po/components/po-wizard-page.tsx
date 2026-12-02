import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { usePageTitle } from "@/components/providers/page-title";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { PurchaseOrderCapabilityGuard } from "../po-capability-guard";
import type { PurchaseOrderCategory } from "../po-permissions";
import { PURCHASE_ORDER_CATEGORY_LABELS } from "../po.labels";
import { usePurchaseOrderDetail } from "../use.po";
import { useUnsavedChangesGuard } from "../use.po-unsaved-guard";
import { PurchaseOrderEditor } from "./form/po-editor";
import { wizardStepForIncompleteKey, wizardStepFromSearch, type PurchaseOrderWizardStep } from "./form/po-wizard-steps";

/**
 * Page of the draft wizard, for both entries: a saved draft (a WO allocation or an edit) by `slug`, or a manual draft
 * in `category`. A WO allocation is saved as a draft before this page opens, so the wizard always starts from a persisted version.
 */
type PurchaseOrderWizardPageProps = { slug?: string; category?: PurchaseOrderCategory; step?: string };

export function PurchaseOrderWizardPage({ slug, category, step }: PurchaseOrderWizardPageProps) {
    usePageTitle("Draf PO");
    const detail = usePurchaseOrderDetail(slug ?? null);
    if (slug === undefined) {
        return category === undefined ? null : (
            <PurchaseOrderCapabilityGuard category={category} capability="draft">
                <WizardBody key={`new:${category}`} category={category} step={step} />
            </PurchaseOrderCapabilityGuard>
        );
    }
    if (detail.isLoading) return <p className="text-sm text-muted-foreground">Memuat draf PO...</p>;
    // Cached data of this draft stays usable when only a background refresh failed: unmounting would drop the typed inputs.
    if (!detail.data) {
        return (
            <div className="flex flex-col items-start gap-3">
                <p className="text-sm text-destructive">Gagal memuat PO.</p>
                <Button variant="outline" size="sm" onClick={() => void detail.refetch()}>Coba lagi</Button>
            </div>
        );
    }
    const po = detail.data;
    if (po.status !== "DRAFT") {
        return (
            <Alert className="max-w-xl">
                <AlertDescription className="flex flex-col items-start gap-2 text-sm">
                    Hanya draf yang dapat diubah.
                    <Link to="/purchase/po/$slug" params={{ slug: po.slug }} className="font-bold underline">Buka detail PO</Link>
                </AlertDescription>
            </Alert>
        );
    }
    return (
        <>
            {detail.isError && (
                <p role="status" className="flex flex-wrap items-center gap-3 text-xs text-warning">
                    Data terbaru gagal dimuat. Formulir memakai data tersimpan terakhir dan isian Anda tetap ada.
                    <Button variant="outline" size="sm" onClick={() => void detail.refetch()}>Coba lagi</Button>
                </p>
            )}
            <PurchaseOrderCapabilityGuard category={po.category} capability="draft">
                <WizardBody key={po.slug} initial={po} category={po.category} step={step} />
            </PurchaseOrderCapabilityGuard>
        </>
    );
}

type WizardBodyProps = { initial?: ResponsePurchaseOrderDTO; category: PurchaseOrderCategory; step?: string | undefined };

function WizardBody({ initial, category, step }: WizardBodyProps) {
    const navigate = useNavigate();
    const [current, setCurrent] = useState<PurchaseOrderWizardStep>(() => {
        const firstGap = initial?.completeness_missing?.[0];
        return step !== undefined ? wizardStepFromSearch(step) : firstGap !== undefined ? wizardStepForIncompleteKey(firstGap) : "supplier";
    });
    // The body is keyed by its resource, so another draft or category starts clean. An explicit step change in the URL moves
    // the step on the same resource and keeps the typed values.
    const lastStep = useRef(step);
    useEffect(() => {
        if (step === lastStep.current) return;
        lastStep.current = step;
        if (step !== undefined) setCurrent(wizardStepFromSearch(step));
    }, [step]);
    const [dirty, setDirty] = useState(false);
    const [leaveAsked, setLeaveAsked] = useState(false);
    const guard = useUnsavedChangesGuard(dirty);
    const decided = useRef(false);
    const fromWo = initial !== undefined && initial.source !== "MANUAL";

    const leave = () => {
        guard.allowLeave();
        void (initial
            ? navigate({ to: "/purchase/po/$slug", params: { slug: initial.slug } })
            : navigate({ to: "/purchase/po", search: { category, status: "DRAFT" } }));
    };

    return (
        <div className="flex w-full flex-col gap-5">
            <div className="space-y-1">
                <h1 className="text-2xl font-bold tracking-tight text-primary">Draf PO</h1>
                <p className="text-sm text-muted-foreground">{fromWo ? "Dari WO" : "Manual"}</p>
                <p className="text-sm font-semibold text-foreground">Kategori: {PURCHASE_ORDER_CATEGORY_LABELS[category]}</p>
            </div>
            <PurchaseOrderEditor
                initial={initial}
                category={category}
                wizard={{
                    step: current,
                    onStepChange: setCurrent,
                    onLeave: () => (dirty ? setLeaveAsked(true) : leave()),
                    onDirtyChange: setDirty,
                }}
                onSaved={(saved) => {
                    guard.allowLeave();
                    void navigate({ to: "/purchase/po/$slug", params: { slug: saved.slug } });
                }}
            />
            <ConfirmDialog
                open={guard.blocked || leaveAsked}
                onOpenChange={(open) => {
                    if (open) return;
                    // Confirming also closes the dialog; only a real cancel keeps the buyer on the form.
                    if (!decided.current) {
                        if (guard.blocked) guard.stay();
                        setLeaveAsked(false);
                    }
                    decided.current = false;
                }}
                title="Tinggalkan formulir?"
                description="Perubahan yang belum disimpan akan hilang."
                confirmLabel="Tinggalkan"
                onConfirm={() => {
                    decided.current = true;
                    setLeaveAsked(false);
                    if (guard.blocked) guard.proceed();
                    else leave();
                }}
            />
        </div>
    );
}
