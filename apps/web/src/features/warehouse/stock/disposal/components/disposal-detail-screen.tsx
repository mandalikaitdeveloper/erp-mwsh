import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { usePageTitle } from "@/components/providers/page-title";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { usePermissions } from "@/features/auth/use.permissions";
import { formatNumber, formatQuantity, formatWib } from "@/lib/utils";
import { ItemStockAttachmentList } from "@/features/warehouse/stock/components/item-stock-attachment-list";
import { formatItemStockDay } from "@/features/warehouse/stock/item-stock-date";
import { DISPOSAL_PATHS, DISPOSAL_STATUS_LABELS, DISPOSAL_TYPE_CONFIG } from "../disposal.labels";
import type { ItemStockType } from "../disposal.service";
import { validateDisposalSearch } from "../disposal-search";
import { downloadDisposalAttachment, useActionApproveDisposal, useActionCancelDisposal, useDisposalDetail } from "../use.disposal";
import { DisposalApproveDialog } from "./disposal-approve-dialog";
import { DisposalAttachmentUpload } from "./disposal-attachment-upload";
import { DisposalCancelDialog } from "./disposal-cancel-dialog";

type Dialog = "approve" | "cancel" | null;

/**
 * Dokumen pemusnahan (ui.md S7e): an object page. While the status waits, the header has "Setujui" (success, the one
 * primary, approve key), and "Ubah" and "Batalkan" (outline, dispose key). A closed document shows no action (AC135, AC136).
 */
export function DisposalDetailScreen({ slug, type = "fg" }: { slug: string; type?: ItemStockType }) {
    usePageTitle("Dokumen Pemusnahan");
    const query = useDisposalDetail(slug, type);
    const document = query.data?.document;
    const approve = useActionApproveDisposal(slug, type);
    const cancel = useActionCancelDisposal(slug, type);
    const { has } = usePermissions();
    const [dialog, setDialog] = useState<Dialog>(null);
    const paths = DISPOSAL_PATHS[type];
    const keys = DISPOSAL_TYPE_CONFIG[type];
    // An RM document holds 2 decimals; an FG document holds whole numbers.
    const show = type === "rm" ? formatQuantity : formatNumber;
    const back = <Link to={paths.list} search={validateDisposalSearch({})} className="text-sm text-primary">Kembali ke Pemusnahan</Link>;
    if (query.isLoading) return <TableSkeleton />;
    if (!document) {
        return <div className="flex w-full flex-col gap-5">{back}<h1 className="text-2xl font-bold">Dokumen Pemusnahan</h1>
            <Alert variant="destructive"><AlertTitle>Pemusnahan gagal dimuat. Coba lagi.</AlertTitle><AlertDescription><Button type="button" size="sm" variant="outline" onClick={() => void query.refetch()}>Coba Lagi</Button></AlertDescription></Alert></div>;
    }
    const waiting = document.status === "WAITING_APPROVAL";
    const canApprove = waiting && has(keys.approve);
    const canDispose = waiting && has(keys.dispose);
    return <div className="flex w-full min-w-0 flex-col gap-5">
        {back}
        <header className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-bold">{document.document_number}</h1>
            <Badge variant="outline">{DISPOSAL_STATUS_LABELS[document.status]}</Badge>
            <div className="ml-auto flex flex-wrap gap-2">
                {canDispose && <Button asChild variant="outline"><Link to={paths.edit} params={{ slug }}>Ubah</Link></Button>}
                {canDispose && <Button type="button" variant="outline" onClick={() => setDialog("cancel")}>Batalkan</Button>}
                {canApprove && <Button type="button" variant="success" onClick={() => setDialog("approve")}>Setujui</Button>}
            </div>
        </header>
        {dialog === "approve" && <DisposalApproveDialog document={document} approve={approve} onClose={() => setDialog(null)} />}
        {dialog === "cancel" && <DisposalCancelDialog document={document} cancel={cancel} onClose={() => setDialog(null)} />}
        <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div><dt>Gudang</dt><dd>{document.location.name}</dd></div>
            <div><dt>Tanggal Kejadian</dt><dd>{formatItemStockDay(document.occurred_on)}</dd></div>
            <div><dt>Dibuat Oleh</dt><dd>{document.created_by}</dd></div>
            <div><dt>Disetujui Oleh</dt><dd>{document.approved_by ?? "—"}</dd></div>
            {document.approved_at && <div><dt>Waktu Persetujuan</dt><dd>{formatWib(document.approved_at)}</dd></div>}
        </dl>
        <section><h2 className="text-lg font-semibold">Rincian</h2>
            <p>{document.reason}</p>
            <p>Catatan: {document.notes ?? "—"}</p>
            {document.status === "CANCELLED" && <>
                <p>Alasan pembatalan: {document.cancel_reason ?? "—"}</p>
                <p>Dibatalkan oleh: {document.cancelled_by ?? "—"}{document.cancelled_at ? `, ${formatWib(document.cancelled_at)}` : ""}</p>
            </>}
        </section>
        <section className="flex flex-col gap-2"><h2 className="text-lg font-semibold">Barang</h2>
            <Table>
                <TableHeader><TableRow>
                    <TableHead>SKU</TableHead><TableHead>Nama</TableHead>
                    <TableHead className="text-right">Jumlah</TableHead><TableHead className="text-right">Gudang Reject: Saldo</TableHead><TableHead className="text-right">Gudang Reject: Dipesan</TableHead>
                </TableRow></TableHeader>
                <TableBody>{document.lines.map((line) => (
                    <TableRow key={line.item.id}>
                        <TableCell className="font-semibold">{line.item.sku}</TableCell>
                        <TableCell>{line.item.name}</TableCell>
                        <TableCell className="text-right tabular-nums">{show(line.qty)}</TableCell>
                        <TableCell className="text-right tabular-nums">{show(line.reject_qty)}</TableCell>
                        <TableCell className="text-right tabular-nums">{show(line.reject_reserved_qty)}</TableCell>
                    </TableRow>
                ))}</TableBody>
            </Table>
        </section>
        <section className="flex flex-col gap-2">
            <div className="flex items-start justify-between gap-3">
                <h2 className="text-lg font-semibold">Lampiran ({document.attachments.length})</h2>
                {canDispose && <DisposalAttachmentUpload slug={slug} type={type} />}
            </div>
            <ItemStockAttachmentList slug={slug} attachments={document.attachments} download={(target, attachmentSlug, tab) => downloadDisposalAttachment(target, attachmentSlug, tab, type)} />
        </section>
    </div>;
}
