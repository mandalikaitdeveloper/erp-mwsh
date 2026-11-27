import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import type { ResponseItemIssuanceImportPreviewDTO } from "@erp/shared/item/issuance/import/import.schema";
import { formatQuantity } from "@/lib/utils";
import { periodLabel } from "../../components/issuance-labels";
import { ISSUANCE_IMPORT_RESULT_LABEL } from "../import-view";

// A file can hold 50,000 entries: the table shows the rows in steps, so the page stays fast.
const ROW_STEP = 200;

/** Step 2 of the import page: the period and channel of the file, the counts, and one row per entry (AC11–AC15). */
export function ImportPreviewSection({ preview }: { preview: ResponseItemIssuanceImportPreviewDTO }) {
  const [visible, setVisible] = useState(ROW_STEP);
  const rows = preview.rows.slice(0, visible);
  const target = preview.mode === "single" ? `Channel ${preview.channel_code}` : `Channel ${preview.channels.map((entry) => entry.code).join(", ")}`;

  return (
    <section className="grid gap-3 rounded-lg border border-border bg-card p-4">
      <h2 className="text-sm font-semibold text-foreground">2. Pratinjau</h2>
      <p className="text-sm text-muted-foreground">
        {`Periode ${periodLabel(preview)} · ${preview.mode === "single" ? "Satu channel" : "Semua channel"} · ${target}`}
      </p>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm sm:grid-cols-4">
        <Count label={ISSUANCE_IMPORT_RESULT_LABEL.write} value={preview.write} />
        <Count label={ISSUANCE_IMPORT_RESULT_LABEL.unchanged} value={preview.unchanged} />
        <Count label={ISSUANCE_IMPORT_RESULT_LABEL.locked} value={preview.locked} />
        <Count label={ISSUANCE_IMPORT_RESULT_LABEL.error} value={preview.invalid} />
      </dl>
      <div className="max-h-[28rem] overflow-auto rounded-md border border-border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="text-right">Baris</TableHead>
              <TableHead>SKU</TableHead>
              <TableHead>Channel</TableHead>
              <TableHead className="text-right">Qty</TableHead>
              <TableHead>Hasil</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row, index) => (
              <TableRow key={`${row.source_row}-${row.channel_code}-${index}`}>
                <TableCell className="text-right tabular-nums">{row.source_row}</TableCell>
                <TableCell className="font-mono">{row.sku}</TableCell>
                <TableCell>{row.channel_code}</TableCell>
                <TableCell className="text-right tabular-nums">{row.qty === null ? "-" : formatQuantity(row.qty)}</TableCell>
                <TableCell className={row.result === "error" ? "text-destructive" : undefined}>
                  {ISSUANCE_IMPORT_RESULT_LABEL[row.result]}
                  {row.errors.length > 0 && ` · ${row.errors.join("; ")}`}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {visible < preview.rows.length && (
        <div className="flex items-center gap-3 text-sm text-muted-foreground" aria-live="polite">
          <span>{`Menampilkan ${rows.length} dari ${preview.rows.length} entry`}</span>
          <Button type="button" variant="outline" size="sm" onClick={() => setVisible((current) => current + ROW_STEP)}>Tampilkan Lebih Banyak</Button>
        </div>
      )}
    </section>
  );
}

function Count({ label, value }: { label: string; value: number }) {
  return (
    <div className="grid gap-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="font-semibold tabular-nums text-foreground">{value}</dd>
    </div>
  );
}
