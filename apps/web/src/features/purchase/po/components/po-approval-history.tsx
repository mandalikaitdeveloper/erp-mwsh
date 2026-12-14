import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { PoCorrectionOutcomes } from "./po-correction-outcomes";
import { PoCorrectionList } from "./po-corrections-table";

/** The decision of an approval round, in the words of the screen (the API sends the enum). */
const APPROVAL_DECISION_LABELS: Record<string, string> = {
  APPROVED: "Disetujui",
  CORRECTION_REQUESTED: "Koreksi diminta",
  PENDING: "Menunggu keputusan",
};

export function PurchaseOrderApprovalHistory({ po }: { po: ResponsePurchaseOrderDTO }) {
    if (!po.approvals || po.approvals.length === 0) return null;

    return (
        <Card className="rounded-md border-border shadow-none">
            <CardHeader>
                <CardTitle className="text-sm font-bold">Riwayat Persetujuan</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
                {po.approvals.map((approval) => (
                    <div key={approval.id} className="rounded-md border border-border overflow-hidden">
                        <div className="bg-muted/30 p-3 border-b border-border flex flex-wrap items-center justify-between gap-3 text-xs">
                            <div className="flex gap-4">
                                <div>
                                    <span className="text-muted-foreground font-semibold">Pengajuan #{approval.submission_no}</span>
                                    <span className="text-muted-foreground"> (V{approval.po_version})</span>
                                </div>
                                <div>
                                    <span className="text-muted-foreground">Oleh: </span>
                                    <span className="font-medium">{approval.submitted_by}</span>
                                </div>
                                <div>
                                    <span className="text-muted-foreground">Tanggal: </span>
                                    <span>{new Date(approval.submitted_at).toLocaleString("id-ID")}</span>
                                </div>
                            </div>
                            <div className="flex items-center gap-2">
                                <span className={`font-semibold ${
                                    approval.decision === "APPROVED" ? "text-success" :
                                    approval.decision === "CORRECTION_REQUESTED" ? "text-destructive" :
                                    "text-warning"
                                }`}>
                                    {APPROVAL_DECISION_LABELS[approval.decision] ?? approval.decision}
                                </span>
                                {approval.decided_by && (
                                    <span className="text-muted-foreground">
                                        ({approval.decided_by} · {approval.decided_at ? new Date(approval.decided_at).toLocaleString("id-ID") : ""})
                                    </span>
                                )}
                            </div>
                        </div>

                        {(approval.reason || approval.corrections.length > 0) && (
                            <div className="p-3 text-xs space-y-3">
                                {approval.reason && (
                                    <div>
                                        <p className="font-semibold mb-1">Catatan:</p>
                                        <p className="whitespace-pre-wrap">{approval.reason}</p>
                                    </div>
                                )}
                                
                                {approval.corrections.some((c) => c.outcome != null) ? (
                                    <PoCorrectionOutcomes
                                        outcomes={{ submissionNo: approval.submission_no, decidedBy: approval.decided_by, reason: approval.reason, corrections: approval.corrections }}
                                        currency={po.currency}
                                    />
                                ) : approval.corrections.length > 0 && (
                                    <div>
                                        <p className="mb-1 font-semibold">Usulan per baris:</p>
                                        <PoCorrectionList corrections={approval.corrections} currency={po.currency} />
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                ))}
            </CardContent>
        </Card>
    );
}
