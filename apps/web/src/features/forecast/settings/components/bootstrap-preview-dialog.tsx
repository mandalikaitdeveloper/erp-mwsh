import { useState, useEffect, useCallback } from "react";
import { Wand2, Loader2, Trash2 } from "lucide-react";
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { ApiClientError } from "@/lib/api";
import { useActionSettingsBootstrap } from "@/features/forecast/settings/use.settings";
import { BootstrapMemberRow } from "./bootstrap-member-row";
import type {
    RequestForecastBootstrapCandidateDTO,
} from "@erp/shared/forecast/settings/bootstrap.schema";
import type {
    RequestForecastGroupMemberDTO,
} from "@erp/shared/forecast/settings/group.schema";

type BootstrapPreviewMember = RequestForecastGroupMemberDTO & {
    fg_code?: string | null;
    fg_name?: string;
};

type BootstrapPreviewCandidate = Omit<RequestForecastBootstrapCandidateDTO, "members"> & {
    members: BootstrapPreviewMember[];
};

interface BootstrapPreviewDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
}

export function BootstrapPreviewDialog({ open, onOpenChange }: BootstrapPreviewDialogProps) {
    const { preview, confirm } = useActionSettingsBootstrap();
    const [candidates, setCandidates] = useState<BootstrapPreviewCandidate[] | null>(null);
    const [dirty, setDirty] = useState(false);
    const [reason, setReason] = useState("");

    useEffect(() => {
        if (preview.data && !dirty) {
            setCandidates(preview.data.groups);
        }
    }, [preview.data, dirty]);

    useEffect(() => {
        if (!open) {
            setCandidates(null);
            setDirty(false);
            setReason("");
        }
    }, [open]);

    useEffect(() => {
        if (confirm.isSuccess) onOpenChange(false);
    }, [confirm.isSuccess, onOpenChange]);

    const handlePreview = useCallback(() => {
        setCandidates(null);
        setDirty(false);
        preview.mutate({});
    }, [preview]);

    const patchGroup = useCallback(
        (index: number, patch: Partial<BootstrapPreviewCandidate>) => {
            setDirty(true);
            setCandidates((prev) =>
                prev?.map((group, i) => (i === index ? { ...group, ...patch } : group)) ?? prev,
            );
        },
        [],
    );

    const patchMember = useCallback(
        (groupIndex: number, memberIndex: number, patch: Partial<RequestForecastGroupMemberDTO>) => {
            setDirty(true);
            setCandidates((prev) =>
                prev?.map((group, i) =>
                    i === groupIndex
                        ? {
                              ...group,
                              members: group.members.map((m, j) =>
                                  j === memberIndex ? { ...m, ...patch } : m,
                              ),
                          }
                        : group,
                ) ?? prev,
            );
        },
        [],
    );

    const removeMember = useCallback((groupIndex: number, memberIndex: number) => {
        setDirty(true);
        setCandidates((prev) =>
            prev?.map((group, i) =>
                i === groupIndex
                    ? { ...group, members: group.members.filter((_, j) => j !== memberIndex) }
                    : group,
            ) ?? prev,
        );
    }, []);

    const removeGroup = useCallback((index: number) => {
        setDirty(true);
        setCandidates((prev) => prev?.filter((_, i) => i !== index) ?? prev);
    }, []);

    const requestCandidates: RequestForecastBootstrapCandidateDTO[] | undefined = candidates?.map((group) => ({
        name: group.name,
        is_others: group.is_others,
        members: group.members.map((member) => ({
            fg_slug: member.fg_slug,
            role: member.role,
            mirror_source_fg_slug: member.mirror_source_fg_slug,
            reference_distribution_percentage: member.reference_distribution_percentage,
            distribution_percentage: member.distribution_percentage,
            safety_percentage: member.safety_percentage,
        })),
    }));

    if (!open) return null;

    const staleConfirm =
        confirm.isError &&
        confirm.error instanceof ApiClientError &&
        confirm.error.status === 409;

    return (
        <Can perm={PERMISSIONS.forecast.settingsManage}>
            <Dialog open={open} onOpenChange={onOpenChange}>
                <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
                    <DialogHeader className="flex flex-row items-center gap-3">
                        <div className="rounded-md bg-primary/10 p-2.5">
                            <Wand2 className="size-5 text-primary" />
                        </div>
                        <div>
                            <DialogTitle className="text-base font-bold text-foreground">
                                Saran Grup FG
                            </DialogTitle>
                            <DialogDescription className="text-[11px] text-muted-foreground">
                                Sistem menyarankan pengelompokan FG berdasarkan metadata. Edit hasil
                                saran sebelum konfirmasi.
                            </DialogDescription>
                        </div>
                    </DialogHeader>

                    <div className="space-y-4">
                        <p className="text-[11px] text-muted-foreground">
                            Saran hanya memproses FG aktif yang belum tergabung. Grup yang sudah ada
                            tidak berubah.
                        </p>

                        {!candidates && (
                            <Button
                                type="button"
                                onClick={handlePreview}
                                disabled={preview.isPending}
                                className="bg-primary text-primary-foreground hover:bg-primary/90"
                            >
                                {preview.isPending ? (
                                    <>
                                        <Loader2 className="mr-2 size-4 animate-spin" />
                                        Memproses...
                                    </>
                                ) : (
                                    "Lihat Saran"
                                )}
                            </Button>
                        )}

                        {preview.isError && !candidates && (
                            <p className="text-xs text-destructive">
                                {preview.error?.message || "Gagal memuat saran grup."}
                            </p>
                        )}

                        {candidates && candidates.length === 0 && (
                            <p className="rounded-md bg-muted p-4 text-center text-xs text-muted-foreground">
                                Tidak ada FG baru yang memenuhi syarat untuk disarankan.
                            </p>
                        )}

                        {candidates && candidates.length > 0 && (
                            <div className="space-y-4">
                                {candidates.map((group, gi) => (
                                    <div
                                        key={group.name}
                                        className="space-y-2 rounded-md border border-border p-3"
                                    >
                                        <div className="flex items-center gap-2">
                                            <Input
                                                type="text"
                                                value={group.name}
                                                onChange={(e) =>
                                                    patchGroup(gi, { name: e.target.value })
                                                }
                                                className="h-8 flex-1 text-xs"
                                                aria-label={`Nama grup ${gi + 1}`}
                                            />
                                            <div className="flex items-center gap-2">
                                                <Switch
                                                    checked={group.is_others}
                                                    onCheckedChange={(checked) =>
                                                        patchGroup(gi, { is_others: checked })
                                                    }
                                                />
                                                <span className="text-[10px] text-muted-foreground">
                                                    Others
                                                </span>
                                            </div>
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                size="icon"
                                                onClick={() => removeGroup(gi)}
                                                className="size-8 shrink-0 rounded-md hover:bg-destructive/10 hover:text-destructive"
                                                aria-label={`Hapus grup ${group.name}`}
                                            >
                                                <Trash2 className="size-3.5" />
                                            </Button>
                                        </div>

                                        {group.members.length === 0 ? (
                                            <p className="py-2 text-center text-[11px] text-muted-foreground">
                                                Grup tanpa anggota.
                                            </p>
                                        ) : (
                                            <div className="space-y-2">
                                                {group.members.map((member, mi) => (
                                                    <BootstrapMemberRow
                                                        key={member.fg_slug}
                                                        member={member}
                                                        groupMembers={group.members}
                                                        onPatch={(patch) =>
                                                            patchMember(gi, mi, patch)
                                                        }
                                                        onRemove={() => removeMember(gi, mi)}
                                                    />
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                ))}

                                <div className="space-y-1">
                                    <Label className="text-[9px] font-extrabold uppercase text-muted-foreground">
                                        Alasan (opsional)
                                    </Label>
                                    <Input
                                        type="text"
                                        value={reason}
                                        onChange={(e) => setReason(e.target.value)}
                                        placeholder="Alasan pembuatan grup..."
                                        className="h-8 text-xs"
                                    />
                                </div>

                                {confirm.isError && (
                                    <p className="text-xs text-destructive">
                                        {staleConfirm
                                            ? "Data berubah sejak preview. Jalankan ulang preview sebelum konfirmasi."
                                            : confirm.error?.message || "Gagal mengonfirmasi saran grup."}
                                    </p>
                                )}

                                <div className="flex justify-end gap-2 border-t border-border pt-3">
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        onClick={handlePreview}
                                        disabled={preview.isPending}
                                        className="h-8 text-xs"
                                    >
                                        {preview.isPending ? "Memproses..." : "Preview Ulang"}
                                    </Button>
                                    <Button
                                        type="button"
                                        size="sm"
                                        onClick={() =>
                                            confirm.mutate({
                                                groups: requestCandidates ?? [],
                                                reason: reason || undefined,
                                            })
                                        }
                                        disabled={confirm.isPending}
                                        className="h-8 bg-success text-success-foreground text-xs hover:bg-success/90"
                                    >
                                        {confirm.isPending ? "Menyimpan..." : "Konfirmasi"}
                                    </Button>
                                </div>
                            </div>
                        )}
                    </div>
                </DialogContent>
            </Dialog>
        </Can>
    );
}
