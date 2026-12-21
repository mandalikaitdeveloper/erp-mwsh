import { useMemo, useState } from "react";
import { PackageCheck } from "lucide-react";
import { QCPenyerahanLotStatusSchema, type ResponseQCPenyerahanLotDTO } from "@erp/shared/qc/penyerahan/penyerahan.schema";
import { Button } from "@/components/ui/button";
import { SelectFilter } from "@/components/ui/form/select";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { QCFilterBar } from "@/features/qc/components/qc-filter-bar";
import { PENYERAHAN_LOT_STATUS } from "@/features/qc/components/qc-labels";
import { QCQty, QCStatusBadge } from "@/features/qc/components/qc-ui";
import { qty } from "@/features/qc/qc-format";
import { checkSelection } from "../penyerahan-form.schema";
import type { ReadySearch } from "../penyerahan-search";
import { usePenyerahanLots } from "../use.penyerahan";
import { LotReportsMenu } from "./lot-reports-menu";
import { ListPanel } from "./list-panel";
import { HOLD_CHECK } from "../penyerahan-hold";
import { WaitingActions } from "./waiting-actions";
import { LotCode, PenyerahanList, type RowField, type RowSelection } from "./penyerahan-fields";

type Row = ResponseQCPenyerahanLotDTO;
const NO_ROWS: Row[] = [];
// What QC can hand over and the action stay in view beside the quantities (DS-G02).
const PINNING = { left: ["lot"], right: ["available", "actions"] };

const amount = (value: number, uom: string | null) => <QCQty value={value} uom={uom} className="text-sm" />;
// A lot that waits for its release has no result yet. A quantity of an earlier decision still shows.
const result = (row: Row, value: number) => (row.status === "WAITING" && value === 0 ? "–" : amount(value, row.unit.name));

const FIELDS: RowField<Row>[] = [
  {
    id: "lot",
    header: "Lot / Item",
    cell: (row) => (
      <div className="flex min-w-0 flex-col whitespace-normal sm:w-44">
        <LotCode code={row.lot_code} incomingSlug={row.incoming.slug} />
        <span className="text-xs text-foreground">{row.item.name}</span>
      </div>
    ),
  },
  {
    id: "po",
    header: "PO / Supplier",
    cell: (row) => (
      <div className="flex min-w-0 flex-col whitespace-normal">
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
        <QCStatusBadge {...PENYERAHAN_LOT_STATUS[row.status]} />
        {row.holds.map((hold) => (
          <span key={hold.slug} className="text-xs text-muted-foreground">Hold {HOLD_CHECK[hold.owner].toLowerCase()} · {hold.ba_number} · {qty(hold.held_qty, row.unit.name)}</span>
        ))}
        {row.status === "WAITING" && row.holds.length === 0 && <span className="text-xs text-muted-foreground">Cek kuantitas dan kualitas selesai</span>}
      </div>
    ),
  },
  { id: "warehouse", header: "Gudang tujuan", cell: (row) => <span className="text-sm">{row.destination_warehouse?.name ?? "Belum ada"}</span> },
  { id: "accepted", header: "Hasil hitung", numeric: true, cell: (row) => (row.holds.some(({ owner }) => owner === "COUNT") ? "–" : amount(row.accepted_qty, row.unit.name)) },
  { id: "reject", header: "Issue", numeric: true, cell: (row) => result(row, row.reject_qty) },
  { id: "issued", header: "Sampel & pengeluaran", numeric: true, cell: (row) => result(row, row.issued_qty) },
  { id: "handed_over", header: "Sudah diserahkan", numeric: true, cell: (row) => (
    <>
      {result(row, row.handed_over_qty)}
      {row.sent_qty > 0 && <span className="block text-xs text-muted-foreground">{qty(row.sent_qty, row.unit.name)} menunggu gudang</span>}
    </>
  ) },
  {
    id: "available",
    header: "Dapat diserahkan",
    numeric: true,
    cell: (row) => (row.status === "WAITING" ? "–" : <QCQty value={row.available_qty} uom={row.unit.name} className="text-sm font-bold text-success" />),
  },
];

type ReadyTabProps = { search: ReadySearch; onChange: (search: ReadySearch) => void; onHandOver: (lots: Row[]) => void };

