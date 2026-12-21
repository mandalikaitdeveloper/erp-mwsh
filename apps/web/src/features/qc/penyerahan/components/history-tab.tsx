import { Link } from "@tanstack/react-router";
import { QCPenyerahanStatusSchema, type ResponseQCPenyerahanDTO } from "@erp/shared/qc/penyerahan/penyerahan.schema";
import { SelectFilter } from "@/components/ui/form/select";
import { formatNumber } from "@/lib/utils";
import { QCFilterBar } from "@/features/qc/components/qc-filter-bar";
import { PENYERAHAN_STATUS } from "@/features/qc/components/qc-labels";
import { QCStatusBadge } from "@/features/qc/components/qc-ui";
import { formatBusinessDate } from "@/features/qc/qc-format";
import type { HistorySearch, WaitingSearch } from "../penyerahan-search";
import { usePenyerahanList } from "../use.penyerahan";
import { ListPanel } from "./list-panel";
import { PenyerahanList, type RowField } from "./penyerahan-fields";

const ALL_FIELDS: RowField<ResponseQCPenyerahanDTO>[] = [
  {
    id: "number",
    header: "Nomor",
    cell: (row) => <Link to="/qc/penyerahan/$slug" params={{ slug: row.slug }} className="font-mono text-sm font-bold text-info hover:underline">{row.handover_number}</Link>,
  },
  { id: "date", header: "Tanggal", cell: (row) => <span className="text-sm">{formatBusinessDate(row.occurred_on)}</span> },
  { id: "warehouse", header: "Gudang tujuan", cell: (row) => <span className="text-sm">{row.destination_warehouse.name}</span> },
  { id: "lots", header: "Jumlah lot", numeric: true, cell: (row) => <span className="text-sm tabular-nums">{formatNumber(row.lot_count)}</span> },
  { id: "by", header: "Diserahkan oleh", cell: (row) => <span className="break-words text-sm">{row.handed_over_by}</span> },
  { id: "status", header: "Status", cell: (row) => <QCStatusBadge {...PENYERAHAN_STATUS[row.status]} /> },
];

// Every document of "Menunggu Diterima" has the same status.
const WAITING_FIELDS = ALL_FIELDS.filter(({ id }) => id !== "status");

type Search = WaitingSearch | HistorySearch;
type HistoryTabProps = { search: Search; onChange: (search: Search) => void };

/** Tab "Riwayat": every document, also a reversed one (BR18). Tab "Menunggu Diterima": the ones that wait for their warehouse (final-decision BR37). */
export function HistoryTab({ search, onChange }: HistoryTabProps) {
  const { tab: _tab, ...query } = search;
  const documents = usePenyerahanList(query);
  const waiting = search.tab === "waiting";
  const filtered = Boolean(search.search || (!waiting && search.status));
  return (
    <>
      <QCFilterBar search={search.search ?? ""} searchLabel="Cari nomor, item, atau PO" active={filtered}
        onSearch={(value) => onChange({ ...search, search: value, page: 1 })} onReset={() => onChange(waiting ? { ...search, search: undefined, page: 1 } : { ...search, search: undefined, status: undefined, page: 1 })}>
        {!waiting && <SelectFilter aria-label="Filter status" value={search.status ?? null} placeholder="Semua status" className="h-9 w-full bg-card text-xs md:w-44"
          options={QCPenyerahanStatusSchema.options.map((value) => ({ value, label: PENYERAHAN_STATUS[value].label }))}
          onChange={(value) => onChange({ ...search, status: QCPenyerahanStatusSchema.safeParse(value).data, page: 1 })} onReset={() => onChange({ ...search, status: undefined, page: 1 })} />}
      </QCFilterBar>
      <ListPanel noun="penyerahan" query={documents} failed={waiting ? "Gagal memuat penyerahan yang menunggu." : "Gagal memuat riwayat penyerahan."} onFirstPage={() => onChange({ ...search, page: 1 })}
        empty={filtered ? { title: "Tidak ada penyerahan yang cocok.", hint: "Ubah filter." } : waiting ? { title: "Tidak ada barang yang menunggu diterima.", hint: "Barang muncul di sini setelah dirilis dan dikirim QC." } : { title: "Belum ada penyerahan." }}>
        <PenyerahanList tableId={waiting ? "qc-penyerahan-waiting" : "qc-penyerahan-list"} label="Penyerahan" fields={waiting ? WAITING_FIELDS : ALL_FIELDS} rows={documents.data?.items ?? []} getRowId={(row) => row.slug} page={search.page} take={search.take}
          total={documents.data?.total ?? 0} onPage={(page) => onChange({ ...search, page })} onTake={(take) => onChange({ ...search, take, page: 1 })} />
      </ListPanel>
    </>
  );
}
