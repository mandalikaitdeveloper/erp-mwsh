import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import type { RequestForecastGroupAssignmentDTO, ResponseForecastGroupDTO } from "@erp/shared/forecast/settings/group.schema";
import type { RequestFGGroupingChangeDTO } from "@erp/shared/inventory/fg/grouping/grouping.schema";
import type { ResponseFGDTO } from "@erp/shared/inventory/fg/fg.schema";
import { useGroup } from "@/features/forecast/settings/use.settings";
import { settingsQueries } from "@/features/forecast/settings/settings.queries";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { ForecastGroupFields, type GroupFieldErrors } from "./forecast-group-fields";
import { FGFormSection } from "./fg-form-section";

export type EditGroupingHandle = { getChange: () => RequestFGGroupingChangeDTO | undefined };
type Assignment = RequestForecastGroupAssignmentDTO | null;
type Draft = { baseline: Assignment; next: Assignment };
function assignment(fg: ResponseFGDTO, group?: ResponseForecastGroupDTO): Assignment | undefined {
    if (!fg.forecast_group) return null;
    if (!group || group.id !== fg.forecast_group.id) return undefined;
    const member = group.members.find(m => m.fg_slug === fg.slug);
    if (!member) return undefined;
    return { id: group.id, version: group.version, role: member.role, mirror_source_fg_slug: member.mirror_source_fg_slug };
}
function sameConfig(left: Assignment, right: Assignment) {
    return left?.id === right?.id && left?.role === right?.role && left?.mirror_source_fg_slug === right?.mirror_source_fg_slug;
}

export function EditForecastGroupFields({ fg, refetchFG, eligible, errors, onReloaded, onReloadingChange, onCreatingChange, ref }: {
    fg: ResponseFGDTO;
    refetchFG: () => Promise<ResponseFGDTO | undefined>;
    eligible: boolean;
    errors: GroupFieldErrors;
    onReloaded: () => void;
    onReloadingChange: (reloading: boolean) => void;
    onCreatingChange: (creating: boolean) => void;
    ref: Ref<EditGroupingHandle>;
}) {
    const current = useGroup(fg.forecast_group?.id);
    const qc = useQueryClient();
    const [draft, setDraft] = useState<Draft>();
    const [reloading, setReloading] = useState(false);
    const [creating, setCreating] = useState(false);
    const [reloadError, setReloadError] = useState<string>();
    const latestDraft = useRef(draft);
    latestDraft.current = draft;
    const reloadSequence = useRef(0);
    useEffect(() => {
        if (draft || current.isError) return;
        const initial = assignment(fg, current.data);
        if (initial !== undefined) setDraft({ baseline: initial, next: initial });
    }, [draft, fg, current.data, current.isError]);
    useImperativeHandle(ref, () => ({
        getChange: () => {
            if (!draft || sameConfig(draft.baseline, draft.next)) return undefined;
            return { current: draft.baseline ? { id: draft.baseline.id, version: draft.baseline.version } : null, next: draft.next };
        },
    }), [draft]);

    const reload = async () => {
        setReloading(true); onReloadingChange(true); setReloadError(undefined);
        const sequence = reloadSequence.current;
        try {
            const freshFG = await refetchFG();
            if (!freshFG) throw new Error("Gagal memuat produk untuk grouping.");
            const freshCurrent = freshFG.forecast_group ? await qc.fetchQuery({ ...settingsQueries.group(freshFG.forecast_group.id), staleTime: 0 }) : undefined;
            const baseline = assignment(freshFG, freshCurrent);
            if (baseline === undefined) throw new Error("Gagal memuat grouping produk. Coba lagi.");
            const oldDraft = latestDraft.current;
            const next = oldDraft && !sameConfig(oldDraft.baseline, oldDraft.next) ? oldDraft.next : undefined;
            const freshTarget = next && next.id !== baseline?.id ? await qc.fetchQuery({ ...settingsQueries.group(next.id), staleTime: 0 }) : undefined;
            if (next && next.id !== baseline?.id && !freshTarget) throw new Error("Gagal memuat grup tujuan. Coba lagi.");
            if (sequence !== reloadSequence.current) return;
            setDraft({ baseline, next: next === undefined ? baseline : next ? { ...next, version: next.id === baseline?.id ? baseline.version : freshTarget?.version ?? next.version } : null });
            onReloaded();
        } catch (error) {
            setReloadError(error instanceof Error ? error.message : "Gagal memuat grouping. Coba lagi.");
        } finally { setReloading(false); onReloadingChange(false); }
    };
    const failed = current.isError || Boolean(fg.forecast_group && current.data && !assignment(fg, current.data));
    return <FGFormSection title="Forecast Grouping" description="Ubah grup, peran, atau sumber mirror produk ini.">
        {!draft && !failed && <p role="status" className="text-xs text-muted-foreground">Memuat grouping produk...</p>}
        {!draft && failed && <p role="alert" className="text-xs text-destructive">Gagal memuat grouping produk. Anda tetap dapat menyimpan informasi produk tanpa mengubah grouping.</p>}
        {draft && <fieldset disabled={reloading} className="min-w-0"><ForecastGroupFields allowCreate onCreatingChange={busy => { setCreating(busy); onCreatingChange(busy); }} value={draft.next} fgSlug={fg.slug} eligible={eligible} errors={errors} onReloadingChange={busy => { setReloading(busy); onReloadingChange(busy); }} onChange={next => {
            reloadSequence.current += 1;
            setDraft(previous => {
                if (!previous) return previous;
                if (!previous.baseline || next?.id !== previous.baseline.id) return { ...previous, next };
                // Returning to the initial group keeps its captured lock. The
                // picker's explicit reload updates both locks for that group.
                if (previous.next?.id !== next.id) return { ...previous, next: { ...next, version: previous.baseline.version } };
                return { ...previous, next, baseline: { ...previous.baseline, version: next.version } };
            });
        }} /></fieldset>}
        {!draft?.next && errors.version && <p role="alert" className="text-xs text-destructive">{errors.version}</p>}
        {reloadError && <p role="alert" className="text-xs text-destructive">{reloadError}</p>}
        <Button type="button" variant="outline" size="sm" disabled={reloading || creating} onClick={() => void reload()}>Muat ulang grouping</Button>
    </FGFormSection>;
}
