import { useRef, useState } from "react";
import { useFieldArray, useFormContext, useWatch } from "react-hook-form";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Option } from "@/components/ui/form/select";
import { StatusPill } from "@/components/ui/status-pill";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { FORECAST_ROLE_LABEL } from "@erp/shared";
import type { ResponseProdevFgOptionDTO, ResponseProdevReferenceMemberDTO } from "@erp/shared/prodev/options.schema";
import {
    membersRootMessages,
    type ProjectionFormMember,
    type ProjectionFormValues,
} from "../../projection-form.schema";
import { useProdevFgOptions, useProdevReferenceMembers } from "../../use.option";
import { AddFgRow } from "./add-fg-row";
import { ConfirmOnDemand, type ConfirmOnDemandHandle } from "./confirm-on-demand";
import { RowCheckbox, RowSelect } from "./row-fields";

const DIRTY = { shouldDirty: true } as const;

const fgLabel = (fg: { fg_name: string; fg_code: string | null }) => (fg.fg_code ? `${fg.fg_name} · ${fg.fg_code}` : fg.fg_name);

interface RowProps {
    index: number;
    member: ProjectionFormMember;
    takenElsewhere: ReadonlySet<string>;
    referenceMembers: readonly ResponseProdevReferenceMemberDTO[];
    onRemove: () => void;
}

function MemberRow({ index, member, takenElsewhere, referenceMembers, onRemove }: RowProps) {
    const { control, setValue, trigger } = useFormContext<ProjectionFormValues>();
    const [search, setSearch] = useState("");
    const { data, isLoading } = useProdevFgOptions(search);
    const confirmRef = useRef<ConfirmOnDemandHandle>(null);
    const pendingReference = useRef("");

    const items: ResponseProdevFgOptionDTO[] = data?.items ?? [];
    const fgOptions: Option[] = items.map((fg) => ({
        value: fg.fg_slug,
        label: fgLabel(fg),
        disabled: takenElsewhere.has(fg.fg_slug),
        description: takenElsewhere.has(fg.fg_slug) ? "Dipakai di baris lain" : undefined,
    }));
    // The picked FG may be outside the first page of the search result.
    if (member.fg_slug && !items.some((fg) => fg.fg_slug === member.fg_slug)) {
        fgOptions.unshift({ value: member.fg_slug, label: fgLabel(member) });
    }
    const referenceOptions: Option[] = referenceMembers.map((reference) => ({
        value: reference.fg_slug,
        label: reference.fg_name,
    }));

    const pickFg = (slug: string) => {
        const fg = items.find((item) => item.fg_slug === slug);
        if (!fg) return false;
        setValue(`members.${index}.fg_code`, fg.fg_code, DIRTY);
        setValue(`members.${index}.fg_name`, fg.fg_name, DIRTY);
        setValue(`members.${index}.included`, true, DIRTY);
        if (member.is_manual) setValue(`members.${index}.role`, fg.suggested_role, DIRTY);
    };

    const applyReference = (slug: string) => {
        const reference = referenceMembers.find((item) => item.fg_slug === slug);
        if (!reference) return false;
        setValue(`members.${index}.reference_fg_code`, reference.fg_code, DIRTY);
        setValue(`members.${index}.reference_fg_name`, reference.fg_name, DIRTY);
        setValue(`members.${index}.bom_copied_from`, null, DIRTY);
    };

    // A changed reference replaces a BOM that has lines only after a confirmation (BR15).
    const pickReference = (slug: string) => {
        if (member.bom.length === 0) return applyReference(slug);
        pendingReference.current = slug;
        confirmRef.current?.open();
        return false;
    };

    const confirmReference = () => {
        const slug = pendingReference.current;
        if (applyReference(slug) === false) return;
        setValue(`members.${index}.reference_fg_slug`, slug, DIRTY);
        setValue(`members.${index}.bom`, [], DIRTY);
    };

    return (
        <TableRow data-testid={`member-row-${index}`}>
            <TableCell className="align-top">
                {member.is_manual ? (
                    <RowSelect
                        name={`members.${index}.reference_fg_slug`}
                        control={control}
                        options={referenceOptions}
                        ariaLabel={`FG referensi baris ${index + 1}`}
                        placeholder="Pilih FG referensi"
                        onPick={pickReference}
                    />
                ) : (
                    <span className="text-sm font-medium">{member.reference_fg_name}</span>
                )}
                {member.is_extra && (
                    <StatusPill className="ml-2 border-info/25 bg-info/10 text-info">Tambahan</StatusPill>
                )}
                {member.is_manual && (
                    <StatusPill className="ml-2 border-warning/25 bg-warning/10 text-warning">Manual</StatusPill>
                )}
            </TableCell>
            <TableCell className="align-top text-xs text-muted-foreground">{member.role ? FORECAST_ROLE_LABEL[member.role] : "—"}</TableCell>
            <TableCell className="align-top">
                <RowSelect
                    name={`members.${index}.fg_slug`}
                    control={control}
                    options={fgOptions}
                    ariaLabel={`FG baru baris ${index + 1}`}
                    placeholder="Pilih FG baru"
                    isLoading={isLoading}
                    onSearchChange={setSearch}
                    onPick={pickFg}
                />
            </TableCell>
            <TableCell className="align-top">
                <RowCheckbox
                    name={`members.${index}.included`}
                    control={control}
                    ariaLabel={`Ikut baris ${index + 1}`}
                    onToggle={() => void trigger(`members.${index}.fg_slug`)}
                />
            </TableCell>
            <TableCell className="align-top">
                {member.is_manual && (
                    <>
                        <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            aria-label={`Hapus baris ${index + 1}`}
                            onClick={onRemove}
                        >
                            <Trash2 className="size-4 text-destructive" aria-hidden="true" />
                        </Button>
                        <ConfirmOnDemand
                            handleRef={confirmRef}
                            title="Ganti FG referensi?"
                            description="BOM baris ini akan dikosongkan, lalu disalin ulang dari FG referensi yang baru."
                            confirmLabel="Ganti"
                            variant="destructive"
                            onConfirm={confirmReference}
                        />
                    </>
                )}
            </TableCell>
        </TableRow>
    );
}

