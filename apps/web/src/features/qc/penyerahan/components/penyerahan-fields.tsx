import { useMemo, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import type { ColumnDef } from "@tanstack/react-table";
import { Checkbox } from "@/components/ui/checkbox";
import { DataTable } from "@/components/ui/table/data";
import { DataTablePagination } from "@/components/ui/table/data-table-pagination";
import type { PinPreference } from "@/components/ui/table/column-pinning";
import { cn } from "@/lib/utils";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";

/** One value of a row. The table and the narrow blocks render the same fields, so neither can miss one (L533). */
export type RowField<Row> = { id: string; header: string; cell: (row: Row) => ReactNode; numeric?: boolean; /** The narrow block gives it the full width. */ wide?: boolean };

/** The selection of rows. `rows` of `toggle` is one row, or every row of the page. */
export type RowSelection<Row> = { isSelected: (row: Row) => boolean; toggle: (rows: Row[], selected: boolean) => void; nameOf: (row: Row) => string };

type RowCheckboxProps<Row> = { row: Row; selection: RowSelection<Row> };

/** The touch area around a checkbox is 44 px (ui.md → Accessibility). */
const touchArea = "relative after:absolute after:-inset-3.5 after:content-['']";

function RowCheckbox<Row>({ row, selection }: RowCheckboxProps<Row>) {
  return <Checkbox className={touchArea} checked={selection.isSelected(row)} onCheckedChange={(checked) => selection.toggle([row], checked === true)} aria-label={`Pilih ${selection.nameOf(row)}`} />;
}

type FieldBlocksProps<Row> = Pick<PenyerahanListProps<Row>, "label" | "fields" | "rows" | "getRowId" | "selection">;

/** The rows below `sm`: the first field is the heading, and each other field has its label. */
export function FieldBlocks<Row>({ label, fields: [heading, ...fields], rows, getRowId, selection }: FieldBlocksProps<Row>) {
  return (
    <ul aria-label={label} className="grid gap-3 sm:hidden">
      {rows.map((row) => (
        <li key={getRowId(row)} className="flex flex-col gap-3 rounded-md border border-border p-3">
          <div className="flex items-start gap-3">
            {selection && <RowCheckbox row={row} selection={selection} />}
            {heading?.cell(row)}
          </div>
          <dl className="grid grid-cols-2 gap-3">
            {fields.map((field) => (
              <div key={field.id} className={cn("min-w-0", field.wide && "col-span-2 empty:hidden")}>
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

// The id "select" keeps the column first in DataTable. The checkboxes name their lots, and the list owns the selection.
function selectColumn<Row>(selection: RowSelection<Row>, rows: Row[]): ColumnDef<Row> {
  const count = rows.filter(selection.isSelected).length;
  return {
    id: "select",
    enableHiding: false,
    header: () => <Checkbox className={touchArea} checked={count === 0 ? false : count === rows.length ? true : "indeterminate"} onCheckedChange={(checked) => selection.toggle(rows, checked === true)} aria-label="Pilih semua di halaman ini" />,
    cell: ({ row }) => <RowCheckbox row={row.original} selection={selection} />,
  };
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
  selection?: RowSelection<Row>;
  /** The columns that stay in view before the user changes the pins. Pass a module constant. */
  pinning?: PinPreference;
};

/** A paged list: a table, and one block per row below `sm`. */
export function PenyerahanList<Row>({ tableId, label, fields, rows, getRowId, page, take, total, onPage, onTake, selection, pinning }: PenyerahanListProps<Row>) {
  const columns = useMemo<ColumnDef<Row>[]>(() => [...(selection ? [selectColumn(selection, rows)] : []), ...fields.map((field, index) => ({
    id: field.id,
    header: field.header,
    // The identifier stays in view (DS-G02).
    enableHiding: index > 0,
    meta: field.numeric ? { headerClassName: "text-right", getCellClassName: () => "text-right tabular-nums" } : undefined,
    cell: ({ row }: { row: { original: Row } }) => field.cell(row.original),
  }))], [fields, selection, rows]);
  return (
    <div className="flex flex-col gap-3">
      <div className="hidden sm:block">
        <DataTable tableId={tableId} columns={columns} data={rows} page={page} pageSize={take} total={total} onPageChange={onPage} onPageSizeChange={onTake}
          getRowId={getRowId} defaultPinning={pinning} showPagination={false} enableMultiSelect={selection !== undefined} />
      </div>
      <FieldBlocks label={label} fields={fields} rows={rows} getRowId={getRowId} selection={selection} />
      <DataTablePagination page={page} take={take} total={total} onPageChange={onPage} onPageSizeChange={onTake} />
    </div>
  );
}

type LotCodeProps = { code: string; incomingSlug: string };

/** The lot code. It opens the Incoming of the lot for a user who can read it. */
export function LotCode({ code, incomingSlug }: LotCodeProps) {
  const { has } = usePermissions();
  if (!has(PERMISSIONS.qc.incomingRead)) return <span className="font-mono text-sm font-bold text-foreground">{code}</span>;
  return <Link to="/qc/incoming/$slug" params={{ slug: incomingSlug }} className="font-mono text-sm font-bold text-info hover:underline">{code}</Link>;
}
