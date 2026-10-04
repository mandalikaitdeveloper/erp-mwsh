import { CreateForecastGroup } from "./create-forecast-group";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { useEffect, useId, useRef, useState } from "react";
import { ForecastRoleEnumSchema } from "@erp/shared";
import type { RequestForecastGroupAssignmentDTO } from "@erp/shared/forecast/settings/group.schema";
import { useGroup, useGroups } from "@/features/forecast/settings/use.settings";
import { useDebounce } from "@/shared/hooks";
import { Button } from "@/components/ui/button";
import { SelectFilter } from "@/components/ui/form/select";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export type GroupFieldErrors = Partial<Record<"id" | "version" | "role" | "mirror_source_fg_slug", string>>;
type Props = {
    value: RequestForecastGroupAssignmentDTO | null | undefined;
    onChange: (value: RequestForecastGroupAssignmentDTO | null) => void;
    errors?: GroupFieldErrors;
    eligible?: boolean;
    fgSlug?: string;
    allowCreate?: boolean;
    onCreatingChange?: (creating: boolean) => void;
    onReloadingChange?: (reloading: boolean) => void;
};
const labelClass = "text-[10px] font-extrabold uppercase text-muted-foreground";
const roleLabels = { ANCHOR: "Anchor", MIRROR: "Mirror", FULL_ATOM: "Full Atom", INDEPENDENT: "Independent" };