/** Tab "Siap Diserahkan": the lots that wait for the release decision and the RELEASE lots in one list, the newest decision first (D3). */
export function ReadyTab({ search, onChange, onHandOver }: ReadyTabProps) {
  const { tab: _tab, ...query } = search;
  const lots = usePenyerahanLots(query);
  const { has } = usePermissions();
  const canSubmit = has(PERMISSIONS.qc.penyerahanSubmit);
  const rows = lots.data?.items ?? NO_ROWS;
  // The selection stays through a search and a page change, so QC can collect lots. A lot on this page shows its fresh values.
  const [picked, setPicked] = useState<Row[]>([]);
  const selected = picked.map((row) => rows.find(({ slug }) => slug === row.slug) ?? row);
  const { lots: ready, message } = checkSelection(selected);
  const fields = useMemo<RowField<Row>[]>(() => [...FIELDS, {
    id: "actions",
    header: "Aksi",
    wide: true,
    cell: (row) => (row.status === "WAITING" ? <WaitingActions row={row} /> : (
      <div className="flex flex-wrap gap-2">
        <LotReportsMenu row={row} />
        {canSubmit && row.destination_warehouse && (
          <Button type="button" variant="outline" size="sm" className="max-sm:h-11" aria-label={`Serahkan ${row.lot_code}`} onClick={() => onHandOver([row])}>Serahkan</Button>
        )}
      </div>
    )),
  }], [canSubmit, onHandOver]);
  const selection = useMemo<RowSelection<Row> | undefined>(() => (canSubmit ? {
    isSelected: (row) => picked.some(({ slug }) => slug === row.slug),
    toggle: (changed, on) => setPicked((before) => [...before.filter(({ slug }) => !changed.some((row) => row.slug === slug)), ...(on ? changed : [])]),
    nameOf: (row) => row.lot_code,
  } : undefined), [canSubmit, picked]);
  const filtered = Boolean(search.search || search.status);
  return (
    <>
      <QCFilterBar search={search.search ?? ""} searchLabel="Cari item, lot, atau PO" active={filtered}
        onSearch={(value) => onChange({ ...search, search: value, page: 1 })} onReset={() => onChange({ ...search, search: undefined, status: undefined, page: 1 })}>
        <SelectFilter aria-label="Filter status" value={search.status ?? null} placeholder="Semua status" className="h-9 w-full bg-card text-xs md:w-56"
          options={QCPenyerahanLotStatusSchema.options.map((value) => ({ value, label: PENYERAHAN_LOT_STATUS[value].label }))}
          onChange={(value) => onChange({ ...search, status: QCPenyerahanLotStatusSchema.safeParse(value).data, page: 1 })} onReset={() => onChange({ ...search, status: undefined, page: 1 })} />
      </QCFilterBar>
      <ListPanel noun="lot" selection={canSubmit ? {
        count: selected.length,
        message,
        actions: (
          <>
            {selected.length > 0 && <Button type="button" variant="ghost" size="sm" className="max-sm:h-11" onClick={() => setPicked([])}>Batalkan Pilihan</Button>}
            <Button type="button" size="sm" className="max-sm:h-11" disabled={ready.length === 0} onClick={() => onHandOver(ready)}><PackageCheck className="size-3.5" aria-hidden /> Serahkan</Button>
          </>
        ),
      } : undefined}
        query={lots} failed="Gagal memuat daftar lot." onFirstPage={() => onChange({ ...search, page: 1 })}
        empty={filtered ? { title: "Tidak ada lot yang cocok.", hint: "Ubah filter." } : { title: "Belum ada lot untuk diserahkan.", hint: "Lot muncul di sini saat di-hold atau setelah kedua cek selesai." }}>
        <PenyerahanList tableId="qc-penyerahan-lots" pinning={PINNING} label="Lot" fields={fields} selection={selection} rows={rows} getRowId={(row) => row.slug} page={search.page} take={search.take}
          total={lots.data?.total ?? 0} onPage={(page) => onChange({ ...search, page })} onTake={(take) => onChange({ ...search, take, page: 1 })} />
      </ListPanel>
    </>
  );
}
