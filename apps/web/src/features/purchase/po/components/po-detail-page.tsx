import { useNavigate, useParams } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { usePurchaseOrderDetail } from "../use.po";
import { PurchaseOrderActionPanels, type PurchaseOrderPanelRequest } from "./po-action-panels";
import { PurchaseOrderDetail } from "./po-detail";
import { PurchaseOrderCapabilityGuard, purchaseOrderCapabilityAuth, resolvePurchaseOrderCapability, usePurchaseOrderCapability } from "../po-capability-guard";
import { useCommandAttemptSlot } from "@/hooks/use-command-attempt-slot";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { useAuthScope } from "@/features/auth/auth-scope";
import { ApiClientError } from "@/lib/api";
import { purchaseOrderCommandIdentity, type PurchaseOrderCommand, type PurchaseOrderCommandTarget } from "../use.po-command";
import { useEffect, useRef, useState } from "react";
import { usePermissions } from "@/features/auth/use.permissions";
import { useStore } from "jotai";
import { poPermission } from "../po-permissions";
import { useQueryClient } from "@tanstack/react-query";
import { refetchQueryTargetsFresh } from "@/lib/query-refresh";
import { purchasePoKeys } from "../po.queries";

const attemptTitle = (phase: string) => phase === "failed"
    ? "Penyimpanan PO ditolak. Buka form untuk melihat alasannya."
    : "Status penyimpanan PO belum pasti.";

