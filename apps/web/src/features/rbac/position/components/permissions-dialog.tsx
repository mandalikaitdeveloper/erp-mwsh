import { useMemo } from "react";
import { useAtomValue } from "jotai";
import { AlertTriangle } from "lucide-react";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { currentUserAtom } from "@/features/auth/auth.store";
import { PERMISSIONS } from "@/shared/permissions";
import type { ResponsePositionDTO } from "@erp/shared/rbac/position/position.schema";
import { getPermissionScopes, searchPermissionScopes } from "../../permission/permission-scopes";
import { PermissionChangeSummary } from "./permission-change-summary";
import { PermissionNavigation } from "./permission-navigation";
import { PermissionScopePanel } from "./permission-scope-panel";
import { usePermissionEditor } from "../use.permission-editor";

export function PermissionsDialog({ open, onOpenChange, position }: {
    open: boolean;
    onOpenChange: (v: boolean) => void;
    position: ResponsePositionDTO | null;
}) {
    const currentUser = useAtomValue(currentUserAtom);
    const editor = usePermissionEditor({ open, position, onSaved: () => onOpenChange(false) });
    const scopes = useMemo(() => getPermissionScopes(editor.catalog), [editor.catalog]);
    const matchingScopes = useMemo(() => searchPermissionScopes(scopes, editor.search), [editor.search, scopes]);
    const visibleScopes = editor.activeScope === "all" ? matchingScopes : matchingScopes.filter((scope) => scope.id === editor.activeScope);
    const detail = editor.detail ?? position;
    const isOwnPosition = !!position && currentUser?.role === position.slug;
    const manageKey = PERMISSIONS.system.positionManage;
    const isRemovingOwnManage = isOwnPosition && detail?.is_system === false && detail.permissions.includes(manageKey) && !editor.selected.has(manageKey);

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-5xl max-h-[85vh] flex flex-col">
                <DialogHeader>
                    <DialogTitle>
                        Hak Akses — {position?.name}
                        {position?.is_system && <span className="ml-2 rounded border border-warning/25 bg-warning/10 px-1.5 py-0.5 text-[10px] font-bold text-warning">SISTEM</span>}
                    </DialogTitle>
                </DialogHeader>

                {isOwnPosition && (
                    <div className="flex items-start gap-2 rounded-md border border-warning/25 bg-warning/10 p-2.5 text-xs text-warning">
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                        <span>Ini adalah posisi Anda sendiri. Menghapus <span className="font-mono">system:position:manage</span> akan menghilangkan akses Anda setelah token diperbarui atau Anda login kembali.</span>
                    </div>
                )}

                <div className="flex flex-col gap-2 border-b border-border pb-3 sm:flex-row sm:items-center sm:justify-between">
                    <span className="text-xs text-muted-foreground">{editor.selected.size} dari {editor.catalog.length} permission dipilih</span>
                    <div className="flex gap-2">
                        <Input aria-label="Cari permission" value={editor.search} onChange={(event) => editor.setSearch(event.target.value)} placeholder="Cari permission..." className="h-8 max-w-xs text-xs" />
                        <Button type="button" variant="outline" size="sm" className="h-8 text-xs" onClick={() => editor.toggleScope(editor.catalog.map((item) => item.key))}>
                            {editor.selected.size === editor.catalog.length ? "Kosongkan semua" : "Pilih semua"}
                        </Button>
                    </div>
                </div>

                {editor.isError ? (
                    <div className="flex flex-1 flex-col items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
                        <p>Gagal memuat katalog permission.</p>
                        <Button type="button" variant="outline" size="sm" onClick={editor.retry}>Coba lagi</Button>
                    </div>
                ) : editor.isLoading ? (
                    <p className="flex-1 py-8 text-sm text-muted-foreground">Memuat katalog permission...</p>
                ) : (
                    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden sm:flex-row">
                        <PermissionNavigation scopes={matchingScopes} activeScope={editor.activeScope} onScopeChange={editor.setActiveScope} />
                        <div className="min-h-0 flex-1 overflow-y-auto pr-1">
                            <PermissionScopePanel scopes={visibleScopes} selected={editor.selected} onToggle={(key) => editor.toggleScope([key])} onToggleScope={editor.toggleScope} />
                        </div>
                    </div>
                )}

                <PermissionChangeSummary
                    added={editor.diff.added}
                    removed={editor.diff.removed}
                    selected={editor.selected}
                    onNavigate={() => editor.setActiveScope(scopes.find((scope) => scope.module === "purchase")?.id ?? "all")}
                />

                <DialogFooter className="gap-2 border-t border-border pt-3 sm:gap-0">
                    <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>Batal</Button>
                    {isRemovingOwnManage ? (
                        <ConfirmDialog
                            title="Konfirmasi Kehilangan Akses"
                            description="Anda akan kehilangan akses ke halaman ini setelah token diperbarui atau login kembali. Tetap simpan perubahan hak akses?"
                            confirmLabel="Tetap Simpan"
                            isPending={editor.updatePermissions.isPending}
                            onConfirm={editor.save}
                            trigger={<Button size="sm" className="bg-primary font-bold text-primary-foreground" disabled={!editor.canSave}>{editor.updatePermissions.isPending ? "Menyimpan..." : "Simpan Hak Akses"}</Button>}
                        />
                    ) : (
                        <Button size="sm" className="bg-primary font-bold text-primary-foreground" onClick={editor.save} disabled={!editor.canSave}>
                            {editor.updatePermissions.isPending ? "Menyimpan..." : "Simpan Hak Akses"}
                        </Button>
                    )}
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
