import { useState } from "react";
import { useSetAtom } from "jotai";
import { Pencil } from "lucide-react";
import { FORECAST_ROLE_LABEL } from "@erp/shared";
import { Button } from "@/components/ui/button";
import { StatusPill } from "@/components/ui/status-pill";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ApiClientError } from "@/lib/api";
import { formatQuantity } from "@/lib/utils";
import { errorAtom } from "@/shared/store";
import { toastMessage } from "@/features/prodev/prodev.errors";
import { formatLaunchPeriod } from "@/features/prodev/prodev.labels";
import { mergeMonths } from "@/features/prodev/prodev.months";
import { useActionProdevProjection, useProdevForecast, useProdevProjection } from "@/features/prodev/use.projection";
import { ForecastAdjustDialog, type AdjustTarget } from "./forecast-adjust-dialog";
import { TabState } from "./tab-state";

interface Props {
    id: string;
    canEdit: boolean;
}

/** Forecast FG tab: the Prodev forecast per member and month. Run and adjust need `prodev:manage` (BR4, BR22). */
export function ForecastTab({ id, canEdit }: Props) {
    const setErrorToast = useSetAtom(errorAtom);
    const forecast = useProdevForecast(id);
    const { refetch: refetchProjection } = useProdevProjection(undefined, id);
    const { run } = useActionProdevProjection();
    const [target, setTarget] = useState<AdjustTarget | null>(null);

    const members = forecast.data?.members ?? [];
    const months = mergeMonths(members.map((member) => member.months));
    const hasRun = months.length > 0;

    const reload = () => {
        void forecast.refetch();
        void refetchProjection();
    };

    const runForecast = async () => {
        try {
            await run.mutateAsync({ id, body: {} });
        } catch (error) {
            setErrorToast({ message: toastMessage(error, "Gagal menjalankan forecast") });
            if (error instanceof ApiClientError && error.status === 409) reload();
        }
    };

    return (
        <TabState isLoading={forecast.isLoading} isError={forecast.isError} onRetry={() => void forecast.refetch()}>
            <div className="flex flex-col gap-4">
                {canEdit && (
                    <Button size="sm" className="w-fit font-bold" disabled={run.isPending} onClick={() => void runForecast()}>
                        {run.isPending ? "Menjalankan..." : "Run Forecast"}
                    </Button>
                )}
                {!hasRun ? (
                    <p className="py-10 text-center text-sm text-muted-foreground">Forecast belum dijalankan</p>
                ) : (
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>FG</TableHead>
                                <TableHead>Role</TableHead>
                                <TableHead>Model</TableHead>
                                {months.map(({ year, month }) => (
                                    <TableHead key={`${year}-${month}`} className="text-right">
                                        {formatLaunchPeriod(month, year)}
                                    </TableHead>
                                ))}
                                <TableHead className="text-right">Safety</TableHead>
                                <TableHead className="text-right">Need</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {members.map((member) => {
                                const byMonth = new Map(member.months.map((m) => [`${m.year}-${m.month}`, m]));
                                const need = member.months.reduce((sum, m) => sum + m.final_forecast, 0);
                                return (
                                    <TableRow key={member.fg_slug}>
                                        <TableCell>
                                            <span className="block text-sm font-medium">{member.fg_name}</span>
                                            {member.fg_code && (
                                                <span className="block text-xs text-muted-foreground">{member.fg_code}</span>
                                            )}
                                        </TableCell>
                                        <TableCell className="text-sm">
                                            {member.role ? FORECAST_ROLE_LABEL[member.role] : "—"}
                                        </TableCell>
                                        <TableCell className="text-sm">{member.model_used ?? "—"}</TableCell>
                                        {months.map(({ year, month }) => {
                                            const cell = byMonth.get(`${year}-${month}`);
                                            return (
                                                <TableCell key={`${year}-${month}`} className="text-right tabular-nums">
                                                    {cell ? (
                                                        <div className="flex items-center justify-end gap-1">
                                                            <div className="flex flex-col items-end">
                                                                <span className="text-sm font-bold">{formatQuantity(cell.final_forecast)}</span>
                                                                <span className="text-[10px] text-muted-foreground">
                                                                    {`Base ${formatQuantity(cell.base_forecast)}`}
                                                                </span>
                                                                {cell.is_adjusted && (
                                                                    <StatusPill className="border-warning/25 bg-warning/10 text-warning">
                                                                        Disesuaikan
                                                                    </StatusPill>
                                                                )}
                                                            </div>
                                                            {canEdit && (
                                                                <Button
                                                                    type="button"
                                                                    size="icon"
                                                                    variant="ghost"
                                                                    aria-label={`Ubah forecast ${member.fg_name} ${formatLaunchPeriod(month, year)}`}
                                                                    onClick={() =>
                                                                        setTarget({
                                                                            fgSlug: member.fg_slug,
                                                                            fgName: member.fg_name,
                                                                            month,
                                                                            year,
                                                                            baseForecast: cell.base_forecast,
                                                                            finalForecast: cell.final_forecast,
                                                                            version: cell.version,
                                                                        })
                                                                    }
                                                                >
                                                                    <Pencil className="size-3.5" aria-hidden="true" />
                                                                </Button>
                                                            )}
                                                        </div>
                                                    ) : (
                                                        "—"
                                                    )}
                                                </TableCell>
                                            );
                                        })}
                                        <TableCell className="text-right text-sm tabular-nums">
                                            {formatQuantity(member.months[0]?.safety_quantity ?? null)}
                                        </TableCell>
                                        <TableCell className="text-right text-sm font-bold tabular-nums">
                                            {member.months.length > 0 ? formatQuantity(need) : "—"}
                                        </TableCell>
                                    </TableRow>
                                );
                            })}
                        </TableBody>
                    </Table>
                )}
            </div>
            {target && <ForecastAdjustDialog id={id} target={target} onClose={() => setTarget(null)} onConflict={reload} />}
        </TabState>
    );
}
