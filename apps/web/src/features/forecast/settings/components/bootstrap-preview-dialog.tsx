import { useState, useEffect, useCallback } from "react";
import { z } from "zod";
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
    ResponseForecastBootstrapDTO,
} from "@erp/shared/forecast/settings/bootstrap.schema";
import { RequestForecastGroupMemberSchema } from "@erp/shared/forecast/settings/group.schema";

type BootstrapPreviewCandidate = ResponseForecastBootstrapDTO["groups"][number];

interface BootstrapPreviewDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
}

export function BootstrapPreviewDialog({ open, onOpenChange }: BootstrapPreviewDialogProps) {
    const { preview, confirm } = useActionSettingsBootstrap();
    const [candidates, setCandidates] = useState<BootstrapPreviewCandidate[] | null>(null);
    const [dirty, setDirty] = useState(false);
    const [reason, setReason] = useState("");
    const [invalidMembers, setInvalidMembers] = useState<Set<string>>(new Set());

    useEffect(() => {
        if (preview.data && !dirty) {
            setCandidates(preview.data.groups);
            setInvalidMembers(new Set());
        }
    }, [preview.data, dirty]);

    useEffect(() => {
        if (!open) {
            setCandidates(null);
            setDirty(false);
            setReason("");
            setInvalidMembers(new Set());
        }
    }, [open]);

    useEffect(() => {
        if (confirm.isSuccess) onOpenChange(false);
    }, [confirm.isSuccess, onOpenChange]);

    const handlePreview = useCallback(() => {
        setCandidates(null);
        setDirty(false);
        setInvalidMembers(new Set());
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
        (groupIndex: number, memberIndex: number, patch: Partial<Omit<z.output<typeof RequestForecastGroupMemberSchema>, "fg_slug">>) => {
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
        const removedSlug = candidates?.[groupIndex]?.members[memberIndex]?.fg_slug;
        if (removedSlug) {
            setInvalidMembers((current) =>
                new Set([...current].filter((key) => !key.startsWith(`${groupIndex}:${removedSlug}:`))),
            );
        }
        setCandidates((prev) =>
            prev?.map((group, i) =>
                i === groupIndex
                    ? { ...group, members: group.members.filter((_, j) => j !== memberIndex) }
                    : group,
            ) ?? prev,
        );
    }, [candidates]);

    const handleMemberValidity = useCallback((key: string, valid: boolean) => {
        setInvalidMembers((current) => {
            const next = new Set(current);
            if (valid) next.delete(key);
            else next.add(key);
            return next;
        });
    }, []);

    const removeGroup = useCallback((index: number) => {
        setDirty(true);
        setInvalidMembers((current) => {
            const next = new Set<string>();
            for (const key of current) {
                const separator = key.indexOf(":");
                const groupIndex = Number(key.slice(0, separator));
                if (groupIndex === index) continue;
                next.add(groupIndex > index ? `${groupIndex - 1}${key.slice(separator)}` : key);
            }
            return next;
        });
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
                                                    id={`bootstrap-others-${gi}`}
                                                    aria-label={`Others ${group.name}`}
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
                                                        onValidityChange={(field, valid) => handleMemberValidity(`${gi}:${member.fg_slug}:${field}`, valid)}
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
                                        id="bootstrap-reason"
                                        aria-label="Alasan"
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
                                        disabled={confirm.isPending || invalidMembers.size > 0}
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
