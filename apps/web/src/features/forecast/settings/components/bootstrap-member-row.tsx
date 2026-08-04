import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Label } from "@/components/ui/label";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { FORECAST_ROLE, type ForecastRoleDTO } from "@erp/shared";
import type {
    RequestForecastGroupMemberDTO,
} from "@erp/shared/forecast/settings/group.schema";

type BootstrapMember = RequestForecastGroupMemberDTO & {
    fg_code?: string | null;
    fg_name?: string;
};

interface BootstrapMemberRowProps {
    member: BootstrapMember;
    groupMembers: BootstrapMember[];
    onPatch: (patch: Partial<RequestForecastGroupMemberDTO>) => void;
    onRemove: () => void;
}

const FIELD_LABEL = "text-[9px] font-extrabold uppercase text-muted-foreground";

function formatValue(value: unknown): string {
    return value === null || value === undefined ? "" : String(value);
}

function memberLabel(member: BootstrapMember): string {
    return member.fg_name || member.fg_slug;
}

export function BootstrapMemberRow({ member, groupMembers, onPatch, onRemove }: BootstrapMemberRowProps) {
    const mirrorCandidates = groupMembers.filter((m) => m.fg_slug !== member.fg_slug);

    const handleAcuan = (value: string) => {
        onPatch({
            reference_distribution_percentage: value === "" ? null : Number(value),
        });
    };

    const handleEdar = (value: string) => {
        onPatch({ distribution_percentage: Number(value) });
    };

    return (
        <div className="flex flex-col gap-2 rounded-md border border-border bg-card p-3">
            <div className="flex items-center justify-between gap-2">
                <div className="min-w-0 flex-1">
                    {member.fg_code && (
                        <div className="text-[10px] font-bold text-muted-foreground">{member.fg_code}</div>
                    )}
                    <div className="truncate text-xs font-bold text-foreground">{memberLabel(member)}</div>
                </div>
                <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={onRemove}
                    className="size-8 shrink-0 rounded-md hover:bg-destructive/10 hover:text-destructive"
                    aria-label={`Hapus ${memberLabel(member)}`}
                >
                    <Trash2 className="size-3.5" />
                </Button>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div className="space-y-1">
                    <Label className="text-[9px] font-extrabold uppercase text-muted-foreground">Role</Label>
                    <Select
                        value={member.role ?? "none"}
                        onValueChange={(value) =>
                            onPatch({ role: value === "none" ? null : (value as ForecastRoleDTO) })
                        }
                    >
                        <SelectTrigger className="h-8 w-full text-xs">
                            <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value="none">—</SelectItem>
                            {FORECAST_ROLE.map((role) => (
                                <SelectItem key={role} value={role} className="text-xs">
                                    {role}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                </div>

                {member.role === "MIRROR" && (
                    <div className="space-y-1">
                        <Label className="text-[9px] font-extrabold uppercase text-muted-foreground">
                            Sumber Mirror
                        </Label>
                        <Select
                            value={member.mirror_source_fg_slug ?? "none"}
                            onValueChange={(value) =>
                                onPatch({ mirror_source_fg_slug: value === "none" ? null : value })
                            }
                        >
                            <SelectTrigger className="h-8 w-full text-xs">
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="none">—</SelectItem>
                                {mirrorCandidates.map((m) => (
                                    <SelectItem key={m.fg_slug} value={m.fg_slug} className="text-xs">
                                        {memberLabel(m)}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>
                )}

                <div className="space-y-1">
                    <Label className={FIELD_LABEL}>ACUAN (%)</Label>
                    <Can
                        perm={PERMISSIONS.forecast.acuanManage}
                        fallback={
                            <span className="text-xs text-muted-foreground">
                                ACUAN:{" "}
                                {member.reference_distribution_percentage === null
                                    ? "—"
                                    : `${member.reference_distribution_percentage}%`}
                            </span>
                        }
                    >
                        <InputGroup>
                            <InputGroupInput
                                type="number"
                                min={0}
                                max={200}
                                step={0.01}
                                value={formatValue(member.reference_distribution_percentage)}
                                onChange={(e) => handleAcuan(e.target.value)}
                                className="h-8 text-xs"
                            />
                            <InputGroupAddon align="inline-end">%</InputGroupAddon>
                        </InputGroup>
                    </Can>
                </div>

                <div className="space-y-1">
                    <Label className={FIELD_LABEL}>EDAR (%)</Label>
                    <Can
                        perm={PERMISSIONS.forecast.edarManage}
                        fallback={
                            <span className="text-xs text-muted-foreground">
                                EDAR: {formatValue(member.distribution_percentage)}%
                            </span>
                        }
                    >
                        <InputGroup>
                            <InputGroupInput
                                type="number"
                                min={0}
                                max={200}
                                step={0.01}
                                value={formatValue(member.distribution_percentage)}
                                onChange={(e) => handleEdar(e.target.value)}
                                className="h-8 text-xs"
                            />
                            <InputGroupAddon align="inline-end">%</InputGroupAddon>
                        </InputGroup>
                    </Can>
                </div>

                <div className="space-y-1">
                    <Label className={FIELD_LABEL}>SAFETY (%)</Label>
                    <Can
                        perm={PERMISSIONS.forecast.settingsManage}
                        fallback={
                            <span className="text-xs text-muted-foreground">
                                SAFETY: {formatValue(member.safety_percentage)}%
                            </span>
                        }
                    >
                        <InputGroup>
                            <InputGroupInput
                                type="number"
                                min={0}
                                max={200}
                                step={0.01}
                                value={formatValue(member.safety_percentage)}
                                onChange={(e) =>
                                    onPatch({ safety_percentage: Number(e.target.value) })
                                }
                                className="h-8 text-xs"
                            />
                            <InputGroupAddon align="inline-end">%</InputGroupAddon>
                        </InputGroup>
                    </Can>
                </div>
            </div>
        </div>
    );
}
