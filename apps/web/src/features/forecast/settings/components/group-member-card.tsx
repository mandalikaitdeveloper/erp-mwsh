import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { StatusPill } from "@/components/ui/status-pill";
import { Label } from "@/components/ui/label";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { FORECAST_ROLE, FORECAST_ROLE_LABEL, type ForecastRoleDTO } from "@erp/shared";
import { z } from "zod";
import {
    RequestForecastGroupMemberSchema,
    type ResponseForecastGroupMemberDTO,
} from "@erp/shared/forecast/settings/group.schema";

type GroupMemberPatch = Partial<Omit<z.output<typeof RequestForecastGroupMemberSchema>, "fg_slug">>;

interface GroupMemberCardProps {
    member: ResponseForecastGroupMemberDTO;
    /** Other members of the same group — the only valid mirror sources. */
    groupMembers: ResponseForecastGroupMemberDTO[];
    onPatch: (patch: GroupMemberPatch) => void;
    onRemove: (fgSlug: string) => void;
    onValidityChange?: (
        field: "distribution_percentage" | "safety_percentage",
        valid: boolean,
    ) => void;
}

const ROLE_STYLES: Record<string, string> = {
    MAIN_BOTTLE: "border-primary/30 bg-primary/10 text-primary",
    VIAL: "border-info/30 bg-info/10 text-info",
    ATOMIZER: "border-success/30 bg-success/10 text-success",
    SINGLE: "border-border bg-muted text-muted-foreground",
};

const FIELD_LABEL = "text-[9px] font-extrabold uppercase text-muted-foreground";

/** Numeric string → number, treating empty as `null` for the nullable ACUAN field. */
function toNullableNumber(value: string): number | null {
    return value === "" ? null : Number(value);
}

function formatNumber(value: number | null): string {
    return value === null || value === undefined ? "" : String(value);
}

