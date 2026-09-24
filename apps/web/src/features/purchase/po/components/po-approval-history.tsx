import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tooltip, TooltipContent, TooltipTrigger, TooltipProvider } from "@/components/ui/tooltip";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { HelpCircle } from "lucide-react";

export function PurchaseOrderApprovalHistory({ po }: { po: ResponsePurchaseOrderDTO }) {
    if (!po.approvals || po.approvals.length === 0) return null;

    return (
        <Card className="rounded-md border-border shadow-none">
            <CardHeader>
                <CardTitle className="text-sm font-bold">Riwayat Approval</CardTitle>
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
                                    {approval.decision}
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
                                        <p className="font-semibold mb-1">Catatan / Alasan:</p>
                                        <p className="whitespace-pre-wrap">{approval.reason}</p>
                                    </div>
                                )}
                                
                                {approval.corrections.length > 0 && (
                                    <div>
                                        <p className="font-semibold mb-2">Saran Perbaikan:</p>
                                        <div className="space-y-2">
                                            {approval.corrections.map(c => (
                                                <div key={c.id} className="bg-muted/10 p-2 rounded border border-border flex flex-wrap justify-between gap-2">
                                                    <div>
                                                        <span className="font-mono bg-muted px-1 py-0.5 rounded mr-2">{c.scope}</span>
                                                        {c.target_id && <span className="font-mono text-muted-foreground mr-2">ID: {c.target_id}</span>}
                                                        <span>{c.reason}</span>
                                                    </div>
                                                    <div className="flex items-center gap-1">
                                                        <span className={c.status === "ADDRESSED" ? "text-success font-medium" : "text-muted-foreground"}>
                                                            {c.status === "ADDRESSED" ? "Sudah ditindaklanjuti" : "OPEN"}
                                                        </span>
                                                        {c.status === "ADDRESSED" && (
                                                            <TooltipProvider>
                                                                <Tooltip>
                                                                    <TooltipTrigger>
                                                                        <HelpCircle className="size-3.5 text-muted-foreground" />
                                                                    </TooltipTrigger>
                                                                    <TooltipContent>
                                                                        <p className="w-48 text-xs">Status ini berarti PO telah diajukan ulang, bukan jaminan bahwa saran telah diikuti persis.</p>
                                                                    </TooltipContent>
                                                                </Tooltip>
                                                            </TooltipProvider>
                                                        )}
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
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
