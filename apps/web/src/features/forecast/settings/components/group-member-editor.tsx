import { useState, useCallback, useEffect, useRef } from "react";
import { z } from "zod";
import { Plus, Loader2 } from "lucide-react";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Search } from "lucide-react";
import { GroupMemberCard } from "./group-member-card";
import { GroupDiagnostics } from "./group-diagnostics";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { useDebounce } from "@/shared/hooks";
import { useItemOptionsQuery } from "@/features/forecast/settings/use.settings";
import type {
    ResponseForecastGroupMemberDTO,
    ResponseForecastDiagnosticDTO,
} from "@erp/shared/forecast/settings/group.schema";
import { RequestForecastGroupMemberSchema } from "@erp/shared/forecast/settings/group.schema";
import type { ResponseForecastItemOptionDTO } from "@erp/shared/forecast/settings/item-option.schema";

interface GroupMemberEditorProps {
    members: ResponseForecastGroupMemberDTO[];
    diagnostics?: ResponseForecastDiagnosticDTO[];
    onChange: (members: ResponseForecastGroupMemberDTO[]) => void;
    onAddMember: (item: ResponseForecastItemOptionDTO) => void;
    onValidityChange?: (valid: boolean) => void;
}

export function GroupMemberEditor({
    members,
    diagnostics = [],
    onChange,
    onAddMember,
    onValidityChange,
}: GroupMemberEditorProps) {
    const [fgSearch, setFgSearch] = useState("");
    const invalidMembersRef = useRef(new Set<string>());
    const debouncedSearch = useDebounce(fgSearch, 500);
    const { data: options, isLoading: optionsLoading } = useItemOptionsQuery({
        page: 1,
        take: 25,
        search: debouncedSearch || undefined,
    });

    const handleRemove = useCallback(
        (itemId: string) => {
            onChange(members.filter((m) => m.item_id !== itemId));
            invalidMembersRef.current = new Set(
                [...invalidMembersRef.current].filter((key) => !key.startsWith(`${itemId}:`)),
            );
            onValidityChange?.(invalidMembersRef.current.size === 0);
        },
        [members, onChange, onValidityChange],
    );

    const handlePatch = useCallback(
        (itemId: string, patch: Partial<Omit<z.output<typeof RequestForecastGroupMemberSchema>, "item_id">>) => {
            onChange(members.map((m) => (m.item_id === itemId ? { ...m, ...patch } : m)));
        },
        [members, onChange],
    );

    const totals = members.reduce(
        (acc, m) => ({
            edar: acc.edar + m.distribution_percentage,
            acuan: acc.acuan + (m.reference_distribution_percentage ?? 0),
        }),
        { edar: 0, acuan: 0 },
    );

    const showResults = fgSearch.trim().length > 0;

    const handleMemberValidity = useCallback((key: string, valid: boolean) => {
        const next = new Set(invalidMembersRef.current);
        if (valid) next.delete(key);
        else next.add(key);
        invalidMembersRef.current = next;
        onValidityChange?.(next.size === 0);
    }, [onValidityChange]);

    useEffect(() => {
        const memberItemIds = new Set(members.map((member) => member.item_id));
        const current = invalidMembersRef.current;
        const next = new Set([...current].filter((key) => memberItemIds.has(key.split(":")[0]!)));
        invalidMembersRef.current = next;
        if (next.size !== current.size) onValidityChange?.(next.size === 0);
    }, [members, onValidityChange]);

    return (
        <div className="flex flex-col gap-4">
            {/* Diagnostics */}
            <GroupDiagnostics diagnostics={diagnostics} members={members} />

            {/* Totals */}
            <div className="flex items-center gap-5 rounded-md border border-border bg-muted/50 p-3">
                <div className="flex items-center gap-2">
                    <span className="text-[10px] font-extrabold uppercase text-muted-foreground">Total EDAR</span>
                    <span className="text-sm font-bold tabular-nums text-foreground">{totals.edar}%</span>
                </div>
                <Separator orientation="vertical" className="h-5" />
                <div className="flex items-center gap-2">
                    <span className="text-[10px] font-extrabold uppercase text-muted-foreground">Total ACUAN</span>
                    <span className="text-sm font-bold tabular-nums text-foreground">{totals.acuan}%</span>
                </div>
            </div>

            {/* Members */}
            <div className="space-y-2">
                {members.map((m) => (
                    <GroupMemberCard
                        key={m.item_id}
                        member={m}
                        onPatch={(patch) => handlePatch(m.item_id, patch)}
                        onRemove={handleRemove}
                        onValidityChange={(field, valid) => handleMemberValidity(`${m.item_id}:${field}`, valid)}
                    />
                ))}
            </div>

            {/* Empty state */}
            {members.length === 0 && (
                <p className="py-4 text-center text-sm text-muted-foreground">
                    Belum ada anggota grup. Cari dan tambah Finish Good.
                </p>
            )}

            {/* FG Search */}
            <Can perm={PERMISSIONS.forecast.settingsManage}>
                <div className="space-y-2">
                    <InputGroup className="bg-card">
                        <InputGroupAddon>
                            <Search className="h-4 w-4 text-muted-foreground" />
                        </InputGroupAddon>
                        <InputGroupInput
                            type="search"
                            aria-label="Cari Finish Good"
                            placeholder="Cari Finish Good..."
                            value={fgSearch}
                            onChange={(e) => setFgSearch(e.target.value)}
                            className="h-9 text-sm"
                        />
                    </InputGroup>

                    {showResults && (
                        <div className="max-h-56 space-y-1 overflow-y-auto rounded-md border border-border bg-card p-1.5">
                            {optionsLoading && (
                                <p className="flex items-center gap-2 px-2 py-2 text-xs text-muted-foreground">
                                    <Loader2 className="size-3.5 animate-spin" />
                                    Mencari...
                                </p>
                            )}
                            {!optionsLoading && (!options || options.length === 0) && (
                                <p className="px-2 py-2 text-xs text-muted-foreground">
                                    Tidak ada Finish Good yang cocok.
                                </p>
                            )}
                            {(options ?? []).map((option) => {
                                const alreadyAdded = members.some((m) => m.item_id === option.item_id);
                                return (
                                    <div
                                        key={option.item_id}
                                        className="flex items-center gap-2 rounded-md px-2 py-1.5 hover:bg-muted/60"
                                    >
                                        <div className="min-w-0 flex-1">
                                            <div className="truncate text-xs font-bold text-foreground">
                                                {option.name}
                                            </div>
                                            <div className="text-[10px] text-muted-foreground">
                                                {option.sku}
                                            </div>
                                        </div>
                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            disabled={alreadyAdded}
                                            onClick={() => onAddMember(option)}
                                            className="h-7 shrink-0 text-xs"
                                        >
                                            <Plus className="mr-1 size-3.5" />
                                            {alreadyAdded ? "Sudah ada" : "Tambah"}
                                        </Button>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>
            </Can>
        </div>
    );
}
