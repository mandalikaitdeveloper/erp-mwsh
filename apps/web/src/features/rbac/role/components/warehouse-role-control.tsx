import { useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import type { ResponsePermissionItemDTO } from "@erp/shared/rbac/permission/permission.schema";
import { WAREHOUSE_ACCESS_REQUIRED_KEYS } from "@erp/shared/rbac/warehouse-access";
import {
    WAREHOUSE_ROLE_LABELS,
    WAREHOUSE_ROLES,
    warehouseRoleKeys,
    type WarehouseRole,
    type WarehouseRoleMatch,
} from "@erp/shared/rbac/warehouse-roles";

export const SEGMENT_ACTIVE = "bg-primary text-primary-foreground hover:bg-primary/90 hover:text-primary-foreground";

const OPTIONS: readonly WarehouseRoleMatch[] = [...WAREHOUSE_ROLES, "custom"];
const TRANSFER_KEYS = WAREHOUSE_ACCESS_REQUIRED_KEYS.filter((key) => key.startsWith("warehouse:transfer:"));
const OPNAME_KEYS = WAREHOUSE_ACCESS_REQUIRED_KEYS.filter((key) => key.startsWith("warehouse:opname:"));

/** What each Peran Gudang does, in words (ui.md, panel "Gudang"). */
const PRESET_LINES: Readonly<Record<WarehouseRoleMatch, string>> = {
    view: "Lihat saja: lihat transfer dan stock opname.",
    staff: "Staf Gudang: buat draft, siapkan, kirim, catat penerimaan transfer; rencanakan dan hitung opname.",
    head: "Kepala Gudang: semua tugas Staf Gudang, plus menyetujui kirim, penerimaan, dan kehilangan transfer; menyetujui stock opname.",
    custom: "Kustom: pilih izin satu per satu.",
};

type Props = {
    /** The Peran Gudang of the held keys (`warehouseRoleOf`); null when no governed key is held. */
    role: WarehouseRoleMatch | null;
    /** The selection of the Role editor. Each key checkbox shows its state. */
    selected: ReadonlySet<string>;
    /** Catalog items; each key checkbox takes its name from here. */
    catalog: readonly ResponsePermissionItemDTO[];
    /** AC17: Cakupan "Tidak ada akses" disables the radio. A held key can still be cleared. */
    disabled: boolean;
    /** BR15, QA Q8: false for a key the actor cannot grant; the backend refuses it on save. */
    delegable: (key: string) => boolean;
    onPreset: (role: WarehouseRole) => void;
    onToggleKey: (key: string) => void;
};

/** Peran Gudang of the panel "Gudang": one radio per Role (BR13), and the twelve keys under "Kustom" (BR14). */
export function WarehouseRoleControl({ role, selected, catalog, disabled, delegable, onPreset, onToggleKey }: Props) {
    // "Kustom" stays open after the radio is picked, until a preset is picked. Then the keys show their state.
    const [customOpen, setCustomOpen] = useState(false);
    const shown: WarehouseRoleMatch | null = customOpen ? "custom" : role;
    // A held key stays in view while Cakupan blocks the radio, so the administrator can clear it (AC17).
    const showKeys = shown === "custom" || (disabled && role !== null);
    const names = new Map(catalog.map((item) => [item.key, item.description]));
    // AC51: the held governed keys that stay ineffective while Cakupan is "Tidak ada akses".
    const heldKeys = WAREHOUSE_ACCESS_REQUIRED_KEYS.filter((key) => selected.has(key));
    // F3 (BR15): a preset with a key the actor cannot grant is disabled, so no partial preset is applied.
    const blockedPresets: readonly WarehouseRoleMatch[] = WAREHOUSE_ROLES.filter((role) => warehouseRoleKeys(role).some((key) => !delegable(key)));

    const choose = (option: WarehouseRoleMatch) => {
        if (option === "custom") {
            setCustomOpen(true);
            return;
        }
        setCustomOpen(false);
        onPreset(option);
    };

    const renderKeys = (label: string, keys: readonly string[]) => (
        <div role="group" aria-label={label} className="flex min-w-0 flex-col gap-2">
            <span className="text-xs font-semibold text-foreground">{label}</span>
            <div className="grid grid-cols-1 gap-2 lg:grid-cols-2">
                {keys.map((key) => {
                    const id = `warehouse-role-${key.replaceAll(":", "-")}`;
                    const on = selected.has(key);
                    const blocked = !delegable(key);
                    // An unticked key waits for Cakupan and for the delegation rule. A ticked key can always be cleared.
                    const locked = !on && (disabled || blocked);
                    return (
                        <div key={key} className={cn("flex min-w-0 items-start gap-3 rounded-md border p-3 transition-colors", on ? "border-primary/25 bg-primary/5" : "border-border bg-card hover:bg-muted/40")}>
                            <Checkbox id={id} className="mt-0.5 shrink-0" checked={on} disabled={locked} onCheckedChange={() => onToggleKey(key)} />
                            {/* Label shadcn defaults to flex-row; stack name, key, and delegation note vertically. */}
                            <Label htmlFor={id} className={cn("min-w-0 flex-1 flex-col items-start gap-1 leading-relaxed", locked ? "cursor-not-allowed" : "cursor-pointer")}>
                                <span className="text-xs font-semibold text-foreground">{names.get(key) ?? key}</span>
                                <span className="break-all text-[10px] font-normal text-muted-foreground">{key}</span>
                                {blocked && <span className="text-[10px] font-semibold text-destructive">Tidak bisa didelegasikan</span>}
                            </Label>
                        </div>
                    );
                })}
            </div>
        </div>
    );

    return (
        <div className="flex flex-col gap-2">
            <span id="warehouse-role-label" className="text-xs font-semibold text-foreground">Peran Gudang (Transfer Stok dan Stock Opname)</span>
            <div role="radiogroup" aria-labelledby="warehouse-role-label" className="inline-flex w-fit flex-wrap rounded-md border border-border bg-card p-0.5">
                {OPTIONS.map((option) => (
                    <Button
                        key={option}
                        type="button"
                        role="radio"
                        aria-checked={shown === option}
                        variant="ghost"
                        size="sm"
                        disabled={disabled || blockedPresets.includes(option)}
                        onClick={() => choose(option)}
                        className={cn("h-7 px-2 text-xs", shown === option && SEGMENT_ACTIVE)}
                    >
                        {WAREHOUSE_ROLE_LABELS[option]}
                    </Button>
                ))}
            </div>
            {blockedPresets.map((role) => (
                <p key={role} className="text-[10px] font-semibold text-destructive">{WAREHOUSE_ROLE_LABELS[role]}: Tidak bisa didelegasikan</p>
            ))}
            {disabled && (heldKeys.length === 0 ? (
                <Alert variant="warning">
                    <AlertDescription>Akses Gudang belum diatur. Peran Gudang hanya berlaku di gudang yang ada di Akses Gudang. Pilih Akses Gudang lebih dulu.</AlertDescription>
                </Alert>
            ) : (
                <Alert variant="destructive">
                    <AlertDescription>Izin berikut belum berlaku karena Jabatan ini belum punya Akses Gudang: {heldKeys.map((key) => names.get(key) ?? key).join(", ")}. Pilih Akses Gudang lebih dulu.</AlertDescription>
                </Alert>
            ))}
            {shown !== null && <p className="text-[10px] text-muted-foreground">{PRESET_LINES[shown]}</p>}
            <p className="text-[10px] text-muted-foreground">Toleransi SO hanya lewat Kustom.</p>
            {showKeys && (
                <div className="flex flex-col gap-4 pt-1">
                    {renderKeys("Transfer Stok", TRANSFER_KEYS)}
                    {renderKeys("Stock Opname", OPNAME_KEYS)}
                </div>
            )}
        </div>
    );
}
