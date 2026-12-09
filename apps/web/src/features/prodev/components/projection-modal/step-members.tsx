import { useRef } from "react";
import { useFieldArray, useFormContext, useWatch } from "react-hook-form";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Option } from "@/components/ui/form/select";
import { StatusPill } from "@/components/ui/status-pill";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { FORECAST_ROLE_LABEL } from "@erp/shared";
import { MAX_PRODEV_MEMBERS } from "@erp/shared/prodev/prodev.fields";
import type { ResponseProdevReferenceMemberDTO } from "@erp/shared/prodev/options.schema";
import { PRODEV_ADOPTED_GROUP_BADGE, PRODEV_CREATED_FG_BADGE } from "@/features/prodev/prodev.labels";
import {
    isUnsavedNewFg,
    membersRootMessages,
    type ProjectionFormMember,
    type ProjectionFormValues,
} from "@/features/prodev/projection-form.schema";
import { useProdevReferenceMembers } from "@/features/prodev/use.option";
import { AddFgRow } from "./add-fg-row";
import { ConfirmOnDemand, type ConfirmOnDemandHandle } from "./confirm-on-demand";
import { referenceOptionLabel } from "./reference-label";
import { RowCheckbox, RowInput, RowSelect } from "./row-fields";

const DIRTY = { shouldDirty: true } as const;

interface RowProps {
    index: number;
    member: ProjectionFormMember;
    groupName: string;
    /** The 20 FG cap is reached: a skipped row cannot take part (AC31). */
    full: boolean;
    referenceMembers: readonly ResponseProdevReferenceMemberDTO[];
    onRemove: () => void;
}

/** The new FG cell: a code input for a new FG, or the read-only code of a saved or adopted FG (BR24–BR26). */
function NewFgCell({ index, member, groupName }: Pick<RowProps, "index" | "member" | "groupName">) {
    const { control, setValue } = useFormContext<ProjectionFormValues>();

    if (isUnsavedNewFg(member)) {
        return (
            <div className="flex flex-col gap-1">
                <RowInput
                    name={`members.${index}.fg_code`}
                    control={control}
                    ariaLabel={`Kode FG baru baris ${index + 1}`}
                    placeholder="Kode FG baru"
                    maxLength={100}
                    onEdit={() => setValue(`members.${index}.code_edited`, true, DIRTY)}
                />
                <span className="text-xs text-muted-foreground">{`Baru · ${groupName}`}</span>
            </div>
        );
    }
    if (member.kind === "NEW_FG") {
        return (
            <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-medium tabular-nums">{member.fg_code ?? member.fg_name}</span>
                <StatusPill className={PRODEV_CREATED_FG_BADGE.className}>{PRODEV_CREATED_FG_BADGE.label}</StatusPill>
            </div>
        );
    }
    return (
        <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-medium">{referenceOptionLabel(member)}</span>
            <StatusPill className={PRODEV_ADOPTED_GROUP_BADGE.className}>{PRODEV_ADOPTED_GROUP_BADGE.label}</StatusPill>
        </div>
    );
}

