import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Pencil } from "lucide-react";
import { useSetAtom } from "jotai";
import { Link, useNavigate } from "@tanstack/react-router";
import { ApiClientError } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { usePageTitle } from "@/components/providers/page-title";
import type { PurchaseOrderBlockerActionDTO, ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { PurchaseOrderCapabilityGuard } from "../po-capability-guard";
import type { DraftReturnSection } from "../po-wizard-search";
import type { PurchaseOrderCategory } from "../po-permissions";
import { PURCHASE_ORDER_CATEGORY_LABELS } from "../po.labels";
import { SubmitDialog } from "./actions/submit-dialog";
import { usePurchaseApprovalPolicy, usePurchaseOrderDetail } from "../use.po";
import { useUnsavedChangesGuard } from "../use.po-unsaved-guard";
import { PurchaseOrderEditor } from "./form/po-editor";
import { PurchaseOrderDetailSummary } from "./po-detail-summary";
import { PoDetailNavigation } from "./po-detail-navigation";
import { PoSourceBadge } from "./po-source-badge";
import { printPurchaseOrderPreview } from "./po-print";
import { printFailureMessage } from "@/lib/utils/print-host";
import { errorAtom } from "@/shared/store";

/** Detail corrections return to the originating section. Create and direct edit allow repeated saves. */
type PurchaseOrderFormPageProps = {
    slug?: string;
    returnSection?: DraftReturnSection;
    category?: PurchaseOrderCategory;
    /** The field a blocker action of the detail named in the URL (edit mode). Focused once, then `onFocusHandled` clears the param. */
    focus?: FocusRequest;
    onFocusHandled?: () => void;
};
type FocusRequest = { action: PurchaseOrderBlockerActionDTO; line?: string };

export function PurchaseOrderFormPage({ slug, category, focus, onFocusHandled, returnSection }: PurchaseOrderFormPageProps) {
    usePageTitle(slug ? "Ubah Draf" : "Buat PO");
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
    const accessLost = detail.error instanceof ApiClientError && [401, 403, 404].includes(detail.error.status);
    if (!detail.data || accessLost) {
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
        <PurchaseOrderCapabilityGuard category={po.category} capability="draft">
            <FormBody key={po.slug} initial={po} category={po.category} returnSection={returnSection} focus={focus}
                onFocusHandled={onFocusHandled} retryRefresh={detail.isError ? detail.refetch : undefined} />
        </PurchaseOrderCapabilityGuard>
    );
}

const formSections = [
    { id: "po-form-supplier", label: "Informasi Supplier" },
    { id: "po-form-items", label: "Item PO" },
    { id: "po-form-costs", label: "Biaya dan Termin" },
    { id: "po-form-summary", label: "Ringkasan" },
];

type FormBodyProps = { retryRefresh?: () => void; returnSection?: DraftReturnSection; initial?: ResponsePurchaseOrderDTO; category: PurchaseOrderCategory; focus?: FocusRequest; onFocusHandled?: () => void };

function FormBody({ retryRefresh, initial, category, focus, onFocusHandled, returnSection }: FormBodyProps) {
    const navigate = useNavigate();
    const [preview, setPreview] = useState<{ total: string; date: string }>();
    const [dirty, setDirty] = useState(false);
    const [leaveAsked, setLeaveAsked] = useState(false);
    // The draft as last saved: the header follows it after the first save of create mode.
    const [saved, setSaved] = useState(initial);
    const setError = useSetAtom(errorAtom);
    const [busy, setBusy] = useState(false);
    const [publication, setPublication] = useState<ResponsePurchaseOrderDTO>();
    const policy = usePurchaseApprovalPolicy(!publication);
    const guard = useUnsavedChangesGuard(dirty || busy);
    const decided = useRef(false);
    // Discard cannot recall a write already sent to the server.
    useEffect(() => {
        if (busy && guard.blocked) guard.stay();
    }, [busy, guard.blocked, guard.stay]);

    // Detail corrections finish in place. Direct edit links and new drafts allow repeated saves.
    const returnToDetail = (slug: string) => navigate({
        to: "/purchase/po/$slug", params: { slug },
        ...(!initial && { replace: true }),
        ...(returnSection && { replace: true, hash: returnSection === "top" ? "" : returnSection }),
    });
    const leave = () => {
        guard.allowLeave();
        void (saved
            ? returnToDetail(saved.slug)
            : navigate({ to: "/purchase/po", search: { category, status: "DRAFT" } }));
    };

    const requestLeave = () => dirty ? setLeaveAsked(true) : leave();

    return (
        <div className="flex w-full min-w-0 flex-col gap-4">
            <PoDetailNavigation sections={formSections} editing total={preview?.total}
                initialSection={focus ? undefined : returnSection === "po-lines" ? "po-form-items" : returnSection === "po-charges" ? "po-form-costs" : undefined}
                facts={saved ? (more) => <PurchaseOrderDetailSummary po={saved} more={more} draftPreview={preview} /> : undefined}
                identity={<>
                <Button type="button" variant="ghost" size="icon" className="size-10 text-primary" disabled={busy} onClick={requestLeave}
                    aria-label={saved ? "Kembali ke detail PO" : "Kembali ke daftar draf"}>
                    <ArrowLeft aria-hidden />
                </Button>
                <h1 className="text-base font-semibold tracking-tight [overflow-wrap:anywhere] md:text-xl xl:text-2xl xl:group-data-[compact=true]/detail:text-lg">
                    {saved ? <><span className="sr-only">Ubah draf </span>{saved.po_number ?? saved.slug.toUpperCase()}</> : "Buat PO"}
                </h1>
                <span className="flex items-center gap-1.5 rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-primary before:size-1.5 before:rounded-full before:bg-current">
                    {saved ? "Draf" : "Baru"}
                </span>
            </>} actions={
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground max-md:group-data-[compact=true]/detail:hidden">
                    <span>Kategori: {PURCHASE_ORDER_CATEGORY_LABELS[category]}</span>
                    {saved ? <span className="inline-flex items-center gap-1.5 text-primary"><Pencil className="size-4" aria-hidden />Sedang mengedit</span> : <PoSourceBadge source="MANUAL" />}
                </div>
            } />
            {retryRefresh && (
                <p role="status" className="flex flex-wrap items-center gap-3 text-xs text-warning">
                    Data terbaru gagal dimuat. Formulir memakai data tersimpan terakhir dan isian Anda tetap ada.
                    <Button type="button" variant="outline" size="sm" onClick={() => retryRefresh()}>Coba lagi</Button>
                </p>
            )}
            {policy.isError && <p role="alert" className="text-sm text-destructive">
                Pengaturan persetujuan PO belum dimuat.
                <Button type="button" variant="link" disabled={busy || policy.isFetching} onClick={() => void policy.refetch()}>Coba lagi</Button>
            </p>}
            <PurchaseOrderEditor
                initial={initial}
                initialFocus={focus}
                onInitialFocusDone={onFocusHandled}
                category={category}
                onDraftPreview={setPreview}
                previewTotal={preview?.total}
                continuous={!returnSection}
                onDirtyChange={setDirty}
                onBusyChange={setBusy}
                onPublish={setPublication}
                approvalPolicy={policy}
                onCancel={requestLeave}
                onPreview={(values, context) => {
                    // BR15: the values on the page print as a draft, saved or not; nothing is written. The print opens in the click task.
                    printPurchaseOrderPreview(values, { ...context, unsaved: dirty || saved === undefined })
                        .catch((error: unknown) => setError({ message: printFailureMessage(error) }));
                }}
                onSaved={(po, created) => {
                    setSaved(po);
                    if (!created) {
                        if (returnSection) {
                            guard.allowLeave();
                            void returnToDetail(po.slug);
                        }
                        return;
                    }
                    // BR7: the first save moves the page to the edit route and replaces the URL (no new history entry).
                    guard.allowLeave();
                    void navigate({ to: "/purchase/po/$slug/edit", params: { slug: po.slug }, replace: true });
                }}
                onSubmitted={(po) => {
                    guard.allowLeave();
                    void navigate({ to: "/purchase/po/$slug", params: { slug: po.slug }, ...(returnSection && { replace: true }) });
                }}
            />
            {publication && <SubmitDialog open po={publication} onOpenChange={(open) => {
                if (open) return;
                guard.allowLeave();
                void returnToDetail(publication.slug);
            }} />}
            <ConfirmDialog
                open={!busy && (guard.blocked || leaveAsked)}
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
