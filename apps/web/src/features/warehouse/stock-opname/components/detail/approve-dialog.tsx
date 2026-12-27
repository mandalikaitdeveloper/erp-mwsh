import { useState } from "react";
import { AlertTriangle, Loader2 } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { MAX_LIST_WINDOW } from "@erp/shared/lib/boundary";
import { formatNumber, formatQuantity } from "@/lib/utils";
import { useStockOpnameExtremeItems } from "@/features/warehouse/stock-opname/use.stock-opname";
import type { ResponseStockOpnameDTO } from "@erp/shared/warehouse/stock-opname/stock-opname.schema";
import { differenceTone, formatSignedDifference } from "./extreme-parts";

interface Props {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    slug: string;
    opname: ResponseStockOpnameDTO;
    diffItemCount: number;
    isPending: boolean;
    /** Receives the number of extreme items the approver confirmed (BR32). A rejected promise keeps the dialog open. */
    onApprove: (extremeConfirmedCount: number) => Promise<void>;
}

const approveDescription = (opname: ResponseStockOpnameDTO, diffItemCount: number): string =>
    opname.stock_domain === "ITEM"
        ? `Selisih ${diffItemCount} item masuk ke stok GOOD sekarang. ${opname.summary.outside_count ?? 0} item di luar toleransi.`
        : `${opname.summary.outside_count ?? 0} item di luar toleransi.`;

/**
 * Approve and post. With extreme items the dialog lists every one of them and enables "Approve" only after the
 * approver ticks the confirmation (AC49). With none, it is the plain confirmation and sends count 0 (BR32).
 */
export function StockOpnameApproveDialog({ open, onOpenChange, slug, opname, diffItemCount, isPending, onApprove }: Props) {
    const extremeCount = opname.summary.extreme_count ?? 0;
    const title = `Approve dan posting ${opname.document_number}?`;
    if (extremeCount === 0) {
        return (
            <ConfirmDialog
                open={open}
                onOpenChange={onOpenChange}
                title={title}
                description={approveDescription(opname, diffItemCount)}
                confirmLabel="Approve"
                isPending={isPending}
                onConfirm={() => onApprove(0)}
            />
        );
    }
    // Mounted only while open and keyed by the count: the ticked box resets when the dialog reopens or the count changes.
    return open ? (
        <ExtremeApproveDialog key={extremeCount} onOpenChange={onOpenChange} slug={slug} extremeCount={extremeCount} title={title} description={approveDescription(opname, diffItemCount)} isPending={isPending} onApprove={onApprove} />
    ) : null;
}

interface ExtremeProps {
    onOpenChange: (open: boolean) => void;
    slug: string;
    extremeCount: number;
    title: string;
    description: string;
    isPending: boolean;
    onApprove: (extremeConfirmedCount: number) => Promise<void>;
}

function ExtremeApproveDialog({ onOpenChange, slug, extremeCount, title, description, isPending, onApprove }: ExtremeProps) {
    const list = useStockOpnameExtremeItems(slug);
    const [checked, setChecked] = useState(false);
    const [busy, setBusy] = useState(false);
    const allLoaded = !list.isLoading && !list.isError && !list.hasNextPage && list.items.length >= list.total;
    // The list window stops the paging at MAX_LIST_WINDOW: the remaining items cannot be opened (FS10).
    const windowCapped = !list.isLoading && !list.isError && !list.hasNextPage && list.total > list.items.length;
    const pending = busy || isPending;

    const submitApproval = async () => {
        setBusy(true);
        try {
            await onApprove(extremeCount);
            onOpenChange(false);
        } catch {
            // The caller shows the failure; the dialog stays open for a retry.
        } finally {
            setBusy(false);
        }
    };

    return (
        <Dialog open onOpenChange={onOpenChange}>
            <DialogContent className="flex max-h-[90vh] flex-col sm:max-w-2xl">
                <DialogHeader>
                    <DialogTitle>{title}</DialogTitle>
                    <DialogDescription>{description}</DialogDescription>
                </DialogHeader>
                <div className="flex min-h-0 flex-col gap-3 overflow-y-auto">
                    <Alert variant="warning">
                        <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                        <AlertDescription>{extremeCount} item selisih ekstrem. Periksa setiap item sebelum approve.</AlertDescription>
                    </Alert>
                    {list.isError ? (
                        <Alert variant="destructive">
                            <AlertDescription>Daftar item ekstrem gagal dimuat. Coba lagi.</AlertDescription>
                        </Alert>
                    ) : (
                        <div className="max-h-72 overflow-auto rounded-md border border-border">
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead className="w-36">SKU</TableHead>
                                        <TableHead>Nama</TableHead>
                                        <TableHead className="text-right">Sistem</TableHead>
                                        <TableHead className="text-right">Dihitung</TableHead>
                                        <TableHead className="text-right">Selisih</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {list.isLoading ? (
                                        <TableRow>
                                            <TableCell colSpan={5} className="py-6 text-center text-xs text-muted-foreground">Memuat item ekstrem...</TableCell>
                                        </TableRow>
                                    ) : (
                                        list.items.map((item) => (
                                            <TableRow key={item.id}>
                                                <TableCell className="font-mono text-xs font-bold">{item.sku ?? item.code}</TableCell>
                                                <TableCell className="text-xs">{item.name}</TableCell>
                                                <TableCell className="text-right font-mono text-xs tabular-nums">{formatQuantity(item.system_qty, 2)}</TableCell>
                                                <TableCell className="text-right font-mono text-xs tabular-nums">{formatQuantity(item.counted_qty, 2)}</TableCell>
                                                <TableCell className={`text-right font-mono text-xs font-bold tabular-nums ${differenceTone(item.difference)}`}>
                                                    {item.difference === null ? "—" : formatSignedDifference(item.difference)}
                                                </TableCell>
                                            </TableRow>
                                        ))
                                    )}
                                </TableBody>
                            </Table>
                        </div>
                    )}
                    {list.hasNextPage && (
                        <div aria-live="polite" className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                            <span className="tabular-nums">{list.items.length} dari {list.total} termuat</span>
                            <Button type="button" variant="outline" size="sm" disabled={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>
                                {list.isFetchingNextPage ? <><Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" aria-hidden="true" />Memuat...</> : "Muat lagi"}
                            </Button>
                        </div>
                    )}
                    {windowCapped && (
                        <Alert variant="warning">
                            <AlertDescription>
                                Hanya {formatNumber(MAX_LIST_WINDOW)} item pertama yang bisa dibuka dari {formatNumber(list.total)} item ekstrem. Approve belum bisa dilakukan.
                            </AlertDescription>
                        </Alert>
                    )}
                    <div className="flex items-center gap-2">
                        <Checkbox id="opname-extreme-confirm" checked={checked} disabled={!allLoaded || pending} onCheckedChange={(value) => setChecked(value === true)} />
                        <Label htmlFor="opname-extreme-confirm" className="cursor-pointer text-xs font-semibold">
                            Saya sudah memeriksa {extremeCount} item selisih ekstrem
                        </Label>
                    </div>
                </div>
                <DialogFooter>
                    <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => onOpenChange(false)}>Batal</Button>
                    <Button type="button" size="sm" className="font-bold" disabled={!checked || !allLoaded || pending} onClick={() => void submitApproval()}>
                        {pending ? "Memproses..." : "Approve"}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
