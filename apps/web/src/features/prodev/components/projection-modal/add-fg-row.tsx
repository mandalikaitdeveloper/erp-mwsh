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

/** "+ Tambah FG baru": a new FG with the code the user types and the reference FG the user picks (BR1, BR2, BR24). */
export function AddFgRow({ referenceMembers, full, onAdd }: Props) {
    const [code, setCode] = useState("");
    const [referenceSlug, setReferenceSlug] = useState("");

    const referenceOptions: Option[] = referenceMembers.map((member) => ({
        value: member.fg_slug,
        label: referenceOptionLabel(member),
    }));
    const reference = referenceMembers.find((member) => member.fg_slug === referenceSlug);
    const canAdd = !full && code.trim() !== "" && reference !== undefined;

    const add = () => {
        if (!canAdd || !reference) return;
        onAdd(newFgMember(code, { fg_slug: reference.fg_slug, fg_code: reference.fg_code, fg_name: reference.fg_name, role: reference.role }));
        setCode("");
        setReferenceSlug("");
    };

    return (
        <div className="flex flex-col gap-2 rounded-md border border-dashed border-border p-3">
            <div className="flex flex-col gap-2 md:flex-row md:items-center">
                <Input
                    value={code}
                    aria-label="Kode FG baru tambahan"
                    placeholder="Kode FG baru"
                    maxLength={100}
                    disabled={full}
                    className="h-9 md:max-w-56"
                    onChange={(event) => setCode(event.target.value)}
                />
                <SelectFilter
                    value={referenceSlug}
                    options={referenceOptions}
                    placeholder="FG referensi"
                    aria-label="FG referensi untuk FG baru tambahan"
                    disabled={full}
                    canSearching
                    onChange={(value) => setReferenceSlug(String(value))}
                />
                <Button type="button" size="sm" variant="outline" className="shrink-0" disabled={!canAdd} onClick={add}>
                    <Plus className="mr-1 size-4" aria-hidden="true" /> Tambah FG baru
                </Button>
            </div>
            {full && <p className="text-xs text-muted-foreground">{`Maksimal ${MAX_PRODEV_MEMBERS} FG per Proyeksi.`}</p>}
        </div>
    );
}