export function PurchaseOrderDetailPage() {
    const { slug } = useParams({ from: "/(application)/purchase/po/$slug/" });
    const { data, isLoading, isFetching, isError, error, refetch } = usePurchaseOrderDetail(slug);
    const slot = useCommandAttemptSlot<PurchaseOrderCommand, string, PurchaseOrderCommandTarget>();
    const scope = useAuthScope();
    const queryClient = useQueryClient();
    const navigate = useNavigate();
    const store = useStore();
    const { has } = usePermissions();
    const [editorState, setEditorState] = useState<{ identity: string; kind: PurchaseOrderCommand["kind"]; token: number } | null>(null);
    const [panelState, setPanelState] = useState<{ identity: string; request: PurchaseOrderPanelRequest } | null>(null);
    const [savedRefreshIdentity, setSavedRefreshIdentity] = useState<string | null>(null);
    const [accessChecked, setAccessChecked] = useState<string | null>(null);
    const capability = usePurchaseOrderCapability(data?.category ?? "LOCAL", "read");
    const attempt = slot.attempt;
    const identity = purchaseOrderCommandIdentity(scope, slug);
    const currentIdentity = useRef(identity);
    currentIdentity.current = identity;
    const nextEditorToken = useRef(0);
    const retrying = useRef(new Set<string>());
    const savedRefreshFailed = savedRefreshIdentity === identity;
    const activeEditor = editorState?.identity === identity ? editorState : null;
    const editor = activeEditor?.kind ?? null;
    const openEditor = (kind: PurchaseOrderCommand["kind"]) => setEditorState({ identity, kind, token: ++nextEditorToken.current });
    const current = attempt !== null && attempt.identity === purchaseOrderCommandIdentity(scope, slug) && attempt.target.slug === slug ? attempt : null;
    // F2-R2-F1: a failed read of the PO while the cancel dialog is open keeps the dialog and its sent rows; the dialog offers
    // "Muat Ulang Data". A refused read (401, 403, 404) is a loss of access: the page leaves the dialog as before.
    const accessLost = error instanceof ApiClientError && [401, 403, 404].includes(error.status);
    const keepCancelDialog = editor === "cancel" && data !== undefined && isError && !accessLost;
    const readFailed = isError && !keepCancelDialog;
    useEffect(() => { setAccessChecked(null); }, [current?.key]);
    useEffect(() => { if (capability.status === "allowed") setAccessChecked(null); }, [capability.status]);
    useEffect(() => {
        setSavedRefreshIdentity((previous) => previous !== null && previous !== identity ? null : previous);
        setEditorState((previous) => previous !== null && previous.identity !== identity ? null : previous);
        setPanelState((previous) => previous !== null && previous.identity !== identity ? null : previous);
    }, [identity, savedRefreshIdentity]);
    useEffect(() => {
        if (attempt && (attempt.identity !== purchaseOrderCommandIdentity(scope, slug) || attempt.target.slug !== slug)) {
            slot.release(attempt.key);
        }
    }, [attempt, scope, slug, slot.release]);
    useEffect(() => { if (current && (readFailed || capability.status === "denied")) setEditorState((previous) => previous?.identity === identity ? null : previous); }, [current, readFailed, capability.status, identity]);
    const checkAccess = async () => {
        const checkedKey = current?.key;
        const response = await refetch();
        const auth = purchaseOrderCapabilityAuth(store);
        if (checkedKey && slot.get()?.key === checkedKey && response.data !== undefined && !response.isError
            && resolvePurchaseOrderCapability(response.data.category, "read", auth).status === "denied") setAccessChecked(checkedKey);
    };
    const retrySaved = async () => {
        if (retrying.current.has(identity)) return;
        retrying.current.add(identity);
        try {
            if (await refetchQueryTargetsFresh(queryClient, [purchasePoKeys.detail(slug)])) {
                setSavedRefreshIdentity((previous) => previous === identity ? null : previous);
            }
        } finally { retrying.current.delete(identity); }
    };

    const markRefresh = (fresh: boolean) => {
        if (currentIdentity.current === identity) setSavedRefreshIdentity((previous) => fresh ? (previous === identity ? null : previous) : identity);
    };

    const content = () => {
        if (current && (isLoading || readFailed || !data || capability.status !== "allowed")) {
            const changed = !isLoading && !isFetching && !isError && data && capability.status === "denied" && accessChecked === current.key;
            return <MutationOutcomeNotice title={changed ? "Akses Anda berubah. Muat ulang halaman untuk melihat PO ini." : attemptTitle(current.phase)}
                actionLabel={changed ? "Muat Ulang Halaman" : "Periksa Akses"} disabled={isLoading || isFetching}
                onAction={() => { if (changed) window.location.reload(); else void checkAccess(); }} />;
        }

        if (isLoading) return <p className="text-sm text-muted-foreground">Memuat PO...</p>;
        if (readFailed || !data) {
            if (savedRefreshFailed) return <MutationOutcomeNotice title="PO tersimpan. Data terbaru gagal dimuat." actionLabel="Muat Ulang" disabled={isFetching} onAction={() => void retrySaved()} />;
            return (
                <div className="flex flex-col items-start gap-3">
                    <p className="text-sm text-destructive">Gagal memuat PO.</p>
                    <Button variant="outline" size="sm" onClick={() => refetch()}>
                        Coba lagi
                    </Button>
                </div>
            );
        }
        return (
            <PurchaseOrderCapabilityGuard category={data.category} capability="read">
                <div className="flex w-full flex-col gap-5">
                    {savedRefreshFailed && <MutationOutcomeNotice title="PO tersimpan. Data terbaru gagal dimuat." actionLabel="Muat Ulang" disabled={isFetching} onAction={() => void retrySaved()} />}
                    {current && editor === null && <MutationOutcomeNotice title={attemptTitle(current.phase)} actionLabel="Buka Form" disabled={!has(poPermission(data.category, current.target.kind === "submit" || current.target.kind === "cancel" ? "order" : current.target.kind))} onAction={() => openEditor(current.target.kind)} />}
                    <PurchaseOrderDetail po={data} slot={slot} editor={editor} readFailure={keepCancelDialog} onEditorChange={(next, closing) => {
                        if (currentIdentity.current !== identity) return;
                        if (next !== null) return openEditor(next);
                        setEditorState((previous) => previous?.identity === identity && previous.token === activeEditor?.token && (closing === undefined || previous.kind === closing) ? null : previous);
                    }} onRefreshResult={markRefresh} onOpenPanel={(request) => setPanelState({ identity, request })} />
                </div>
            </PurchaseOrderCapabilityGuard>
        );
    };
    // The panels sit beside the content: a failed read of the PO replaces the content and keeps an open panel with its input.
    return (
        <>
            {content()}
            <PurchaseOrderActionPanels
                request={panelState?.identity === identity ? panelState.request : null}
                onClose={() => setPanelState(null)}
                // A merge into another main draft removes this PO, so the detail of the main draft takes over.
                onMerged={({ main }) => { if (main.slug !== slug) void navigate({ to: "/purchase/po/$slug", params: { slug: main.slug }, replace: true }); }}
                onRefreshResult={markRefresh}
            />
        </>
    );
}
