import { cn } from "@/lib/utils";
import { FORECAST_ROLE_LABEL } from "@erp/shared";
import type { ForecastConfigSnapshotDTO } from "@erp/shared/forecast/settings/history.schema";

interface DiffRow {
    key: string;
    label: string;
    before: string;
    after: string;
}

/** Value-only row: the diff builder fills `before` by matching labels across snapshots. */
type SnapshotValueRow = { key: string; label: string; value: string };

/** Member snapshot shape, derived from the shared GROUP snapshot so roles stay in sync with the contract. */
type SnapshotMember = Extract<ForecastConfigSnapshotDTO, { kind: "GROUP" }>["members"][number];

const MISSING = "—";

function formatPercent(value: number | null): string {
    return value === null ? MISSING : `${value}%`;
}

function formatRole(role: SnapshotMember["role"]): string {
    return role ? FORECAST_ROLE_LABEL[role] : MISSING;
}

/** A snapshot from S8 on names the FG item (`sku`); an older one keeps the stored FG code and name. */
function memberLabel(member: SnapshotMember, legacyIndex?: number): string {
    if ("sku" in member) return `${member.sku} - ${member.name}`;
    const code = member.fg_code?.trim();
    const name = member.fg_name?.trim();
    if (code && name) return `${code} - ${name}`;
    if (code) return code;
    if (name) return name;
    return `Finish Good (legacy) ${legacyIndex ?? 1}`;
}

/** Expand one member into per-field rows so role, ACUAN, EDAR, and SAFETY changes are visible. */
function memberRows(prefix: string, member: SnapshotMember, legacyIndex?: number): SnapshotValueRow[] {
    const label = `${prefix}${memberLabel(member, legacyIndex)}`;
    const key = `${prefix}${"item_id" in member ? member.item_id : member.fg_slug}`;
    return [
        { key: `${key}:role`, label: `${label} · Peran`, value: formatRole(member.role) },
        { key: `${key}:acuan`, label: `${label} · ACUAN`, value: formatPercent(member.reference_distribution_percentage) },
        { key: `${key}:edar`, label: `${label} · EDAR`, value: formatPercent(member.distribution_percentage) },
        { key: `${key}:safety`, label: `${label} · SAFETY`, value: formatPercent(member.safety_percentage) },
    ];
}

type SettingsSnapshot = Extract<ForecastConfigSnapshotDTO, { kind: "SETTINGS" }>;

const WAREHOUSE_SAFETY_SCOPES = [
    { key: "top6", label: "Top 6" },
    { key: "others", label: "Lainnya" },
] as const;

function formatWarehousePercentage(value: number | undefined): string {
    return value ? `${value}%` : "0% (Nonaktif)";
}

/** BR14: six scope values for a snapshot with `warehouse_safety`; the old single value for an older snapshot. */
function warehouseSafetyRows(snapshot: SettingsSnapshot): SnapshotValueRow[] {
    const scopes = snapshot.warehouse_safety;
    if (!scopes) {
        // A snapshot from before Safety Stock Gudang existed reads as off.
        return [{ key: "settings:warehouse-safety", label: "Safety Stock Gudang (lama)", value: formatWarehousePercentage(snapshot.warehouse_safety_stock_percentage) }];
    }
    return WAREHOUSE_SAFETY_SCOPES.flatMap(({ key, label }) => [
        { key: `settings:warehouse-safety:${key}:percentage`, label: `% Safety Gudang ${label}`, value: formatWarehousePercentage(scopes[key].percentage) },
        { key: `settings:warehouse-safety:${key}:sales-window`, label: `Rata-rata Sales ${label}`, value: `${scopes[key].sales_window_months} bulan` },
        { key: `settings:warehouse-safety:${key}:application`, label: `Bulan penerapan ${label}`, value: `${scopes[key].application_months} bulan` },
    ]);
}

