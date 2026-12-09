import { useState } from "react";
import { FilePlus2 } from "lucide-react";
import { Can } from "@/components/auth/can";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { SelectFilter } from "@/components/ui/form/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { usePageTitle } from "@/components/providers/page-title";
import { PERMISSIONS } from "@/shared/permissions";
import { QCHandoverStatus, type QCHandoverStatusDTO } from "@erp/shared/enums";
import type { QueryQCHandoverDTO } from "@erp/shared/qc/handover/handover.schema";
import { useHandoverList } from "../use.handover";
import { HANDOVER_STATUS } from "@/features/qc/components/qc-labels";
import { QCEmpty, QCError, QCPageHeader } from "@/features/qc/components/qc-ui";
import { QCFilterBar } from "@/features/qc/components/qc-filter-bar";
import { HandoverListTable } from "./handover-list-table";
import { HandoverEditor } from "./handover-editor";

export { HandoverDetailPage } from "./handover-detail";

const isStatus = (value: string | number): value is QCHandoverStatusDTO => QCHandoverStatus.some((status) => status === value);
type Queue = "ALL" | "QC" | "RM";
const isQueue = (value: string): value is Queue => value === "ALL" || value === "QC" || value === "RM";

export function HandoverListPage({ search, onPatch }: {
  search: QueryQCHandoverDTO;
  onPatch: (next: Partial<QueryQCHandoverDTO>) => void;
}) {
  usePageTitle("Penyerahan RM");
  const [createOpen, setCreateOpen] = useState(false);
  const { data, isLoading, isError, refetch } = useHandoverList(search);
  const rows = data?.items ?? [];

  return (
    <div className="flex w-full flex-col gap-5">
      <QCPageHeader
        title="Penyerahan RM"
        subtitle="Draft, antrean approval Kepala QC lalu Kepala Gudang RM, dan penerimaan fisik di gudang RM."
        actions={
          <Can perm={PERMISSIONS.qc.handoverWrite}>
            <Button type="button" size="sm" onClick={() => setCreateOpen(true)}>
              <FilePlus2 className="mr-1.5 size-4" aria-hidden /> Draft Penyerahan
            </Button>
          </Can>
        }
      />
      <Tabs value={search.pending_stage ?? "ALL"} onValueChange={(value) => isQueue(value) && onPatch({ pending_stage: value === "ALL" ? undefined : value, page: 1 })}>
        <TabsList>
          <TabsTrigger value="ALL">Semua</TabsTrigger>
          <TabsTrigger value="QC">Antrean Kepala QC</TabsTrigger>
          <TabsTrigger value="RM">Antrean Kepala Gudang RM</TabsTrigger>
        </TabsList>
      </Tabs>
      <QCFilterBar
        search={search.search ?? ""}
        onSearch={(value) => onPatch({ search: value, page: 1 })}
        searchLabel="Cari nomor penyerahan"
        active={Boolean(search.search || search.status)}
        onReset={() => onPatch({ search: undefined, status: undefined, page: 1 })}
      >
        <SelectFilter
          aria-label="Filter status penyerahan"
          value={search.status ?? null}
          options={QCHandoverStatus.map((value) => ({ value, label: HANDOVER_STATUS[value].label }))}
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
            <QCError message="Gagal memuat daftar penyerahan." onRetry={() => void refetch()} />
          ) : rows.length === 0 ? (
            <QCEmpty title="Belum ada dokumen penyerahan" hint="Sesuaikan filter atau buat draft dari GOOD bebas." />
          ) : (
            <HandoverListTable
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
      <HandoverEditor open={createOpen} onOpenChange={setCreateOpen} />
    </div>
  );
}
