import { useState } from "react";
import { PackageMinus } from "lucide-react";
import { Can } from "@/components/auth/can";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { SelectFilter } from "@/components/ui/form/select";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { usePageTitle } from "@/components/providers/page-title";
import { PERMISSIONS } from "@/shared/permissions";
import {
  QCIssuePurpose,
  QCIssueStatus,
  QCIssueType,
  type QCIssuePurposeDTO,
  type QCIssueStatusDTO,
  type QCIssueTypeDTO,
} from "@erp/shared/enums";
import type { QueryQCIssueDTO } from "@erp/shared/qc/issue/issue.schema";
import { useQCSession } from "@/features/qc/use.qc-session";
import { useIssueCreate, useIssueList } from "../use.issue";
import { todayInJakarta } from "@/features/qc/qc-form";
import { ISSUE_PURPOSE, ISSUE_STATUS, ISSUE_TYPE } from "@/features/qc/components/qc-labels";
import { QCEmpty, QCError, QCPageHeader } from "@/features/qc/components/qc-ui";
import { QCFilterBar } from "@/features/qc/components/qc-filter-bar";
import { IssueListTable } from "./issue-list-table";
import { IssueCreateNotice, IssueDialog } from "./issue-dialog";

export { IssueDetailPage } from "./issue-detail";
export { IssueDialog } from "./issue-dialog";

const oneOf = <T extends string>(values: readonly T[]) => (value: string | number): value is T => values.some((entry) => entry === value);
const isType = oneOf<QCIssueTypeDTO>(QCIssueType);
const isPurpose = oneOf<QCIssuePurposeDTO>(QCIssuePurpose);
const isStatus = oneOf<QCIssueStatusDTO>(QCIssueStatus);

const filterClass = "h-9 w-full bg-card text-xs md:w-44";

type IssueListPageProps = { search: QueryQCIssueDTO; onPatch: (next: Partial<QueryQCIssueDTO>) => void };

/** A new session starts a new page: an attempt belongs to the user who made it. */
export function IssueListPage(props: IssueListPageProps) {
  const { revision } = useQCSession();
  return <ScopedIssueListPage key={revision} {...props} />;
}

function ScopedIssueListPage({ search, onPatch }: IssueListPageProps) {
  const create = useIssueCreate();
  usePageTitle("Goods Issue dan Pinjaman");
  const [createOpen, setCreateOpen] = useState(false);
  const { data, isLoading, isError, refetch } = useIssueList(search);
  const rows = data?.items ?? [];

  return (
    <div className="flex w-full flex-col gap-5">
      <QCPageHeader
        title="Goods Issue dan Pinjaman"
        subtitle="Pemakaian permanen dan pinjaman dari gudang QC. Pinjaman tetap outstanding sampai kembali atau diselesaikan."
        actions={
          <Can perm={PERMISSIONS.qc.issueWrite}>
            <Button type="button" size="sm" onClick={() => setCreateOpen(true)}>
              <PackageMinus className="mr-1.5 size-4" aria-hidden /> Catat Pengeluaran
            </Button>
          </Can>
        }
      />
      {create.uncertain && !createOpen && <IssueCreateNotice create={create} onOpen={() => setCreateOpen(true)} />}
      <QCFilterBar
        search={search.search ?? ""}
        onSearch={(value) => onPatch({ search: value, page: 1 })}
        searchLabel="Cari nomor Goods Issue"
        active={Boolean(search.search || search.type || search.purpose || search.status)}
        onReset={() => onPatch({ search: undefined, type: undefined, purpose: undefined, status: undefined, page: 1 })}
      >
        <SelectFilter aria-label="Filter jenis" value={search.type ?? null} placeholder="Semua jenis" className={filterClass}
          options={QCIssueType.map((value) => ({ value, label: ISSUE_TYPE[value] }))}
          onChange={(value) => onPatch({ type: isType(value) ? value : undefined, page: 1 })} onReset={() => onPatch({ type: undefined, page: 1 })} />
        <SelectFilter aria-label="Filter tujuan" value={search.purpose ?? null} placeholder="Semua tujuan" className={filterClass}
          options={QCIssuePurpose.map((value) => ({ value, label: ISSUE_PURPOSE[value] }))}
          onChange={(value) => onPatch({ purpose: isPurpose(value) ? value : undefined, page: 1 })} onReset={() => onPatch({ purpose: undefined, page: 1 })} />
        <SelectFilter aria-label="Filter status" value={search.status ?? null} placeholder="Semua status" className={filterClass}
          options={QCIssueStatus.map((value) => ({ value, label: ISSUE_STATUS[value].label }))}
          onChange={(value) => onPatch({ status: isStatus(value) ? value : undefined, page: 1 })} onReset={() => onPatch({ status: undefined, page: 1 })} />
      </QCFilterBar>
      <Card className="rounded-md border-border shadow-none">
        <CardContent className="p-4 md:p-6">
          {isLoading && rows.length === 0 ? (
            <TableSkeleton />
          ) : isError ? (
            <QCError message="Gagal memuat daftar Goods Issue." onRetry={() => void refetch()} />
          ) : rows.length === 0 ? (
            <QCEmpty title="Belum ada Goods Issue" hint="Sesuaikan filter atau catat pengeluaran dari lot yang sudah dihitung." />
          ) : (
            <IssueListTable
              rows={rows}
              total={data?.total ?? 0}
              page={search.page}
              take={search.take}
              today={todayInJakarta()}
              onPage={(page) => onPatch({ page })}
              onTake={(take) => onPatch({ take, page: 1 })}
            />
          )}
        </CardContent>
      </Card>
      <IssueDialog open={createOpen} onOpenChange={setCreateOpen} create={create} />
    </div>
  );
}
