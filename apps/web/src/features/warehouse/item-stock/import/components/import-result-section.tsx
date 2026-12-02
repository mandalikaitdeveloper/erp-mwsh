import type { ReactNode } from "react";
import type {
  ResponseItemStockImportStatusDTO,
  ResponseItemStockImportStatusRowDTO,
} from "@erp/shared/warehouse/item-stock/import/import.schema";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { DataTable } from "@/components/ui/table/data";
import { importResultMessage } from "../import-view";
import { resultColumns } from "./import-result-columns";

interface Props {
  status: ResponseItemStockImportStatusDTO;
  /** The link back to the list. It shows inside the alert of a failed job. */
  backLink?: ReactNode;
}

const rowId = (row: ResponseItemStockImportStatusRowDTO) => String(row.row_number);

/** Step 4 of the import page: the result of the job and the rows that did not post. */
export function ImportResultSection({ status, backLink }: Props) {
  const { rows } = status;
  return (
    // grid-cols-1 fixes the track at the card width: an auto track grows to the table and pushes it out of the card.
    <section className="grid grid-cols-1 gap-3 rounded-lg border border-border bg-card p-4">
      <h2 className="text-sm font-semibold">4. Hasil</h2>
      {status.state === "FAILED" && (
        <Alert variant="destructive">
          <AlertTitle>Import gagal</AlertTitle>
          <AlertDescription>
            <p>{status.failed_reason}</p>
            <p>{status.posted} diposting, {status.skipped} dilewati, {status.failed} gagal.</p>
            {backLink}
          </AlertDescription>
        </Alert>
      )}
      {status.state === "DONE" && <p>{importResultMessage(status)}</p>}
      <p>Alasan pergerakan: Impor saldo awal</p>
      {status.state === "DONE" && status.failed > 0 && (
        <p>Baris yang gagal tampil di bawah dengan keterangannya.</p>
      )}
      {rows.length > 0 && (
        <DataTable
          tableId="item-stock-import-result"
          columns={resultColumns}
          data={rows}
          getRowId={rowId}
          page={1}
          pageSize={rows.length}
          total={rows.length}
          onPageChange={() => undefined}
          onPageSizeChange={() => undefined}
          showPagination={false}
          persistState={false}
          enableReorder={false}
          virtualize
          fitContent
        />
      )}
    </section>
  );
}
