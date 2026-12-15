import { QCDestinationKind, QCPenyerahanStatus, type QCDestinationKindDTO, type QCPenyerahanStatusDTO } from "@erp/shared/enums";
import type { QueryQCPenyerahanDTO } from "@erp/shared/qc/penyerahan/penyerahan.schema";
import { Card, CardContent } from "@/components/ui/card";
import { SelectFilter } from "@/components/ui/form/select";
import { DataTable } from "@/components/ui/table/data";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { usePageTitle } from "@/components/providers/page-title";
import { PENYERAHAN_STATUS } from "@/features/qc/components/qc-labels";
import { QCEmpty, QCError, QCPageHeader } from "@/features/qc/components/qc-ui";
import { QCFilterBar } from "@/features/qc/components/qc-filter-bar";
import { PENYERAHAN_LIST_TAKE } from "../penyerahan.queries";
import { usePenyerahanList } from "../use.penyerahan";
import { PENYERAHAN_COLUMNS } from "./penyerahan-columns";

const oneOf = <T extends string>(values: readonly T[]) => (value: string | number): value is T => values.some((entry) => entry === value);
const isStatus = oneOf<QCPenyerahanStatusDTO>(QCPenyerahanStatus);
const isKind = oneOf<QCDestinationKindDTO>(QCDestinationKind);

const filterClass = "h-9 w-full bg-card text-xs md:w-44";
const PAGE_LENGTH = [PENYERAHAN_LIST_TAKE];
const keepTake = () => undefined;

// List report, paged at take 50 (ADR 0026). No create action: the system makes the DRAFT rows (BR40).
export function PenyerahanListPage({ search, onPatch }: {
  search: QueryQCPenyerahanDTO;
  onPatch: (next: Partial<QueryQCPenyerahanDTO>) => void;
}) {
  usePageTitle("Penyerahan");
  // The take is fixed by the query factory; the hook gets the URL filters and the page only.
  const { take: _take, ...query } = search;
  const { data, isLoading, isError, refetch } = usePenyerahanList(query);
  const rows = data?.items ?? [];

  return (
    <div className="flex w-full flex-col gap-5">
      <QCPageHeader
        title="Penyerahan"
        subtitle="Penyerahan GOOD dari Gudang QC ke gudang utama. Sistem membuat draf otomatis; QC mengajukannya."
      />
      <QCFilterBar
        search={search.search ?? ""}
        onSearch={(value) => onPatch({ search: value, page: 1 })}
        searchLabel="Cari nomor, incoming, PO"
        active={Boolean(search.search || search.status || search.destination_kind)}
        onReset={() => onPatch({ search: undefined, status: undefined, destination_kind: undefined, page: 1 })}
      >
        <SelectFilter aria-label="Filter status" value={search.status ?? null} placeholder="Semua status" className={filterClass}
          options={QCPenyerahanStatus.map((value) => ({ value, label: PENYERAHAN_STATUS[value].label }))}
          onChange={(value) => onPatch({ status: isStatus(value) ? value : undefined, page: 1 })} onReset={() => onPatch({ status: undefined, page: 1 })} />
        <SelectFilter aria-label="Filter tipe tujuan" value={search.destination_kind ?? null} placeholder="Semua tipe" className={filterClass}
          options={QCDestinationKind.map((value) => ({ value, label: value }))}
          onChange={(value) => onPatch({ destination_kind: isKind(value) ? value : undefined, page: 1 })} onReset={() => onPatch({ destination_kind: undefined, page: 1 })} />
      </QCFilterBar>
      <Card className="rounded-md border-border shadow-none">
        <CardContent className="p-4 md:p-6">
          {isLoading && rows.length === 0 ? (
            <TableSkeleton />
          ) : isError ? (
            <QCError message="Gagal memuat daftar Penyerahan." onRetry={() => void refetch()} />
          ) : rows.length === 0 ? (
            <QCEmpty title="Belum ada Penyerahan." hint="Draf dibuat otomatis setelah keputusan QC GOOD." />
          ) : (
            <DataTable
              tableId="qc-penyerahan-list"
              fitContent
              columns={PENYERAHAN_COLUMNS}
              data={rows}
              page={search.page}
              pageSize={PENYERAHAN_LIST_TAKE}
              pageLength={PAGE_LENGTH}
              total={data?.total ?? 0}
              onPageChange={(page) => onPatch({ page })}
              onPageSizeChange={keepTake}
              getRowId={(row) => row.slug}
            />
          )}
        </CardContent>
      </Card>
    </div>
  );
}
