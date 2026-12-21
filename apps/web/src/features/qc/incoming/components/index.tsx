import { Card, CardContent } from "@/components/ui/card";
import { SelectFilter } from "@/components/ui/form/select";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { usePageTitle } from "@/components/providers/page-title";
import { QCIncomingStatus, type QCIncomingStatusDTO } from "@erp/shared/enums";
import type { QueryQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { useIncomingList } from "../use.incoming";
import { INCOMING_STATUS } from "@/features/qc/components/qc-labels";
import { QCEmpty, QCError, QCPageHeader } from "@/features/qc/components/qc-ui";
import { QCFilterBar } from "@/features/qc/components/qc-filter-bar";
import { IncomingListTable } from "./incoming-list-table";

export { IncomingDetailPage } from "./incoming-detail";
export { PurchaseOrderQCCoverage } from "./po-qc-coverage";

const STATUS_OPTIONS = QCIncomingStatus.map((value) => ({ value, label: INCOMING_STATUS[value].label }));
const isStatus = (value: string | number): value is QCIncomingStatusDTO => QCIncomingStatus.some((status) => status === value);

export function IncomingListPage({ search, onPatch }: {
  search: QueryQCIncomingDTO;
  onPatch: (next: Partial<QueryQCIncomingDTO>) => void;
}) {
  usePageTitle("QC Incoming");
  const { data, isLoading, isError, refetch } = useIncomingList(search);
  const rows = data?.items ?? [];

  return (
    <div className="flex w-full flex-col gap-5">
      <QCPageHeader
        title="QC Incoming"
        subtitle="Kedatangan dicatat dari pengiriman di PO Tracking."
      />
      <QCFilterBar
        search={search.search ?? ""}
        onSearch={(value) => onPatch({ search: value, page: 1 })}
        searchLabel="Cari nomor Incoming atau SJ"
        active={Boolean(search.search || search.status)}
        onReset={() => onPatch({ search: undefined, status: undefined, page: 1 })}
      >
        <SelectFilter
          aria-label="Filter status pemeriksaan"
          value={search.status ?? null}
          options={STATUS_OPTIONS}
          placeholder="Semua tahap"
          className="h-9 w-full bg-card text-xs md:w-56"
          onChange={(value) => onPatch({ status: isStatus(value) ? value : undefined, page: 1 })}
          onReset={() => onPatch({ status: undefined, page: 1 })}
        />
      </QCFilterBar>
      <Card className="rounded-md border-border shadow-none">
        <CardContent className="space-y-3 p-4 md:p-6">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold">Daftar kiriman</h2>
            {data && !isError && <span className="text-xs text-muted-foreground">{data.total} kiriman</span>}
          </div>
          {isLoading && rows.length === 0 ? (
            <TableSkeleton />
          ) : isError ? (
            <QCError message="Gagal memuat daftar Incoming." onRetry={() => void refetch()} />
          ) : rows.length === 0 ? (
            <QCEmpty
              title={search.search || search.status ? "Kiriman tidak ditemukan" : "Belum ada Incoming"}
              hint={search.search || search.status ? "Periksa nomor SJ atau ubah filter tahap pemeriksaan." : "Untuk mencatat kedatangan, tandai pengiriman tiba di PO Tracking."}
            />
          ) : (
            <IncomingListTable
              rows={rows}
              total={data?.total ?? 0}
              page={search.page}
              take={search.take}
              onPage={(page) => onPatch({ page })}
              onTake={(take) => onPatch({ take, page: 1 })}
            />
          )}
        </CardContent>
      </Card>
    </div>
  );
}
