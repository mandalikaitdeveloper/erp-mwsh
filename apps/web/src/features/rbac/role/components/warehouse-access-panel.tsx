import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { parseWarehouseReadKey } from "@erp/shared/rbac/scoped-keys";
import { warehouseAccessKeys, type WarehouseAccessChoice, type WarehouseLevel, type WarehouseScope } from "@erp/shared/rbac/warehouse-access";
import type { WarehouseRole, WarehouseRoleMatch } from "@erp/shared/rbac/warehouse-roles";
import type { ResponsePermissionItemDTO } from "@erp/shared/rbac/permission/permission.schema";
import type { PermissionScope } from "@/features/rbac/permission/permission-scopes";
import { SEGMENT_ACTIVE, WarehouseRoleControl } from "./warehouse-role-control";

const SCOPES: ReadonlyArray<{ value: WarehouseScope; label: string }> = [
    { value: "none", label: "Tidak ada akses" },
    { value: "all", label: "Semua gudang" },
    { value: "specific", label: "Gudang tertentu" },
];

const LEVELS: ReadonlyArray<{ value: WarehouseLevel; label: string; line: string }> = [
    { value: "view", label: "Lihat data", line: "Daftar dan detail gudang" },
    { value: "stock", label: "Lihat data + stok", line: "+ Stok FG dan RM per gudang" },
    { value: "master", label: "Kelola master", line: "+ Tambah, edit, hapus, pulihkan, kosongkan sampah" },
];

const MASTER_HINT = "Kelola master hanya untuk cakupan Semua gudang.";
const MASTER_HINT_ID = "warehouse-access-master-hint";

type Props = {
    scope: PermissionScope;
    /** The shown Cakupan, Level, and Warehouses (BR16). */
    choice: WarehouseAccessChoice;
    /** BR18: the `warehouse:*` keys the next save removes. Empty when the saved keys match a level. */
    adjusted: readonly string[];
    /** "Gudang tertentu" with no Warehouse: Simpan stays disabled. */
    incomplete: boolean;
    onChange: (change: Partial<WarehouseAccessChoice>) => void;
    /** BR15: false for a key the actor cannot grant; the backend refuses it on save. */
    delegable: (key: string) => boolean;
    /** Peran Gudang (BR13, BR14): the selection, its Peran, and the catalog that names the twelve keys. */
    selected: ReadonlySet<string>;
    role: WarehouseRoleMatch | null;
    catalog: readonly ResponsePermissionItemDTO[];
    /** AC17: Cakupan "Tidak ada akses" disables Peran Gudang; a held key can still be cleared. */
    roleDisabled: boolean;
    onRole: (role: WarehouseRole) => void;
    onToggleKey: (key: string) => void;
};

