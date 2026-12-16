import { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SelectFilter, type Option } from "@/components/ui/form/select";
import { Input } from "@/components/ui/input";
import { MAX_PRODEV_MEMBERS } from "@erp/shared/prodev/prodev.fields";
import type { ResponseProdevReferenceMemberDTO } from "@erp/shared/prodev/options.schema";
import { newFgMember, type ProjectionFormMember } from "@/features/prodev/projection-form.schema";
import { referenceOptionLabel } from "./reference-label";

interface Props {
    referenceMembers: readonly ResponseProdevReferenceMemberDTO[];
    /** The 20 FG cap is reached: no row can be added (BR25, AC31). */
    full: boolean;
    onAdd: (member: ProjectionFormMember) => void;
}

/** "+ Tambah FG baru": a new FG item with the SKU the user types and the reference FG item the user picks (BR2, BR4). */
export function AddFgRow({ referenceMembers, full, onAdd }: Props) {
    const [sku, setSku] = useState("");
    const [referenceItemId, setReferenceItemId] = useState("");

    const referenceOptions: Option[] = referenceMembers.map((member) => ({
        value: member.item_id,
        label: referenceOptionLabel(member),
    }));
    const reference = referenceMembers.find((member) => member.item_id === referenceItemId);
    const canAdd = !full && sku.trim() !== "" && reference !== undefined;

    const add = () => {
        if (!canAdd || !reference) return;
        onAdd(
            newFgMember(sku, {
                item_id: reference.item_id,
                sku: reference.sku,
                name: reference.name,
                role: reference.role,
                size: reference.size ?? null,
            }),
        );
        setSku("");
        setReferenceItemId("");
    };

    return (
        <div className="flex flex-col gap-2 rounded-md border border-dashed border-border p-3">
            <div className="flex flex-col gap-2 md:flex-row md:items-center">
                <Input
                    value={sku}
                    aria-label="SKU FG baru tambahan"
                    placeholder="SKU FG baru"
                    maxLength={100}
                    disabled={full}
                    className="h-9 md:max-w-56"
                    onChange={(event) => setSku(event.target.value)}
                />
                <SelectFilter
                    value={referenceItemId}
                    options={referenceOptions}
                    placeholder="FG referensi"
                    aria-label="FG referensi untuk FG baru tambahan"
                    disabled={full}
                    canSearching
                    onChange={(value) => setReferenceItemId(String(value))}
                />
                <Button type="button" size="sm" variant="outline" className="shrink-0" disabled={!canAdd} onClick={add}>
                    <Plus className="mr-1 size-4" aria-hidden="true" /> Tambah FG baru
                </Button>
            </div>
            {full && <p className="text-xs text-muted-foreground">{`Maksimal ${MAX_PRODEV_MEMBERS} FG per Proyeksi.`}</p>}
        </div>
    );
}
