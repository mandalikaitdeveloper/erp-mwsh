import { useParams } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { usePurchaseOrderDetail } from "../use.po";
import { PurchaseOrderDetail } from "./po-detail";
import { PurchaseOrderCapabilityGuard } from "../po-capability-guard";
import { usePurchaseOrderCapability } from "../po-capability-guard";
import { useCommandAttemptSlot } from "@/hooks/use-command-attempt-slot";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { useTrackingAuthScope } from "@/features/purchase/tracking/tracking-scope";
import { purchaseOrderCommandIdentity, type PurchaseOrderCommand, type PurchaseOrderCommandTarget } from "../use.po-command";
import { useEffect, useState } from "react";
import { usePermissions } from "@/features/auth/use.permissions";
import { poPermission } from "../po-permissions";
import { useQueryClient } from "@tanstack/react-query";
import { refetchQueryTargetsFresh } from "@/lib/query-refresh";
import { purchasePoKeys } from "../po.queries";

export function PurchaseOrderDetailPage() {
    const { slug } = useParams({ from: "/(application)/purchase/po/$slug/" });
    const { data, isLoading, isFetching, isError, refetch } = usePurchaseOrderDetail(slug);
    const slot = useCommandAttemptSlot<PurchaseOrderCommand, string, PurchaseOrderCommandTarget>();
    const scope = useTrackingAuthScope();
    const queryClient = useQueryClient();
    const { has } = usePermissions();
    const [editor, setEditor] = useState<PurchaseOrderCommand["kind"] | null>(null);
    const [savedRefreshIdentity, setSavedRefreshIdentity] = useState<string | null>(null);
    const [accessChecked, setAccessChecked] = useState(false);
    const capability = usePurchaseOrderCapability(data?.category ?? "LOCAL", "read");
    const attempt = slot.attempt;
    const identity = purchaseOrderCommandIdentity(scope, slug);
    const savedRefreshFailed = savedRefreshIdentity === identity;
    const current = attempt !== null && attempt.identity === purchaseOrderCommandIdentity(scope, slug) && attempt.target.slug === slug ? attempt : null;
    useEffect(() => { setAccessChecked(false); }, [current?.key]);
    useEffect(() => {
        if (attempt && (attempt.identity !== purchaseOrderCommandIdentity(scope, slug) || attempt.target.slug !== slug)) {
            slot.release(attempt.key);
            setEditor(null);
        }
    }, [attempt, scope, slug, slot.release]);
    useEffect(() => { if (current && (isFetching || isError || capability.status === "denied")) setEditor(null); }, [current, isFetching, isError, capability.status]);
    const checkAccess = async () => {
        const response = await refetch();
        if (response.data !== undefined && !response.isError) setAccessChecked(true);
    };
    const retrySaved = async () => {
        if (await refetchQueryTargetsFresh(queryClient, [purchasePoKeys.detail(slug)])) setSavedRefreshIdentity(null);
    };

    if (current && (isLoading || isFetching || isError || !data || capability.status !== "allowed")) {
        const changed = !isLoading && !isFetching && !isError && data && capability.status === "denied" && accessChecked;
        return <MutationOutcomeNotice title={changed ? "Akses Anda berubah. Muat ulang halaman untuk melihat PO ini." : "Status penyimpanan PO belum pasti."}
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
                {current && editor === null && <MutationOutcomeNotice title={current.phase === "failed" ? "Penyimpanan PO ditolak. Buka form untuk melihat alasannya." : "Status penyimpanan PO belum pasti."} actionLabel="Buka Form" disabled={!has(poPermission(data.category, current.target.kind === "submit" ? "order" : current.target.kind))} onAction={() => setEditor(current.target.kind)} />}
                <PurchaseOrderDetail po={data} slot={slot} editor={editor} onEditorChange={setEditor} onRefreshResult={(fresh) => setSavedRefreshIdentity(fresh ? null : identity)} />
            </div>
        </PurchaseOrderCapabilityGuard>
    );
}
