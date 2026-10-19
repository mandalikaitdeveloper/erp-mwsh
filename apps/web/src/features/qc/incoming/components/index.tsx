import { Card, CardContent } from "@/components/ui/card";
import { SelectFilter } from "@/components/ui/form/select";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { usePageTitle } from "@/components/providers/page-title";
import { QCIncomingStatus, type QCIncomingStatusDTO } from "@erp/shared/enums";
import type { QueryQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { useIncomingList } from "../use.incoming";
import { INCOMING_STATUS } from "../../components/qc-labels";
import { QCEmpty, QCError, QCPageHeader } from "../../components/qc-ui";
import { QCFilterBar } from "../../components/qc-filter-bar";
import { IncomingListTable } from "./incoming-list-table";

export { IncomingDetailPage } from "./incoming-detail";
export { IncomingCreateDialog } from "./incoming-create-dialog";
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
        subtitle="Kedatangan RM dari PO: terima fisik, hitung, dan keputusan kualitas per lot. Catat kedatangan dari detail PO."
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
          placeholder="Semua status"
          className="h-9 w-full bg-card text-xs md:w-56"
          onChange={(value) => onPatch({ status: isStatus(value) ? value : undefined, page: 1 })}
          onReset={() => onPatch({ status: undefined, page: 1 })}
        />
      </QCFilterBar>
      <Card className="rounded-md border-border shadow-none">
        <CardContent className="p-4 md:p-6">
          {isLoading && rows.length === 0 ? (
            <TableSkeleton />
          ) : isError ? (
            <QCError message="Gagal memuat daftar Incoming." onRetry={() => void refetch()} />
          ) : rows.length === 0 ? (
            <QCEmpty title="Belum ada Incoming" hint="Sesuaikan filter atau catat kedatangan dari PO Open." />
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
