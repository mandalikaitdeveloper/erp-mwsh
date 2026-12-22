import { useMemo } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { Link } from "@tanstack/react-router";
import { DataTable } from "@/components/ui/table/data";
import type { ResponseQCIssueDTO } from "@erp/shared/qc/issue/issue.schema";
import { loanOverdue } from "../issue-forms";
import { ISSUE_PURPOSE, ISSUE_STATUS, ISSUE_TYPE } from "@/features/qc/components/qc-labels";
import { QCQty, QCStatusBadge } from "@/features/qc/components/qc-ui";
import { formatBusinessDate } from "@/features/qc/qc-format";

type Row = ResponseQCIssueDTO;

const num = (value: number, tone = "text-foreground") => <QCQty value={value} className={`block text-right text-sm font-bold ${tone}`} />;

export function IssueListTable({ rows, total, page, take, today, onPage, onTake }: {
  rows: Row[];
  total: number;
  page: number;
  take: number;
  today: string;
  onPage: (page: number) => void;
  onTake: (take: number) => void;
}) {
  const columns = useMemo<ColumnDef<Row>[]>(() => [
    {
      id: "number",
      header: "Nomor",
      cell: ({ row }) => (
        <div className="flex flex-col">
          <Link to="/qc/issue/$slug" params={{ slug: row.original.slug }} className="font-mono text-sm font-bold text-info hover:underline">
            {row.original.issue_number}
          </Link>
          <span className="text-[9px] text-muted-foreground">{formatBusinessDate(row.original.occurred_on)}</span>
        </div>
      ),
    },
    {
      id: "type",
      header: "Jenis / Tujuan",
      cell: ({ row }) => (
        <div className="flex flex-col gap-0.5">
          <span className="text-sm font-bold text-foreground">{ISSUE_TYPE[row.original.type]}</span>
          <span className="text-[9px] text-muted-foreground">{ISSUE_PURPOSE[row.original.purpose]}{row.original.purpose_detail ? ` · ${row.original.purpose_detail}` : ""}</span>
          {/* special-test AC31: the mark comes from special_test, never from the free-text purpose detail. */}
          {row.original.special_test && <QCStatusBadge label="Uji khusus" tone="info" />}
        </div>
      ),
    },
    // The lot of the items; a Goods Issue of several lots has none (special-test AC31).
    { id: "lot", header: "Lot", cell: ({ row }) => <span className="font-mono text-xs">{row.original.lot_code ?? "—"}</span> },
    {
      id: "status",
      header: "Status",
      cell: ({ row }) => {
        const status = ISSUE_STATUS[row.original.status];
        return (
          <div className="flex flex-col gap-1">
            <QCStatusBadge label={status.label} tone={status.tone} />
            {loanOverdue({ ...row.original, outstanding_qty: row.original.summary.outstanding_qty }, today) && <QCStatusBadge label="Lewat jatuh tempo" tone="destructive" />}
          </div>
        );
      },
    },
    {
      id: "recipient",
      header: "Penerima / Penguasaan",
      cell: ({ row }) => (
        <div className="flex flex-col">
          <span className="text-sm font-bold text-foreground">{row.original.recipient_name}</span>
          <span className="text-[9px] text-muted-foreground">{row.original.custodian_location ?? "—"}</span>
        </div>
      ),
    },
    { id: "due", header: "Target Kembali", cell: ({ row }) => <span className="text-xs">{row.original.type === "LOAN" ? formatBusinessDate(row.original.due_date) : "—"}</span> },
    { id: "issued", header: "Keluar", cell: ({ row }) => num(row.original.summary.issued_qty) },
    { id: "returned", header: "Kembali", cell: ({ row }) => num(row.original.summary.returned_qty) },
    { id: "settled", header: "Diselesaikan", cell: ({ row }) => num(row.original.summary.settled_qty) },
    { id: "outstanding", header: "Outstanding", cell: ({ row }) => num(row.original.summary.outstanding_qty, row.original.summary.outstanding_qty > 0 ? "text-warning" : "text-foreground") },
  ], [today]);

  return (
    <DataTable
      tableId="qc-issue-list"
      columns={columns}
      data={rows}
      page={page}
      pageSize={take}
      total={total}
      onPageChange={onPage}
      onPageSizeChange={onTake}
      getRowId={(row) => row.slug}
    />
  );
}
