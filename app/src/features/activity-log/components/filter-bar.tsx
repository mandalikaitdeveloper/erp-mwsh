import { Search, RotateCcw } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { LOG_ACTIVITIES, type LogActivity } from "../activity-log.schema";

export type ActivityLogFilters = {
    search?: string;
    email?: string;
    activity?: LogActivity;
    date_from?: string;
    date_to?: string;
};

type Props = {
    filters: ActivityLogFilters;
    onChange: (next: ActivityLogFilters) => void;
};

export function ActivityLogFilterBar({ filters, onChange }: Props) {
    const set = (patch: Partial<ActivityLogFilters>) => onChange({ ...filters, ...patch });
    const hasActiveFilters = Object.values(filters).some((v) => v !== undefined && v !== "");
    const reset = () => onChange({});

    return (
        <Card className="border-border rounded-md shadow-none">
            <CardContent className="flex flex-col gap-4 p-4 md:p-6">
                <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                    <div className="relative">
                        <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                        <Input
                            placeholder="Cari deskripsi..."
                            value={filters.search ?? ""}
                            onChange={(e) => set({ search: e.target.value || undefined })}
                            className="h-9 pl-9 text-xs"
                        />
                    </div>
                    <div className="relative">
                        <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                        <Input
                            placeholder="Email"
                            value={filters.email ?? ""}
                            onChange={(e) => set({ email: e.target.value || undefined })}
                            className="h-9 pl-9 text-xs"
                        />
                    </div>
                    <Select
                        value={filters.activity ?? "all"}
                        onValueChange={(v) =>
                            set({ activity: v === "all" ? undefined : (v as LogActivity) })
                        }
                    >
                        <SelectTrigger className="h-9 text-xs">
                            <SelectValue placeholder="Aktivitas" />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value="all">Semua Aktivitas</SelectItem>
                            {LOG_ACTIVITIES.map((a) => (
                                <SelectItem key={a} value={a}>
                                    {a}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                </div>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                    <div className="flex flex-col gap-1">
                        <Label
                            htmlFor="al-date-from"
                            className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground"
                        >
                            Dari
                        </Label>
                        <Input
                            id="al-date-from"
                            type="date"
                            value={filters.date_from ?? ""}
                            onChange={(e) => set({ date_from: e.target.value || undefined })}
                            className="h-9 text-xs"
                        />
                    </div>
                    <div className="flex flex-col gap-1">
                        <Label
                            htmlFor="al-date-to"
                            className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground"
                        >
                            Sampai
                        </Label>
                        <Input
                            id="al-date-to"
                            type="date"
                            value={filters.date_to ?? ""}
                            onChange={(e) => set({ date_to: e.target.value || undefined })}
                            className="h-9 text-xs"
                        />
                    </div>
                    <div className="flex items-end">
                        {hasActiveFilters ? (
                            <Button variant="ghost" size="sm" onClick={reset} className="text-xs">
                                <RotateCcw className="size-3" /> Reset filter
                            </Button>
                        ) : null}
                    </div>
                </div>
            </CardContent>
        </Card>
    );
}