function snapshotRows(snapshot: ForecastConfigSnapshotDTO): SnapshotValueRow[] {
    switch (snapshot.kind) {
        case "SETTINGS":
            return [
                { key: "settings:method", label: "Metode", value: snapshot.forecast_method },
                { key: "settings:lead-time", label: "Lead Time", value: snapshot.use_lead_time ? "Aktif" : "Nonaktif" },
                { key: "settings:sales-history", label: "Riwayat Penjualan", value: `${snapshot.sales_history_months} bulan` },
                { key: "settings:safety-window", label: "Window Safety", value: `${snapshot.safety_window_months} bulan` },
                { key: "settings:fg-active", label: "FG Forecast", value: snapshot.fg_forecast_active ? "Aktif" : "Nonaktif" },
                ...warehouseSafetyRows(snapshot),
                { key: "settings:auto-metric", label: "Metrik Pemilihan Model", value: snapshot.auto_selection_metric },
                { key: "settings:mape-threshold", label: "Batas Ambang MAPE", value: snapshot.auto_mape_threshold === null ? MISSING : `${snapshot.auto_mape_threshold}%` },
                // A snapshot from before the margin existed reads as absent.
                { key: "settings:switch-margin", label: "Margin Ganti Model", value: snapshot.auto_switch_margin === undefined ? MISSING : String(snapshot.auto_switch_margin) },
            ];
        case "GROUP":
            return [
                { key: "group:name", label: "Nama Grup", value: snapshot.name },
                { key: "group:version", label: "Versi", value: String(snapshot.version) },
                { key: "group:count", label: "Jumlah Anggota", value: String(snapshot.members.length) },
                ...snapshot.members.flatMap((member, index) => memberRows("", member, index + 1)),
            ];
        case "PERCENTAGE":
            return snapshot.entries.length === 0
                ? [{ key: "percentage:empty", label: "Periode", value: "(kosong)" }]
                : snapshot.entries.map((entry) => ({
                      key: `percentage:${entry.year}-${entry.month}`,
                      label: `${entry.year}-${String(entry.month).padStart(2, "0")}`,
                      value: entry.value === null ? MISSING : `${entry.value}%`,
                  }));
        case "BOOTSTRAP":
            return snapshot.groups.length === 0
                ? [{ key: "bootstrap:empty", label: "Grup", value: "(kosong)" }]
                : snapshot.groups.flatMap((group) => [
                      { key: `bootstrap:${group.name}:count`, label: `${group.name} · Jumlah Anggota`, value: String(group.members.length) },
                      ...group.members.flatMap((member, index) => memberRows(`${group.name} / `, member, index + 1)),
                  ]);
    }
}

function buildDiff(
    before: ForecastConfigSnapshotDTO | null,
    after: ForecastConfigSnapshotDTO | null,
): DiffRow[] {
    const beforeRows = before ? snapshotRows(before) : [];
    const afterRows = after ? snapshotRows(after) : [];
    if (beforeRows.length === 0 && afterRows.length === 0) return [];

    const beforeByKey = new Map(beforeRows.map((row) => [row.key, row]));
    const afterByKey = new Map(afterRows.map((row) => [row.key, row]));

    // Preserve after ordering first, then append labels that only exist in the before snapshot (removals).
    const keys: string[] = [];
    const seen = new Set<string>();
    for (const row of [...afterRows, ...beforeRows]) {
        if (!seen.has(row.key)) {
            seen.add(row.key);
            keys.push(row.key);
        }
    }

    return keys.map((key) => ({
        key,
        label: afterByKey.get(key)?.label ?? beforeByKey.get(key)?.label ?? "Field",
        before: beforeByKey.get(key)?.value ?? MISSING,
        after: afterByKey.get(key)?.value ?? MISSING,
    }));
}

interface SnapshotDiffProps {
    before: ForecastConfigSnapshotDTO | null;
    after: ForecastConfigSnapshotDTO | null;
}

/** Readable before/after field diff for one audit snapshot pair. */
export function SnapshotDiff({ before, after }: SnapshotDiffProps) {
    const rows = buildDiff(before, after);

    if (rows.length === 0) {
        return <p className="text-sm text-muted-foreground">Tidak ada snapshot untuk entri ini.</p>;
    }

    return (
        <div className="overflow-x-auto rounded-md border border-border">
            <table className="w-full border-collapse text-left">
                <thead>
                    <tr className="border-b border-border bg-muted">
                        <th className="px-3 py-2 text-[9px] font-extrabold uppercase tracking-widest text-muted-foreground">
                            Field
                        </th>
                        <th className="px-3 py-2 text-[9px] font-extrabold uppercase tracking-widest text-muted-foreground">
                            Sebelum
                        </th>
                        <th className="px-3 py-2 text-[9px] font-extrabold uppercase tracking-widest text-muted-foreground">
                            Sesudah
                        </th>
                    </tr>
                </thead>
                <tbody>
                    {rows.map((row) => {
                        const changed = row.before !== MISSING && row.before !== row.after;
                        return (
                            <tr key={row.key} className="border-b border-border last:border-b-0">
                                <td className="px-3 py-2 text-[10px] font-extrabold uppercase text-muted-foreground">
                                    {row.label}
                                </td>
                                <td
                                    className={cn(
                                        "px-3 py-2 font-mono text-xs",
                                        changed ? "text-destructive" : "text-muted-foreground",
                                    )}
                                >
                                    {row.before}
                                </td>
                                <td
                                    className={cn(
                                        "px-3 py-2 font-mono text-xs",
                                        changed ? "font-bold text-success" : "text-foreground",
                                    )}
                                >
                                    {row.after}
                                </td>
                            </tr>
                        );
                    })}
                </tbody>
            </table>
        </div>
    );
}
