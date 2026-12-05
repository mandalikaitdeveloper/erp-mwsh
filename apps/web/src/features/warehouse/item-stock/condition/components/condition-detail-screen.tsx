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
import { useActionReverseCondition, useConditionDetail } from "../use.condition";
import { ReverseConditionDialog } from "./reverse-condition-dialog";
import { ConditionAttachmentList } from "./condition-attachment-list";
import { CONDITION_STATUS_LABELS } from "../condition.labels";
import { conditionLabel } from "../condition-moves";
import { conditionMoveText } from "../condition-view";
import { validateConditionSearch } from "../condition-search";

export function ConditionDetailScreen({ slug }: { slug: string }) {
    usePageTitle("Dokumen Kondisi");
    const setNotification = useSetAtom(notificationAtom);
    const query = useConditionDetail(slug);
    const document = query.data?.document;
    const outcome = useActionReverseCondition(slug);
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
                setNotification({ title: "Berhasil", message: "Dokumen kondisi dibalik" });
                setOpen(false);
            }
        } catch { setCheckError(true); } finally { setChecking(false); }
    };
    if (query.isLoading) return <TableSkeleton />;
    if (!document) return <div className="flex w-full flex-col gap-5"><Link to="/warehouse/item-stock/fg/condition" search={validateConditionSearch({})} className="text-sm text-primary">Kembali ke Riwayat Kondisi</Link><h1 className="text-2xl font-bold">Dokumen Kondisi</h1><Alert variant="destructive"><AlertTitle>Dokumen kondisi gagal dimuat. Coba lagi.</AlertTitle><AlertDescription><Button type="button" size="sm" variant="outline" onClick={() => void query.refetch()}>Coba Lagi</Button></AlertDescription></Alert></div>;
    // The condition the document drains first: the source of a move, the condition a reversal takes back.
    const balances = [...document.balances].sort((a, b) => Number(b.condition === document.from_condition) - Number(a.condition === document.from_condition));
    return <div className="flex w-full flex-col gap-5">
        <Link to="/warehouse/item-stock/fg/condition" search={validateConditionSearch({})} className="text-sm text-primary">Kembali ke Riwayat Kondisi</Link>
        <header className="flex items-center gap-3"><h1 className="text-2xl font-bold">{document.document_number}</h1><Badge variant="outline">{CONDITION_STATUS_LABELS[document.status]}</Badge><Badge variant="secondary">{conditionMoveText(document)}</Badge>{has(PERMISSIONS.warehouse.itemStockFgReverseReject) && document.status === "POSTED" && document.operation === "RECLASSIFY" && !document.reversal_of && !document.reversed_by && <Button className="ml-auto" variant="outline" onClick={() => setOpen(true)}>Balik Dokumen</Button>}</header>
        {!open && outcome.status === "uncertain" && <MutationOutcomeNotice title="Status penyimpanan belum pasti" description={`Pembalikan ${document.document_number} belum dipastikan. Muat ulang halaman untuk memastikan.`} actionLabel="Muat Ulang" disabled={checking} onAction={() => void check()} />}
        {open && <ReverseConditionDialog documentNumber={document.document_number} version={document.version} drainedCondition={document.to_condition} outcome={outcome} onClose={() => { setCheckError(false); setOpen(false); }} onCheck={check} checking={checking} checkError={checkError} />}
        {!open && outcome.status === "uncertain" && checkError && <Alert variant="destructive"><AlertTitle>Data terbaru gagal dimuat. Coba lagi.</AlertTitle></Alert>}
        <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div><dt>Item</dt><dd>{document.item.sku} — {document.item.name}</dd></div>
            <div><dt>Lokasi</dt><dd>{document.location.name}</dd></div>
            <div><dt>Tanggal Kejadian</dt><dd>{document.occurred_on}</dd></div>
            <div><dt>Waktu Posting</dt><dd>{formatWib(document.posted_at)}</dd></div>
            <div><dt>Jumlah</dt><dd>{formatNumber(document.qty)}</dd></div>
            <div><dt>Dibuat Oleh</dt><dd>{document.created_by}</dd></div>
        </dl>
        <section><h2 className="text-lg font-semibold">Rincian</h2><p>Alasan: {document.reason}</p><p>Catatan: {document.notes ?? "—"}</p></section>
        <section><h2 className="text-lg font-semibold">Perubahan Saldo Kondisi</h2>
            {balances.map((balance) => <p key={balance.condition}>{conditionLabel(balance.condition)} {formatNumber(balance.before)} ke {formatNumber(balance.after)}</p>)}
        </section>
        <section><h2 className="text-lg font-semibold">Dokumen Terkait</h2>
            {[document.reversal_of, document.reversed_by].filter((ref) => ref !== null).map((ref) => <Link key={ref.slug} to="/warehouse/item-stock/fg/condition/$slug" params={{ slug: ref.slug }} className="text-primary">{ref.document_number}</Link>)}
        </section>
        <ConditionAttachmentList slug={slug} attachments={document.attachments} />
    </div>;
}
