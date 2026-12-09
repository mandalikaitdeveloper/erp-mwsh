import { useState } from "react";
import { useFormContext, useWatch } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { InputForm } from "@/components/ui/form/input";
import { SelectForm, type Option } from "@/components/ui/form/select";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusPill } from "@/components/ui/status-pill";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatNumber } from "@/lib/utils";
import { FORECAST_ROLE_LABEL, GENDER } from "@erp/shared";
import { PRODEV_GENDER_LABELS } from "@/features/prodev/prodev.labels";
import { defaultGender, type ProjectionFormValues } from "@/features/prodev/projection-form.schema";
import {
    useProdevAdoptableGroups,
    useProdevReferenceGroups,
    useProdevReferenceMembers,
    useProdevReferenceMembersLoader,
} from "@/features/prodev/use.option";

const DIRTY = { shouldDirty: true } as const;

const GENDER_OPTIONS: Option[] = GENDER.map((gender) => ({ value: gender, label: PRODEV_GENDER_LABELS[gender] }));

const GROUP_MODES = [
    { value: "NEW", label: "Buat grup baru" },
    { value: "ADOPT", label: "Pakai grup New Launching yang sudah ada" },
] as const;

interface Props {
    referenceGroupName: string;
    onReferenceGroupName: (name: string) => void;
    /** An edit keeps the group mode and the adopted group (api.md → PUT). */
    editing: boolean;
}

function ReferenceMembersPreview({ groupId }: { groupId: string }) {
    const { data, isLoading, isError, refetch } = useProdevReferenceMembers(groupId);

    if (isLoading) return <Skeleton className="h-24 w-full" aria-busy="true" />;
    if (isError) {
        return (
            <div role="alert" className="flex items-center gap-2 text-sm text-destructive">
                FG referensi gagal dimuat.
                <Button type="button" size="sm" variant="outline" onClick={() => void refetch()}>
                    Coba lagi
                </Button>
            </div>
        );
    }
    const members = data?.items ?? [];
    if (members.length === 0) return <p className="text-sm text-muted-foreground">Grup referensi belum punya FG.</p>;

    const months = members[0]?.sales.length ?? 0;
    return (
        <Table>
            <TableHeader>
                <TableRow>
                    <TableHead>Kode</TableHead>
                    <TableHead>FG referensi</TableHead>
                    <TableHead>Role</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">{`Penjualan ${months} bln`}</TableHead>
                </TableRow>
            </TableHeader>
            <TableBody>
                {members.map((member) => (
                    <TableRow key={member.fg_slug}>
                        <TableCell className="text-xs tabular-nums text-muted-foreground">{member.fg_code ?? "—"}</TableCell>
                        <TableCell className="text-sm font-medium">{member.fg_name}</TableCell>
                        <TableCell className="text-xs text-muted-foreground">{member.role ? FORECAST_ROLE_LABEL[member.role] : "—"}</TableCell>
                        <TableCell>
                            <StatusPill className="border-border bg-muted text-muted-foreground">{member.status}</StatusPill>
                        </TableCell>
                        <TableCell className="text-right text-sm tabular-nums">
                            {formatNumber(member.sales.reduce((total, month) => total + month.qty, 0))}
                        </TableCell>
                    </TableRow>
                ))}
            </TableBody>
        </Table>
    );
}

/** Group mode as a radio group of buttons; `src/components/ui/` has no radio primitive. */
function GroupModeRadio({ disabled }: { disabled: boolean }) {
    const { control, setValue } = useFormContext<ProjectionFormValues>();
    const mode = useWatch({ control, name: "group_mode" });
    return (
        <div className="flex flex-col gap-1.5">
            <span id="group-mode-label" className="text-[10px] font-extrabold uppercase text-muted-foreground">
                Grup
            </span>
            <div role="radiogroup" aria-labelledby="group-mode-label" className="flex flex-wrap gap-2">
                {GROUP_MODES.map((option) => (
                    <Button
                        key={option.value}
                        type="button"
                        size="sm"
                        role="radio"
                        aria-checked={mode === option.value}
                        variant={mode === option.value ? "default" : "outline"}
                        disabled={disabled}
                        onClick={() => setValue("group_mode", option.value, { ...DIRTY, shouldValidate: true })}
                    >
                        {option.label}
                    </Button>
                ))}
            </div>
        </div>
    );
}

