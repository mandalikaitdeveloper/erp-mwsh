import { useState, useEffect, useCallback, useRef } from "react";
import { useForm } from "react-hook-form";
import { Layers } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { InputForm } from "@/components/ui/form/input";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { ApiClientError } from "@/lib/api";
import { GroupList } from "./group-list";
import { GroupMemberEditor } from "./group-member-editor";
import { ConflictBanner } from "./conflict-banner";
import { BootstrapPreviewDialog } from "./bootstrap-preview-dialog";
import { PanelError, PanelLoading } from "./panel-state";
import { GroupWorkspaceHeader } from "./group-workspace-header";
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
    const { data: groups, meta: groupsMeta, isLoading, isError } = useGroupsQuery(queryParams);
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const activeSelection = useRef<string | null>(null);
    const {
        data: selectedGroup,
        isLoading: isGroupLoading,
        isError: isGroupError,
        refetch: refetchGroup,
    } = useGroup(selectedId ?? undefined);
    const { create, update, remove } = useFormSettingsGroup();
    const [bootstrapOpen, setBootstrapOpen] = useState(false);

    const nameForm = useForm<{ name: string; reason: string }>({
        defaultValues: { name: "", reason: "" },
    });

    const [draftMembers, setDraftMembers] = useState<ResponseForecastGroupMemberDTO[]>([]);
    const draftMembersRef = useRef(draftMembers);
    useEffect(() => { draftMembersRef.current = draftMembers; }, [draftMembers]);
    const [draftVersion, setDraftVersion] = useState<number | null>(null);
    const [draftInitialized, setDraftInitialized] = useState(false);
    const [isCreating, setIsCreating] = useState(false);
    const [membersValid, setMembersValid] = useState(true);
    const [editorRevision, setEditorRevision] = useState(0);

    // Reset the form in an effect so selection never mutates form state during render.
    useEffect(() => {
        if (selectedGroup?.id === selectedId && !draftInitialized && !isCreating) {
            nameForm.reset({ name: selectedGroup.name, reason: "" });
            setDraftMembers(selectedGroup.members);
            setDraftVersion(selectedGroup.version);
            setDraftInitialized(true);
        }
    }, [selectedGroup, selectedId, draftInitialized, isCreating, nameForm]);

    const handleSelect = useCallback((id: string) => {
        activeSelection.current = id;
        setSelectedId(id);
        setIsCreating(false);
        setDraftInitialized(false);
        setDraftVersion(null);
        setDraftMembers([]);
        setMembersValid(true);
        update.reset();
    }, [update]);

    const handleCreateNew = useCallback(() => {
        activeSelection.current = null;
        setSelectedId(null);
        setIsCreating(true);
        nameForm.reset({ name: "", reason: "" });
        setDraftMembers([]);
        setDraftInitialized(true);
        setMembersValid(true);
        update.reset();
    }, [nameForm, update]);

    const handleSave = useCallback(() => {
        const values = nameForm.getValues();
        const name = values.name.trim();
        if (!name || !membersValid) return;
        const reason = values.reason.trim() || undefined;
        const submittedDraft = JSON.stringify({ values, members: draftMembers });
        const members = draftMembers.map((m) => ({
            fg_slug: m.fg_slug,
            role: m.role,
            mirror_source_fg_slug: m.mirror_source_fg_slug,
            reference_distribution_percentage: m.reference_distribution_percentage,
            distribution_percentage: m.distribution_percentage,
            safety_percentage: m.safety_percentage,
        }));

        if (isCreating) {
            create.mutate({ name, members, reason });
        } else if (selectedId && selectedGroup?.id === selectedId && draftInitialized && draftVersion !== null) {
            update.mutate({
                id: selectedId,
                body: {
                    name,
                    version: draftVersion,
                    members,
                    reason,
                },
            }, { onSuccess: (saved) => {
                if (activeSelection.current !== saved.id) return;
                setDraftVersion(saved.version);
                if (JSON.stringify({ values: nameForm.getValues(), members: draftMembersRef.current }) !== submittedDraft) return;
                nameForm.reset({ name: saved.name, reason: "" });
                setDraftMembers(saved.members);
                setEditorRevision((revision) => revision + 1);
            } });
        }
    }, [nameForm, draftMembers, isCreating, selectedId, selectedGroup, draftInitialized, draftVersion, membersValid, create, update]);

    // Clear the selection/draft only after the delete succeeds so a failed
    // mutation preserves unsaved form state (design §12.6).
    const handleDelete = useCallback(() => {
        if (selectedId) {
            remove.mutate(
                { id: selectedId },
                {
                    onSuccess: () => {
                        if (activeSelection.current !== selectedId) return;
                        activeSelection.current = null;
                        setSelectedId(null);
                        setIsCreating(false);
                        setDraftInitialized(false);
                        setDraftVersion(null);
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
        if (fresh.data?.id === selectedId && activeSelection.current === selectedId) {
            nameForm.reset({ name: fresh.data.name, reason: "" });
            setDraftMembers(fresh.data.members);
            setDraftVersion(fresh.data.version);
            setDraftInitialized(true);
            setMembersValid(true);
            setEditorRevision((revision) => revision + 1);
        }
    }, [nameForm, refetchGroup, update, selectedId]);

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
            />
        );
    }

    return (
        <Card className="rounded-md border-border shadow-none">
            <GroupWorkspaceHeader
                onBootstrapOpen={() => setBootstrapOpen(true)}
                onCreateNew={handleCreateNew}
            />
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
                        {selectedId && isGroupLoading ? (
                            <p className="py-16 text-center text-sm text-muted-foreground">
                                Memuat detail grup...
                            </p>
                        ) : selectedId && isGroupError ? (
                            <p className="py-16 text-center text-sm text-destructive">
                                Detail grup gagal dimuat.
                            </p>
                        ) : isCreating || (selectedId && selectedGroup?.id === selectedId && draftInitialized) ? (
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

                                {/* Members */}
                                <GroupMemberEditor
                                    key={`${isCreating ? "new" : selectedId}:${editorRevision}`}
                                    members={draftMembers}
                                    diagnostics={selectedGroup?.diagnostics}
                                    onChange={handleMemberChange}
                                    onAddMember={handleAddMember}
                                    onValidityChange={setMembersValid}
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
                                                disabled={!nameForm.watch("name").trim() || !membersValid || create.isPending || update.isPending}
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
