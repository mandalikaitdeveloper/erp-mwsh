import type {
  ResponseItemStockImportPreviewDTO,
  ResponseItemStockImportPreviewRowDTO,
} from "@erp/shared/warehouse/item-stock/import/import.schema";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/table/data";
import { previewColumns } from "./import-preview-columns";

interface Props {
  preview: ResponseItemStockImportPreviewDTO;
  pending: boolean;
  onExecute: () => void;
}

const ALL_EMPTY_TEXT = "Semua baris kosong. Isi kolom QTY lalu unggah lagi.";
const NO_VALID_TEXT = "Tidak ada baris yang valid. Perbaiki file lalu unggah lagi.";

const rowId = (row: ResponseItemStockImportPreviewRowDTO) => String(row.row_number);

/** Step 2 of the import page: the counts, the rows with their result, and the one primary action. */
export function ImportPreviewSection({ preview, pending, onExecute }: Props) {
  const { counts, rows } = preview;
  const allEmpty = rows.length > 0 && rows.every((row) => row.result === "SKIPPED" && row.qty === null && !row.message);
  // One strip per section: the all-empty case is a special case of "no valid row" (DS-G06, DS-M01).
  const emptyText = allEmpty ? ALL_EMPTY_TEXT : counts.valid === 0 ? NO_VALID_TEXT : null;
  return (
    // grid-cols-1 fixes the track at the card width: an auto track grows to the table and pushes it out of the card.
    <section className="grid grid-cols-1 gap-3 rounded-lg border border-border bg-card p-4">
      <h2 className="text-sm font-semibold">2. Pratinjau</h2>
      <p>{counts.valid} valid, {counts.skipped} dilewati, {counts.error} error</p>
      {emptyText && (
        <Alert>
          <AlertDescription>{emptyText}</AlertDescription>
        </Alert>
      )}
      <DataTable
        tableId="item-stock-import-preview"
        columns={previewColumns}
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
      <Button
        type="button"
        className="justify-self-start"
        disabled={counts.valid === 0 || pending}
        onClick={onExecute}
      >
        {pending ? "Menjalankan..." : "Jalankan Import"}
      </Button>
    </section>
  );
}
