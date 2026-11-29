import type { ColumnDef } from "@tanstack/react-table";
import { DataTable } from "@/components/ui/table/data";
import type { ItemImportPreviewRowDTO } from "@erp/shared/item/import/import.schema";
import { previewResultLabel } from "../import-view";
import type { ItemImportMode } from "../import.service";

const headerText = (label: string, align?: "right") => () => (
  <span className={align === "right" ? "ml-auto text-right text-[10px] font-bold uppercase" : "text-[10px] font-bold uppercase"}>{label}</span>
);

function previewColumns(mode: ItemImportMode): ColumnDef<ItemImportPreviewRowDTO>[] {
  return [
    {
      id: "row",
      meta: { label: "Baris", getCellClassName: () => "text-right tabular-nums" },
      header: headerText("Baris", "right"),
      cell: ({ row }) => <span className="tabular-nums">{row.original.row}</span>,
    },
    {
      id: "sku",
      meta: { label: "SKU" },
      header: headerText("SKU"),
      cell: ({ row }) => <span className="font-mono">{row.original.sku}</span>,
    },
    {
      id: "supplier_code",
      meta: { label: "Kode Supplier" },
      header: headerText("Kode Supplier"),
      cell: ({ row }) => <span className="font-mono">{row.original.supplier_code || "—"}</span>,
    },
    {
      id: "result",
      meta: { label: "Hasil" },
      header: headerText("Hasil"),
      cell: ({ row }) => <span>{previewResultLabel(row.original.result, mode)}</span>,
    },
    {
      id: "errors",
      meta: { label: "Keterangan" },
      header: headerText("Keterangan"),
      cell: ({ row }) => <span className="text-destructive">{row.original.errors.join("; ")}</span>,
    },
  ];
}

interface ImportPreviewSectionProps {
  rows: ItemImportPreviewRowDTO[];
  mode: ItemImportMode;
}

/** The file row number is unique in one file, so it is the stable row key (FT08). */
const previewRowId = (row: ItemImportPreviewRowDTO) => String(row.row);

/** Step 2 of the import page: one row per file row with its result and row errors (AC12, AC13, AC26). */
export function ImportPreviewSection({ rows, mode }: ImportPreviewSectionProps) {
  return (
    <section className="grid gap-3 rounded-lg border border-border bg-card p-4">
      <h2 className="text-sm font-semibold text-foreground">2. Pratinjau</h2>
      <DataTable
        tableId="item-import-preview"
        columns={previewColumns(mode)}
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
    </section>
  );
}