function MemberRow({ index, member, groupName, full, referenceMembers, onRemove }: RowProps) {
    const { control, setValue, trigger } = useFormContext<ProjectionFormValues>();
    const confirmRef = useRef<ConfirmOnDemandHandle>(null);
    const pendingReference = useRef("");

    // An adopted FG may change its reference FG; a manual new FG picks one (BR1, AC29).
    const referenceEditable = member.kind === "ADOPTED" || member.is_manual;
    const referenceOptions: Option[] = referenceMembers.map((reference) => ({
        value: reference.fg_slug,
        label: referenceOptionLabel(reference),
    }));
    // The saved reference FG may have left the reference group.
    if (member.reference_fg_slug && !referenceMembers.some((reference) => reference.fg_slug === member.reference_fg_slug)) {
        referenceOptions.unshift({
            value: member.reference_fg_slug,
            label: referenceOptionLabel({ fg_code: member.reference_fg_code, fg_name: member.reference_fg_name }),
        });
    }

    const applyReference = (slug: string) => {
        const reference = referenceMembers.find((item) => item.fg_slug === slug);
        if (!reference) return false;
        setValue(`members.${index}.reference_fg_code`, reference.fg_code, DIRTY);
        setValue(`members.${index}.reference_fg_name`, reference.fg_name, DIRTY);
        setValue(`members.${index}.bom_copied_from`, null, DIRTY);
        // A new FG takes the role of its reference row; an adopted FG keeps its own (BR23).
        if (member.kind === "NEW_FG") setValue(`members.${index}.role`, reference.role, DIRTY);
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
        setValue(`members.${index}.reference_fg_slug`, slug, { ...DIRTY, shouldValidate: true });
        setValue(`members.${index}.bom`, [], DIRTY);
    };

    return (
        <TableRow data-testid={`member-row-${index}`}>
            <TableCell className="align-top">
                {referenceEditable ? (
                    <RowSelect
                        name={`members.${index}.reference_fg_slug`}
                        control={control}
                        options={referenceOptions}
                        ariaLabel={`FG referensi baris ${index + 1}`}
                        placeholder="Pilih FG referensi"
                        onPick={pickReference}
                    />
                ) : (
                    <div className="flex flex-col">
                        {member.reference_fg_code && (
                            <span className="text-xs tabular-nums text-muted-foreground">{member.reference_fg_code}</span>
                        )}
                        <span className="text-sm font-medium">{member.reference_fg_name}</span>
                    </div>
                )}
                {member.is_extra && <StatusPill className="mt-1 border-info/25 bg-info/10 text-info">Tambahan</StatusPill>}
                {member.is_manual && <StatusPill className="mt-1 border-warning/25 bg-warning/10 text-warning">Manual</StatusPill>}
            </TableCell>
            <TableCell className="align-top text-xs text-muted-foreground">{member.role ? FORECAST_ROLE_LABEL[member.role] : "—"}</TableCell>
            <TableCell className="align-top">
                <NewFgCell index={index} member={member} groupName={groupName} />
            </TableCell>
            <TableCell className="align-top">
                {/* An adopted FG cannot leave (BR25); a skipped row cannot join at 20 FG (AC31). */}
                <RowCheckbox
                    name={`members.${index}.included`}
                    control={control}
                    ariaLabel={`Ikut baris ${index + 1}`}
                    disabled={member.kind === "ADOPTED" || (!member.included && full)}
                    onToggle={() => void trigger(`members.${index}.fg_code`)}
                />
            </TableCell>
            <TableCell className="align-top">
                {member.is_manual && (
                    <Button type="button" size="icon" variant="ghost" aria-label={`Hapus baris ${index + 1}`} onClick={onRemove}>
                        <Trash2 className="size-4 text-destructive" aria-hidden="true" />
                    </Button>
                )}
                {referenceEditable && (
                    <ConfirmOnDemand
                        handleRef={confirmRef}
                        title="Ganti FG referensi?"
                        description="BOM baris ini akan dikosongkan, lalu disalin ulang dari FG referensi yang baru."
                        confirmLabel="Ganti"
                        variant="destructive"
                        onConfirm={confirmReference}
                    />
                )}
            </TableCell>
        </TableRow>
    );
}

/**
 * Step 2: one row per reference member, as a new FG with a code or an FG of the adopted group, the
 * "n/20 FG" count, and "Tambah FG baru" (BR1, BR24, BR25).
 */
export function StepMembers() {
    const { control, getValues } = useFormContext<ProjectionFormValues>();
    const { fields, append, remove } = useFieldArray({ control, name: "members" });
    const members = useWatch({ control, name: "members" });
    const [groupMode, groupName, adoptGroupName, referenceGroupId] = useWatch({
        control,
        name: ["group_mode", "group_name", "adopt_group_name", "reference_group_id"],
    });
    const { data } = useProdevReferenceMembers(referenceGroupId || undefined);
    const referenceMembers = data?.items ?? [];

    const taking = members.filter((member) => member.included).length;
    const full = taking >= MAX_PRODEV_MEMBERS;
    const rootMessages = membersRootMessages(getValues());
    const shownGroupName = (groupMode === "ADOPT" ? adoptGroupName : groupName).trim();

    return (
        <div className="flex flex-col gap-3">
            <p aria-live="polite" className="text-sm font-semibold tabular-nums">{`${taking}/${MAX_PRODEV_MEMBERS} FG`}</p>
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
                                Grup referensi belum punya FG. Tambah FG baru di bawah.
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
                                    groupName={shownGroupName}
                                    full={full}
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
            <AddFgRow referenceMembers={referenceMembers} full={full} onAdd={(member) => append(member)} />
        </div>
    );
}
