import { cn } from "@/lib/utils";
import type { ForecastConfigSnapshotDTO } from "@erp/shared/forecast/settings/history.schema";

interface DiffRow {
    label: string;
    before: string;
    after: string;
}

/** Value-only row: the diff builder fills `before` by matching labels across snapshots. */
type SnapshotValueRow = { label: string; value: string };

/** Member snapshot shape, derived from the shared GROUP snapshot so roles/mirror stay in sync with the contract. */
type SnapshotMember = Extract<ForecastConfigSnapshotDTO, { kind: "GROUP" }>["members"][number];

const MISSING = "—";

function formatPercent(value: number | null): string {
    return value === null ? MISSING : `${value}%`;
}

function formatRole(role: SnapshotMember["role"]): string {
    return role ?? MISSING;
}

function formatMirror(source: string | null, labelBySlug: Map<string, string>): string {
    if (!source) return MISSING;
    return labelBySlug.get(source) ?? "Finish Good";
}

function memberLabel(member: SnapshotMember): string {
    const code = member.fg_code?.trim();
    const name = member.fg_name?.trim();
    if (code && name) return `${code} - ${name}`;
    if (code) return code;
    if (name) return name;
    return "Finish Good";
}

/** Expand one member into per-field rows so role, mirror source, ACUAN, EDAR, and SAFETY changes are visible. */
function memberRows(prefix: string, member: SnapshotMember, labelBySlug: Map<string, string>): SnapshotValueRow[] {
    const label = `${prefix}${memberLabel(member)}`;
    return [
        { label: `${label} · Peran`, value: formatRole(member.role) },
        { label: `${label} · Sumber Mirror`, value: formatMirror(member.mirror_source_fg_slug, labelBySlug) },
        { label: `${label} · ACUAN`, value: formatPercent(member.reference_distribution_percentage) },
        { label: `${label} · EDAR`, value: formatPercent(member.distribution_percentage) },
        { label: `${label} · SAFETY`, value: formatPercent(member.safety_percentage) },
    ];
}

function snapshotRows(snapshot: ForecastConfigSnapshotDTO): SnapshotValueRow[] {
    switch (snapshot.kind) {
        case "SETTINGS":
            return [
                { label: "Metode", value: snapshot.forecast_method },
                { label: "Lead Time", value: snapshot.use_lead_time ? "Aktif" : "Nonaktif" },
                { label: "Riwayat Penjualan", value: `${snapshot.sales_history_months} bulan` },
                { label: "Window Safety", value: `${snapshot.safety_window_months} bulan` },
            ];
        case "GROUP": {
            const groupLabelBySlug = new Map(snapshot.members.map((member) => [member.fg_slug, memberLabel(member)]));
            return [
                { label: "Nama Grup", value: snapshot.name },
                { label: "Tipe", value: snapshot.is_others ? "Others" : "Reguler" },
                { label: "Versi", value: String(snapshot.version) },
                { label: "Jumlah Anggota", value: String(snapshot.members.length) },
                ...snapshot.members.flatMap((member) => memberRows("", member, groupLabelBySlug)),
            ];
        }
        case "PERCENTAGE":
            return snapshot.entries.length === 0
                ? [{ label: "Periode", value: "(kosong)" }]
                : snapshot.entries.map((entry) => ({
                      label: `${entry.year}-${String(entry.month).padStart(2, "0")}`,
                      value: entry.value === null ? MISSING : `${entry.value}%`,
                  }));
        case "BOOTSTRAP":
            return snapshot.groups.length === 0
                ? [{ label: "Grup", value: "(kosong)" }]
                : snapshot.groups.flatMap((group) => {
                      const labelBySlug = new Map(group.members.map((member) => [member.fg_slug, memberLabel(member)]));
                      return [
                          { label: `${group.name} · Tipe`, value: group.is_others ? "Others" : "Reguler" },
                          { label: `${group.name} · Jumlah Anggota`, value: String(group.members.length) },
                          ...group.members.flatMap((member) => memberRows(`${group.name} / `, member, labelBySlug)),
                      ];
                  });
    }
}

function buildDiff(
    before: ForecastConfigSnapshotDTO | null,
    after: ForecastConfigSnapshotDTO | null,
): DiffRow[] {
    const beforeRows = before ? snapshotRows(before) : [];
    const afterRows = after ? snapshotRows(after) : [];
    if (beforeRows.length === 0 && afterRows.length === 0) return [];

    const beforeByLabel = new Map(beforeRows.map((row) => [row.label, row.value]));
    const afterByLabel = new Map(afterRows.map((row) => [row.label, row.value]));

    // Preserve after ordering first, then append labels that only exist in the before snapshot (removals).
    const labels: string[] = [];
    const seen = new Set<string>();
    for (const row of [...afterRows, ...beforeRows]) {
        if (!seen.has(row.label)) {
            seen.add(row.label);
            labels.push(row.label);
        }
    }

    return labels.map((label) => ({
        label,
        before: beforeByLabel.has(label) ? beforeByLabel.get(label)! : MISSING,
        after: afterByLabel.has(label) ? afterByLabel.get(label)! : MISSING,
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
                            <tr key={row.label} className="border-b border-border last:border-b-0">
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
