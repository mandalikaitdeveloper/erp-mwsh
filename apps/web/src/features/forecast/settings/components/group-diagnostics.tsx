import { AlertTriangle } from "lucide-react";
import { StatusPill } from "@/components/ui/status-pill";
import type { ResponseForecastDiagnosticDTO } from "@erp/shared/forecast/settings/group.schema";

interface GroupDiagnosticsProps {
    diagnostics: ResponseForecastDiagnosticDTO[];
}

export function GroupDiagnostics({ diagnostics }: GroupDiagnosticsProps) {
    if (diagnostics.length === 0) return null;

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
                            {d.fg_slug && (
                                <span className="text-[10px] text-muted-foreground">{d.fg_slug}</span>
                            )}
                        </div>
                        <p className="mt-0.5 text-[11px] text-muted-foreground">{d.details}</p>
                    </div>
                </div>
            ))}
        </div>
    );
}