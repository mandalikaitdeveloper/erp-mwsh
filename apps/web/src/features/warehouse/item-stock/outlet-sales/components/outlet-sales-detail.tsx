import { useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { Can } from "@/components/auth/can";
import { ObjectPageBackLink, ObjectPageHeader } from "@/components/layout/object-page";
import { usePageTitle } from "@/components/providers/page-title";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusPill } from "@/components/ui/status-pill";
import { formatNumber, formatWib } from "@/lib/utils";
import { PERMISSIONS } from "@/shared/permissions";
import { notificationAtom } from "@/shared/store";
import { OUTLET_SALES_IMPORT_TAB_SEARCH } from "@/features/warehouse/item-stock/outlet/outlet-state";
import { OUTLET_SALES_CANCEL_SAVED, OUTLET_SALES_STATUS_CLASSES, OUTLET_SALES_STATUS_LABEL } from "../outlet-sales.labels";
import type { OutletSalesLinesSearch } from "../outlet-sales-state";
import { formatSalesDate } from "../outlet-sales-view";
import { useActionCancelOutletSalesImport, useOutletSalesImport } from "../use.outlet-sales";
import { OutletSalesCancelDialog } from "./outlet-sales-cancel-dialog";
import { OutletSalesLines } from "./outlet-sales-lines";

function Fact({ label, children }: { label: string; children: ReactNode }) {
    return (
        <div className="min-w-0">
            <dt className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</dt>
            <dd className="break-words text-sm font-semibold text-foreground">{children}</dd>
        </div>
    );
}

interface OutletSalesDetailProps {
    slug: string;
    /** The URL state of the section "Baris": the route validates it. */
    search: OutletSalesLinesSearch;
    /** Writes a patch of the URL state. An undefined value removes its key. */
    onSearchChange: (patch: Partial<OutletSalesLinesSearch>) => void;
}

/**
 * One sales import as an object page (ui.md S7g, `/outlet/item-stock/sales-import/$slug`; BR96): the header facts and totals, and the
 * section "Baris". "Batalkan Impor" is the one action. It shows only on a posted import and only with the import key (BR93, BR94);
 * the server decides the cancel (FS01).
 */
