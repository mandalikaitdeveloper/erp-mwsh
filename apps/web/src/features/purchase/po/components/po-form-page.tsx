import { useRef, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { useSetAtom } from "jotai";
import { Link, useNavigate } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { usePageTitle } from "@/components/providers/page-title";
import type { PurchaseOrderBlockerActionDTO, ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { PurchaseOrderCapabilityGuard } from "../po-capability-guard";
import type { PurchaseOrderCategory } from "../po-permissions";
import { PURCHASE_ORDER_CATEGORY_LABELS } from "../po.labels";
import { usePurchaseOrderDetail } from "../use.po";
import { useUnsavedChangesGuard } from "../use.po-unsaved-guard";
import { PurchaseOrderEditor } from "./form/po-editor";
import { PoPriorityBadge } from "./po-priority-badge";
import { PoDetailNavigation } from "./po-detail-navigation";
import { PoSourceBadge } from "./po-source-badge";
import { printPurchaseOrderPreview } from "./po-print";
import { printFailureMessage } from "@/lib/utils/print-host";
import { errorAtom } from "@/shared/store";

/**
 * The manual PO page: one object page for both modes (BR7, DS-F03). `/purchase/po/new` creates a manual draft in `category`;
 * `/purchase/po/$slug/edit` edits a saved draft (manual or Recommendation) by `slug`. The first save of create mode moves the page
 * to the edit route without a new history entry.
 */
type PurchaseOrderFormPageProps = {
    slug?: string;
    category?: PurchaseOrderCategory;
    /** The field a blocker action of the detail named in the URL (edit mode). Focused once, then `onFocusHandled` clears the param. */
    focus?: FocusRequest;
    onFocusHandled?: () => void;
};
type FocusRequest = { action: PurchaseOrderBlockerActionDTO; line?: string };

export function PurchaseOrderFormPage({ slug, category, focus, onFocusHandled }: PurchaseOrderFormPageProps) {
    usePageTitle("Draf PO");
    const detail = usePurchaseOrderDetail(slug ?? null);
    if (slug === undefined) {
        return category === undefined ? null : (
            <PurchaseOrderCapabilityGuard category={category} capability="draft">
                <FormBody key={`new:${category}`} category={category} />
            </PurchaseOrderCapabilityGuard>
        );
    }
    if (detail.isLoading) {
        // FU04, DS-M04: a loading state with the shape of the page, no blank screen.
        return (
            <div className="flex w-full flex-col gap-4" aria-busy="true">
                <p className="text-sm text-muted-foreground">Memuat draf PO...</p>
                <Skeleton className="h-10 w-1/3" />
                <Skeleton className="h-40 w-full" />
                <Skeleton className="h-40 w-full" />
            </div>
        );
    }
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
                <FormBody key={po.slug} initial={po} category={po.category} focus={focus} onFocusHandled={onFocusHandled} />
            </PurchaseOrderCapabilityGuard>
        </>
    );
}

const formSections = [
    { id: "po-form-supplier", label: "Supplier" },
    { id: "po-form-items", label: "Item PO" },
    { id: "po-form-pricing", label: "Harga dan Pajak" },
    { id: "po-form-payment", label: "Pembayaran dan Pengiriman" },
    { id: "po-form-summary", label: "Ringkasan" },
];

type FormBodyProps = { initial?: ResponsePurchaseOrderDTO; category: PurchaseOrderCategory; focus?: FocusRequest; onFocusHandled?: () => void };

function FormBody({ initial, category, focus, onFocusHandled }: FormBodyProps) {
    const navigate = useNavigate();
    const [dirty, setDirty] = useState(false);
    const [leaveAsked, setLeaveAsked] = useState(false);
    // The draft as last saved: the header follows it after the first save of create mode.
    const [saved, setSaved] = useState(initial);
    const setError = useSetAtom(errorAtom);
    const guard = useUnsavedChangesGuard(dirty);
    const decided = useRef(false);

    const leave = () => {
        guard.allowLeave();
        void (saved
            ? navigate({ to: "/purchase/po/$slug", params: { slug: saved.slug } })
            : navigate({ to: "/purchase/po", search: { category, status: "DRAFT" } }));
    };

    const requestLeave = () => dirty ? setLeaveAsked(true) : leave();

    return (
        <div className="flex w-full min-w-0 flex-col gap-4">
            <PoDetailNavigation sections={formSections} identity={<>
                <Button type="button" variant="ghost" size="icon" className="size-10 text-primary" onClick={requestLeave}
                    aria-label={saved ? "Kembali ke detail PO" : "Kembali ke daftar draf"}>
                    <ArrowLeft aria-hidden />
                </Button>
                <h1 className="text-base font-semibold tracking-tight [overflow-wrap:anywhere] md:text-xl xl:text-2xl">
                    {saved ? <><span className="sr-only">Ubah draf </span>{saved.po_number ?? saved.slug.toUpperCase()}</> : "PO Baru"}
                </h1>
                <span className="flex items-center gap-1.5 rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-primary before:size-1.5 before:rounded-full before:bg-current">
                    Draf
                </span>
            </>} actions={
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <span>Kategori: {PURCHASE_ORDER_CATEGORY_LABELS[category]}</span>
                    <PoSourceBadge source={saved?.source ?? "MANUAL"} />
                    {saved && <PoPriorityBadge summary={saved.priority_summary} />}
                </div>
            } />
            <PurchaseOrderEditor
                initial={initial}
                initialFocus={focus}
                onInitialFocusDone={onFocusHandled}
                category={category}
                onDirtyChange={setDirty}
                onCancel={requestLeave}
                onPreview={(values, context) => {
                    // BR15: the values on the page print as a draft, saved or not; nothing is written. The print opens in the click task.
                    printPurchaseOrderPreview(values, { ...context, unsaved: dirty || saved === undefined })
                        .catch((error: unknown) => setError({ message: printFailureMessage(error) }));
                }}
                onSaved={(po, created) => {
                    setSaved(po);
                    if (!created) return;
                    // BR7: the first save moves the page to the edit route and replaces the URL (no new history entry).
                    guard.allowLeave();
                    void navigate({ to: "/purchase/po/$slug/edit", params: { slug: po.slug }, replace: true });
                }}
                onSubmitted={(po) => {
                    guard.allowLeave();
                    void navigate({ to: "/purchase/po/$slug", params: { slug: po.slug } });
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
                title="Buang perubahan?"
                description="Perubahan yang belum disimpan akan hilang."
                confirmLabel="Buang"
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
