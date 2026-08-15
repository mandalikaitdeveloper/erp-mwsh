import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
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
import { useActionAddRmCandidateToPo, useRmCandidateSuppliers } from "../use.rm-candidates";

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

    const handleAddToPo = async (supplierSlug: string, unitPrice: number) => {
        if (!rmSlug || qty <= 0) return;

        setPendingSupplier(supplierSlug);
        try {
            const po = await addToPo.mutateAsync({
                supplier_slug: supplierSlug,
                rm_slug: rmSlug,
                qty,
                unit_price: unitPrice,
            });
            setNotification({
                title: "RM ditambahkan ke draft PO",
                message: (
                    <Link to="/purchase/po/$slug" params={{ slug: po.slug }} className="underline">
                        Lihat draft {po.po_number ?? po.slug}
                    </Link>
                ),
            });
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
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-2xl">
                <DialogHeader>
                    <DialogTitle className="text-base font-bold text-foreground">
                        {data ? `${data.rm_name} (${data.rm_code ?? "-"})` : "Bandingkan Supplier"}
                    </DialogTitle>
                    <DialogDescription>
                        Bandingkan harga, MOQ, dan lead time semua supplier RM ini.
                    </DialogDescription>
                </DialogHeader>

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
                    <div className="flex flex-col gap-3">
                        <div className="flex items-center gap-2">
                            <label
                                htmlFor="rm-candidate-qty"
                                className="text-xs font-semibold uppercase text-muted-foreground"
                            >
                                Qty
                            </label>
                            <Input
                                id="rm-candidate-qty"
                                type="number"
                                min={0.01}
                                step="0.01"
                                value={qty}
                                onChange={(event) => setQty(Number(event.target.value))}
                                className="w-32"
                            />
                            <span className="text-xs text-muted-foreground">{data.uom ?? ""}</span>
                        </div>
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Supplier</TableHead>
                                    <TableHead>Harga</TableHead>
                                    <TableHead>MOQ</TableHead>
                                    <TableHead>Lead Time</TableHead>
                                    <TableHead />
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {sortedSuppliers.map((supplier) => (
                                    <TableRow key={supplier.supplier_slug}>
                                        <TableCell>
                                            <div className="font-semibold text-foreground">{supplier.supplier_name}</div>
                                            <div className="text-[10px] text-muted-foreground">
                                                {supplier.supplier_code ?? "-"}
                                            </div>
                                            {supplier.is_preferred && <Badge className="mt-1">Utama</Badge>}
                                        </TableCell>
                                        <TableCell className="font-mono tabular-nums">
                                            {supplier.unit_price.toLocaleString("id-ID")} {supplier.currency}
                                        </TableCell>
                                        <TableCell>{supplier.min_buy ?? "-"}</TableCell>
                                        <TableCell>
                                            {supplier.lead_time != null ? `${supplier.lead_time} hari` : "-"}
                                        </TableCell>
                                        <TableCell>
                                            {canCreate && (
                                                <Button
                                                    size="sm"
                                                    disabled={pendingSupplier === supplier.supplier_slug || qty <= 0}
                                                    onClick={() => void handleAddToPo(supplier.supplier_slug, supplier.unit_price)}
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
                ) : null}
            </DialogContent>
        </Dialog>
    );
}