export function OutletSalesDetail({ slug, search, onSearchChange }: OutletSalesDetailProps) {
    const query = useOutletSalesImport(slug);
    const document = query.data;
    usePageTitle(document ? `Impor Penjualan: ${document.document_number}` : "Impor Penjualan");
    const setNotification = useSetAtom(notificationAtom);
    // The outcome lives in this page: a lost answer keeps its slot after the dialog closes, so a reopened dialog resends the same key (FS12).
    const outcome = useActionCancelOutletSalesImport(slug);
    const [open, setOpen] = useState(false);
    const [checking, setChecking] = useState(false);
    const [checkError, setCheckError] = useState(false);

    // "Periksa Data" and "Muat Ulang" read the import again: a cancel that the lost answer did commit shows as cancelled.
    const check = async () => {
        setChecking(true);
        setCheckError(false);
        try {
            const result = await query.refetch();
            if (result.isError) setCheckError(true);
            else if (result.data?.status === "CANCELLED") {
                outcome.discard();
                setNotification({ title: "Berhasil", message: OUTLET_SALES_CANCEL_SAVED });
                setOpen(false);
            }
        } catch {
            setCheckError(true);
        } finally {
            setChecking(false);
        }
    };

    if (query.isPending) return <div aria-label="Memuat impor penjualan" className="space-y-3"><Skeleton className="h-10 w-1/2" /><Skeleton className="h-64 w-full" /></div>;
    if (!document) {
        return (
            <Alert variant="destructive">
                <AlertDescription>Data impor penjualan gagal dimuat. Periksa koneksi, lalu coba lagi.</AlertDescription>
                <Button type="button" variant="outline" onClick={() => void query.refetch()}>Coba Lagi</Button>
            </Alert>
        );
    }

    const cancelled = document.status === "CANCELLED";
    return (
        <div className="flex w-full min-w-0 flex-col gap-5">
            <ObjectPageHeader
                navigationLabel="Bagian Impor Penjualan"
                backLink={<Link to="/outlet/item-stock" search={OUTLET_SALES_IMPORT_TAB_SEARCH}><ObjectPageBackLink>Kembali ke Stok Item Outlet</ObjectPageBackLink></Link>}
                title={document.document_number}
                statuses={<StatusPill className={OUTLET_SALES_STATUS_CLASSES[document.status]}>{OUTLET_SALES_STATUS_LABEL[document.status]}</StatusPill>}
                actions={(
                    <div className="flex w-full shrink-0 flex-wrap items-center justify-end gap-2 md:w-auto">
                        <Can perm={PERMISSIONS.outlet.itemStockSalesImport}>
                            {!cancelled && <Button type="button" size="sm" variant="outline" className="border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={() => setOpen(true)}>Batalkan Impor</Button>}
                        </Can>
                    </div>
                )}
            />

            {!open && outcome.status === "uncertain" && (
                <MutationOutcomeNotice title="Status penyimpanan belum pasti" description={`Pembatalan ${document.document_number} belum dipastikan. Muat ulang halaman untuk memastikan.`} actionLabel="Muat Ulang" disabled={checking} onAction={() => void check()} />
            )}
            {!open && outcome.status === "uncertain" && checkError && (
                <Alert variant="destructive" className="rounded-md"><AlertDescription>Data terbaru gagal dimuat. Coba lagi.</AlertDescription></Alert>
            )}
            {open && !cancelled && (
                <OutletSalesCancelDialog document={document} outcome={outcome} onClose={() => { setCheckError(false); setOpen(false); }} onCheck={check} checking={checking} checkError={checkError} />
            )}

            <Card className="gap-0 rounded-md border-border py-0 shadow-none">
                <CardContent className="flex flex-col gap-4 p-4">
                    <dl className="grid grid-cols-2 gap-x-6 gap-y-3 md:grid-cols-4">
                        <Fact label="Tanggal Penjualan">{formatSalesDate(document.sales_date)}</Fact>
                        <Fact label="Diimpor oleh">{document.created_by}</Fact>
                        <Fact label="Waktu Posting">{formatWib(document.posted_at)}</Fact>
                    </dl>
                    <dl className="grid grid-cols-2 gap-x-6 gap-y-3 md:grid-cols-4">
                        <Fact label="Outlet">{formatNumber(document.outlet_count)}</Fact>
                        <Fact label="Baris">{formatNumber(document.line_count)}</Fact>
                        <Fact label="Total Penjualan">{formatNumber(document.sales_qty)}</Fact>
                        <Fact label="Total Retur Pelanggan">{formatNumber(document.customer_return_qty)}</Fact>
                    </dl>
                    {cancelled && document.cancelled_at && (
                        <dl className="grid grid-cols-2 gap-x-6 gap-y-3 border-t border-border pt-4 md:grid-cols-4">
                            <Fact label="Dibatalkan oleh">{document.cancelled_by}</Fact>
                            <Fact label="Waktu Batal">{formatWib(document.cancelled_at)}</Fact>
                            <div className="col-span-2"><Fact label="Alasan">{document.cancel_reason}</Fact></div>
                        </dl>
                    )}
                </CardContent>
            </Card>

            <Card className="gap-0 rounded-md border-border py-0 shadow-none">
                <CardHeader className="border-b border-border p-4"><h2 className="text-sm font-semibold text-foreground">Baris</h2></CardHeader>
                <CardContent className="min-w-0 p-4">
                    <OutletSalesLines slug={slug} outlets={document.outlets} search={search} onSearchChange={onSearchChange} />
                </CardContent>
            </Card>
        </div>
    );
}
