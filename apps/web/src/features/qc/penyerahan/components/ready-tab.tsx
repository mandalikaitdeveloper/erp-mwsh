import { QCPenyerahanLotStatusSchema, type ResponseQCPenyerahanLotDTO } from "@erp/shared/qc/penyerahan/penyerahan.schema";
import { SelectFilter } from "@/components/ui/form/select";
import { QCFilterBar } from "../../components/qc-filter-bar";
import { LOT_QUALITY_STATUS } from "../../components/qc-labels";
import { QCQty, QCStatusBadge, qty } from "../../components/qc-ui";
import type { ReadySearch } from "../penyerahan-search";
import { usePenyerahanLots } from "../use.penyerahan";
import { HoldBaActions } from "./hold-ba-actions";
import { ListPanel } from "./list-panel";
import { LotCode, PenyerahanList, type RowField } from "./penyerahan-fields";

type Row = ResponseQCPenyerahanLotDTO;

const amount = (value: number, uom: string | null) => <QCQty value={value} uom={uom} className="text-sm" />;
// A HOLD has no result yet. A quantity of an earlier decision still shows.
const result = (row: Row, value: number) => (row.quality_status === "HOLD" && value === 0 ? "–" : amount(value, row.rm.uom));

const FIELDS: RowField<Row>[] = [
  {
    id: "lot",
    header: "Lot / Item",
    cell: (row) => (
      <div className="flex min-w-0 flex-col">
        <LotCode code={row.lot_code} incomingSlug={row.incoming.slug} />
        <span className="text-xs text-foreground">{row.rm.name}</span>
      </div>
    ),
  },
  {
    id: "po",
    header: "PO / Supplier",
    cell: (row) => (
      <div className="flex min-w-0 flex-col">
        <span className="font-mono text-sm">{row.po.po_number ?? "—"}</span>
        <span className="text-xs text-muted-foreground">{row.supplier.name}</span>
      </div>
    ),
  },
  {
    id: "status",
    header: "Status",
    cell: (row) => (
      <div className="flex flex-col gap-1">
        <QCStatusBadge {...LOT_QUALITY_STATUS[row.quality_status]} />
        {row.hold && <span className="text-xs text-muted-foreground">{row.hold.ba_number} · {qty(row.hold.held_qty, row.rm.uom)}</span>}
      </div>
    ),
  },
  { id: "warehouse", header: "Gudang tujuan", cell: (row) => <span className="text-sm">{row.destination_warehouse?.name ?? "Belum ada"}</span> },
  { id: "accepted", header: "Hasil hitung", numeric: true, cell: (row) => amount(row.accepted_qty, row.rm.uom) },
  { id: "reject", header: "Reject", numeric: true, cell: (row) => result(row, row.reject_qty) },
  { id: "issued", header: "Sampel & pengeluaran", numeric: true, cell: (row) => result(row, row.issued_qty) },
  { id: "handed_over", header: "Sudah diserahkan", numeric: true, cell: (row) => result(row, row.handed_over_qty) },
  {
    id: "available",
    header: "Dapat diserahkan",
    numeric: true,
    cell: (row) => (row.quality_status === "HOLD" ? "–" : <QCQty value={row.available_qty} uom={row.rm.uom} className="text-sm font-bold text-success" />),
  },
  { id: "actions", header: "Aksi", cell: (row) => <HoldBaActions row={row} /> },
];

/** Tab "Siap Diserahkan": HOLD and RELEASE lots in one list, the newest decision first (D3). */
export function ReadyTab({ search, onChange }: { search: ReadySearch; onChange: (search: ReadySearch) => void }) {
  const { tab: _tab, ...query } = search;
  const lots = usePenyerahanLots(query);
  const filtered = Boolean(search.search || search.status);
  return (
    <>
      <QCFilterBar search={search.search ?? ""} searchLabel="Cari item, lot, atau PO" active={filtered}
        onSearch={(value) => onChange({ ...search, search: value, page: 1 })} onReset={() => onChange({ ...search, search: undefined, status: undefined, page: 1 })}>
        <SelectFilter aria-label="Filter status" value={search.status ?? null} placeholder="Semua status" className="h-9 w-full bg-card text-xs md:w-44"
          options={QCPenyerahanLotStatusSchema.options.map((value) => ({ value, label: LOT_QUALITY_STATUS[value].label }))}
          onChange={(value) => onChange({ ...search, status: QCPenyerahanLotStatusSchema.safeParse(value).data, page: 1 })} onReset={() => onChange({ ...search, status: undefined, page: 1 })} />
      </QCFilterBar>
      <ListPanel noun="lot" query={lots} failed="Gagal memuat daftar lot." onFirstPage={() => onChange({ ...search, page: 1 })}
        empty={filtered ? { title: "Tidak ada lot yang cocok.", hint: "Ubah filter." } : { title: "Belum ada lot untuk diserahkan.", hint: "Lot muncul di sini setelah Keputusan Kualitas disimpan." }}>
        <PenyerahanList tableId="qc-penyerahan-lots" label="Lot" fields={FIELDS} rows={lots.data?.items ?? []} getRowId={(row) => row.slug} page={search.page} take={search.take}
          total={lots.data?.total ?? 0} onPage={(page) => onChange({ ...search, page })} onTake={(take) => onChange({ ...search, take, page: 1 })} />
      </ListPanel>
    </>
  );
}
