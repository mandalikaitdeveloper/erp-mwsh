import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import type { ItemImportPreviewRowDTO } from "@erp/shared/item/import/import.schema";
import { previewResultLabel } from "../import-view";
import type { ItemImportMode } from "../import.service";

interface ImportPreviewSectionProps {
  rows: ItemImportPreviewRowDTO[];
  mode: ItemImportMode;
}

/** Step 2 of the import page: one row per file row with its result and row errors (AC12, AC13, AC26). */
export function ImportPreviewSection({ rows, mode }: ImportPreviewSectionProps) {
  return (
    <section className="grid gap-3 rounded-lg border border-border bg-card p-4">
      <h2 className="text-sm font-semibold text-foreground">2. Pratinjau</h2>
      <div className="overflow-auto rounded-md border border-border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="text-right">Baris</TableHead>
              <TableHead>SKU</TableHead>
              <TableHead>Hasil</TableHead>
              <TableHead>Keterangan</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.row}>
                <TableCell className="text-right tabular-nums">{row.row}</TableCell>
                <TableCell className="font-mono">{row.sku}</TableCell>
                <TableCell>{previewResultLabel(row.result, mode)}</TableCell>
                <TableCell className="text-destructive">{row.errors.join("; ")}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </section>
  );
}
