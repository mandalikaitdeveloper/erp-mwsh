import { useState } from "react";
import { useFormContext } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { InputForm } from "@/components/ui/form/input";
import { SelectForm, type Option } from "@/components/ui/form/select";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusPill } from "@/components/ui/status-pill";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatNumber } from "@/lib/utils";
import { FORECAST_ROLE_LABEL } from "@erp/shared";
import type { ProjectionFormValues } from "../../projection-form.schema";
import { useProdevReferenceGroups, useProdevReferenceMembers } from "../../use.option";

interface Props {
    referenceGroupName: string;
    onReferenceGroupName: (name: string) => void;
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
                    <TableHead>FG referensi</TableHead>
                    <TableHead>Role</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">{`Penjualan ${months} bln`}</TableHead>
                </TableRow>
            </TableHeader>
            <TableBody>
                {members.map((member) => (
                    <TableRow key={member.fg_slug}>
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

/** Step 1: the group name, the reference group, and a read-only preview of its members (BR1). */
export function StepGroup({ referenceGroupName, onReferenceGroupName }: Props) {
    const { control, watch, formState } = useFormContext<ProjectionFormValues>();
    const [search, setSearch] = useState("");
    const { data, isLoading } = useProdevReferenceGroups(search);
    const groupId = watch("reference_group_id");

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

    return (
        <div className="flex flex-col gap-4">
            <InputForm
                name="group_name"
                control={control}
                label="Nama grup baru"
                placeholder="Contoh: Aurora"
                maxLength={100}
                required
                error={formState.errors.group_name}
            />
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
