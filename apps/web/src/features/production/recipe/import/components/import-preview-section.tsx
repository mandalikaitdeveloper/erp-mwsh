import type { ColumnDef } from "@tanstack/react-table";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/table/data";
import type {
    ProductionRecipeImportIssueDTO,
    ProductionRecipeImportPreviewRowDTO,
    ResponseProductionRecipeImportPreviewDTO,
} from "@erp/shared/production/recipe/import/import.schema";
import { previewIssueText, previewStatusLabel } from "../import-view";

const previewColumns: ColumnDef<ProductionRecipeImportPreviewRowDTO>[] = [
    {
        id: "row",
        header: "Baris CSV",
        meta: { label: "Baris CSV" },
        cell: ({ row }) => <span className="tabular-nums">{row.original.row_number}</span>,
    },
    {
        id: "fg_sku",
        header: "FG SKU",
        meta: { label: "FG SKU" },
        cell: ({ row }) => <span className="font-mono">{row.original.fg_sku}</span>,
    },
    {
        id: "rm_sku",
        header: "RM SKU",
        meta: { label: "RM SKU" },
        cell: ({ row }) => <span className="font-mono">{row.original.rm_sku}</span>,
    },
    {
        id: "quantity",
        header: "Quantity",
        meta: { label: "Quantity" },
        cell: ({ row }) => <span className="tabular-nums">{row.original.quantity_text}</span>,
    },
    {
        id: "unit",
        header: "Unit",
        meta: { label: "Unit" },
        // BR45: the raw cell; an empty cell or a file without the column means the item unit.
        cell: ({ row }) => row.original.unit_text
            ? <span className="font-mono">{row.original.unit_text}</span>
            : <span className="text-muted-foreground">satuan item</span>,
    },
    {
        id: "use_size_calc",
        header: "USE SIZE CALC",
        meta: { label: "USE SIZE CALC" },
        cell: ({ row }) => <span className="font-mono">{row.original.use_size_calc_text}</span>,
    },
    {
        id: "status",
        header: "Status",
        meta: { label: "Status" },
        cell: ({ row }) => <span>{previewStatusLabel(row.original.status)}</span>,
    },
    {
        id: "issues",
        header: "Masalah",
        meta: { label: "Masalah" },
        cell: ({ row }) => <span className="text-destructive">{previewIssueText(row.original)}</span>,
    },
];

/** The file row number is unique in one file, so it is the stable row key (FT08). */
const previewRowId = (row: ProductionRecipeImportPreviewRowDTO) => String(row.row_number);

interface ImportPreviewSectionProps {
    preview: ResponseProductionRecipeImportPreviewDTO;
    onChangeFile: () => void;
}

/** Step 2 of the import: the counters, one row per file row, and the lists of errors and warnings (AC24, AC28, AC35). */
export function ImportPreviewSection({ preview, onChangeFile }: ImportPreviewSectionProps) {
    const errorItems = [
        ...preview.rows
            .filter((row) => row.errors.length > 0)
            .map((row) => ({ key: `row-${row.row_number}`, text: `Baris ${row.row_number}: ${previewIssueText({ errors: row.errors, warnings: [] })}` })),
        ...preview.orphan_errors.map((issue: ProductionRecipeImportIssueDTO) => ({
            key: `orphan-${issue.row_number}`,
            text: `Baris ${issue.row_number}: ${issue.message}`,
        })),
    ];
    const warningItems = preview.rows
        .filter((row) => row.warnings.length > 0)
        .map((row) => ({ key: `warning-${row.row_number}`, text: `Baris ${row.row_number}: ${previewIssueText({ errors: [], warnings: row.warnings })}` }));

    return (
        <section className="grid gap-4 rounded-lg border border-border bg-card p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-sm font-semibold text-foreground">Pratinjau Data</h2>
                <Button type="button" variant="ghost" size="sm" onClick={onChangeFile}>Ganti File</Button>
            </div>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm sm:grid-cols-3 lg:grid-cols-6">
                <CounterItem label="Total FG" value={preview.total_fg} />
                <CounterItem label="Total baris" value={preview.total_rows} />
                <CounterItem label="FG valid" value={preview.valid_fg} />
                <CounterItem label="FG dilewati" value={preview.invalid_fg} />
                <CounterItem label="Tanpa kode" value={preview.orphan_rows} />
                <CounterItem label="Baris pair dilewati" value={preview.warning_rows} />
            </dl>
            <DataTable
                tableId="recipe-import-preview"
                columns={previewColumns}
                data={preview.rows}
                getRowId={previewRowId}
                page={1}
                pageSize={preview.rows.length}
                total={preview.rows.length}
                onPageChange={() => undefined}
                onPageSizeChange={() => undefined}
                showPagination={false}
                persistState={false}
                enableReorder={false}
                virtualize={false}
                fitContent
            />
            {errorItems.length > 0 && (
                <IssueList title="Detail data tidak valid (dilewati)" items={errorItems} tone="error" />
            )}
            {warningItems.length > 0 && <IssueList title="Peringatan" items={warningItems} tone="warning" />}
        </section>
    );
}

function IssueList({ title, items, tone }: { title: string; items: { key: string; text: string }[]; tone: "error" | "warning" }) {
    return (
        <div className="grid gap-2">
            <h3 className={tone === "error" ? "text-sm font-semibold text-destructive" : "text-sm font-semibold text-foreground"}>{title}</h3>
            <ul className="grid gap-1 text-sm text-muted-foreground">
                {items.map((item) => (
                    <li key={item.key}>{item.text}</li>
                ))}
            </ul>
        </div>
    );
}

function CounterItem({ label, value }: { label: string; value: number }) {
    return (
        <div className="grid gap-0.5">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="font-semibold tabular-nums text-foreground">{value}</dd>
        </div>
    );
}