/** Step 2: one row per reference member with its new FG, a skip checkbox, and manual rows (BR1, BR2). */
export function StepMembers() {
    const { control, getValues } = useFormContext<ProjectionFormValues>();
    const { fields, append, remove } = useFieldArray({ control, name: "members" });
    const members = useWatch({ control, name: "members" });
    const referenceGroupId = useWatch({ control, name: "reference_group_id" });
    const { data } = useProdevReferenceMembers(referenceGroupId || undefined);
    const referenceMembers = data?.items ?? [];

    const slugsOf = (skipIndex?: number) =>
        new Set(
            members.flatMap((member, index) =>
                index !== skipIndex && member.included && member.fg_slug ? [member.fg_slug] : [],
            ),
        );
    const rootMessages = membersRootMessages(getValues());

    return (
        <div className="flex flex-col gap-3">
            <Table>
                <TableHeader>
                    <TableRow>
                        <TableHead>FG referensi</TableHead>
                        <TableHead>Role</TableHead>
                        <TableHead>FG baru</TableHead>
                        <TableHead>Ikut</TableHead>
                        <TableHead>
                            <span className="sr-only">Aksi</span>
                        </TableHead>
                    </TableRow>
                </TableHeader>
                <TableBody>
                    {fields.length === 0 ? (
                        <TableRow>
                            <TableCell colSpan={5} className="py-6 text-center text-sm text-muted-foreground">
                                Grup referensi belum punya FG. Tambah FG di bawah.
                            </TableCell>
                        </TableRow>
                    ) : (
                        fields.map((field, index) => {
                            const member = members[index];
                            return member ? (
                                <MemberRow
                                    key={field.id}
                                    index={index}
                                    member={member}
                                    takenElsewhere={slugsOf(index)}
                                    referenceMembers={referenceMembers}
                                    onRemove={() => remove(index)}
                                />
                            ) : null;
                        })
                    )}
                </TableBody>
            </Table>
            {rootMessages.map((message) => (
                <p key={message} role="alert" className="text-xs text-destructive">
                    {message}
                </p>
            ))}
            <AddFgRow usedFgSlugs={slugsOf()} referenceMembers={referenceMembers} onAdd={(member) => append(member)} />
        </div>
    );
}
