import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowLeft, FileCheck2, Paperclip, RotateCcw, Undo2 } from "lucide-react";
import { Can } from "@/components/auth/can";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { usePageTitle } from "@/components/providers/page-title";
import { usePermissions } from "@/features/auth/use.permissions";
import { ApiClientError } from "@/lib/api";
import { PERMISSIONS } from "@/shared/permissions";
import { QueryQCIssueSchema, type ResponseQCIssueDTO } from "@erp/shared/qc/issue/issue.schema";
import { useIssueDetail, useIssueReturn, useIssueReverseCommand, useIssueReverseReturn, useIssueReverseSettlement, type IssueReturn, type IssueReverseCommand } from "../use.issue";
import { QCCommandNotice, QCSavedNotice } from "@/features/qc/components/qc-command-notice";
import { terminalIncomingError } from "@/features/qc/incoming/incoming-errors";
import { useQCSession } from "@/features/qc/use.qc-session";
import { loanOverdue } from "../issue-forms";
import { AttachmentList, AttachmentUploadDialog } from "@/features/qc/attachment/components";
import { CONDITION_LABEL, ISSUE_PURPOSE, ISSUE_REVERSAL_BLOCKED, ISSUE_STATUS, ISSUE_TYPE, QC_ISSUE_CORRECTION_KIND } from "@/features/qc/components/qc-labels";
import { QCReasonDialog } from "@/features/qc/components/qc-reason-dialog";
import { QCError, QCField, QCFormError, QCLoading, QCSjText, QCStat, QCStatusBadge, QCTimeline } from "@/features/qc/components/qc-ui";
import { formatAuditTime, formatBusinessDate, sjLabel } from "@/features/qc/qc-format";
import { QCItemName, QCItemQty, qcQty, qcSku } from "@/features/qc/components/qc-item-display";
import { todayInJakarta } from "@/features/qc/qc-form";
import { IssueReturnDialog } from "./issue-return-dialog";
import { IssueSettlementDialog } from "./issue-settlement-dialog";

type Dialog = "return" | "settle" | "reverse" | "attach" | null;
type EventTarget = { kind: "return" | "settlement"; slug: string; label: string };

const head = "border border-border bg-muted px-2 py-1.5 text-[9px] uppercase text-muted-foreground";
const num = "border border-border px-2 py-1.5 text-right font-mono text-xs tabular-nums";

type IssueDetailViewProps = { issue: ResponseQCIssueDTO; recordReturn: IssueReturn; reverse: IssueReverseCommand };

