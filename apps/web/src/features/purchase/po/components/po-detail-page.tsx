import { useNavigate, useParams } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { usePurchaseOrderDetail } from "../use.po";
import { PurchaseOrderDetail } from "./po-detail";
import { PurchaseOrderCapabilityGuard, purchaseOrderCapabilityAuth, resolvePurchaseOrderCapability, usePurchaseOrderCapability } from "../po-capability-guard";
import { useCommandAttemptSlot } from "@/hooks/use-command-attempt-slot";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { useAuthScope } from "@/features/auth/auth-scope";
import { purchaseOrderCommandIdentity, type PurchaseOrderCommand, type PurchaseOrderCommandTarget } from "../use.po-command";
import { useEffect, useRef, useState } from "react";
import { usePermissions } from "@/features/auth/use.permissions";
import { useStore } from "jotai";
import { poPermission, purchaseOrderDraftRoute, type PurchaseOrderCategory } from "../po-permissions";
import { useActionPoDeleteDraft } from "../use.po-delete-draft";
import { PoDeleteDraftRecovery } from "./po-delete-draft-outcome";
import { useQueryClient } from "@tanstack/react-query";
import { refetchQueryTargetsFresh } from "@/lib/query-refresh";
import { purchasePoKeys } from "../po.queries";

const attemptTitle = (phase: string) => phase === "failed"
    ? "Penyimpanan PO ditolak. Buka form untuk melihat alasannya."
    : "Status penyimpanan PO belum pasti.";

export function PurchaseOrderDetailPage() {
    const { slug } = useParams({ from: "/(application)/purchase/po/$slug/" });
    const { data, isLoading, isFetching, isError, refetch } = usePurchaseOrderDetail(slug);
    const slot = useCommandAttemptSlot<PurchaseOrderCommand, string, PurchaseOrderCommandTarget>();
    // The delete flow lives here, not in its dialog: a detail refetch that answers 404 after a lost answer replaces the dialog,
    // and the status and the check path must survive that (P2-R1-F3).
    const deleteFlow = useActionPoDeleteDraft(slug);
    const navigate = useNavigate();
    const draftCategory = useRef<PurchaseOrderCategory | undefined>(undefined);
    if (data !== undefined) draftCategory.current = data.category;
    const scope = useAuthScope();
    const queryClient = useQueryClient();
    const store = useStore();
    const { has } = usePermissions();
    const [editorState, setEditorState] = useState<{ identity: string; kind: PurchaseOrderCommand["kind"]; token: number } | null>(null);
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
    useEffect(() => { setAccessChecked(null); }, [current?.key]);
    useEffect(() => { if (capability.status === "allowed") setAccessChecked(null); }, [capability.status]);
    useEffect(() => {
        setSavedRefreshIdentity((previous) => previous !== null && previous !== identity ? null : previous);
        setEditorState((previous) => previous !== null && previous.identity !== identity ? null : previous);
    }, [identity, savedRefreshIdentity]);
    useEffect(() => {
        if (attempt && (attempt.identity !== purchaseOrderCommandIdentity(scope, slug) || attempt.target.slug !== slug)) {
            slot.release(attempt.key);
        }
    }, [attempt, scope, slug, slot.release]);
    useEffect(() => { if (current && (isError || capability.status === "denied")) setEditorState((previous) => previous?.identity === identity ? null : previous); }, [current, isError, capability.status, identity]);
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

    // The outcome of a delete stays on screen when the detail cannot show its dialog: the refetch failed, the draft left DRAFT, or the
    // delete key is gone. The first body, the check, and the resend live in the flow (P2-R1-F3).
    const deleteOutcome = deleteFlow.phase === "uncertain" || deleteFlow.phase === "gone";
    if (deleteOutcome && (isError || !data || data.status !== "DRAFT" || !has(poPermission(data.category, "delete")))) {
        const listRoute = draftCategory.current === undefined ? "/purchase/po" : purchaseOrderDraftRoute[draftCategory.current];
        return <PoDeleteDraftRecovery flow={deleteFlow} onDeleted={() => void navigate({ to: listRoute })} />;
    }

    if (current && (isLoading || isError || !data || capability.status !== "allowed")) {
        const changed = !isLoading && !isFetching && !isError && data && capability.status === "denied" && accessChecked === current.key;
        return <MutationOutcomeNotice title={changed ? "Akses Anda berubah. Muat ulang halaman untuk melihat PO ini." : attemptTitle(current.phase)}
            actionLabel={changed ? "Muat Ulang Halaman" : "Periksa Akses"} disabled={isLoading || isFetching}
            onAction={() => { if (changed) window.location.reload(); else void checkAccess(); }} />;
    }

    if (isLoading) return <p className="text-sm text-muted-foreground">Memuat PO...</p>;
    if (isError || !data) {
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
                {current && editor === null && <MutationOutcomeNotice title={attemptTitle(current.phase)} actionLabel="Buka Form" disabled={!has(poPermission(data.category, current.target.kind === "submit" ? "order" : current.target.kind))} onAction={() => openEditor(current.target.kind)} />}
                <PurchaseOrderDetail po={data} slot={slot} deleteFlow={deleteFlow} editor={editor} onEditorChange={(next, closing) => {
                    if (currentIdentity.current !== identity) return;
                    if (next !== null) return openEditor(next);
                    setEditorState((previous) => previous?.identity === identity && previous.token === activeEditor?.token && (closing === undefined || previous.kind === closing) ? null : previous);
                }} onRefreshResult={(fresh) => {
                    if (currentIdentity.current === identity) setSavedRefreshIdentity((previous) => fresh ? (previous === identity ? null : previous) : identity);
                }} />
            </div>
        </PurchaseOrderCapabilityGuard>
    );
}
