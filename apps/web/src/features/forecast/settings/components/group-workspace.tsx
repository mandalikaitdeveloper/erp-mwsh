import { useState, useEffect, useCallback } from "react";
import { useForm } from "react-hook-form";
import { Layers, Plus, Wand2 } from "lucide-react";
import { Card, CardHeader, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { InputForm } from "@/components/ui/form/input";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { ApiClientError } from "@/lib/api";
import { GroupList } from "./group-list";
import { GroupMemberEditor } from "./group-member-editor";
import { GroupDiagnostics } from "./group-diagnostics";
import { ConflictBanner } from "./conflict-banner";
import { BootstrapPreviewDialog } from "./bootstrap-preview-dialog";
import { PanelError, PanelLoading } from "./panel-state";
import {
    useGroupsQuery,
    useGroup,
    useFormSettingsGroup,
    useGroupTableState,
} from "@/features/forecast/settings/use.settings";
import type { ResponseForecastGroupMemberDTO } from "@erp/shared/forecast/settings/group.schema";
import type { ResponseForecastFgOptionDTO } from "@erp/shared/forecast/settings/fg-option.schema";

export function GroupWorkspace() {
    const { queryParams, search: groupSearch, setSearch, setPage, setPageSize } = useGroupTableState();
    const { data: groups, meta: groupsMeta, isLoading, isError, refetch, isFetching } = useGroupsQuery(queryParams);
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const { data: selectedGroup, refetch: refetchGroup } = useGroup(selectedId ?? undefined);
    const { create, update, remove } = useFormSettingsGroup();
    const [bootstrapOpen, setBootstrapOpen] = useState(false);

    const nameForm = useForm<{ name: string; is_others: boolean; reason: string }>({
        defaultValues: { name: "", is_others: false, reason: "" },
    });

    // Local draft state for editing the selected group
    const [draftMembers, setDraftMembers] = useState<ResponseForecastGroupMemberDTO[]>([]);
    const [draftInitialized, setDraftInitialized] = useState(false);
    const [isCreating, setIsCreating] = useState(false);

    // Initialize the draft once per selection inside an effect (not during
    // render) so selecting a group does not synchronously re-render the whole
    // workspace subtree or run the form reset mid-render.
    useEffect(() => {
        if (selectedGroup && !draftInitialized && !isCreating) {
            nameForm.reset({ name: selectedGroup.name, is_others: selectedGroup.is_others, reason: "" });
            setDraftMembers(selectedGroup.members);
            setDraftInitialized(true);
        }
    }, [selectedGroup, draftInitialized, isCreating, nameForm]);

    const handleSelect = useCallback((id: string) => {
        setSelectedId(id);
        setIsCreating(false);
        setDraftInitialized(false);
        update.reset();
    }, [update]);

    const handleCreateNew = useCallback(() => {
        setSelectedId(null);
        setIsCreating(true);
        nameForm.reset({ name: "", is_others: false, reason: "" });
        setDraftMembers([]);
        setDraftInitialized(true);
        update.reset();
    }, [nameForm, update]);

    const handleSave = useCallback(() => {
        const values = nameForm.getValues();
        const name = values.name.trim();
        if (!name) return;
        const reason = values.reason.trim() || undefined;
        const members = draftMembers.map((m) => ({
            fg_slug: m.fg_slug,
            role: m.role,
            mirror_source_fg_slug: m.mirror_source_fg_slug,
            reference_distribution_percentage: m.reference_distribution_percentage,
            distribution_percentage: m.distribution_percentage,
            safety_percentage: m.safety_percentage,
        }));

        if (isCreating) {
            create.mutate({ name, is_others: values.is_others, members, reason });
        } else if (selectedId && selectedGroup) {
            update.mutate({
                id: selectedId,
                body: {
                    name,
                    is_others: values.is_others,
                    version: selectedGroup.version,
                    members,
                    reason,
                },
            });
        }
    }, [nameForm, draftMembers, isCreating, selectedId, selectedGroup, create, update]);

    // Clear the selection/draft only after the delete succeeds so a failed
    // mutation preserves unsaved form state (design §12.6).
    const handleDelete = useCallback(() => {
        if (selectedId) {
            remove.mutate(
                { id: selectedId },
                {
                    onSuccess: () => {
                        setSelectedId(null);
                        setIsCreating(false);
                        setDraftInitialized(false);
                    },
                },
            );
        }
    }, [selectedId, remove]);

    // A 409 group update conflict preserves the local draft (design §12.6). The
    // banner offers reload of the latest aggregate or keeping the local edits.
    const updateConflict =
        !isCreating &&
        update.isError &&
        update.error instanceof ApiClientError &&
        update.error.status === 409;

    const handleKeepDraft = useCallback(() => {
        update.reset();
    }, [update]);

    const handleReloadLatest = useCallback(async () => {
        update.reset();
        const fresh = await refetchGroup();
        if (fresh.data) {
            nameForm.reset({ name: fresh.data.name, is_others: fresh.data.is_others, reason: "" });
            setDraftMembers(fresh.data.members);
            setDraftInitialized(true);
        }
    }, [nameForm, refetchGroup, update]);

    const handleMemberChange = useCallback((members: ResponseForecastGroupMemberDTO[]) => {
        setDraftMembers(members);
    }, []);

    const handleAddMember = useCallback((fg: ResponseForecastFgOptionDTO) => {
        setDraftMembers((prev) => {
            if (prev.some((m) => m.fg_slug === fg.fg_slug)) return prev;
            // Seed with the FG's persisted percentages so saving the group never
            // silently overwrites Inventory-managed ACUAN/EDAR/SAFETY values.
            return [
                ...prev,
                {
                    fg_slug: fg.fg_slug,
                    fg_code: fg.fg_code,
                    fg_name: fg.fg_name,
                    role: null,
                    mirror_source_fg_slug: null,
                    reference_distribution_percentage: fg.reference_distribution_percentage,
                    distribution_percentage: fg.distribution_percentage,
                    safety_percentage: fg.safety_percentage,
                    is_forecast_eligible: true,
                },
            ];
        });
    }, []);

    // Round to 2 decimals so float artifacts (e.g. 43.7 + 28.1 + 28.2) never
    // surface as 100.00000000000001% in the totals display.
    const totals = (() => {
        const raw = draftMembers.reduce(
            (acc, m) => ({
                edar: acc.edar + m.distribution_percentage,
                acuan: acc.acuan + (m.reference_distribution_percentage ?? 0),
            }),
            { edar: 0, acuan: 0 },
        );
        return {
            edar: Math.round(raw.edar * 100) / 100,
            acuan: Math.round(raw.acuan * 100) / 100,
        };
    })();

    if (isLoading) {
        return (
            <PanelLoading
                icon={Layers}
                title="Grup FG"
                description="Memuat grup..."
            />
        );
    }

    if (isError) {
        return (
            <PanelError
                icon={Layers}
                title="Grup FG"
                description="Kelola grup Finish Good untuk forecast."
                message="Grup FG gagal dimuat."
                onRetry={() => void refetch()}
                isRetrying={isFetching}
            />
        );
    }

    return (
        <Card className="rounded-md border-border shadow-none">
            <CardHeader className="flex flex-row items-center gap-3 p-6">
                <div className="p-2.5 bg-primary/10 rounded-md">
                    <Layers className="size-5 text-primary" />
                </div>
                <div className="flex flex-1 items-center justify-between">
                    <div>
                        <div className="text-base font-bold text-foreground">Grup FG</div>
                        <p className="text-[11px] text-muted-foreground">
                            Kelola grup Finish Good untuk forecast.
                        </p>
                    </div>
                    <Can perm={PERMISSIONS.forecast.settingsManage}>
                        <div className="flex items-center gap-2">
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => setBootstrapOpen(true)}
                                className="h-8 text-xs"
                            >
                                <Wand2 className="mr-1 size-3.5" />
                                Saran Grup
                            </Button>
                            <Button
                                type="button"
                                size="sm"
                                onClick={handleCreateNew}
                                className="h-8 text-xs"
                            >
                                <Plus className="mr-1 size-3.5" />
                                Buat Grup
                            </Button>
                        </div>
                    </Can>
                </div>
            </CardHeader>
            <CardContent className="border-t border-border p-6">
                <div className="flex flex-col gap-6 lg:flex-row">
                    {/* Group List — left sidebar */}
                    <div className="w-full shrink-0 lg:w-72">
                        <GroupList
                            groups={groups ?? []}
                            selectedId={selectedId}
                            onSelect={handleSelect}
                            search={groupSearch}
                            onSearchChange={setSearch}
                            pagination={
                                groupsMeta
                                    ? {
                                          total: groupsMeta.total,
                                          page: groupsMeta.page,
                                          take: groupsMeta.take,
                                          onPageChange: setPage,
                                          onPageSizeChange: setPageSize,
                                      }
                                    : undefined
                            }
                        />
                    </div>

                    {/* Group Editor — right panel */}
                    <div className="min-w-0 flex-1">
                        {isCreating || selectedId ? (
                            <div className="flex flex-col gap-4">
                                {/* Conflict banner (409) — draft preserved, never auto-overwritten */}
                                {updateConflict && (
                                    <ConflictBanner
                                        onKeepDraft={handleKeepDraft}
                                        onReloadLatest={handleReloadLatest}
                                    />
                                )}

                                {/* Group Name */}
                                <Can
                                    perm={PERMISSIONS.forecast.settingsManage}
                                    fallback={
                                        <div className="space-y-1.5">
                                            <span className="block text-[10px] font-extrabold uppercase text-muted-foreground">
                                                Nama Grup
                                            </span>
                                            <span className="text-sm font-bold text-foreground">
                                                {nameForm.watch("name") || "—"}
                                            </span>
                                        </div>
                                    }
                                >
                                    <InputForm
                                        control={nameForm.control}
                                        name="name"
                                        label="Nama Grup"
                                        placeholder="Nama grup..."
                                        required
                                    />
                                </Can>

                                {/* Others toggle */}
                                <Can
                                    perm={PERMISSIONS.forecast.settingsManage}
                                    fallback={
                                        <div className="flex items-center gap-2">
                                            <span className="text-[10px] font-extrabold uppercase text-muted-foreground">
                                                Grup Others
                                            </span>
                                            <span className="text-xs text-foreground">
                                                {nameForm.watch("is_others") ? "Ya" : "Tidak"}
                                            </span>
                                        </div>
                                    }
                                >
                                    <div className="flex items-center gap-2.5">
                                        <Switch
                                            id="group-is-others"
                                            checked={nameForm.watch("is_others")}
                                            onCheckedChange={(checked) =>
                                                nameForm.setValue("is_others", checked)
                                            }
                                        />
                                        <Label
                                            htmlFor="group-is-others"
                                            className="text-[10px] font-extrabold uppercase text-muted-foreground"
                                        >
                                            Grup Others (mandiri/independent)
                                        </Label>
                                    </div>
                                </Can>

                                {/* Totals */}
                                <div className="flex items-center gap-5 rounded-md border border-border bg-muted/50 p-3">
                                    <div className="flex items-center gap-2">
                                        <span className="text-[10px] font-extrabold uppercase text-muted-foreground">Total EDAR</span>
                                        <span className="text-sm font-bold tabular-nums text-foreground">{totals.edar}%</span>
                                    </div>
                                    <Separator orientation="vertical" className="h-5" />
                                    <div className="flex items-center gap-2">
                                        <span className="text-[10px] font-extrabold uppercase text-muted-foreground">Total ACUAN</span>
                                        <span className="text-sm font-bold tabular-nums text-foreground">{totals.acuan}%</span>
                                    </div>
                                </div>

                                {/* Diagnostics */}
                                {selectedGroup?.diagnostics && selectedGroup.diagnostics.length > 0 && (
                                    <GroupDiagnostics diagnostics={selectedGroup.diagnostics} />
                                )}

                                {/* Members */}
                                <GroupMemberEditor
                                    members={draftMembers}
                                    diagnostics={selectedGroup?.diagnostics}
                                    onChange={handleMemberChange}
                                    onAddMember={handleAddMember}
                                />

                                {/* Actions */}
                                <Can
                                    anyOf={[
                                        PERMISSIONS.forecast.settingsManage,
                                        PERMISSIONS.forecast.acuanManage,
                                        PERMISSIONS.forecast.edarManage,
                                    ]}
                                >
                                    <div className="flex flex-col gap-4 border-t border-border pt-4">
                                        <InputForm
                                            control={nameForm.control}
                                            name="reason"
                                            label="Alasan Perubahan (opsional)"
                                            placeholder="Alasan perubahan konfigurasi..."
                                        />
                                        <div className="flex items-center justify-between">
                                            <Can perm={PERMISSIONS.forecast.settingsManage} fallback={<span />}>
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    size="sm"
                                                    onClick={handleDelete}
                                                    disabled={isCreating || remove.isPending}
                                                    className="h-8 text-xs text-destructive hover:bg-destructive/10"
                                                >
                                                    Hapus Grup
                                                </Button>
                                            </Can>
                                            <Button
                                                type="button"
                                                onClick={handleSave}
                                                disabled={!nameForm.watch("name").trim() || create.isPending || update.isPending}
                                                className="bg-success text-success-foreground hover:bg-success/90"
                                            >
                                                {create.isPending || update.isPending ? "Menyimpan..." : "Simpan Grup"}
                                            </Button>
                                        </div>
                                    </div>
                                </Can>
                            </div>
                        ) : (
                            <div className="flex flex-col items-center justify-center py-16">
                                <Layers className="mb-3 size-12 text-muted-foreground/30" />
                                <p className="text-sm font-medium text-muted-foreground">
                                    Pilih grup atau buat grup baru
                                </p>
                                <p className="text-[11px] text-muted-foreground">
                                    Kelola anggota, ACUAN, dan EDAR di sini.
                                </p>
                            </div>
                        )}
                    </div>
                </div>
            </CardContent>

            {/* Bootstrap Dialog */}
            <BootstrapPreviewDialog open={bootstrapOpen} onOpenChange={setBootstrapOpen} />
        </Card>
    );
}
