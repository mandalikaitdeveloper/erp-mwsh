import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { usePageTitle } from "@/components/providers/page-title";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { usePermissions } from "@/features/auth/use.permissions";
import { formatNumber, formatWib } from "@/lib/utils";
import { PERMISSIONS } from "@/shared/permissions";
import { notificationAtom } from "@/shared/store";
import { OUTLET_RETURN_STATUS_LABELS } from "../outlet-return.labels";
import { validateOutletReturnSearch } from "../outlet-return-search";
import { useActionReverseOutletReturn, useOutletReturnDetail } from "../use.outlet-return";
import { OutletReturnAttachmentList } from "./outlet-return-attachment-list";
import { OUTLET_RETURN_REVERSED_MESSAGE, OutletReturnReverseDialog } from "./outlet-return-reverse-dialog";

/** Dokumen retur outlet (ui.md S7e): an object page that only shows. "Balik Dokumen" is the one action, for a posted receipt and the reversal key. */
export function OutletReturnDetailScreen({ slug }: { slug: string }) {
    usePageTitle("Dokumen Retur Outlet");
    const setNotification = useSetAtom(notificationAtom);
    const query = useOutletReturnDetail(slug);
    const document = query.data?.document;
    const outcome = useActionReverseOutletReturn(slug);
    const { has } = usePermissions();
    const [open, setOpen] = useState(false);
    const [checking, setChecking] = useState(false);
    const [checkError, setCheckError] = useState(false);
    const back = <Link to="/warehouse/item-stock/fg/outlet-return" search={validateOutletReturnSearch({})} className="text-sm text-primary">Kembali ke Retur Outlet</Link>;
    const check = async () => {
        setChecking(true);
        setCheckError(false);
        try {
            const result = await query.refetch();
            if (result.isError) setCheckError(true);
            else if (result.data?.document.status === "REVERSED") {
                outcome.discard();
                setNotification({ title: "Retur Outlet", message: OUTLET_RETURN_REVERSED_MESSAGE });
                setOpen(false);
            }
        } catch { setCheckError(true); } finally { setChecking(false); }
    };
    if (query.isLoading) return <TableSkeleton />;
    if (!document) {
        return <div className="flex w-full flex-col gap-5">{back}<h1 className="text-2xl font-bold">Dokumen Retur Outlet</h1>
            <Alert variant="destructive"><AlertTitle>Retur outlet gagal dimuat. Coba lagi.</AlertTitle><AlertDescription><Button type="button" size="sm" variant="outline" onClick={() => void query.refetch()}>Coba Lagi</Button></AlertDescription></Alert></div>;
    }
    const reversible = document.status === "POSTED" && has(PERMISSIONS.warehouse.itemStockFgReverseReject);
    return <div className="flex w-full min-w-0 flex-col gap-5">
        {back}
        <header className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-bold">{document.document_number}</h1>
            <Badge variant="outline">{OUTLET_RETURN_STATUS_LABELS[document.status]}</Badge>
            {reversible && <Button className="ml-auto" variant="outline" onClick={() => setOpen(true)}>Balik Dokumen</Button>}
        </header>
        {!open && outcome.status === "uncertain" && <MutationOutcomeNotice title="Status penyimpanan belum pasti" description={`Pembalikan ${document.document_number} belum dipastikan. Muat ulang halaman untuk memastikan.`} actionLabel="Muat Ulang" disabled={checking} onAction={() => void check()} />}
        {!open && outcome.status === "uncertain" && checkError && <Alert variant="destructive"><AlertTitle>Data terbaru gagal dimuat. Coba lagi.</AlertTitle></Alert>}
        {open && <OutletReturnReverseDialog documentNumber={document.document_number} version={document.version} outcome={outcome} onClose={() => { setCheckError(false); setOpen(false); }} onCheck={check} checking={checking} checkError={checkError} />}
        <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div><dt>Gudang</dt><dd>{document.location.name}</dd></div>
            <div><dt>Outlet</dt><dd>{document.outlet.code} — {document.outlet.name}</dd></div>
            <div><dt>Tanggal Kejadian</dt><dd>{document.occurred_on}</dd></div>
            <div><dt>Waktu Posting</dt><dd>{formatWib(document.posted_at)}</dd></div>
            <div><dt>Dibuat Oleh</dt><dd>{document.created_by}</dd></div>
        </dl>
        <section><h2 className="text-lg font-semibold">Rincian</h2>
            <p>{document.reason}</p>
            <p>Catatan: {document.notes ?? "—"}</p>
            {document.status === "REVERSED" && <>
                <p>Alasan pembalikan: {document.reversal_reason ?? "—"}</p>
                <p>Dibalik oleh: {document.reversed_by ?? "—"}{document.reversed_at ? `, ${formatWib(document.reversed_at)}` : ""}</p>
            </>}
        </section>
        <section className="flex flex-col gap-2"><h2 className="text-lg font-semibold">Barang</h2>
            <Table>
                <TableHeader><TableRow>
                    <TableHead>SKU</TableHead><TableHead>Nama</TableHead>
                    <TableHead className="text-right">Jumlah</TableHead><TableHead className="text-right">Return Sebelum</TableHead><TableHead className="text-right">Return Sesudah</TableHead>
                </TableRow></TableHeader>
                <TableBody>{document.lines.map((line) => (
                    <TableRow key={line.item.id}>
                        <TableCell className="font-semibold">{line.item.sku}</TableCell>
                        <TableCell>{line.item.name}</TableCell>
                        <TableCell className="text-right tabular-nums">{formatNumber(line.qty)}</TableCell>
                        <TableCell className="text-right tabular-nums">{formatNumber(line.return_before)}</TableCell>
                        <TableCell className="text-right tabular-nums">{formatNumber(line.return_after)}</TableCell>
                    </TableRow>
                ))}</TableBody>
            </Table>
        </section>
        <OutletReturnAttachmentList slug={slug} attachments={document.attachments} />
    </div>;
}
