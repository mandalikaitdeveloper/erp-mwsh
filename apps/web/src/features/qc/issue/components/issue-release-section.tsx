import { useEffect, useState } from "react";
import { useSetAtom } from "jotai";
import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ApiClientError, apiErrorCode } from "@/lib/api";
import { errorAtom } from "@/shared/store";
import { StockReasonSchema } from "@erp/shared/inventory/stock-condition/stock-condition.schema";
import { QC_ISSUE_RELEASE_ERROR_CODE, type ResponseQCIssueDTO } from "@erp/shared/qc/issue/issue.schema";
import { qcQty } from "@/features/qc/components/qc-item-display";
import { formatAuditTime, formatBusinessDate } from "@/features/qc/components/qc-ui";
import { useActionReverseIssueRelease } from "../use.issue";

export type ReleaseTarget = { slug: string; label: string };

// "Balik" of one release: whole and once, with a required reason (BR48). A second reversal answers 409
// QC_RELEASE_ALREADY_REVERSED: the hook reloads the issue, the dialog closes, and the toast names the cause (AC62).
export function IssueReleaseReverseDialog({ issue, target, onClose }: {
  issue: ResponseQCIssueDTO;
  target: ReleaseTarget | null;
  onClose: () => void;
}) {
  const reverse = useActionReverseIssueRelease(issue.slug);
  const setError = useSetAtom(errorAtom);
  const [reason, setReason] = useState("");
  const parsed = StockReasonSchema.safeParse(reason);

  useEffect(() => {
    if (target) setReason("");
  }, [target]);

  const confirm = async () => {
    if (!target || !parsed.success) return;
    try {
      await reverse.mutateAsync({ expected_version: issue.version, reason: parsed.data, event_slug: target.slug });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Terjadi kesalahan. Coba lagi.";
      setError({ message, details: [] });
      // Already reversed: the reload shows the current state, so the dialog closes. Any other error keeps it open for a retry.
      if (error instanceof ApiClientError && error.status === 409 && apiErrorCode(error) === QC_ISSUE_RELEASE_ERROR_CODE.QC_RELEASE_ALREADY_REVERSED) return;
      throw error;
    }
  };

  return (
    <ConfirmDialog
      open={target !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title="Balik Rilis"
      description={target ? `Membalik ${target.label}. Barang kembali dari GOOD ke REJECT di Gudang QC.` : ""}
      confirmLabel="Balik Rilis"
      variant="destructive"
      confirmDisabled={!parsed.success}
      onConfirm={confirm}
    >
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="release-reverse-reason" className="text-[10px] font-extrabold uppercase text-muted-foreground">Alasan</Label>
        <Textarea id="release-reverse-reason" value={reason} maxLength={500} onChange={(event) => setReason(event.target.value)} />
      </div>
    </ConfirmDialog>
  );
}

// Section "Rilis ke Good": the releases of every issue line, with the reversal state of each (BR48, AC62).
// Null while no line has a release.
export function IssueReleaseSection({ issue, canReverse, onReverse }: {
  issue: ResponseQCIssueDTO;
  canReverse: boolean;
  onReverse: (target: ReleaseTarget) => void;
}) {
  const rows = (issue.items ?? []).flatMap((item) => (item.releases ?? []).map((release) => ({ item, release })));
  if (rows.length === 0) return null;

  return (
    <Card className="rounded-md border-border shadow-none">
      <CardHeader>
        <CardTitle className="text-sm font-bold">Rilis ke Good</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        {rows.map(({ item, release }) => {
          const reversed = release.reversed_at !== null;
          const label = `rilis lot ${item.lot.lot_code}`;
          return (
            <div key={release.slug} className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-muted/40 px-3 py-1.5 text-xs">
              <span>
                <span className="font-mono">{item.lot.lot_code}</span> · {formatBusinessDate(release.occurred_on)} · Dilepas {qcQty(item.lot, release.qty)} · {release.reason} · {release.created_by} · {formatAuditTime(release.created_at)}
                {reversed && (
                  <span className="ml-2 font-semibold text-destructive">
                    (dibalik oleh {release.reversed_by ?? "—"}, {formatAuditTime(release.reversed_at)}: {release.reverse_reason ?? "—"})
                  </span>
                )}
              </span>
              {canReverse && !reversed && (
                <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-xs" aria-label={`Balik ${label}`} onClick={() => onReverse({ slug: release.slug, label })}>
                  <RotateCcw className="mr-1 size-3.5" aria-hidden /> Balik
                </Button>
              )}
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