export function ForecastGroupFields({ value, onChange, errors = {}, eligible = true, fgSlug, onReloadingChange, allowCreate = false, onCreatingChange }: Props) {
    const id = useId();
    const currentValue = useRef(value);
    useEffect(() => { currentValue.current = value; }, [value]);
    const [createOpen, setCreateOpen] = useState(false);
    const [creating, setCreating] = useState(false);
    const [createdGroup, setCreatedGroup] = useState<{ id: string; name: string }>();
    const [search, setSearch] = useState("");
    const [page, setPage] = useState(1);
    const [reloadError, setReloadError] = useState<string>();
    const debouncedSearch = useDebounce(search, 300);
    const groups = useGroups({ search: debouncedSearch || undefined, page, take: 25 });
    const detail = useGroup(value?.id);
    const options = groups.data?.items ?? [];
    const selected = detail.data;
    const stale = Boolean(value && selected && value.version !== selected.version);
    const reload = async () => {
        if (!value) return;
        onReloadingChange?.(true); setReloadError(undefined);
        try {
            const result = await detail.refetch();
            if (result.isError || !result.data) throw new Error("Gagal memuat grup terpilih. Coba lagi.");
            const latest = currentValue.current;
            if (latest?.id === value.id) onChange({ ...latest, version: result.data.version, mirror_source_fg_slug: result.data.members.some(m => m.fg_slug === latest.mirror_source_fg_slug) ? latest.mirror_source_fg_slug : null });
        } catch (error) {
            setReloadError(error instanceof Error ? error.message : "Gagal memuat grup terpilih. Coba lagi.");
        } finally { onReloadingChange?.(false); }
    };
    const fieldError = (message?: string) => message ? <p role="alert" className="text-xs text-destructive">{message}</p> : null;

    return (
        <fieldset disabled={creating} className="flex min-w-0 flex-col gap-3">
            <p className="text-xs text-muted-foreground">Opsional. Pilih grup forecast atau pilih Tanpa grup.</p>
            {!eligible && <p role="status" className="text-xs text-warning">Grouping hanya tersedia untuk status Active atau Favourite.</p>}
            <div className="flex items-center justify-between gap-3">
                <Label className={labelClass} htmlFor={`${id}-group`}>Grup forecast</Label>
                {allowCreate && <Can allOf={[PERMISSIONS.inventory.fgWrite, PERMISSIONS.forecast.read, PERMISSIONS.forecast.settingsManage]}>
                    <Button type="button" variant="outline" size="sm" disabled={!eligible || creating || detail.isFetching} onClick={() => setCreateOpen(true)}>Buat Grup</Button>
                </Can>}
            </div>
            {allowCreate && createOpen && <Can allOf={[PERMISSIONS.inventory.fgWrite, PERMISSIONS.forecast.read, PERMISSIONS.forecast.settingsManage]}>
                <CreateForecastGroup disabled={!eligible} onCancel={() => setCreateOpen(false)} onBusyChange={busy => { setCreating(busy); onCreatingChange?.(busy); }} onCreated={group => {
                    setCreatedGroup({ id: group.id, name: group.name });
                    setSearch(""); setPage(1); setCreateOpen(false);
                    if (eligible) onChange({ id: group.id, version: group.version, role: null, mirror_source_fg_slug: null });
                }} />
            </Can>}
            <SelectFilter
                id={`${id}-group`}
                aria-label="Grup forecast"
                aria-invalid={Boolean(errors.id)}
                variant="outline"
                value={value?.id ?? "none"}
                placeholder="Pilih grup forecast"
                canSearching
                isLoading={groups.isLoading}
                searchMaxLength={100}
                onSearchChange={next => { if (next !== search) { setSearch(next); setPage(1); } }}
                options={[
                    { value: "none", label: "Tanpa grup" },
                    ...(value && !options.some(g => g.id === value.id)
                        ? [{ value: value.id, label: selected?.name ?? (createdGroup?.id === value.id ? createdGroup.name : "Grup terpilih"), disabled: !eligible }]
                        : []),
                    ...options.map(g => ({ value: g.id, label: `${g.name} (${g.member_count} FG)`, disabled: !eligible })),
                ]}
                footer={Boolean(groups.data && groups.data.total > 25) && <div className="flex items-center justify-between gap-2 border-t border-border p-2">
                    <Button type="button" variant="outline" size="sm" disabled={page === 1 || groups.isFetching} onClick={() => setPage(p => p - 1)}>Sebelumnya</Button>
                    <span className="text-xs text-muted-foreground">Halaman {page}</span>
                    <Button type="button" variant="outline" size="sm" disabled={page * 25 >= (groups.data?.total ?? 0) || groups.isFetching} onClick={() => setPage(p => p + 1)}>Berikutnya</Button>
                </div>}
                onChange={key => {
                    if (key === "none") return onChange(null);
                    const group = options.find(g => g.id === key);
                    if (group) onChange({ id: group.id, version: group.version, role: null, mirror_source_fg_slug: null });
                }}
            />
            {fieldError(errors.id)}
            {groups.isLoading && <p role="status" className="text-xs text-muted-foreground">Memuat daftar grup...</p>}
            {groups.isError && <div role="alert" className="text-xs text-destructive">Gagal memuat daftar grup. <Button type="button" variant="outline" size="sm" onClick={() => void groups.refetch()}>Coba lagi</Button></div>}
            {!groups.isLoading && !groups.isError && options.length === 0 && <p className="text-xs text-muted-foreground">Tidak ada grup yang cocok.</p>}
            {value && <>
                {detail.isLoading && <p role="status" className="text-xs text-muted-foreground">Memuat anggota grup...</p>}
                {detail.isError && <p role="alert" className="text-xs text-destructive">Gagal memuat grup terpilih. Muat ulang atau pilih grup lain.</p>}
                <Label className={labelClass} htmlFor={`${id}-role`}>Peran FG</Label>
                <Select value={value.role ?? "none"} onValueChange={key => {
                    const role = ForecastRoleEnumSchema.safeParse(key);
                    onChange({ ...value, role: role.success ? role.data : null, mirror_source_fg_slug: null });
                }}>
                    <SelectTrigger id={`${id}-role`} className="w-full"><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value="none">Belum ditentukan</SelectItem>{ForecastRoleEnumSchema.options.map(role => <SelectItem key={role} value={role}>{roleLabels[role]}</SelectItem>)}</SelectContent>
                </Select>
                {fieldError(errors.role)}
                {value.role === "MIRROR" && <>
                    <Label className={labelClass} htmlFor={`${id}-source`}>Sumber mirror</Label>
                    <SelectFilter
                        id={`${id}-source`}
                        aria-label="Sumber mirror"
                        aria-invalid={Boolean(errors.mirror_source_fg_slug)}
                        variant="outline"
                        value={value.mirror_source_fg_slug ?? "none"}
                        placeholder="Pilih sumber mirror"
                        canSearching
                        isLoading={detail.isLoading}
                        options={[
                            { value: "none", label: "Belum ditentukan" },
                            ...(selected?.members.filter(m => m.fg_slug !== fgSlug).map(m => ({ value: m.fg_slug, label: `${m.fg_code} — ${m.fg_name}` })) ?? []),
                        ]}
                        onChange={key => onChange({ ...value, mirror_source_fg_slug: key === "none" ? null : String(key) })}
                    />
                    {fieldError(errors.mirror_source_fg_slug)}
                </>}
                {(!value.role || (value.role === "MIRROR" && !value.mirror_source_fg_slug)) && <p className="text-xs text-warning">Konfigurasi belum lengkap. FG tetap dapat disimpan dan akan muncul dalam diagnostik grup.</p>}
                <div className="rounded-md border border-border bg-muted/50 p-3 text-xs text-muted-foreground">
                    {selected && <p>{selected.members.length} anggota · EDAR {selected.totals.edar}% · ACUAN {selected.totals.acuan}%</p>}
                    <p>{fgSlug ? "ACUAN yang tersimpan tetap dipertahankan; ACUAN yang belum ada mengikuti EDAR." : "ACUAN awal FG mengikuti distribusi (EDAR). Anggota lain tetap memakai pengaturan masing-masing."}</p>
                </div>
                {fieldError(errors.version)}
                {fieldError(reloadError)}
                {stale && <p role="alert" className="text-xs text-warning">Grup sudah berubah. Muat ulang grup sebelum menyimpan.</p>}
                <Button type="button" variant="outline" size="sm" disabled={detail.isFetching} onClick={() => void reload()}>Muat ulang grup</Button>
            </>}
        </fieldset>
    );
}

export function ForecastGroupSummary({ value }: Pick<Props, "value">) {
    const group = useGroup(value?.id);
    return <div className="rounded-md border border-border bg-card p-4">
        <h3 className="mb-2 text-sm font-bold">Forecast Grouping</h3>
        {value ? <div className="space-y-1 text-sm"><p>{group.data?.name ?? "Grup terpilih"} · {value.role ? roleLabels[value.role] : "Peran belum ditentukan"}</p>{value.role === "MIRROR" && <p className="text-muted-foreground">Sumber: {group.data?.members.find(m => m.fg_slug === value.mirror_source_fg_slug)?.fg_name ?? "Belum ditentukan"}</p>}</div> : <p className="text-sm text-muted-foreground">Tanpa grup forecast.</p>}
    </div>;
}
