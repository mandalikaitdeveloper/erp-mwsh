import { AlertTriangle } from "lucide-react";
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
                            <span className="rounded bg-warning/10 px-1.5 py-0.5 text-[9px] font-bold text-warning">
                                {d.code}
                            </span>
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