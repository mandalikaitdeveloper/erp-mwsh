import { useMemo, useState } from "react";
import type { ResponseItemStockSalesImportPreviewDTO, ResponseItemStockSalesImportPreviewRowDTO } from "@erp/shared/warehouse/item-stock/outlet-sales/outlet-sales.schema";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { DataTable } from "@/components/ui/table/data";
import { formatQuantity } from "@/lib/utils";
import { outletSalesPreviewNotice, outletSalesPreviewSummary } from "../outlet-sales-wizard";
import { outletSalesPreviewColumns } from "./outlet-sales-preview-columns";

interface Props {
    preview: ResponseItemStockSalesImportPreviewDTO;
    pending: boolean;
    onExecute: () => void;
}

const rowId = (row: ResponseItemStockSalesImportPreviewRowDTO) => String(row.row_number);

/**
 * Step 2 of the wizard: the summary line, the count per outlet, the rows with their result, and the one primary action (ui.md S7g).
 * An error row or a shortage refuses the file (BR89, BR91) and a file with nothing to post is refused too (A43): the Alert above
 * the table says why and "Jalankan Import" stays closed.
 */
export function OutletSalesPreviewSection({ preview, pending, onExecute }: Props) {
    const { counts, outlets, rows } = preview;
    const [onlyErrors, setOnlyErrors] = useState(false);
    const shown = useMemo(() => (onlyErrors ? rows.filter((row) => row.result === "ERROR") : rows), [onlyErrors, rows]);
    const notice = outletSalesPreviewNotice(counts);
    return (
        // grid-cols-1 fixes the track at the card width: an auto track grows to the table and pushes it out of the card.
        <section className="grid grid-cols-1 gap-3 rounded-lg border border-border bg-card p-4">
            <h2 className="text-sm font-semibold">2. Pratinjau</h2>
            <p>{outletSalesPreviewSummary(counts)}</p>
            {outlets.length > 0 && (
                <ul className="grid gap-1 text-sm tabular-nums" aria-label="Jumlah per outlet">
                    {outlets.map((outlet) => (
                        <li key={outlet.slug}>{`${outlet.code}: Penjualan ${formatQuantity(outlet.sales_qty, 0)}, Retur Pelanggan ${formatQuantity(outlet.customer_return_qty, 0)}`}</li>
                    ))}
                </ul>
            )}
            {notice && (
                <Alert variant={notice.variant}>
                    <AlertDescription>{notice.text}</AlertDescription>
                </Alert>
            )}
            <div className="flex items-center gap-2">
                <Switch id="outlet-sales-only-errors" checked={onlyErrors} onCheckedChange={setOnlyErrors} />
                <Label htmlFor="outlet-sales-only-errors">Hanya error</Label>
            </div>
            <DataTable
                tableId="item-stock-outlet-sales-import-preview"
                columns={outletSalesPreviewColumns}
                data={shown}
                getRowId={rowId}
                page={1}
                pageSize={Math.max(shown.length, 1)}
                total={shown.length}
                onPageChange={() => undefined}
                onPageSizeChange={() => undefined}
                showPagination={false}
                persistState={false}
                enableReorder={false}
                virtualize
                fitContent
            />
            <Button type="button" className="justify-self-start" disabled={notice !== null || pending} onClick={onExecute}>
                {pending ? "Menjalankan..." : "Jalankan Import"}
            </Button>
        </section>
    );
}
