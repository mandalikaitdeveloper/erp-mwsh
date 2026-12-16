import { useMemo, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import type { ColumnDef } from "@tanstack/react-table";
import { DataTable } from "@/components/ui/table/data";
import { DataTablePagination } from "@/components/ui/table/data-table-pagination";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";

/** One value of a row. The table and the narrow blocks render the same fields, so neither can miss one (L533). */
export type RowField<Row> = { id: string; header: string; cell: (row: Row) => ReactNode; numeric?: boolean };

/** The rows below `sm`: the first field is the heading, and each other field has its label. */
export function FieldBlocks<Row>({ label, fields: [heading, ...fields], rows, getRowId }: {
  label: string;
  fields: RowField<Row>[];
  rows: Row[];
  getRowId: (row: Row) => string;
}) {
  return (
    <ul aria-label={label} className="grid gap-3 sm:hidden">
      {rows.map((row) => (
        <li key={getRowId(row)} className="flex flex-col gap-3 rounded-md border border-border p-3">
          {heading?.cell(row)}
          <dl className="grid grid-cols-2 gap-3">
            {fields.map((field) => (
              <div key={field.id} className="min-w-0">
                <dt className="text-[10px] font-extrabold uppercase text-muted-foreground">{field.header}</dt>
                <dd className="break-words text-sm">{field.cell(row)}</dd>
              </div>
            ))}
          </dl>
        </li>
      ))}
    </ul>
  );
}

type PenyerahanListProps<Row> = {
  tableId: string;
  label: string;
  fields: RowField<Row>[];
  rows: Row[];
  getRowId: (row: Row) => string;
  page: number;
  take: number;
  total: number;
  onPage: (page: number) => void;
  onTake: (take: number) => void;
};

/** A paged list: a table, and one block per row below `sm`. */
export function PenyerahanList<Row>({ tableId, label, fields, rows, getRowId, page, take, total, onPage, onTake }: PenyerahanListProps<Row>) {
  const columns = useMemo<ColumnDef<Row>[]>(() => fields.map((field, index) => ({
    id: field.id,
    header: field.header,
    // The identifier stays in view (DS-G02).
    enableHiding: index > 0,
    meta: field.numeric ? { headerClassName: "text-right", getCellClassName: () => "text-right tabular-nums" } : undefined,
    cell: ({ row }) => field.cell(row.original),
  })), [fields]);
  return (
    <div className="flex flex-col gap-3">
      <div className="hidden sm:block">
        <DataTable tableId={tableId} columns={columns} data={rows} page={page} pageSize={take} total={total} onPageChange={onPage} onPageSizeChange={onTake}
          getRowId={getRowId} showPagination={false} />
      </div>
      <FieldBlocks label={label} fields={fields} rows={rows} getRowId={getRowId} />
      <DataTablePagination page={page} take={take} total={total} onPageChange={onPage} onPageSizeChange={onTake} />
    </div>
  );
}

/** The lot code. It opens the Incoming of the lot for a user who can read it. */
export function LotCode({ code, incomingSlug }: { code: string; incomingSlug: string }) {
  const { has } = usePermissions();
  if (!has(PERMISSIONS.qc.incomingRead)) return <span className="font-mono text-sm font-bold text-foreground">{code}</span>;
  return <Link to="/qc/incoming/$slug" params={{ slug: incomingSlug }} className="font-mono text-sm font-bold text-info hover:underline">{code}</Link>;
}
