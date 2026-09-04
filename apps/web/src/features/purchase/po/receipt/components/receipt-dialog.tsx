import { useEffect, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { PackageOpen } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form/main";
import { DatePickerForm } from "@/components/ui/form/date-picker";
import { InputForm } from "@/components/ui/form/input";
import { TextareaForm } from "@/components/ui/form/text.area";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useQuery } from "@tanstack/react-query";
import { warehouseQueries } from "@/features/warehouse/warehouse.queries";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { RequestPurchaseReceiptSchema } from "@erp/shared/purchase/receipt/receipt.schema";
import { useActionPurchaseReceipt } from "../use.receipt";

const receiptFormSchema = RequestPurchaseReceiptSchema
    .pick({ warehouse_slug: true, receipt_date: true, notes: true, items: true })
    .required({ warehouse_slug: true, receipt_date: true, items: true })
    .extend({ receipt_date: z.string().min(1, "Tanggal penerimaan wajib diisi") });
type ReceiptVisualForm = Pick<
    z.input<typeof receiptFormSchema>,
    "warehouse_slug" | "receipt_date" | "notes"
>;

const today = (): string => {
    return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date());
};

export function ReceiptDialog({
    open,
    onOpenChange,
    po,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    po: ResponsePurchaseOrderDTO;
}) {
    const { has } = usePermissions();
    const canReadWarehouse = has(PERMISSIONS.warehouse.read);
    const receipt = useActionPurchaseReceipt();
    const warehouses = useQuery({
        ...warehouseQueries.list({ type: "RAW_MATERIAL", take: 100, sortBy: "name", sortOrder: "asc" }),
        enabled: open && canReadWarehouse,
    });
    const openItems = useMemo(() => (po.items ?? []).filter((item) => item.open_qty > 0), [(po.items ?? [])]);
    const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());
    const [warehouseSlug, setWarehouseSlug] = useState("");
    const [receiptDate, setReceiptDate] = useState(today());
    const [notes, setNotes] = useState("");
    const [quantities, setQuantities] = useState<Record<string, string>>({});
    const [missingQuantities, setMissingQuantities] = useState<Record<string, string>>({});
    const [overReasons, setOverReasons] = useState<Record<string, string>>({});
    const [error, setError] = useState<string | null>(null);
    const form = useForm<ReceiptVisualForm>({
        defaultValues: { warehouse_slug: "", receipt_date: today(), notes: "" },
    });

    useEffect(() => {
        if (!open) return;
        setIdempotencyKey(crypto.randomUUID());
        setWarehouseSlug("");
        setReceiptDate(today());
        setNotes("");
        form.reset({ warehouse_slug: "", receipt_date: today(), notes: "" });
        setQuantities({});
        setMissingQuantities({});
        setOverReasons({});
        setError(null);
    }, [open, form]);

    const submit = () => {
        const items = openItems
            .map((item) => ({
                po_item_slug: item.slug,
                qty: Number(quantities[item.slug] ?? 0),
                missing_qty: Number(missingQuantities[item.slug] ?? 0),
                over_receipt_reason: overReasons[item.slug]?.trim() || undefined,
                open_qty: item.open_qty,
            }))
            .filter((item) => item.qty > 0 || item.missing_qty > 0);
        const parsed = receiptFormSchema.safeParse({
            warehouse_slug: warehouseSlug,
            receipt_date: receiptDate,
            notes: notes || undefined,
            items: items.map(({ open_qty: _openQty, ...item }) => item),
        });
        if (!parsed.success) {
            const firstIssue = parsed.error.issues[0];
            setError(firstIssue?.path[0] === "warehouse_slug"
                ? "Pilih gudang RAW_MATERIAL terlebih dahulu"
                : (firstIssue?.message ?? "Periksa data penerimaan"));
            return;
        }
        const overReceipt = items.find(
            (item) => item.qty > item.open_qty && !item.over_receipt_reason,
        );
        if (overReceipt) {
            setError("Alasan over-receipt wajib diisi");
            return;
        }
        if (items.some((item) => item.missing_qty > 0 && item.qty + item.missing_qty > item.open_qty)) {
            setError("Qty Terima dan Missing QTY tidak boleh melebihi sisa item PO");
            return;
        }
        setError(null);
        receipt.create.mutate(
            {
                poSlug: po.slug,
                body: {
                    expected_version: po.version,
                    idempotency_key: idempotencyKey,
                    warehouse_slug: parsed.data.warehouse_slug,
                    receipt_date: new Date(parsed.data.receipt_date),
                    notes: parsed.data.notes,
                    items: parsed.data.items,
                },
            },
            { onSuccess: () => onOpenChange(false) },
        );
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-2xl">
                <DialogHeader className="flex flex-row items-center gap-3">
                    <div className="rounded-md bg-primary/10 p-2.5">
                        <PackageOpen className="size-5 text-primary" />
                    </div>
                    <div>
                        <DialogTitle className="text-base font-bold text-foreground">
                            Catat Penerimaan
                        </DialogTitle>
                        <p className="text-[11px] text-muted-foreground">
                            Posting stok RM secara atomik ke gudang RAW_MATERIAL.
                        </p>
                    </div>
                </DialogHeader>

                <div className="flex max-h-[70vh] flex-col gap-4 overflow-y-auto pr-1">
                    <Form methods={form} className="contents">
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <div>
                                {canReadWarehouse ? (
                                    <>
                                        <label className="block uppercase text-[10px] font-extrabold text-muted-foreground mb-1.5">
                                            Gudang RM
                                        </label>
                                        <Select value={warehouseSlug} onValueChange={setWarehouseSlug}>
                                            <SelectTrigger
                                                id="receipt-warehouse"
                                                className="h-9 w-full border-border shadow-none text-sm"
                                                aria-label="Gudang RM"
                                            >
                                                <SelectValue placeholder="Pilih gudang RAW_MATERIAL" />
                                            </SelectTrigger>
                                            <SelectContent>
                                                {(warehouses.data?.items ?? [])
                                                    .filter((warehouse) => warehouse.type.includes("RAW_MATERIAL"))
                                                    .map((warehouse) => (
                                                        <SelectItem key={warehouse.slug} value={warehouse.slug}>
                                                            {warehouse.name}
                                                        </SelectItem>
                                                    ))}
                                            </SelectContent>
                                        </Select>
                                    </>
                                ) : (
                                    <InputForm
                                        name="warehouse_slug"
                                        control={form.control}
                                        label="Slug gudang RM"
                                        placeholder="warehouse-slug"
                                        onChange={(event) => setWarehouseSlug(event.target.value)}
                                    />
                                )}
                            </div>
                            <DatePickerForm
                                name="receipt_date"
                                control={form.control}
                                label="Tanggal penerimaan"
                                description="Bulan aktif atau maksimal 6 bulan ke belakang"
                                onChange={setReceiptDate}
                            />
                        </div>

                        <div className="space-y-3">
                            <p className="text-[10px] font-extrabold uppercase text-muted-foreground">
                                Barang Diterima
                            </p>
                            {openItems.map((item) => {
                                const qty = Number(quantities[item.slug] ?? 0);
                                return (
                                    <div key={item.slug} className="rounded-md border border-border p-3">
                                        <div className="flex flex-col items-start justify-between gap-3 sm:flex-row">
                                            <div className="min-w-0 flex-1">
                                                <p className="text-sm font-bold text-foreground truncate">
                                                    {item.rm.name}
                                                </p>
                                                <p className="text-xs text-muted-foreground">
                                                    Sisa: <span className="font-mono font-semibold text-foreground">{item.open_qty}</span> {item.rm.uom ?? ""}
                                                </p>
                                            </div>
                                            <div className="grid w-full shrink-0 grid-cols-2 gap-2 sm:w-72">
                                                <div>
                                                    <label className="mb-1 block text-[10px] font-extrabold uppercase text-muted-foreground">
                                                        Qty Terima
                                                    </label>
                                                    <input
                                                        aria-label={`Qty ${item.rm.name}`}
                                                        type="number"
                                                        min="0"
                                                        step="0.01"
                                                        className="flex h-9 w-full rounded-md border border-border bg-transparent px-3 py-1 text-sm shadow-none transition-colors file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary/40 disabled:cursor-not-allowed disabled:opacity-50"
                                                        value={quantities[item.slug] ?? ""}
                                                        onChange={(event) =>
                                                            setQuantities((current) => ({
                                                                ...current,
                                                                [item.slug]: event.target.value,
                                                            }))
                                                        }
                                                    />
                                                </div>
                                                <div>
                                                    <label className="mb-1 block text-[10px] font-extrabold uppercase text-muted-foreground">
                                                        Missing QTY
                                                    </label>
                                                    <input
                                                        aria-label={`Missing QTY ${item.rm.name}`}
                                                        type="number"
                                                        min="0"
                                                        max={item.open_qty}
                                                        step="0.01"
                                                        className="flex h-9 w-full rounded-md border border-border bg-transparent px-3 py-1 text-sm shadow-none transition-colors placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary/40"
                                                        value={missingQuantities[item.slug] ?? ""}
                                                        onChange={(event) =>
                                                            setMissingQuantities((current) => ({
                                                                ...current,
                                                                [item.slug]: event.target.value,
                                                            }))
                                                        }
                                                    />
                                                </div>
                                            </div>
                                        </div>
                                        {qty > item.open_qty && (
                                            <div className="mt-3 pt-3 border-t border-border">
                                                <label className="block text-[10px] font-extrabold uppercase text-warning mb-1.5">
                                                    Alasan Over-Receipt <span className="text-destructive">*</span>
                                                </label>
                                                <input
                                                    className="flex h-9 w-full rounded-md border border-warning/25 bg-warning/5 px-3 py-1 text-sm shadow-none transition-colors placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-warning/40"
                                                    aria-label={`Alasan over-receipt ${item.rm.name}`}
                                                    placeholder="Alasan over-receipt wajib diisi"
                                                    value={overReasons[item.slug] ?? ""}
                                                    onChange={(event) =>
                                                        setOverReasons((current) => ({
                                                            ...current,
                                                            [item.slug]: event.target.value,
                                                        }))
                                                    }
                                                />
                                            </div>
                                        )}
                                    </div>
                                );
                            })}
                        </div>

                        <TextareaForm
                            name="notes"
                            control={form.control}
                            label="Catatan"
                            placeholder="Nomor surat jalan..."
                            maxLength={500}
                            onChange={(event) => setNotes(event.target.value)}
                        />
                    </Form>

                    {error && (
                        <p role="alert" className="rounded-md border border-destructive/25 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                            {error}
                        </p>
                    )}
                    {receipt.create.error && (
                        receipt.create.error.status === 409 ? (
                            <p role="alert" className="rounded-md border border-warning/25 bg-warning/10 px-3 py-2 text-xs text-warning">
                                PO ini sudah berubah oleh pengguna lain. Tutup dialog ini, data akan dimuat ulang otomatis.
                            </p>
                        ) : (
                            <p role="alert" className="rounded-md border border-destructive/25 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                                {receipt.create.error.message}
                            </p>
                        )
                    )}
                </div>

                <DialogFooter className="mt-4 gap-2 sm:gap-0">
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="font-bold"
                        onClick={() => onOpenChange(false)}
                    >
                        Batal
                    </Button>
                    <Button
                        type="button"
                        size="sm"
                        disabled={receipt.create.isPending}
                        onClick={submit}
                    >
                        {receipt.create.isPending ? "Memposting..." : "Simpan penerimaan"}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
