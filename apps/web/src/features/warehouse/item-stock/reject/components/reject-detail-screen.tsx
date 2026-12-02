import { useState } from "react";
import { useSetAtom } from "jotai";
import { notificationAtom } from "@/shared/store";
import { Link } from "@tanstack/react-router";
import { usePageTitle } from "@/components/providers/page-title";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { Badge } from "@/components/ui/badge";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { formatNumber, formatWib } from "@/lib/utils";
import { useActionReverseReject, useRejectDetail } from "../use.reject";
import { ReverseRejectDialog } from "./reverse-reject-dialog";
import { RejectAttachmentList } from "./reject-attachment-list";
import { REJECT_STATUS_LABELS } from "../reject.labels";
import { validateRejectSearch } from "../reject-search";

export function RejectDetailScreen({ slug }: { slug: string }) {
    usePageTitle("Dokumen Reject");
    const setNotification = useSetAtom(notificationAtom);
    const query = useRejectDetail(slug);
    const document = query.data?.document;
    const outcome = useActionReverseReject(slug);
    const { has } = usePermissions();
    const [open, setOpen] = useState(false);
    const [checking, setChecking] = useState(false);
    const [checkError, setCheckError] = useState(false);
    const check = async () => {
        setChecking(true);
        setCheckError(false);
        try {
            const result = await query.refetch();
            if (result.isError) setCheckError(true);
            else if (result.data?.document.status === "REVERSED" && result.data.document.reversed_by) {
                outcome.discard();
                setNotification({ title: "Berhasil", message: "Dokumen reject dibalik" });
                setOpen(false);
            }
        } catch { setCheckError(true); } finally { setChecking(false); }
    };
    if (query.isLoading) return <TableSkeleton />;
    if (query.isError || !document) return <div className="flex w-full flex-col gap-5"><Link to="/warehouse/item-stock/fg/reject" search={validateRejectSearch({})} className="text-sm text-primary">Kembali ke Riwayat Reject</Link><h1 className="text-2xl font-bold">Dokumen Reject</h1><Alert variant="destructive"><AlertTitle>Dokumen reject gagal dimuat. Coba lagi.</AlertTitle><AlertDescription><Button type="button" size="sm" variant="outline" onClick={() => void query.refetch()}>Coba Lagi</Button></AlertDescription></Alert></div>;
    return <div className="flex w-full flex-col gap-5">
        <Link to="/warehouse/item-stock/fg/reject" search={validateRejectSearch({})} className="text-sm text-primary">Kembali ke Riwayat Reject</Link>
        <header className="flex items-center gap-3"><h1 className="text-2xl font-bold">{document.document_number}</h1><Badge variant="outline">{REJECT_STATUS_LABELS[document.status]}</Badge>{has(PERMISSIONS.warehouse.itemStockFgReverseReject) && document.status === "POSTED" && document.operation === "RECLASSIFY" && !document.reversal_of && !document.reversed_by && <Button className="ml-auto" variant="outline" onClick={() => setOpen(true)}>Balik Dokumen</Button>}</header>
        {!open && outcome.status === "uncertain" && <MutationOutcomeNotice title="Status penyimpanan belum pasti" description={`Pembalikan ${document.document_number} belum dipastikan. Muat ulang halaman untuk memastikan.`} actionLabel="Muat Ulang" disabled={checking} onAction={() => void check()} />}
        {open && <ReverseRejectDialog documentNumber={document.document_number} version={document.version} outcome={outcome} onClose={() => { setCheckError(false); setOpen(false); }} onCheck={check} checking={checking} checkError={checkError} />}
        {!open && outcome.status === "uncertain" && checkError && <Alert variant="destructive"><AlertTitle>Data terbaru gagal dimuat. Coba lagi.</AlertTitle></Alert>}
        <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div><dt>Item</dt><dd>{document.item.sku} — {document.item.name}</dd></div>
            <div><dt>Lokasi</dt><dd>{document.location.name}</dd></div>
            <div><dt>Tanggal Kejadian</dt><dd>{document.occurred_on}</dd></div>
            <div><dt>Waktu Posting</dt><dd>{formatWib(document.posted_at)}</dd></div>
            <div><dt>Jumlah Reject</dt><dd>{formatNumber(document.qty)}</dd></div>
            <div><dt>Dibuat Oleh</dt><dd>{document.created_by}</dd></div>
        </dl>
        <section><h2 className="text-lg font-semibold">Rincian</h2><p>Alasan: {document.reason}</p><p>Catatan: {document.notes ?? "—"}</p></section>
        <section><h2 className="text-lg font-semibold">Perubahan Saldo Kondisi</h2>
            <p>GOOD {formatNumber(document.balances.good.before)} ke {formatNumber(document.balances.good.after)}</p>
            <p>REJECT {formatNumber(document.balances.reject.before)} ke {formatNumber(document.balances.reject.after)}</p>
        </section>
        <section><h2 className="text-lg font-semibold">Dokumen Terkait</h2>
            {[document.reversal_of, document.reversed_by].filter((ref) => ref !== null).map((ref) => <Link key={ref.slug} to="/warehouse/item-stock/fg/reject/$slug" params={{ slug: ref.slug }} className="text-primary">{ref.document_number}</Link>)}
        </section>
        <RejectAttachmentList slug={slug} attachments={document.attachments} />
    </div>;
}