/** Panel "Gudang" of the Role permission editor: Cakupan and Level build the `warehouse:*` keys (BR16); Peran Gudang sets the twelve keys (BR13). */
export function WarehouseAccessPanel({ scope, choice, adjusted, incomplete, onChange, delegable, selected, role, catalog, roleDisabled, onRole, onToggleKey }: Props) {
    const warehouses = scope.items.filter((item) => parseWarehouseReadKey(item.key) !== null);
    const specific = choice.scope === "specific";
    // Static keys of the choice (Semua gudang, stock, master) the actor may not grant. Warehouse keys show on their checkbox.
    const blockedStatic = warehouseAccessKeys(choice.scope === "specific" ? { ...choice, slugs: [] } : choice).filter((key) => !delegable(key));

    return (
        <section aria-label={scope.label} className="min-w-0 overflow-hidden rounded-md border border-border">
            <div className="border-b border-border bg-muted/40 p-3">
                <h3 className="text-sm font-bold text-foreground">{scope.label}</h3>
                <p className="text-[10px] text-muted-foreground">Cakupan menentukan gudang yang bisa dilihat. Level menentukan apa yang bisa dilakukan.</p>
            </div>

            <div className="flex flex-col gap-4 p-3">
                <div className="flex flex-col gap-2">
                    <span id="warehouse-access-scope-label" className="text-xs font-semibold text-foreground">Cakupan</span>
                    <div role="radiogroup" aria-labelledby="warehouse-access-scope-label" className="inline-flex w-fit flex-wrap rounded-md border border-border bg-card p-0.5">
                        {SCOPES.map((option) => (
                            <Button
                                key={option.value}
                                type="button"
                                role="radio"
                                aria-checked={choice.scope === option.value}
                                variant="ghost"
                                size="sm"
                                onClick={() => onChange({ scope: option.value })}
                                className={cn("h-7 px-2 text-xs", choice.scope === option.value && SEGMENT_ACTIVE)}
                            >
                                {option.label}
                            </Button>
                        ))}
                    </div>
                </div>

                {specific && (
                    <div className="flex flex-col gap-2">
                        {warehouses.length === 0 && <p className="text-xs text-muted-foreground">Belum ada gudang aktif.</p>}
                        <div className="grid grid-cols-1 gap-2 lg:grid-cols-2">
                            {warehouses.map((item) => {
                                const id = `warehouse-access-${item.key.replaceAll(":", "-")}`;
                                const on = choice.slugs.includes(parseWarehouseReadKey(item.key) ?? "");
                                // QA Q8: an unticked key the actor cannot grant is disabled; a ticked one stays enabled so it can be removed.
                                const blocked = !delegable(item.key);
                                return (
                                    <div key={item.key} className={cn("flex min-w-0 items-start gap-3 rounded-md border p-3 transition-colors", on ? "border-primary/25 bg-primary/5" : "border-border bg-card hover:bg-muted/40")}>
                                        <Checkbox
                                            id={id}
                                            className="mt-0.5 shrink-0"
                                            checked={on}
                                            disabled={blocked && !on}
                                            onCheckedChange={() => {
                                                const slug = parseWarehouseReadKey(item.key);
                                                if (slug === null) return;
                                                onChange({ slugs: on ? choice.slugs.filter((value) => value !== slug) : [...choice.slugs, slug] });
                                            }}
                                        />
                                        {/* Label shadcn defaults to flex-row; stack name and key vertically. */}
                                        <Label htmlFor={id} className={cn("min-w-0 flex-1 flex-col items-start gap-1 leading-relaxed", blocked && !on ? "cursor-not-allowed" : "cursor-pointer")}>
                                            <span className="text-xs font-semibold text-foreground">{item.description}</span>
                                            <span className="break-all text-[10px] font-normal text-muted-foreground">{item.key}</span>
                                            {blocked && <span className="text-[10px] font-semibold text-destructive">Tidak bisa didelegasikan</span>}
                                        </Label>
                                    </div>
                                );
                            })}
                        </div>
                        {incomplete && <p role="alert" className="text-xs font-semibold text-destructive">Pilih minimal satu gudang.</p>}
                    </div>
                )}

                <div className="flex flex-col gap-2">
                    <span id="warehouse-access-level-label" className="text-xs font-semibold text-foreground">Level</span>
                    <div role="radiogroup" aria-labelledby="warehouse-access-level-label" className="inline-flex w-fit flex-wrap rounded-md border border-border bg-card p-0.5">
                        {LEVELS.map((option) => {
                            const masterBlocked = option.value === "master" && specific;
                            return (
                                <Button
                                    key={option.value}
                                    type="button"
                                    role="radio"
                                    aria-checked={choice.level === option.value}
                                    aria-describedby={masterBlocked ? MASTER_HINT_ID : undefined}
                                    variant="ghost"
                                    size="sm"
                                    disabled={choice.scope === "none" || masterBlocked}
                                    onClick={() => onChange({ level: option.value })}
                                    className={cn("h-7 px-2 text-xs", choice.level === option.value && choice.scope !== "none" && SEGMENT_ACTIVE)}
                                >
                                    {option.label}
                                </Button>
                            );
                        })}
                    </div>
                    {specific && <p id={MASTER_HINT_ID} className="text-[10px] text-muted-foreground">{MASTER_HINT}</p>}
                    <ul className="flex flex-col gap-0.5 text-[10px] text-muted-foreground">
                        {LEVELS.map((option) => (
                            <li key={option.value}><span className="font-semibold text-foreground">{option.label}</span>: {option.line}</li>
                        ))}
                    </ul>
                </div>

                <WarehouseRoleControl
                    role={role}
                    selected={selected}
                    catalog={catalog}
                    disabled={roleDisabled}
                    delegable={delegable}
                    onPreset={onRole}
                    onToggleKey={onToggleKey}
                />

                {blockedStatic.length > 0 && (
                    <ul className="flex flex-col gap-0.5 text-[10px]">
                        {blockedStatic.map((key) => (
                            <li key={key} className="flex flex-wrap gap-1">
                                <span className="break-all text-muted-foreground">{key}</span>
                                <span className="font-semibold text-destructive">Tidak bisa didelegasikan</span>
                            </li>
                        ))}
                    </ul>
                )}

                {adjusted.length > 0 && (
                    <p role="status" className="rounded-md border border-warning/25 bg-warning/10 px-3 py-2 text-xs text-foreground">
                        <strong>Disesuaikan saat disimpan</strong>: dicabut {adjusted.join(", ")}
                    </p>
                )}
            </div>
        </section>
    );
}