/** Adoption mode: the adoptable groups (BR25) and the default abbreviation of the picked group (AC24). */
function AdoptGroupFields({ disabled }: { disabled: boolean }) {
    const { control, setValue, getValues, formState } = useFormContext<ProjectionFormValues>();
    const [search, setSearch] = useState("");
    const { data, isLoading, isError, refetch } = useProdevAdoptableGroups(search, !disabled);
    const items = data?.items ?? [];

    const fetched: Option[] = items.map((group) => ({ value: group.id, label: `${group.name} · ${group.member_count} FG` }));
    // An edit shows the saved group; it is in use, so the list never has it.
    const savedId = getValues("adopt_group_id");
    const options =
        savedId && !fetched.some((option) => option.value === savedId)
            ? [{ value: savedId, label: getValues("adopt_group_name") }, ...fetched]
            : fetched;

    const pickGroup = (id: string) => {
        const picked = items.find((group) => group.id === id);
        if (!picked) return;
        setValue("adopt_group_name", picked.name, DIRTY);
        setValue("abbreviation", picked.default_abbreviation ?? "", { ...DIRTY, shouldValidate: true });
    };

    return (
        <>
            <SelectForm
                name="adopt_group_id"
                control={control}
                label="Grup New Launching"
                placeholder="Pilih grup New Launching"
                options={options}
                isLoading={isLoading}
                disabled={disabled}
                canSearching
                required
                error={formState.errors.adopt_group_id}
                onSearchChange={setSearch}
                onValueChange={pickGroup}
            />
            {isError && (
                <div role="alert" className="flex items-center gap-2 text-sm text-destructive">
                    Grup New Launching gagal dimuat.
                    <Button type="button" size="sm" variant="outline" onClick={() => void refetch()}>
                        Coba lagi
                    </Button>
                </div>
            )}
            {!disabled && !isLoading && !isError && search === "" && items.length === 0 && (
                <p className="text-sm text-muted-foreground">Belum ada grup New Launching yang bisa dipakai.</p>
            )}
        </>
    );
}

/** Step 1: the group mode, the group fields, the reference group, and a read-only preview of its members (BR1, BR25). */
export function StepGroup({ referenceGroupName, onReferenceGroupName, editing }: Props) {
    const { control, formState, getValues, setValue } = useFormContext<ProjectionFormValues>();
    const [search, setSearch] = useState("");
    const { data, isLoading } = useProdevReferenceGroups(search);
    const loadReferenceMembers = useProdevReferenceMembersLoader();
    const mode = useWatch({ control, name: "group_mode" });
    const groupId = useWatch({ control, name: "reference_group_id" });

    const fetched: Option[] = (data?.items ?? []).map((group) => ({
        value: group.id,
        label: group.name,
        description: `${group.member_count} FG`,
    }));
    // The saved group may be outside the first page of the search result.
    const options =
        groupId && referenceGroupName && !fetched.some((option) => option.value === groupId)
            ? [{ value: groupId, label: referenceGroupName }, ...fetched]
            : fetched;

    // The gender of most reference members, until the user picks one (BR24). A later pick or group wins.
    const applyDefaultGender = async (id: string) => {
        try {
            const members = await loadReferenceMembers(id);
            if (getValues("gender_picked") || getValues("reference_group_id") !== id) return;
            setValue("gender", defaultGender(members.map((member) => member.gender)), { ...DIRTY, shouldValidate: true });
        } catch {
            // The preview shows the load error with a retry; the gender keeps its value.
        }
    };

    return (
        <div className="flex flex-col gap-4">
            <GroupModeRadio disabled={editing} />
            {mode === "NEW" ? (
                <InputForm
                    name="group_name"
                    control={control}
                    label="Nama grup baru"
                    placeholder="Contoh: Aurora"
                    maxLength={100}
                    required
                    error={formState.errors.group_name}
                />
            ) : (
                <AdoptGroupFields disabled={editing} />
            )}
            <div className="grid gap-4 md:grid-cols-2">
                <InputForm
                    name="abbreviation"
                    control={control}
                    label="Singkatan kode"
                    placeholder="Contoh: MAG"
                    maxLength={100}
                    required
                    error={formState.errors.abbreviation}
                />
                <SelectForm
                    name="gender"
                    control={control}
                    label={mode === "NEW" ? "Gender" : "Gender FG baru"}
                    placeholder="Pilih gender"
                    options={GENDER_OPTIONS}
                    required
                    error={formState.errors.gender}
                    onValueChange={() => setValue("gender_picked", true, DIRTY)}
                />
            </div>
            <SelectForm
                name="reference_group_id"
                control={control}
                label="Grup referensi"
                placeholder="Pilih grup referensi"
                options={options}
                isLoading={isLoading}
                canSearching
                required
                error={formState.errors.reference_group_id}
                onSearchChange={setSearch}
                onValueChange={(id) => {
                    const picked = options.find((option) => String(option.value) === id);
                    if (picked) onReferenceGroupName(picked.label);
                    void applyDefaultGender(id);
                }}
            />
            {groupId && (
                <section aria-label="FG di grup referensi" className="flex flex-col gap-2">
                    <h3 className="text-[10px] font-extrabold uppercase text-muted-foreground">FG di grup referensi</h3>
                    <ReferenceMembersPreview groupId={groupId} />
                </section>
            )}
        </div>
    );
}
