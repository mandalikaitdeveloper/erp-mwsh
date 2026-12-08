import { AlertTriangle } from "lucide-react";
import { StatusPill } from "@/components/ui/status-pill";
import type { ResponseForecastDiagnosticDTO } from "@erp/shared/forecast/settings/group.schema";

interface GroupDiagnosticsProps {
    diagnostics: ResponseForecastDiagnosticDTO[];
    /** Resolves `item_id` to the SKU the planner sees. An unknown member shows no identity (never the raw id). */
    members?: { item_id: string; sku: string }[];
}

export function GroupDiagnostics({ diagnostics, members = [] }: GroupDiagnosticsProps) {
    if (diagnostics.length === 0) return null;
    const skuByItemId = new Map(members.map((member) => [member.item_id, member.sku]));

    return (
        <div className="space-y-2">
            {diagnostics.map((d, idx) => (
                <div
                    key={idx}
                    className="flex items-start gap-2.5 rounded-md border border-warning/25 bg-warning/5 p-3"
                >
                    <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" />
                    <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                            <StatusPill className="border-warning/25 bg-warning/10 text-warning border px-1.5 py-0 text-[9px] font-black">
                                {d.code}
                            </StatusPill>
                            {d.item_id && skuByItemId.get(d.item_id) && (
                                <span className="text-[10px] text-muted-foreground">{skuByItemId.get(d.item_id)}</span>
                            )}
                        </div>
                        <p className="mt-0.5 text-[11px] text-muted-foreground">{d.details}</p>
                    </div>
                </div>
            ))}
        </div>
    );
}