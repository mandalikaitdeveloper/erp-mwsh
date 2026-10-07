import { useMemo } from "react";
import { useAtomValue } from "jotai";
import { AlertTriangle, Loader2, Search, ShieldCheck, X } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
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
            <DialogContent className="flex h-[90dvh] min-w-0 flex-col gap-0 overflow-hidden p-0 sm:max-w-5xl">
                <DialogHeader className="shrink-0 border-b border-border p-4 pr-12 text-left sm:p-5 sm:pr-12">
                    <div className="flex items-start gap-3">
                        <div className="shrink-0 rounded-md bg-primary/10 p-2.5"><ShieldCheck className="size-5 text-primary" /></div>
                        <div className="min-w-0 space-y-1">
                            <DialogTitle className="text-base font-bold text-foreground">Hak Akses — {position?.name}</DialogTitle>
                            <DialogDescription className="text-xs">Pilih modul, lalu centang izin yang dibutuhkan posisi ini. Perubahan diterapkan setelah disimpan.</DialogDescription>
                            {position?.is_system && <span className="inline-flex rounded-full border border-warning/25 bg-warning/10 px-2 py-0.5 text-[9px] font-black uppercase tracking-widest text-warning">Posisi sistem</span>}
                        </div>
                    </div>
                </DialogHeader>

                <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:flex sm:flex-col sm:overflow-hidden sm:p-5">
                    {isOwnPosition && (
                        <div className="mb-3 flex shrink-0 items-start gap-2 rounded-md border border-warning/25 bg-warning/10 p-3 text-xs text-warning">
                            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                            <span>Anda sedang mengubah posisi sendiri. Mencabut izin <strong>Kelola posisi</strong> akan menghilangkan akses Anda setelah token diperbarui atau Anda login kembali.</span>
                        </div>
                    )}

                    <div className="mb-4 flex shrink-0 flex-col gap-3 sm:flex-row sm:items-center">
                        <InputGroup className="h-9 min-w-0 flex-1 bg-card">
                            <InputGroupAddon><Search className="size-4 text-muted-foreground" /></InputGroupAddon>
                            <InputGroupInput aria-label="Cari permission" value={editor.search} onChange={(event) => editor.setSearch(event.target.value)} placeholder="Cari modul atau izin akses..." className="h-9 text-xs" />
                            {editor.search && <InputGroupAddon align="inline-end"><Button type="button" variant="ghost" size="icon" className="size-7" aria-label="Hapus pencarian izin" onClick={() => editor.setSearch("")}><X className="size-3.5" /></Button></InputGroupAddon>}
                        </InputGroup>
                        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2">
                            <span className="rounded-md bg-muted px-2 py-1.5 text-xs text-muted-foreground"><strong className="tabular-nums text-foreground">{editor.selected.size}</strong> / {editor.catalog.length} izin dipilih</span>
                            <Button type="button" variant="outline" size="sm" className="h-9 text-xs" disabled={editor.isLoading || editor.isError || editor.catalog.length === 0} onClick={() => editor.toggleScope(editor.catalog.map((item) => item.key))} title="Berlaku untuk seluruh katalog, termasuk izin di luar hasil pencarian">
                                {editor.selected.size === editor.catalog.length ? "Kosongkan semua" : "Pilih semua"}
                            </Button>
                        </div>
                    </div>

                    {editor.isError ? (
                        <div className="flex flex-1 flex-col items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
                            <AlertTriangle className="size-6 text-destructive" />
                            <p className="font-semibold text-foreground">Hak akses belum bisa dimuat</p>
                            <p className="text-xs">Coba muat ulang katalog dan data posisi.</p>
                            <Button type="button" variant="outline" size="sm" onClick={editor.retry}>Coba lagi</Button>
                        </div>
                    ) : editor.isLoading ? (
                        <div role="status" className="flex flex-1 items-center justify-center gap-2 py-12 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />Memuat hak akses...</div>
                    ) : (
                        <div className="flex min-h-0 flex-1 flex-col gap-4 sm:flex-row sm:overflow-hidden">
                            <PermissionNavigation scopes={matchingScopes} selected={editor.selected} activeScope={editor.activeScope} onScopeChange={editor.setActiveScope} />
                            <div className="min-h-0 min-w-0 flex-1 sm:overflow-y-auto sm:pr-1">
                                <PermissionScopePanel scopes={visibleScopes} selected={editor.selected} onToggle={(key) => editor.toggleScope([key])} onToggleScope={editor.toggleScope} />
                            </div>
                        </div>
                    )}
                </div>

                <div className="shrink-0 border-t border-border bg-muted/30 p-4 sm:px-5">
                    <PermissionChangeSummary
                        added={editor.diff.added}
                        removed={editor.diff.removed}
                        selected={editor.selected}
                        onNavigate={() => editor.setActiveScope(scopes.find((scope) => scope.module === "purchase")?.id ?? "all")}
                    />

                    <DialogFooter className="mt-3 gap-2 sm:gap-2">
                        <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>Batal</Button>
                        {isRemovingOwnManage ? (
                            <ConfirmDialog
                                title="Konfirmasi Kehilangan Akses"
                                description="Anda akan kehilangan akses ke halaman ini setelah token diperbarui atau login kembali. Tetap simpan perubahan hak akses?"
                                confirmLabel="Tetap Simpan"
                                isPending={editor.updatePermissions.isPending}
                                onConfirm={editor.save}
                                trigger={<Button size="sm" className="bg-success font-bold text-success-foreground hover:bg-success/90" disabled={!editor.canSave}>{editor.updatePermissions.isPending ? "Menyimpan..." : "Simpan Hak Akses"}</Button>}
                            />
                        ) : (
                            <Button size="sm" className="bg-success font-bold text-success-foreground hover:bg-success/90" onClick={editor.save} disabled={!editor.canSave}>
                                {editor.updatePermissions.isPending ? "Menyimpan..." : "Simpan Hak Akses"}
                            </Button>
                        )}
                    </DialogFooter>
                </div>
            </DialogContent>
        </Dialog>
    );
}
