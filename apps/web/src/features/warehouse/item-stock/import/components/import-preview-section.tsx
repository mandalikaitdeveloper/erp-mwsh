import type { ResponseItemStockImportPreviewDTO, ResponseItemStockImportPreviewRowDTO } from "@erp/shared/warehouse/item-stock/import/import.schema";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/table/data";
import { previewColumns } from "./import-preview-columns";

interface Props {
  preview: ResponseItemStockImportPreviewDTO;
  pending: boolean;
  onExecute: () => void;
}

const rowId = (row: ResponseItemStockImportPreviewRowDTO) => String(row.row_number);

export function ImportPreviewSection({ preview, pending, onExecute }: Props) {
  const { counts, rows } = preview;
  const allEmpty = rows.length > 0 && rows.every((row) => row.result === "SKIPPED" && row.qty === null && !row.message);
  return (
    <section className="grid gap-3 rounded-lg border border-border bg-card p-4">
      <h2 className="text-sm font-semibold">2. Pratinjau</h2>
      <p>{counts.valid} valid, {counts.skipped} dilewati, {counts.error} error</p>
      {allEmpty && <Alert><AlertDescription>Semua baris kosong. Isi kolom QTY lalu unggah lagi.</AlertDescription></Alert>}
      {counts.valid === 0 && <Alert><AlertDescription>Tidak ada baris yang valid. Perbaiki file lalu unggah lagi.</AlertDescription></Alert>}
      <DataTable tableId="item-stock-import-preview" columns={previewColumns} data={rows} getRowId={rowId}
        page={1} pageSize={rows.length} total={rows.length} onPageChange={() => undefined}
        onPageSizeChange={() => undefined} showPagination={false} persistState={false} enableReorder={false}
        virtualize fitContent />
      <Button type="button" disabled={counts.valid === 0 || pending} onClick={onExecute}>
        {pending ? "Menjalankan..." : "Jalankan Import"}
      </Button>
    </section>
  );
}