function IssueDetailView({ issue, recordReturn, reverse }: IssueDetailViewProps) {
  usePageTitle(issue.issue_number);
  const { has } = usePermissions();
  const [dialog, setDialog] = useState<Dialog>(null);
  const [eventTarget, setEventTarget] = useState<EventTarget | null>(null);
  const reverseReturn = useIssueReverseReturn(issue.slug);
  const reverseSettlement = useIssueReverseSettlement(issue.slug);
  // One running or unknown save at a time: the other writes of this document wait for its result (DS-M07, FS12). The dialog of
  // that save stays reachable through its notice. A stored reversal whose page read has not answered locks them too: the page
  // still shows the document before it ("Muat Ulang" stays).
  const reversing = reverse.uncertain || reverse.command.isSaving || reverse.saved !== null;
  const locked = recordReturn.uncertain || recordReturn.command.isSaving || reversing;
  const active = issue.status !== "REVERSED";
  // special-test BR23, full-inspection AC23: the lot is decided or sorted, so the reversal is refused. The server checks it again.
  const reverseBlocked = issue.reversal_blocked ? ISSUE_REVERSAL_BLOCKED[issue.reversal_blocked] : null;
  // A fresh reversal waits for the current document: a reversed document, a decided lot, or a stored reversal whose page read
  // has not answered. A reopened dialog follows it too; an unknown resend keeps "Kirim Ulang" (FS12).
  const reverseHold = !active ? "Pengeluaran sudah dibalik"
    : reverseBlocked ?? (reverse.saved !== null ? "Pembalikan sudah tersimpan" : null);
  // A refusal that arrives while the reason dialog is closed shows here, once, and the page reads the document again (FS12).
  const [reverseRefusal, setReverseRefusal] = useState<string | null>(null);
  const closedRefusal = dialog === "reverse" ? null : reverse.command.firstSendFailure ?? reverse.command.postReplayRejection;
  useEffect(() => {
    if (!closedRefusal || !reverse.command.acknowledge(closedRefusal.key)) return;
    setReverseRefusal(closedRefusal.error.message);
    void reverse.check();
  });
  const blockedHintId = `${issue.slug}-reverse-blocked`;
  const status = ISSUE_STATUS[issue.status];
  const items = issue.items ?? [];
  const openLoan = active && issue.type === "LOAN" && issue.summary.outstanding_qty > 0;
  const canReverseEvent = active && !locked && has(PERMISSIONS.qc.issueReverse);
  const overdue = loanOverdue({ ...issue, outstanding_qty: issue.summary.outstanding_qty }, todayInJakarta());
  const attachments = (issue.attachments ?? []).filter((attachment) => attachment.deleted_at === null);
  const close = (open: boolean) => {
    if (!open) setDialog(null);
  };

  return (
    <div className="flex w-full flex-col gap-5">
      {recordReturn.uncertain && dialog !== "return" &&<QCCommandNotice command={recordReturn.command} subject="pengembalian" onCheck={() => void recordReturn.check()} open={{ label: "Lihat Pengembalian", onClick: () => setDialog("return") }} />}
      {recordReturn.saved === "failed" && <QCSavedNotice what="Pengembalian" onReload={() => void recordReturn.check()} />}
      {reverse.uncertain && dialog !== "reverse" && <QCCommandNotice command={reverse.command} subject="pembalikan" onCheck={() => void reverse.check()} open={{ label: "Lihat Pembalikan", onClick: () => setDialog("reverse") }} />}
      {reverse.saved === "failed" && <QCSavedNotice what="Pembalikan" onReload={() => void reverse.check()} />}
      {dialog !== "reverse" && <QCFormError message={reverseRefusal ?? undefined} />}
      <Link to="/qc/issue" search={QueryQCIssueSchema.parse({})} className="inline-flex w-fit items-center gap-1.5 text-xs font-bold text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-3.5" aria-hidden /> Kembali ke daftar Goods Issue
      </Link>

      <Card className="rounded-md border-border shadow-none">
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <CardTitle className="font-mono text-lg font-bold">{issue.issue_number}</CardTitle>
            <p className="text-sm font-bold text-foreground">
              {ISSUE_TYPE[issue.type]} · {ISSUE_PURPOSE[issue.purpose]}
              {/* api.md: the purpose detail of a special test sample repeats its name, so the label below names it once. */}
              {issue.purpose_detail && !issue.special_test && <span className="font-normal text-muted-foreground"> ({issue.purpose_detail})</span>}
            </p>
            {issue.special_test && <p className="text-xs font-semibold text-foreground">Uji khusus merusak: {issue.special_test.name}</p>}
            <p className="text-xs text-muted-foreground">dibuat {issue.created_by} · {formatAuditTime(issue.created_at)}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <QCStatusBadge label={status.label} tone={status.tone} />
            {overdue && <QCStatusBadge label="Lewat jatuh tempo" tone="destructive" />}
          </div>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <QCField label="Gudang QC">{issue.qc_warehouse.name}</QCField>
            <QCField label="Tanggal keluar">{formatBusinessDate(issue.occurred_on)}</QCField>
            <QCField label="Penerima">{issue.recipient_name}</QCField>
            <QCField label="Penguasaan barang">{issue.custodian_location ?? "—"}</QCField>
            {issue.type === "LOAN" && <QCField label="Target kembali">{formatBusinessDate(issue.due_date)}</QCField>}
            {issue.reason && <QCField label="Alasan">{issue.reason}</QCField>}
            {issue.notes && <QCField label="Catatan">{issue.notes}</QCField>}
          </div>
          {issue.reverse_reason && (
            <p className="rounded-md border border-destructive/25 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              Dibalik oleh {issue.reversed_by ?? "—"} ({formatAuditTime(issue.reversed_at)}): {issue.reverse_reason}
            </p>
          )}
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-4">
            {active && has(PERMISSIONS.qc.issueReverse) && (
              <>
                {reverseBlocked && <span id={blockedHintId} className="text-xs text-muted-foreground">{reverseBlocked}</span>}
                <Button type="button" size="sm" variant="outline" disabled={locked || reverseHold !== null} aria-describedby={reverseBlocked ? blockedHintId : undefined}
                  onClick={() => { setReverseRefusal(null); setDialog("reverse"); }}>
                  <RotateCcw className="mr-1.5 size-3.5" aria-hidden /> Balik Pengeluaran
                </Button>
              </>
            )}
            {openLoan && has(PERMISSIONS.qc.issueSettle) && (
              <Button type="button" size="sm" variant="outline" disabled={locked} onClick={() => setDialog("settle")}>
                <FileCheck2 className="mr-1.5 size-3.5" aria-hidden /> Selesaikan Pinjaman
              </Button>
            )}
            {openLoan && has(PERMISSIONS.qc.issueReturn) && (
              <Button type="button" size="sm" disabled={recordReturn.saved !== null || reversing} onClick={() => setDialog("return")}>
                <Undo2 className="mr-1.5 size-3.5" aria-hidden /> Catat Pengembalian
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <QCStat label="Keluar" value={issue.summary.issued_qty} />
        <QCStat label="Kembali" value={issue.summary.returned_qty} />
        <QCStat label="Diselesaikan" value={issue.summary.settled_qty} />
        <QCStat label="Outstanding" value={issue.summary.outstanding_qty} tone={issue.summary.outstanding_qty > 0 ? "text-warning" : "text-foreground"} />
      </div>

      <Card className="rounded-md border-border shadow-none">
        <CardHeader>
          <CardTitle className="text-sm font-bold">Lot</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="overflow-x-auto rounded-md border border-border">
            <Table>
              <TableCaption className="sr-only">Lot pada Goods Issue</TableCaption>
              <TableHeader>
                <TableRow>
                  {["Lot", "Incoming / PO / SJ", "Kondisi", "Keluar", "Kembali", "Diselesaikan", "Outstanding"].map((label) => (
                    <TableHead key={label} className={head}>{label}</TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((item) => (
                  <TableRow key={item.slug}>
                    <TableCell className="border border-border px-2 py-1.5 text-xs font-bold">
                      <span className="block font-mono text-xs font-bold">{qcSku(item.lot)}</span>
                      <QCItemName row={item.lot} />
                      <span className="block font-mono text-[10px] text-muted-foreground">{item.lot.lot_code}</span>
                    </TableCell>
                    <TableCell className="border border-border px-2 py-1.5 text-xs">
                      {has(PERMISSIONS.qc.incomingRead) ? (
                        <Link to="/qc/incoming/$slug" params={{ slug: item.lot.incoming_slug }} className="font-mono text-info hover:underline">
                          {item.lot.incoming_number}
                        </Link>
                      ) : (
                        <span className="font-mono">{item.lot.incoming_number}</span>
                      )}
                      <QCSjText className="flex text-[10px] text-muted-foreground" text={`${item.lot.po_number ?? "—"} · ${sjLabel(item.lot.delivery_note_number)}`} internal={item.lot.delivery_note_number_internal} />
                    </TableCell>
                    <TableCell className="border border-border px-2 py-1.5 text-xs font-bold">{CONDITION_LABEL[item.source_condition]}</TableCell>
                    <TableCell className={num}><QCItemQty row={item.lot} value={item.issued_qty} /></TableCell>
                    <TableCell className={num}><QCItemQty row={item.lot} value={item.returned_qty} /></TableCell>
                    <TableCell className={num}><QCItemQty row={item.lot} value={item.settled_qty} /></TableCell>
                    <TableCell className={`${num} font-bold`}><QCItemQty row={item.lot} value={item.outstanding_qty} /></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          {items.flatMap((item) => [
            ...item.returns.map((event) => ({ item, event, kind: "return" as const, text: `Kembali ${qcQty(item.lot, event.qty)}${event.notes ? ` · ${event.notes}` : ""}` })),
            ...item.settlements.map((event) => ({ item, event, kind: "settlement" as const, text: `Diselesaikan ${qcQty(item.lot, event.qty)} · ${event.reason}` })),
          ]).map(({ item, event, kind, text }) => (
            <div key={event.slug} className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-muted/40 px-3 py-1.5 text-xs">
              <span>
                <span className="font-mono">{item.lot.lot_code}</span> · {formatBusinessDate(event.occurred_on)} · {text} · {event.created_by}
                {event.reversed && <span className="ml-2 font-semibold text-destructive">(dibalik)</span>}
              </span>
              {canReverseEvent && !event.reversed && (
                <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-xs" aria-label={`Balik ${kind === "return" ? "pengembalian" : "penyelesaian"} lot ${item.lot.lot_code}`}
                  onClick={() => setEventTarget({ kind, slug: event.slug, label: `${kind === "return" ? "pengembalian" : "penyelesaian"} lot ${item.lot.lot_code}` })}>
                  <RotateCcw className="mr-1 size-3.5" aria-hidden /> Balik
                </Button>
              )}
            </div>
          ))}
          {(issue.corrections ?? []).map((correction) => (
            <p key={correction.slug} className="rounded-md border border-destructive/25 bg-destructive/10 px-3 py-1.5 text-xs text-destructive">
              Koreksi {QC_ISSUE_CORRECTION_KIND[correction.kind]} {formatBusinessDate(correction.occurred_on)}: {correction.reason} · {correction.created_by}
            </p>
          ))}
        </CardContent>
      </Card>

      <Card className="rounded-md border-border shadow-none">
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <CardTitle className="text-sm font-bold">Lampiran</CardTitle>
          <Can perm={PERMISSIONS.qc.issueWrite}>
            {active && (
              <Button type="button" size="sm" variant="outline" disabled={locked} onClick={() => setDialog("attach")}>
                <Paperclip className="mr-1.5 size-3.5" aria-hidden /> Tambah Lampiran
              </Button>
            )}
          </Can>
        </CardHeader>
        <CardContent>
          <AttachmentList attachments={attachments} ownerType="ISSUE" ownerSlug={issue.slug} ownerVersion={issue.version} canDelete={active && !locked && has(PERMISSIONS.qc.issueWrite)} />
        </CardContent>
      </Card>

      <Card className="rounded-md border-border shadow-none">
        <CardHeader>
          <CardTitle className="text-sm font-bold">Riwayat</CardTitle>
        </CardHeader>
        <CardContent>
          <QCTimeline events={issue.timeline ?? []} />
        </CardContent>
      </Card>

      <IssueReturnDialog open={dialog === "return"} onOpenChange={close} issue={issue} recordReturn={recordReturn} />
      <IssueSettlementDialog open={dialog === "settle"} onOpenChange={close} issue={issue} />
      <AttachmentUploadDialog open={dialog === "attach"} onOpenChange={close} ownerType="ISSUE" ownerSlug={issue.slug} ownerVersion={issue.version} />
      <QCReasonDialog
        open={dialog === "reverse"}
        onOpenChange={close}
        icon={RotateCcw}
        title="Balik Pengeluaran"
        description="Barang kembali ke saldo QC. Pengembalian atau penyelesaian aktif harus dibalik dahulu."
        confirmLabel="Balik Pengeluaran"
        destructive
        recovery={{ ...reverse, subject: "pembalikan", blocked: reverseHold, submit: (reason) => reverse.command.submit({ expected_version: issue.version, reason }) }}
      />
      <QCReasonDialog
        open={eventTarget !== null}
        onOpenChange={(open) => {
          if (!open) setEventTarget(null);
        }}
        icon={RotateCcw}
        title={eventTarget?.kind === "settlement" ? "Balik Penyelesaian" : "Balik Pengembalian"}
        description={eventTarget ? `Membalik ${eventTarget.label}. Koreksi berlaku penuh untuk event tersebut.` : ""}
        confirmLabel="Balik"
        destructive
        onSubmit={(reason) => {
          const body = { expected_version: issue.version, reason, event_slug: eventTarget?.slug ?? "" };
          return eventTarget?.kind === "settlement" ? reverseSettlement.mutateAsync(body) : reverseReturn.mutateAsync(body);
        }}
      />
    </div>
  );
}

type IssueDetailPageProps = { slug: string };

export function IssueDetailPage({ slug }: IssueDetailPageProps) {
  const { revision } = useQCSession();
  return <ScopedIssueDetail key={JSON.stringify([slug, revision])} slug={slug} />;
}

function ScopedIssueDetail({ slug }: IssueDetailPageProps) {
  const { data, isLoading, isError, error, refetch } = useIssueDetail(slug);
  // The attempts live on this page, so they outlive their dialogs (L472).
  const recordReturn = useIssueReturn(slug);
  const reverse = useIssueReverseCommand(slug);
  if (isLoading && !data) return <QCLoading />;
  // A temporary read failure keeps the document while a return or a reversal needs an answer. A lost access never does.
  const keep = (recordReturn.pending || reverse.pending) && !terminalIncomingError(error);
  if (!data || (isError && !keep)) {
    const notFound = error instanceof ApiClientError && error.status === 404;
    return <QCError message={notFound ? "Goods Issue tidak ditemukan atau tidak dapat diakses." : "Gagal memuat Goods Issue."} onRetry={notFound ? undefined : () => void refetch()} />;
  }
  return <IssueDetailView issue={data} recordReturn={recordReturn} reverse={reverse} />;
}
