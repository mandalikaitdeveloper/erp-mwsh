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

/** The copied data of a new FG item that the server will create (BR3): the group name and the reference size. */
const copiedDataPreview = (groupName: string, referenceSize: number | null): string =>
    referenceSize === null ? `Baru · ${groupName}` : `Baru · ${groupName} · ${referenceSize} ml`;

/** The new FG cell: a SKU input for a new FG item, or the read-only SKU of a saved or adopted FG item (BR3, BR4, BR17). */
function NewFgCell({ index, member, groupName }: Pick<RowProps, "index" | "member" | "groupName">) {
    const { control, setValue } = useFormContext<ProjectionFormValues>();

    if (isUnsavedNewFg(member)) {
        return (
            <div className="flex flex-col gap-1">
                <RowInput
                    name={`members.${index}.sku`}
                    control={control}
                    ariaLabel={`SKU FG baru baris ${index + 1}`}
                    placeholder="SKU FG baru"
                    maxLength={100}
                    onEdit={() => setValue(`members.${index}.sku_edited`, true, DIRTY)}
                />
                <span className="text-xs text-muted-foreground">{copiedDataPreview(groupName, member.reference_size)}</span>
            </div>
        );
    }
    if (member.kind === "NEW_FG") {
        return (
            <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-bold tabular-nums">{member.sku ?? member.name}</span>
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

    // An adopted FG item may change its reference FG item; a manual new FG item picks one (BR2).
    const referenceEditable = member.kind === "ADOPTED" || member.is_manual;
    const referenceOptions: Option[] = referenceMembers.map((reference) => ({
        value: reference.item_id,
        label: referenceOptionLabel(reference),
    }));
    // The saved reference item may have left the reference group.
    if (member.reference_item_id && !referenceMembers.some((reference) => reference.item_id === member.reference_item_id)) {
        referenceOptions.unshift({
            value: member.reference_item_id,
            label: referenceOptionLabel({ sku: member.reference_sku, name: member.reference_name }),
        });
    }

    const applyReference = (itemId: string) => {
        const reference = referenceMembers.find((item) => item.item_id === itemId);
        if (!reference) return false;
        setValue(`members.${index}.reference_sku`, reference.sku, DIRTY);
        setValue(`members.${index}.reference_name`, reference.name, DIRTY);
        setValue(`members.${index}.reference_size`, reference.size ?? null, DIRTY);
        setValue(`members.${index}.bom_copied_from`, null, DIRTY);
        // A new FG item takes the role of its reference row; an adopted FG item keeps its own.
        if (member.kind === "NEW_FG") setValue(`members.${index}.role`, reference.role, DIRTY);
    };

    // A changed reference replaces a BOM that has lines only after a confirmation (BR7).
    const pickReference = (itemId: string) => {
        if (member.bom.length === 0) return applyReference(itemId);
        pendingReference.current = itemId;
        confirmRef.current?.open();
        return false;
    };

    const confirmReference = () => {
        const itemId = pendingReference.current;
        if (applyReference(itemId) === false) return;
        setValue(`members.${index}.reference_item_id`, itemId, { ...DIRTY, shouldValidate: true });
        setValue(`members.${index}.bom`, [], DIRTY);
    };

    return (
        <TableRow data-testid={`member-row-${index}`}>
            <TableCell className="align-top">
                {referenceEditable ? (
                    <RowSelect
                        name={`members.${index}.reference_item_id`}
                        control={control}
                        options={referenceOptions}
                        ariaLabel={`FG referensi baris ${index + 1}`}
                        placeholder="Pilih FG referensi"
                        onPick={pickReference}
                    />
                ) : (
                    <div className="flex flex-col">
                        {member.reference_sku && (
                            <span className="text-xs tabular-nums text-muted-foreground">{member.reference_sku}</span>
                        )}
                        <span className="text-sm font-medium">{member.reference_name}</span>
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
                    onToggle={() => void trigger(`members.${index}.sku`)}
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
 * Step 2: one row per reference item, as a new FG item with a SKU or an FG item of the adopted group, the
 * "n/20 FG" count, and "Tambah FG baru" (BR2, BR4, BR5).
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
                        <TableHead>SKU FG baru</TableHead>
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
