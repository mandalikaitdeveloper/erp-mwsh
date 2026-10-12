import type { RmPlanningGroupDTO } from "@erp/shared/forecast/rm/rm-planning.schema";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { useActionRmRecommendationSetting } from "../use.recommendation-settings";

const MONTH_OPTIONS = Array.from({ length: 12 }, (_, i) => i + 1);

/**
 * Shared horizon filters of the Recommendation page. Values come from the
 * per-group settings (same for every user); holders of
 * `forecast:rm:horizon-settings` change them in place (auto-save), everyone
 * else sees them read-only.
 */
export function RecommendationHorizonFilters({ group, needHorizon, openPoMonths }: {
    group: RmPlanningGroupDTO;
    needHorizon: number;
    openPoMonths: number;
}) {
    const canManage = usePermissions().has(PERMISSIONS.forecastRm.horizonSettings);
    const setting = useActionRmRecommendationSetting();
    const disabled = !canManage || setting.isPending;
    const hint = canManage ? "Tersimpan untuk semua user" : "Diatur oleh pemegang akses horizon";
    const save = (body: { need_horizon: number; open_po_months: number }) => {
        if (!canManage || setting.isPending) return;
        setting.mutate({ group, ...body });
    };
    return <>
        <div className="w-full">
            <Label htmlFor="rm-need-horizon" className="mb-1 block uppercase text-[10px] font-extrabold text-muted-foreground">Horizon kebutuhan</Label>
            <Select value={String(needHorizon)} disabled={disabled} onValueChange={(v) => save({ need_horizon: Number(v), open_po_months: openPoMonths })}>
                <SelectTrigger id="rm-need-horizon" aria-label="Horizon kebutuhan" className="h-9 w-full bg-card text-xs font-bold"><SelectValue /></SelectTrigger>
                <SelectContent>{MONTH_OPTIONS.map((h) => <SelectItem key={h} value={String(h)}>{h} Bulan</SelectItem>)}</SelectContent>
            </Select>
            <p className="mt-1 text-[10px] text-muted-foreground">{hint}</p>
        </div>
        <div className="w-full">
            <Label htmlFor="rm-open-po-horizon" className="mb-1 block uppercase text-[10px] font-extrabold text-muted-foreground">Horizon Open PO</Label>
            <Select value={String(openPoMonths)} disabled={disabled} onValueChange={(v) => save({ need_horizon: needHorizon, open_po_months: Number(v) })}>
                <SelectTrigger id="rm-open-po-horizon" aria-label="Horizon Open PO" className="h-9 w-full bg-card text-xs font-bold"><SelectValue /></SelectTrigger>
                <SelectContent>{MONTH_OPTIONS.map((m) => <SelectItem key={m} value={String(m)}>{m} Bulan</SelectItem>)}</SelectContent>
            </Select>
            <p className="mt-1 text-[10px] text-muted-foreground">{hint}</p>
        </div>
    </>;
}
