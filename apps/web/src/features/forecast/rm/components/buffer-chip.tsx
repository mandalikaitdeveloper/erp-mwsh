import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { cn, formatQuantity } from "@/lib/utils";
import { useForecastBufferActive } from "@/features/forecast/rm/use.buffer";
import { BufferPickerDialog } from "./buffer-picker-dialog";

/** Active RM forecast buffer in the page header. Read-only without forecast:rm:buffer. */
export function BufferChip() {
    const { data: active } = useForecastBufferActive();
    const [open, setOpen] = useState(false);

    const label = active ? `Buffer aktif: ${active.name} ${formatQuantity(active.percentage, 2)}%` : "Tanpa buffer";
    const tone = active
        ? "border-primary/30 bg-primary/10 text-primary"
        : "border-border bg-muted text-muted-foreground";

    return (
        <Can
            perm={PERMISSIONS.forecastRm.buffer}
            fallback={
                <Badge variant="outline" className={cn("text-xs", tone)}>
                    {label}
                </Badge>
            }
        >
            <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setOpen(true)}
                className={cn("h-6 rounded-full px-2.5 text-xs font-medium shadow-none", tone)}
            >
                {label}
            </Button>
            <BufferPickerDialog open={open} onOpenChange={setOpen} />
        </Can>
    );
}
