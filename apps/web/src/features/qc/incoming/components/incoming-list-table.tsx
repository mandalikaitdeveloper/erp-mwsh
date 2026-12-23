import { useMemo } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { Link } from "@tanstack/react-router";
import { DataTable } from "@/components/ui/table/data";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { ResponseQCIncomingListRowDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { QCQty, QCSjText, QCStatusBadge } from "@/features/qc/components/qc-ui";
import { formatSjDate, formatSjNumber } from "@/features/qc/qc-format";
import { formatShipmentEta, incomingStatusView } from "../incoming-status";

type Row = ResponseQCIncomingListRowDTO;
type ItemPreview = NonNullable<Row["item_previews"]>[number];

const num = (value: number, tone = "text-foreground") => <QCQty value={value} className={`block text-right text-sm font-bold ${tone}`} />;

// qc/incoming-item BR2–BR4: three names in the row, all names in a popover. Keys are item slugs (FT08).
const PREVIEW_COUNT = 3;
const WRAP = "whitespace-normal [overflow-wrap:anywhere]";
// N5: an empty name keeps its position and shows a dash.
const itemName = (name: string) => name || "—";

interface IncomingItemNamesProps {
  incomingNumber: string;
  items?: ItemPreview[];
}

function IncomingItemNames({ incomingNumber, items = [] }: IncomingItemNamesProps) {
  if (items.length === 0) return <span data-testid="incoming-item-names" className="text-sm text-muted-foreground">—</span>;
  const rest = items.length - PREVIEW_COUNT;
  const title = `Semua item · ${incomingNumber}`;
  return (
    <div data-testid="incoming-item-names" className="flex w-48 max-w-48 flex-col items-start gap-0.5">
      <ul className="flex w-full flex-col gap-0.5">
        {items.slice(0, PREVIEW_COUNT).map((item) => (
          <li key={item.slug} className={`text-sm leading-tight text-foreground ${WRAP}`}>{itemName(item.name)}</li>
        ))}
      </ul>
      {rest > 0 && (
        <Popover>
          <PopoverTrigger asChild>
            <Button type="button" variant="link" size="sm" aria-label={`+${rest} lainnya, semua item ${incomingNumber}`}
              className="h-auto p-0 text-xs text-muted-foreground pointer-coarse:min-h-11">
              +{rest} lainnya
            </Button>
          </PopoverTrigger>
          <PopoverContent aria-label={title} align="start" collisionPadding={16}
            className="flex max-h-[min(24rem,var(--radix-popover-content-available-height))] w-72 max-w-[calc(100vw-2rem)] flex-col gap-2 text-sm">
            <h4 className={`font-semibold ${WRAP}`}>{title}</h4>
            <div role="region" aria-label={`Daftar item ${incomingNumber}`} tabIndex={0}
              className="min-h-0 overflow-y-auto rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <ol className="list-decimal space-y-1 pl-5">
                {items.map((item) => <li key={item.slug} className={WRAP}>{itemName(item.name)}</li>)}
              </ol>
            </div>
          </PopoverContent>
        </Popover>
      )}
    </div>
  );
}

// Condition balances, Goods Issue, and supplier coverage stay in separate columns (spec §12).
export function IncomingListTable({ rows, total, page, take, onPage, onTake }: {
  rows: Row[];
  total: number;
  page: number;
  take: number;
  onPage: (page: number) => void;
  onTake: (take: number) => void;
}) {
  const columns = useMemo<ColumnDef<Row>[]>(() => [
    {
      id: "number",
      header: "Nomor",
      cell: ({ row }) => (
        <div className="flex flex-col">
          <Link to="/qc/incoming/$slug" params={{ slug: row.original.slug }} className="font-mono text-sm font-bold text-info hover:underline">
            {row.original.incoming_number}
          </Link>
          <span className="text-[9px] text-muted-foreground">{row.original.created_by}</span>
        </div>
      ),
    },
    {
      id: "po_sj",
      header: "PO / SJ",
      cell: ({ row }) => (
        <div className="flex flex-col">
          <span className="font-mono text-sm font-bold text-foreground">{row.original.po.po_number ?? "—"}</span>
          {row.original.delivery_note_number
            ? <QCSjText className="text-[9px] text-muted-foreground" text={`SJ ${formatSjNumber(row.original.delivery_note_number)} · ${formatSjDate(row.original.delivery_note_date)}`} internal={row.original.delivery_note_number_internal} />
            : <span className="text-[9px] text-muted-foreground">SJ belum diisi</span>}
        </div>
      ),
    },
    {
      id: "supplier",
      header: "Supplier",
      cell: ({ row }) => (
        <div className="flex flex-col">
          <span className="text-sm font-bold text-foreground">{row.original.supplier.name}</span>
          <span className="text-[9px] text-muted-foreground">{row.original.supplier.code}</span>
        </div>
      ),
    },
    {
      id: "items",
      header: "Item",
      cell: ({ row }) => <IncomingItemNames incomingNumber={row.original.incoming_number} items={row.original.item_previews} />,
    },
    {
      id: "warehouse",
      header: "Gudang QC → Tujuan",
      cell: ({ row }) => (
        <span className="text-xs text-foreground">
          {row.original.qc_warehouse.name} → {row.original.destination_warehouse?.name ?? "Per item"}
        </span>
      ),
    },
    {
      id: "status",
      header: "Pemeriksaan",
      cell: ({ row }) => {
        const status = incomingStatusView(row.original);
        return (
          <div className="flex flex-col gap-1">
            <QCStatusBadge label={status.label} tone={status.tone} />
            <span className="text-[9px] text-muted-foreground">
              Lot dihitung {row.original.summary.counted_lot_count}/{row.original.summary.lot_count}
            </span>
          </div>
        );
      },
    },
    {
      id: "eta",
      header: "ETA",
      cell: ({ row }) => (
        <div className="flex flex-col items-start gap-1">
          <span data-testid="incoming-eta" className="text-sm tabular-nums text-foreground">{formatShipmentEta(row.original.shipment)}</span>
          {typeof row.original.shipment?.overdue_days === "number" && (
            <span className="inline-flex w-fit items-center rounded-full border border-warning/25 bg-warning/10 px-2 py-0.5 text-[9px] font-black uppercase tracking-widest text-warning">
              Terlambat {row.original.shipment.overdue_days} hari
            </span>
          )}
        </div>
      ),
    },
    { id: "accepted", header: "Diterima", cell: ({ row }) => num(row.original.summary.accepted_qty) },
    {
      id: "hold",
      // Covers both flows: HOLD stock of an old incoming, or the wait for the QC decision of a DIRECT incoming (QA-B).
      header: "Dalam QC",
      cell: ({ row }) => (
        <div className="flex flex-col gap-0.5">
          {num(row.original.summary.hold_qty, "text-warning")}
          {row.original.coverage_rule === "DIRECT" && row.original.summary.hold_qty > 0 && (
            <span className="text-[9px] text-muted-foreground">Menunggu keputusan QC</span>
          )}
        </div>
      ),
    },
    { id: "good", header: "GOOD", cell: ({ row }) => num(row.original.summary.good_qty, "text-success") },
    { id: "reject", header: "ISSUE", cell: ({ row }) => num(row.original.summary.reject_qty, "text-destructive") },
    { id: "issue", header: "Pemakaian", cell: ({ row }) => num(row.original.summary.permanent_issue_qty) },
    { id: "loan", header: "Pinjaman", cell: ({ row }) => num(row.original.summary.outstanding_loan_qty) },
    { id: "supplier_open", header: "Sisa Supplier", cell: ({ row }) => num(row.original.summary.supplier_open_qty, "text-info") },
  ], []);

  return (
    <DataTable
      tableId="qc-incoming-list"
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
