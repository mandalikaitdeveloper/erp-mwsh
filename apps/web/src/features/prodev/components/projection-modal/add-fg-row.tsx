import { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SelectFilter, type Option } from "@/components/ui/form/select";
import type { ResponseProdevReferenceMemberDTO } from "@erp/shared/prodev/options.schema";
import { manualMember, type ProjectionFormMember } from "../../projection-form.schema";
import { useProdevFgOptions } from "../../use.option";

interface Props {
    /** FG that already sit in a row. They are not offered again. */
    usedFgSlugs: ReadonlySet<string>;
    referenceMembers: readonly ResponseProdevReferenceMemberDTO[];
    onAdd: (member: ProjectionFormMember) => void;
}

/** "+ Tambah FG": any `NEW_LAUNCHING` FG that is not in a row yet, with the reference FG the user picks (BR1, BR2). */
export function AddFgRow({ usedFgSlugs, referenceMembers, onAdd }: Props) {
    const [search, setSearch] = useState("");
    const [fgSlug, setFgSlug] = useState("");
    const [referenceSlug, setReferenceSlug] = useState("");
    const { data, isLoading } = useProdevFgOptions(search);

    const fgItems = (data?.items ?? []).filter((fg) => !usedFgSlugs.has(fg.fg_slug));
    const fgOptions: Option[] = fgItems.map((fg) => ({
        value: fg.fg_slug,
        label: fg.fg_code ? `${fg.fg_name} · ${fg.fg_code}` : fg.fg_name,
    }));
    const referenceOptions: Option[] = referenceMembers.map((member) => ({
        value: member.fg_slug,
        label: member.fg_name,
    }));

    const fg = fgItems.find((item) => item.fg_slug === fgSlug);
    const reference = referenceMembers.find((member) => member.fg_slug === referenceSlug);

    const add = () => {
        if (!fg || !reference) return;
        onAdd(
            manualMember(fg, {
                fg_slug: reference.fg_slug,
                fg_code: reference.fg_code,
                fg_name: reference.fg_name,
                role: reference.role,
            }),
        );
        setFgSlug("");
        setReferenceSlug("");
    };

    return (
        <div className="flex flex-col gap-2 rounded-md border border-dashed border-border p-3 md:flex-row md:items-center">
            <SelectFilter
                value={fgSlug}
                options={fgOptions}
                placeholder="FG baru lain"
                aria-label="FG baru tambahan"
                isLoading={isLoading}
                canSearching
                onSearchChange={setSearch}
                onChange={(value) => setFgSlug(String(value))}
            />
            <SelectFilter
                value={referenceSlug}
                options={referenceOptions}
                placeholder="FG referensi"
                aria-label="FG referensi untuk FG tambahan"
                canSearching
                onChange={(value) => setReferenceSlug(String(value))}
            />
            <Button type="button" size="sm" variant="outline" className="shrink-0" disabled={!fg || !reference} onClick={add}>
                <Plus className="mr-1 size-4" aria-hidden="true" /> Tambah FG
            </Button>
        </div>
    );
}
