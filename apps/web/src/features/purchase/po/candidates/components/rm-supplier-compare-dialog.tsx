import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { GitCompareArrows } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
    Sheet,
    SheetContent,
    SheetDescription,
    SheetHeader,
    SheetTitle,
} from "@/components/ui/sheet";
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table";
import { usePermissions } from "@/features/auth/use.permissions";
import { ApiClientError } from "@/lib/api";
import { errorAtom, setNotificationAtom } from "@/shared/store";
import { PERMISSIONS } from "@/shared/permissions";
import { useActionAddRmCandidateToPo, useRmCandidateSuppliers } from "../use.candidates";

export type RmSupplierCompareDialogProps = {
    rmSlug: string | null;
    defaultQty: number;
    open: boolean;
    onOpenChange: (open: boolean) => void;
};

export function RmSupplierCompareDialog({
    rmSlug,
    defaultQty,
    open,
    onOpenChange,
}: RmSupplierCompareDialogProps) {
    const { has } = usePermissions();
    const canCreate = has(PERMISSIONS.purchase.poCreate);
    const { data, isLoading, isError, refetch } = useRmCandidateSuppliers(rmSlug);
    const addToPo = useActionAddRmCandidateToPo();
    const setError = useSetAtom(errorAtom);
    const setNotification = useSetAtom(setNotificationAtom);
    const [qty, setQty] = useState(defaultQty);
    const [pendingSupplier, setPendingSupplier] = useState<string | null>(null);

    useEffect(() => {
        setQty(defaultQty);
    }, [rmSlug, defaultQty]);

    const sortedSuppliers = data ? [...data.suppliers].sort((a, b) => a.unit_price - b.unit_price) : [];

    const handleAddToPo = async (supplierSlug: string, unitPrice: number, currency: "IDR" | "USD" | "CNY" | "EUR") => {
        if (!rmSlug || qty <= 0) return;

        setPendingSupplier(supplierSlug);
        try {
            const po = await addToPo.mutateAsync({
                supplier_slug: supplierSlug,
                rm_slug: rmSlug,
                qty,
                unit_price: unitPrice,
                currency,
            });
            setNotification({
                title: "RM ditambahkan ke draft PO",
                message: (
                    <Link to="/purchase/po/$slug" params={{ slug: po.slug }} className="underline">
                        Lihat draft {po.po_number ?? po.slug}
                    </Link>
                ),
            });
            onOpenChange(false);
        } catch (error) {
            setError({
                message:
                    error instanceof ApiClientError
                        ? error.status === 409
                            ? "Draft PO berubah oleh proses lain, coba lagi"
                            : error.message
                        : "Gagal menambahkan RM ke PO",
            });
        } finally {
            setPendingSupplier(null);
        }
    };

    return (
        <Sheet open={open} onOpenChange={onOpenChange}>
            <SheetContent className="w-full overflow-y-auto border-border p-0 sm:max-w-3xl lg:max-w-4xl">
                <SheetHeader className="border-b border-border p-4 pr-12 md:p-6 md:pr-12">
                    <div className="flex items-start gap-3">
                        <div className="rounded-md bg-primary/10 p-2.5 ring-1 ring-primary/20">
                            <GitCompareArrows className="size-5 text-primary" aria-hidden />
                        </div>
                        <div>
                            <SheetTitle className="text-base font-bold text-foreground">
                                {data ? `${data.rm_name} (${data.rm_code ?? "-"})` : "Bandingkan Supplier"}
                            </SheetTitle>
                            <SheetDescription className="text-[11px] text-muted-foreground">
                                Bandingkan harga, MOQ, dan lead time semua supplier RM ini.
                            </SheetDescription>
                        </div>
                    </div>
                </SheetHeader>

                <div className="p-4 md:p-6">
                    {isLoading ? (
                        <div className="flex flex-col gap-2">
                            <Skeleton className="h-8 w-full" />
                            <Skeleton className="h-8 w-full" />
                        </div>
                    ) : isError ? (
                        <div className="flex flex-col items-center gap-2 py-4">
                            <p className="text-sm font-semibold">Gagal memuat data supplier</p>
                            <Button variant="outline" size="sm" onClick={() => void refetch()}>
                                Coba lagi
                            </Button>
                        </div>
                    ) : data && data.suppliers.length === 0 ? (
                        <p className="py-4 text-center text-sm text-muted-foreground">
                            RM ini belum ada supplier terdaftar.
                        </p>
                    ) : data ? (
                        <div className="flex flex-col gap-5">
                            <div className="flex flex-col gap-2 rounded-md border border-border bg-muted/50 p-4">
                                <label
                                    htmlFor="rm-candidate-qty"
                                    className="text-[10px] font-extrabold uppercase text-muted-foreground"
                                >
                                    Qty
                                </label>
                                <div className="flex items-center gap-3">
                                    <Input
                                        id="rm-candidate-qty"
                                        type="number"
                                        min={0.01}
                                        step="0.01"
                                        value={qty}
                                        onChange={(event) => setQty(Number(event.target.value))}
                                        className="h-9 w-full text-sm sm:w-44"
                                    />
                                    <span className="text-xs font-semibold text-muted-foreground">{data.uom ?? ""}</span>
                                </div>
                            </div>
                            <div className="overflow-hidden rounded-md border border-border">
                                <Table>
                                    <TableHeader>
                                        <TableRow>
                                            <TableHead>Supplier</TableHead>
                                            <TableHead className="text-right">Harga</TableHead>
                                            <TableHead className="text-right">MOQ</TableHead>
                                            <TableHead className="text-right">Lead Time</TableHead>
                                            <TableHead />
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {sortedSuppliers.map((supplier) => (
                                            <TableRow key={supplier.supplier_slug}>
                                                <TableCell>
                                                    <div className="flex items-center gap-2">
                                                        <div className="flex min-w-0 flex-col">
                                                            <span className="truncate text-sm font-bold text-foreground">
                                                                {supplier.supplier_name}
                                                            </span>
                                                            <span className="text-[10px] text-muted-foreground">
                                                                {supplier.supplier_code ?? "-"}
                                                            </span>
                                                        </div>
                                                        {supplier.is_preferred && (
                                                            <Badge variant="secondary" className="ml-auto text-[9px] font-black uppercase tracking-widest">
                                                                Utama
                                                            </Badge>
                                                        )}
                                                    </div>
                                                </TableCell>
                                                <TableCell className="text-right font-mono tabular-nums text-sm font-bold text-foreground">
                                                    {supplier.unit_price.toLocaleString("id-ID")} {supplier.currency}
                                                </TableCell>
                                                <TableCell className="text-right font-mono tabular-nums text-sm font-bold text-foreground">
                                                    {supplier.min_buy != null ? supplier.min_buy.toLocaleString("id-ID") : "-"}
                                                </TableCell>
                                                <TableCell className="text-right text-sm">
                                                    {supplier.lead_time != null ? (
                                                        <span className="font-bold text-foreground">{supplier.lead_time} hari</span>
                                                    ) : (
                                                        <span className="text-muted-foreground">-</span>
                                                    )}
                                                </TableCell>
                                                <TableCell className="text-right">
                                                    {canCreate && (
                                                        <Button
                                                            size="sm"
                                                            variant="success"
                                                            disabled={pendingSupplier === supplier.supplier_slug || qty <= 0}
                                                            onClick={() => void handleAddToPo(supplier.supplier_slug, supplier.unit_price, supplier.currency)}
                                                        >
                                                            {pendingSupplier === supplier.supplier_slug ? "Menambahkan..." : "Add to PO"}
                                                        </Button>
                                                    )}
                                                </TableCell>
                                            </TableRow>
                                        ))}
                                    </TableBody>
                                </Table>
                            </div>
                        </div>
                    ) : null}
                </div>
            </SheetContent>
        </Sheet>
    );
}
