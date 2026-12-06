import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import type {
    ResponseItemStockSalesImportDTO,
    ResponseItemStockSalesImportFailedRowDTO,
    ResponseItemStockSalesImportStatusDTO,
} from "@erp/shared/warehouse/item-stock/outlet-sales/outlet-sales.schema";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { DataTable } from "@/components/ui/table/data";
import { outletSalesFailedReasonText, outletSalesResultMessage } from "../outlet-sales-wizard";
import { outletSalesFailedRowColumns } from "./outlet-sales-preview-columns";

interface Props {
    status: ResponseItemStockSalesImportStatusDTO;
    /** The posted import of a DONE job. Its numbers fill the result text; without them the text stays short. */
    posted: { data: ResponseItemStockSalesImportDTO | undefined; isLoading: boolean };
    /** The link back to the list. It shows inside the Alert of a failed job. */
    backLink?: ReactNode;
}

const failedRowId = (row: ResponseItemStockSalesImportFailedRowDTO) => String(row.row_number);

/** Step 4 of the wizard: the posted import with the link to its page, or the failure with the rows that stopped it (AC164, AC169). */
export function OutletSalesResultSection({ status, posted, backLink }: Props) {
    return (
        // grid-cols-1 fixes the track at the card width: an auto track grows to the table and pushes it out of the card.
        <section className="grid grid-cols-1 gap-3 rounded-lg border border-border bg-card p-4">
            <h2 className="text-sm font-semibold">4. Hasil</h2>
            {status.state === "FAILED" && status.failed_reason !== null && (
                <>
                    <Alert variant="destructive">
                        <AlertTitle>Impor gagal</AlertTitle>
                        <AlertDescription>
                            <p>{`Impor gagal, tidak ada stok yang berubah. ${outletSalesFailedReasonText(status.failed_reason)}`}</p>
                            {backLink}
                        </AlertDescription>
                    </Alert>
                    {status.failed_rows.length > 0 && (
                        <DataTable
                            tableId="item-stock-outlet-sales-import-failed"
                            columns={outletSalesFailedRowColumns}
                            data={status.failed_rows}
                            getRowId={failedRowId}
                            page={1}
                            pageSize={status.failed_rows.length}
                            total={status.failed_rows.length}
                            onPageChange={() => undefined}
                            onPageSizeChange={() => undefined}
                            showPagination={false}
                            persistState={false}
                            enableReorder={false}
                            virtualize
                            fitContent
                        />
                    )}
                </>
            )}
            {status.state === "DONE" && status.slug !== null && (
                <>
                    {posted.isLoading ? (
                        <div role="status" aria-label="Memuat hasil impor"><Skeleton className="h-5 w-72" /></div>
                    ) : (
                        <p>{posted.data ? outletSalesResultMessage(posted.data) : "Impor diposting."}</p>
                    )}
                    <Button asChild className="justify-self-start">
                        <Link to="/outlet/item-stock/sales-import/$slug" params={{ slug: status.slug }}>Lihat Impor</Link>
                    </Button>
                </>
            )}
        </section>
    );
}
