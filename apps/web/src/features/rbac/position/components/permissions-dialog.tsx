import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { AlertTriangle } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { currentUserAtom } from "@/features/auth/auth.store";
import { usePermissionCatalog } from "@/features/rbac/permission/use.permission";
import { positionQueries } from "../position.queries";
import { useFormPosition } from "../use.position";
import type { ResponsePositionDTO } from "../position.schema";

export function PermissionsDialog({ open, onOpenChange, position }: {
    open: boolean;
    onOpenChange: (v: boolean) => void;
    position: ResponsePositionDTO | null;
}) {
    const { grouped, all, isLoading } = usePermissionCatalog();
    const { updatePermissions } = useFormPosition();
    const [selected, setSelected] = useState<Set<string>>(new Set());

    // Seed from a FRESH detail fetch (the list cache can be up to 60s stale).
    const { data: fresh, isLoading: detailLoading } = useQuery({
        ...positionQueries.detail(position?.id ?? ""),
        enabled: open && !!position,
    });
    useEffect(() => {
        if (open && fresh) setSelected(new Set(fresh.permissions));
    }, [open, fresh]);

    // Self-lockout guard: AuthUser.role is the user's own position slug.
    const currentUser = useAtomValue(currentUserAtom);
    const isOwnPosition = !!position && currentUser?.role === position.slug;

    const toggle = (key: string) =>
        setSelected((prev) => {
            const next = new Set(prev);
            if (next.has(key)) next.delete(key); else next.add(key);
            return next;
        });

    const toggleGroup = (keys: string[], allOn: boolean) =>
        setSelected((prev) => {
            const next = new Set(prev);
            keys.forEach((k) => (allOn ? next.delete(k) : next.add(k)));
            return next;
        });

    const allKeys = useMemo(() => all.map((p) => p.key), [all]);
    const allSelected = allKeys.length > 0 && allKeys.every((k) => selected.has(k));

    const onSave = () => {
        if (!position) return;
        updatePermissions.mutate(
            { id: position.id, body: { permissions: Array.from(selected) } },
            { onSuccess: () => onOpenChange(false) },
        );
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-2xl max-h-[85vh] flex flex-col">
                <DialogHeader>
                    <DialogTitle>
                        Hak Akses — {position?.name}
                        {position?.is_system && (
                            <span className="ml-2 px-1.5 py-0.5 rounded text-[10px] font-bold bg-warning/10 text-warning border border-warning/25">
                                SISTEM
                            </span>
                        )}
                    </DialogTitle>
                </DialogHeader>

                {isOwnPosition && (
                    <div className="flex items-start gap-2 rounded-md border border-warning/25 bg-warning/10 p-2.5 text-xs text-warning">
                        <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                        <span>
                            Ini adalah posisi Anda sendiri. Mengurangi hak akses (mis. <span className="font-mono">system:position:manage</span>) dapat mengunci akses Anda ke halaman ini.
                        </span>
                    </div>
                )}

                <div className="flex items-center justify-between border-b border-border pb-2">
                    <span className="text-xs text-muted-foreground">
                        {selected.size} dari {allKeys.length} permission dipilih
                    </span>
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-7 text-xs"
                        onClick={() => toggleGroup(allKeys, allSelected)}
                    >
                        {allSelected ? "Kosongkan semua" : "Pilih semua"}
                    </Button>
                </div>

                <div className="flex-1 overflow-y-auto pr-1 flex flex-col gap-4 py-2">
                    {isLoading || detailLoading ? (
                        <p className="text-sm text-muted-foreground">Memuat katalog permission...</p>
                    ) : (
                        grouped.map((g) => {
                            const keys = g.items.map((i) => i.key);
                            const groupAllOn = keys.every((k) => selected.has(k));
                            return (
                                <div key={g.module} className="rounded-md border border-border p-3">
                                    <div className="flex items-center justify-between mb-2">
                                        <span className="text-[10px] font-extrabold uppercase tracking-wide text-primary">
                                            {g.module}
                                        </span>
                                        <button
                                            type="button"
                                            className="text-[10px] font-bold text-muted-foreground hover:text-foreground"
                                            onClick={() => toggleGroup(keys, groupAllOn)}
                                        >
                                            {groupAllOn ? "− semua" : "+ semua"}
                                        </button>
                                    </div>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                                        {g.items.map((p) => (
                                            <label key={p.key} className="flex items-start gap-2 text-xs cursor-pointer">
                                                <Checkbox
                                                    checked={selected.has(p.key)}
                                                    onCheckedChange={() => toggle(p.key)}
                                                    className="mt-0.5"
                                                />
                                                <span>
                                                    <span className="font-medium">{p.description}</span>
                                                    <span className="block font-mono text-[9px] text-muted-foreground">{p.key}</span>
                                                </span>
                                            </label>
                                        ))}
                                    </div>
                                </div>
                            );
                        })
                    )}
                </div>

                <DialogFooter className="gap-2 sm:gap-0 border-t border-border pt-3">
                    <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>Batal</Button>
                    <Button
                        size="sm"
                        className="font-bold bg-primary text-primary-foreground"
                        onClick={onSave}
                        disabled={updatePermissions.isPending}
                    >
                        {updatePermissions.isPending ? "Menyimpan..." : "Simpan Hak Akses"}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
