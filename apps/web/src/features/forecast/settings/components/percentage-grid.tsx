import { useState, useEffect, useCallback } from "react";
import { TrendingUp } from "lucide-react";
import { Card, CardHeader, CardContent } from "@/components/ui/card";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Button } from "@/components/ui/button";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { usePermissions } from "@/features/auth/use.permissions";
import { cn } from "@/lib/utils";
import { usePercentages, useFormSettingsPercentages } from "@/features/forecast/settings/use.settings";
import { PanelError, PanelLoading } from "./panel-state";
import {
    FORECAST_PERCENTAGE_YEAR_MAX,
    FORECAST_PERCENTAGE_YEAR_MIN,
    type ResponseForecastPercentageDTO,
} from "@erp/shared/forecast/settings/percentage.schema";

const MONTH_LABELS = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];

// Year bounds are single-sourced in @erp/shared (QueryForecastPercentageSchema).
const MIN_YEAR = FORECAST_PERCENTAGE_YEAR_MIN;
const MAX_YEAR = FORECAST_PERCENTAGE_YEAR_MAX;

export function PercentageGrid() {
    const [year, setYear] = useState(() => new Date().getFullYear());
    const { data: percentages, isLoading, isError } = usePercentages({ year });
    const updatePercentages = useFormSettingsPercentages();
    const { has } = usePermissions();
    const canWrite = has(PERMISSIONS.forecast.settingsManage);

    const [localValues, setLocalValues] = useState<Record<number, string>>({});
    const [initialized, setInitialized] = useState(false);
    const [reason, setReason] = useState("");

    useEffect(() => {
        if (percentages && !initialized) {
            const values: Record<number, string> = {};
            // Initialize all 12 months from API data
            for (let m = 1; m <= 12; m++) {
                const slot = percentages.find((p: ResponseForecastPercentageDTO) => p.month === m);
                values[m] = slot?.value !== null && slot?.value !== undefined ? String(slot.value) : "";
            }
            setLocalValues(values);
            setInitialized(true);
        }
    }, [percentages, initialized]);

    // Reset initialized when year changes
    useEffect(() => {
        setInitialized(false);
    }, [year]);

    const handleValueChange = useCallback((month: number, value: string) => {
        setLocalValues((prev) => ({ ...prev, [month]: value }));
    }, []);

    const handleSave = () => {
        const originalByMonth = new Map(
            (percentages ?? []).map((p) => [p.month, p.value] as const),
        );
        const changedValues: { month: number; value: number | null }[] = [];
        for (let m = 1; m <= 12; m++) {
            const strVal = localValues[m];
            const original = originalByMonth.get(m);
            if (strVal === undefined || strVal === "") {
                // Only send if the original data had a value (i.e. we're clearing it)
                if (original !== null && original !== undefined) {
                    changedValues.push({ month: m, value: null });
                }
            } else {
                const numVal = Number(strVal);
                if (!Number.isNaN(numVal) && numVal !== original) {
                    changedValues.push({ month: m, value: numVal });
                }
            }
        }

        if (changedValues.length > 0) {
            const trimmedReason = reason.trim();
            updatePercentages.mutate(
                {
                    year,
                    values: changedValues,
                    ...(trimmedReason ? { reason: trimmedReason } : {}),
                },
                { onSuccess: () => setReason("") },
            );
        }
    };

    const getPlaceholder = (month: number) => {
        const val = localValues[month];
        return val === undefined || val === "" ? "-" : "";
    };

    if (isLoading) {
        return (
            <PanelLoading
                icon={TrendingUp}
                title="Growth Bulanan"
                description="Memuat data growth..."
            />
        );
    }

    if (isError) {
        return (
            <PanelError
                icon={TrendingUp}
                title="Growth Bulanan"
                description="Asumsi pertumbuhan bulanan dalam persen."
                message="Data growth bulanan gagal dimuat."
            />
        );
    }

    return (
        <Card className="rounded-md border-border shadow-none">
            <CardHeader className="flex flex-row items-center gap-3 p-6">
                <div className="p-2.5 bg-primary/10 rounded-md">
                    <TrendingUp className="size-5 text-primary" />
                </div>
                <div>
                    <div className="text-base font-bold text-foreground">Growth Bulanan</div>
                    <p className="text-[11px] text-muted-foreground">
                        Asumsi pertumbuhan bulanan dalam persen. Kosongkan untuk menghapus nilai.
                    </p>
                </div>
            </CardHeader>
            <CardContent className="border-t border-border p-6">
                {/* Year Selector — guarded to the shared 2000..2100 contract */}
                <div className="mb-4 flex items-center gap-2">
                    <span className="text-sm font-bold text-foreground">{year}</span>
                    <div className="flex gap-1">
                        <Button
                            type="button"
                            variant="outline"
                            size="xs"
                            aria-label="Tahun sebelumnya"
                            disabled={year <= MIN_YEAR}
                            onClick={() => setYear((y) => Math.max(MIN_YEAR, y - 1))}
                            className="h-7 px-2 text-xs"
                        >
                            &lt;
                        </Button>
                        <Button
                            type="button"
                            variant="outline"
                            size="xs"
                            aria-label="Tahun berikutnya"
                            disabled={year >= MAX_YEAR}
                            onClick={() => setYear((y) => Math.min(MAX_YEAR, y + 1))}
                            className="h-7 px-2 text-xs"
                        >
                            &gt;
                        </Button>
                    </div>
                </div>

                {/* Growth Grid - 4 columns desktop, 2 columns mobile */}
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {MONTH_LABELS.map((label, idx) => {
                        const month = idx + 1;
                        const isMissing = (localValues[month] ?? "") === "";
                        return (
                            <div key={month} className="space-y-1.5">
                                <label htmlFor={`growth-${month}`} className="block text-[10px] font-extrabold uppercase text-muted-foreground">
                                    {label}
                                </label>
                                <InputGroup className={cn(isMissing && "border-warning/25 bg-warning/10")}>
                                    <InputGroupInput
                                        type="number"
                                        id={`growth-${month}`}
                                        aria-label={`Growth ${label} ${year}`}
                                        min={-100}
                                        max={999.99}
                                        step={0.01}
                                        value={localValues[month] ?? ""}
                                        onChange={(e) => handleValueChange(month, e.target.value)}
                                        placeholder={getPlaceholder(month)}
                                        disabled={!canWrite}
                                        className="h-9 text-sm tabular-nums text-foreground"
                                    />
                                    <InputGroupAddon align="inline-end">%</InputGroupAddon>
                                </InputGroup>
                                {isMissing && (
                                    <span className="block text-[9px] font-bold uppercase tracking-widest text-warning">
                                        Belum diisi
                                    </span>
                                )}
                            </div>
                        );
                    })}
                </div>

                {/* Save Action */}
                <Can perm={PERMISSIONS.forecast.settingsManage}>
                    <div className="mt-6 flex flex-col gap-3 border-t border-border pt-4">
                        <div className="space-y-1.5">
                            <label
                                htmlFor="growth-reason"
                                className="block text-[10px] font-extrabold uppercase text-muted-foreground"
                            >
                                Alasan Perubahan (opsional)
                            </label>
                            <InputGroup>
                                <InputGroupInput
                                    id="growth-reason"
                                    type="text"
                                    maxLength={500}
                                    value={reason}
                                    onChange={(e) => setReason(e.target.value)}
                                    placeholder="Alasan perubahan growth..."
                                    className="h-9 text-sm text-foreground"
                                />
                            </InputGroup>
                        </div>
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                            <p className="text-[10px] text-muted-foreground">
                                Nilai 0% berarti pertumbuhan flat. Kosongkan untuk menghapus.
                            </p>
                            <Button
                                type="button"
                                onClick={handleSave}
                                disabled={updatePercentages.isPending}
                                className="bg-success text-success-foreground hover:bg-success/90"
                            >
                                {updatePercentages.isPending ? "Menyimpan..." : "Simpan"}
                            </Button>
                        </div>
                    </div>
                </Can>
            </CardContent>
        </Card>
    );
}
