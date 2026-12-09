import { useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/table/data";
import type {
  ResponseItemIssuanceImportPreviewDTO, ResponseItemIssuanceImportPreviewRowDTO,
} from "@erp/shared/item/issuance/import/import.schema";
import { formatQuantity } from "@/lib/utils";
import { periodLabel } from "@/features/item/issuance/components/issuance-labels";
import { ISSUANCE_IMPORT_RESULT_LABEL } from "../import-view";

// A file can hold 50,000 entries: the table shows the rows in steps, so the page stays fast.
const ROW_STEP = 200;

type PreviewRow = ResponseItemIssuanceImportPreviewRowDTO;

const headerText = (label: string, align?: "right") => () => (
  <span className={align === "right" ? "ml-auto text-right text-[10px] font-bold uppercase" : "text-[10px] font-bold uppercase"}>{label}</span>
);
const numericCell = () => "text-right tabular-nums";

const PREVIEW_COLUMNS: ColumnDef<PreviewRow>[] = [
  {
    id: "source_row",
    meta: { label: "Baris", getCellClassName: numericCell },
    header: headerText("Baris", "right"),
    cell: ({ row }) => <span className="tabular-nums">{row.original.source_row}</span>,
  },
  {
    id: "sku",
    meta: { label: "SKU" },
    header: headerText("SKU"),
    cell: ({ row }) => <span className="font-mono">{row.original.sku}</span>,
  },
  {
    id: "channel_code",
    meta: { label: "Channel" },
    header: headerText("Channel"),
    cell: ({ row }) => <span>{row.original.channel_code}</span>,
  },
  {
    id: "qty",
    meta: { label: "Qty", getCellClassName: numericCell },
    header: headerText("Qty", "right"),
    cell: ({ row }) => <span className="tabular-nums">{row.original.qty === null ? "-" : formatQuantity(row.original.qty)}</span>,
  },
  {
    id: "result",
    meta: { label: "Hasil" },
    header: headerText("Hasil"),
    cell: ({ row }) => (
      <span className={row.original.result === "error" ? "text-destructive" : undefined}>
        {ISSUANCE_IMPORT_RESULT_LABEL[row.original.result]}
        {row.original.errors.length > 0 && ` · ${row.original.errors.join("; ")}`}
      </span>
    ),
  },
];

/** One entry is one source row and one channel (FT08). */
const previewRowId = (row: PreviewRow) => `${row.source_row}-${row.channel_code}`;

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
      <DataTable
        tableId="item-issuance-import-preview"
        columns={PREVIEW_COLUMNS}
        data={rows}
        getRowId={previewRowId}
        page={1}
        pageSize={rows.length}
        total={rows.length}
        onPageChange={() => undefined}
        onPageSizeChange={() => undefined}
        showPagination={false}
        persistState={false}
        enableReorder={false}
        virtualize={false}
        fitContent
      />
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
