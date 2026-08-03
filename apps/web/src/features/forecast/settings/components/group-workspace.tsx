import { useState, useCallback } from "react";
import { Layers, Plus, Wand2 } from "lucide-react";
import { Card, CardHeader, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { GroupList } from "./group-list";
import { GroupMemberEditor } from "./group-member-editor";
import { GroupDiagnostics } from "./group-diagnostics";
import { BootstrapPreviewDialog } from "./bootstrap-preview-dialog";
import {
    useGroupsQuery,
    useGroup,
    useFormSettingsGroup,
    useGroupTableState,
} from "@/features/forecast/settings/use.settings";
import type { ResponseForecastGroupMemberDTO } from "@erp/shared/forecast/settings/group.schema";
import type { ResponseForecastFgOptionDTO } from "@erp/shared/forecast/settings/fg-option.schema";

export function GroupWorkspace() {
    const { queryParams, search: groupSearch, setSearch } = useGroupTableState();
    const { data: groups, isLoading, isError } = useGroupsQuery(queryParams);
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const { data: selectedGroup } = useGroup(selectedId ?? undefined);
    const { create, update, remove } = useFormSettingsGroup();
    const [bootstrapOpen, setBootstrapOpen] = useState(false);

    // Local draft state for editing the selected group
    const [draftName, setDraftName] = useState("");
    const [draftMembers, setDraftMembers] = useState<ResponseForecastGroupMemberDTO[]>([]);
    const [draftInitialized, setDraftInitialized] = useState(false);
    const [isCreating, setIsCreating] = useState(false);

    // Initialize draft when selected group changes
    if (selectedGroup && !draftInitialized && !isCreating) {
        setDraftName(selectedGroup.name);
        setDraftMembers(selectedGroup.members);
        setDraftInitialized(true);
    }

    const handleSelect = useCallback((id: string) => {
        setSelectedId(id);
        setIsCreating(false);
        setDraftInitialized(false);
    }, []);

    const handleCreateNew = useCallback(() => {
        setSelectedId(null);
        setIsCreating(true);
        setDraftName("");
        setDraftMembers([]);
        setDraftInitialized(true);
    }, []);

    const handleSave = useCallback(() => {
        const members = draftMembers.map((m) => ({
            fg_slug: m.fg_slug,
            role: m.role,
            mirror_source_fg_slug: m.mirror_source_fg_slug,
            reference_distribution_percentage: m.reference_distribution_percentage,
            distribution_percentage: m.distribution_percentage,
        }));

        if (isCreating) {
            create.mutate({ name: draftName, is_others: false, members });
        } else if (selectedId && selectedGroup) {
            update.mutate({
                id: selectedId,
                body: { name: draftName, is_others: selectedGroup.is_others, version: selectedGroup.version, members },
            });
        }
    }, [draftName, draftMembers, isCreating, selectedId, selectedGroup, create, update]);

    const handleDelete = useCallback(() => {
        if (selectedId) {
            remove.mutate({ id: selectedId });
            setSelectedId(null);
            setIsCreating(false);
            setDraftInitialized(false);
        }
    }, [selectedId, remove]);

    const handleMemberChange = useCallback((members: ResponseForecastGroupMemberDTO[]) => {
        setDraftMembers(members);
    }, []);

    const handleAddMember = useCallback((fg: ResponseForecastFgOptionDTO) => {
        setDraftMembers((prev) => {
            if (prev.some((m) => m.fg_slug === fg.fg_slug)) return prev;
            return [
                ...prev,
                {
                    fg_slug: fg.fg_slug,
                    fg_code: fg.fg_code,
                    fg_name: fg.fg_name,
                    role: null,
                    mirror_source_fg_slug: null,
                    reference_distribution_percentage: null,
                    distribution_percentage: 0,
                    is_forecast_eligible: true,
                },
            ];
        });
    }, []);

    const totals = draftMembers.reduce(
        (acc, m) => ({
            edar: acc.edar + m.distribution_percentage,
            acuan: acc.acuan + (m.reference_distribution_percentage ?? 0),
        }),
        { edar: 0, acuan: 0 },
    );

    if (isLoading) {
        return (
            <Card className="rounded-md border-border shadow-none">
                <CardHeader className="flex flex-row items-center gap-3 p-6">
                    <div className="p-2.5 bg-primary/10 rounded-md">
                        <Layers className="size-5 text-primary" />
                    </div>
                    <div>
                        <div className="text-base font-bold text-foreground">Grup FG</div>
                        <p className="text-[11px] text-muted-foreground">Memuat grup...</p>
                    </div>
                </CardHeader>
            </Card>
        );
    }

    if (isError) {
        return (
            <Card className="rounded-md border-border shadow-none">
                <CardContent className="p-6">
                    <p className="text-sm text-destructive">Grup FG gagal dimuat.</p>
                </CardContent>
            </Card>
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
                        />
                    </div>

                    {/* Group Editor — right panel */}
                    <div className="min-w-0 flex-1">
                        {isCreating || selectedId ? (
                            <div className="flex flex-col gap-4">
                                {/* Group Name */}
                                <div className="space-y-2">
                                    <Label className="text-[10px] font-extrabold uppercase text-muted-foreground">
                                        Nama Grup
                                    </Label>
                                    <Input
                                        type="text"
                                        value={draftName}
                                        onChange={(e) => setDraftName(e.target.value)}
                                        placeholder="Nama grup..."
                                        className="h-9"
                                    />
                                </div>

                                {/* Totals */}
                                <div className="flex items-center gap-4 rounded-md bg-muted p-3">
                                    <div className="flex items-center gap-2">
                                        <span className="text-[10px] font-extrabold uppercase text-muted-foreground">Total EDAR</span>
                                        <span className="text-sm font-bold tabular-nums text-foreground">{totals.edar}%</span>
                                    </div>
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
                                <Can perm={PERMISSIONS.forecast.settingsManage}>
                                    <div className="flex items-center justify-between border-t border-border pt-4">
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
                                        <Button
                                            type="button"
                                            onClick={handleSave}
                                            disabled={!draftName.trim() || create.isPending || update.isPending}
                                            className="bg-success text-success-foreground hover:bg-success/90"
                                        >
                                            {create.isPending || update.isPending ? "Menyimpan..." : "Simpan Grup"}
                                        </Button>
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
