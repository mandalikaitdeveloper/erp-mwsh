import type { ColumnDef } from "@tanstack/react-table";
import type { ResponseForecastDTO } from "@erp/shared/forecast/forecast.schema";
import { CircleHelp, LockKeyhole } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

const percentageFormat = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 2 });
const parameters = [
    ["distribution_percentage", "%EDAR", "Persentase EDAR FG untuk pembagian forecast."],
    ["reference_distribution_percentage", "%ACUAN", "Persentase EDAR acuan pada parameter FG."],
    ["safety_percentage", "%SAFETY", "Persentase safety stock pada parameter FG."],
] as const;

export function getPercentageColumns(): ColumnDef<ResponseForecastDTO>[] {
    return parameters.map(([field, label, description]) => ({
        id: field,
        meta: { label: label },
        header: () => (
            <span className="inline-flex items-center gap-1 text-[9px] uppercase">
                {label}
                <Tooltip>
                    <TooltipTrigger asChild>
                        <button type="button" aria-label={`Informasi ${label}`} className="rounded-sm text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                            <CircleHelp className="size-3" />
                        </button>
                    </TooltipTrigger>
                    <TooltipContent>{description} Ubah melalui pengaturan FG.</TooltipContent>
                </Tooltip>
            </span>
        ),
        cell: ({ row }) => {
            const missingSnapshot = row.original.percentage_snapshot_available === false;
            const value = missingSnapshot ? null : row.original[field];
            return (
                <Badge variant="outline" title={missingSnapshot ? "Snapshot persentase historis belum tersedia untuk data lama." : description} className={value === null
                    ? "rounded-sm border-border bg-muted/30 px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-muted-foreground"
                    : "rounded-sm border-warning/25 bg-warning/10 px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-warning"}>
                    {value === null ? "—" : `${percentageFormat.format(value)}%`}
                    {field === "reference_distribution_percentage" && value !== null && <LockKeyhole className="size-2.5 opacity-60" aria-hidden="true" />}
                </Badge>
            );
        },
    }));
}
