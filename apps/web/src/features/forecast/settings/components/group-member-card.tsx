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
    FORECAST_MEMBER_PERCENTAGE_MAX,
    RequestForecastGroupMemberSchema,
    type ResponseForecastGroupMemberDTO,
} from "@erp/shared/forecast/settings/group.schema";

type GroupMemberPatch = Partial<Omit<z.output<typeof RequestForecastGroupMemberSchema>, "fg_slug">>;

interface GroupMemberCardProps {
    member: ResponseForecastGroupMemberDTO;
    onPatch: (patch: GroupMemberPatch) => void;
    onRemove: (fgSlug: string) => void;
    onValidityChange?: (
        field: "reference_distribution_percentage" | "distribution_percentage" | "safety_percentage",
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


function formatNumber(value: number | null): string {
    return value === null || value === undefined ? "" : String(value);
}

export function GroupMemberCard({ member, onPatch, onRemove, onValidityChange }: GroupMemberCardProps) {
    const [acuan, setAcuan] = useState(formatNumber(member.reference_distribution_percentage));
    const [edar, setEdar] = useState(formatNumber(member.distribution_percentage));
    const [safety, setSafety] = useState(formatNumber(member.safety_percentage));

    useEffect(
        () => setAcuan(formatNumber(member.reference_distribution_percentage)),
        [member.reference_distribution_percentage],
    );
    useEffect(() => setEdar(formatNumber(member.distribution_percentage)), [member.distribution_percentage]);
    useEffect(() => setSafety(formatNumber(member.safety_percentage)), [member.safety_percentage]);

    // ACUAN is nullable: blank is valid and stores null.
    const patchAcuan = (value: string) => {
        setAcuan(value);
        const parsed = Number(value);
        const valid = value === "" ||
            (Number.isFinite(parsed) && parsed >= 0 && parsed <= FORECAST_MEMBER_PERCENTAGE_MAX);
        onValidityChange?.("reference_distribution_percentage", valid);
        if (valid) onPatch({ reference_distribution_percentage: value === "" ? null : parsed });
    };

    const patchRequiredPercentage = (
        value: string,
        field: "distribution_percentage" | "safety_percentage",
    ) => {
        if (field === "distribution_percentage") setEdar(value);
        else setSafety(value);
        const parsed = Number(value);
        const valid = value !== "" && Number.isFinite(parsed) && parsed >= 0 && parsed <= FORECAST_MEMBER_PERCENTAGE_MAX;
        onValidityChange?.(field, valid);
        if (valid) onPatch({ [field]: parsed });
    };

    return (
        <div className="flex flex-col gap-3 rounded-md border border-border bg-card p-3">
            {/* Header: code + name + remove */}
            <div className="flex items-start gap-3">
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    {member.fg_code && (
                        <span className="text-[10px] font-bold text-muted-foreground">{member.fg_code}</span>
                    )}
                    <span className="truncate text-sm font-bold text-foreground">{member.fg_name}</span>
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
                                        {FORECAST_ROLE_LABEL[role]}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </Can>
                </div>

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
                                max={FORECAST_MEMBER_PERCENTAGE_MAX}
                                step={0.01}
                                value={acuan}
                                onChange={(e) => patchAcuan(e.target.value)}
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
                                max={FORECAST_MEMBER_PERCENTAGE_MAX}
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
                                max={FORECAST_MEMBER_PERCENTAGE_MAX}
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