export function GroupMemberCard({ member, groupMembers, onPatch, onRemove, onValidityChange }: GroupMemberCardProps) {
    const mirrorCandidates = groupMembers.filter((m) => m.fg_slug !== member.fg_slug);
    const [edar, setEdar] = useState(formatNumber(member.distribution_percentage));
    const [safety, setSafety] = useState(formatNumber(member.safety_percentage));

    useEffect(() => setEdar(formatNumber(member.distribution_percentage)), [member.distribution_percentage]);
    useEffect(() => setSafety(formatNumber(member.safety_percentage)), [member.safety_percentage]);

    const patchRequiredPercentage = (
        value: string,
        field: "distribution_percentage" | "safety_percentage",
    ) => {
        if (field === "distribution_percentage") setEdar(value);
        else setSafety(value);
        const parsed = Number(value);
        const valid = value !== "" && Number.isFinite(parsed) && parsed >= 0 && parsed <= 200;
        onValidityChange?.(field, valid);
        if (valid) onPatch({ [field]: parsed });
    };

    const mirrorLabel = (slug: string): string =>
        groupMembers.find((m) => m.fg_slug === slug)?.fg_name ?? slug;

    return (
        <div className="flex flex-col gap-3 rounded-md border border-border bg-card p-3">
            {/* Header: code + name + remove */}
            <div className="flex items-start gap-3">
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    {member.fg_code && (
                        <span className="text-[10px] font-bold text-muted-foreground">{member.fg_code}</span>
                    )}
                    <span className="truncate text-sm font-bold text-foreground">{member.fg_name}</span>
                    {!member.is_forecast_eligible && (
                        <span className="text-[10px] font-bold text-destructive">Tidak eligible</span>
                    )}
                </div>
                <Can perm={PERMISSIONS.forecast.settingsManage}>
                    <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => onRemove(member.fg_slug)}
                        className="size-8 shrink-0 rounded-md hover:bg-destructive/10 hover:text-destructive"
                        aria-label={`Hapus ${member.fg_name}`}
                    >
                        <X className="size-4" />
                    </Button>
                </Can>
            </div>

            {/* Editable fields */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {/* Role */}
                <div className="space-y-1">
                    <Label className={FIELD_LABEL}>Role</Label>
                    <Can
                        perm={PERMISSIONS.forecast.settingsManage}
                        fallback={
                            member.role ? (
                                <StatusPill
                                    className={cn(
                                        "border px-2 py-0.5 text-[9px] font-black uppercase tracking-widest",
                                        ROLE_STYLES[member.role] || ROLE_STYLES.SINGLE,
                                    )}
                                >
                                    {FORECAST_ROLE_LABEL[member.role]}
                                </StatusPill>
                            ) : (
                                <span className="text-xs text-muted-foreground">—</span>
                            )
                        }
                    >
                        <Select
                            value={member.role ?? "none"}
                            onValueChange={(value) =>
                                onPatch({
                                    role: value === "none" ? null : (value as ForecastRoleDTO),
                                    // Clearing a non-mirror role drops any stale mirror source.
                                    ...(value !== "VIAL" ? { mirror_source_fg_slug: null } : {}),
                                })
                            }
                        >
                            <SelectTrigger className="h-8 w-full text-xs">
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="none">—</SelectItem>
                                {FORECAST_ROLE.map((role) => (
                                    <SelectItem key={role} value={role} className="text-xs">
                                        {FORECAST_ROLE_LABEL[role]}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </Can>
                </div>

                {/* Mirror source — only relevant for VIAL role */}
                {member.role === "VIAL" && (
                    <div className="space-y-1">
                        <Label className={FIELD_LABEL}>Sumber Mirror</Label>
                        <Can
                            perm={PERMISSIONS.forecast.settingsManage}
                            fallback={
                                <span className="text-xs text-muted-foreground">
                                    {member.mirror_source_fg_slug
                                        ? mirrorLabel(member.mirror_source_fg_slug)
                                        : "—"}
                                </span>
                            }
                        >
                            <Select
                                value={member.mirror_source_fg_slug ?? "none"}
                                onValueChange={(value) =>
                                    onPatch({ mirror_source_fg_slug: value === "none" ? null : value })
                                }
                            >
                                <SelectTrigger className="h-8 w-full text-xs">
                                    <SelectValue placeholder="Pilih sumber" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="none">—</SelectItem>
                                    {mirrorCandidates.map((m) => (
                                        <SelectItem key={m.fg_slug} value={m.fg_slug} className="text-xs">
                                            {m.fg_name}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </Can>
                    </div>
                )}

                {/* ACUAN */}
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
                                value={formatNumber(member.reference_distribution_percentage)}
                                onChange={(e) =>
                                    onPatch({
                                        reference_distribution_percentage: toNullableNumber(e.target.value),
                                    })
                                }
                                className="h-8 text-xs"
                                aria-label={`ACUAN ${member.fg_name}`}
                            />
                            <InputGroupAddon align="inline-end">%</InputGroupAddon>
                        </InputGroup>
                    </Can>
                </div>

                {/* EDAR */}
                <div className="space-y-1">
                    <Label className={FIELD_LABEL}>EDAR (%)</Label>
                    <Can
                        perm={PERMISSIONS.forecast.edarManage}
                        fallback={
                            <span className="text-xs text-muted-foreground">
                                EDAR: {member.distribution_percentage}%
                            </span>
                        }
                    >
                        <InputGroup>
                            <InputGroupInput
                                type="number"
                                min={0}
                                max={200}
                                step={0.01}
                                value={edar}
                                onChange={(e) => patchRequiredPercentage(e.target.value, "distribution_percentage")}
                                className="h-8 text-xs"
                                aria-label={`EDAR ${member.fg_name}`}
                            />
                            <InputGroupAddon align="inline-end">%</InputGroupAddon>
                        </InputGroup>
                    </Can>
                </div>

                {/* SAFETY */}
                <div className="space-y-1">
                    <Label className={FIELD_LABEL}>SAFETY (%)</Label>
                    <Can
                        perm={PERMISSIONS.forecast.settingsManage}
                        fallback={
                            <span className="text-xs text-muted-foreground">
                                SAFETY: {member.safety_percentage}%
                            </span>
                        }
                    >
                        <InputGroup>
                            <InputGroupInput
                                type="number"
                                min={0}
                                max={200}
                                step={0.01}
                                value={safety}
                                onChange={(e) => patchRequiredPercentage(e.target.value, "safety_percentage")}
                                className="h-8 text-xs"
                                aria-label={`SAFETY ${member.fg_name}`}
                            />
                            <InputGroupAddon align="inline-end">%</InputGroupAddon>
                        </InputGroup>
                    </Can>
                </div>
            </div>
        </div>
    );
}
