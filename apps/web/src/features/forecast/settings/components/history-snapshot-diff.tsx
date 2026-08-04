import { cn } from "@/lib/utils";
import type { ForecastConfigSnapshotDTO } from "@erp/shared/forecast/settings/history.schema";

interface DiffRow {
    label: string;
    before: string;
    after: string;
}

function memberSummary(members: Array<{ fg_slug: string }>): string {
    return members.length === 0 ? "(kosong)" : members.map((m) => m.fg_slug).join(", ");
}

function snapshotRows(snapshot: ForecastConfigSnapshotDTO): DiffRow[] {
    switch (snapshot.kind) {
        case "SETTINGS":
            return [
                { label: "Metode", before: "", after: snapshot.forecast_method },
                { label: "Lead Time", before: "", after: snapshot.use_lead_time ? "Aktif" : "Nonaktif" },
                { label: "Riwayat Penjualan", before: "", after: `${snapshot.sales_history_months} bulan` },
                { label: "Window Safety", before: "", after: `${snapshot.safety_window_months} bulan` },
            ];
        case "GROUP":
            return [
                { label: "Nama Grup", before: "", after: snapshot.name },
                { label: "Tipe", before: "", after: snapshot.is_others ? "Others" : "Reguler" },
                { label: "Versi", before: "", after: String(snapshot.version) },
                { label: "Anggota", before: "", after: memberSummary(snapshot.members) },
            ];
        case "PERCENTAGE":
            return snapshot.entries.length === 0
                ? [{ label: "Periode", before: "", after: "(kosong)" }]
                : snapshot.entries.map((entry) => ({
                      label: `${entry.year}-${String(entry.month).padStart(2, "0")}`,
                      before: "",
                      after: entry.value === null ? "—" : `${entry.value}%`,
                  }));
        case "BOOTSTRAP":
            return snapshot.groups.length === 0
                ? [{ label: "Grup", before: "", after: "(kosong)" }]
                : snapshot.groups.map((group, index) => ({
                      label: `Grup ${index + 1}`,
                      before: "",
                      after: `${group.name} (${group.members.length} FG)`,
                  }));
    }
}

function buildDiff(
    before: ForecastConfigSnapshotDTO | null,
    after: ForecastConfigSnapshotDTO | null,
): DiffRow[] {
    const source = after ?? before;
    if (!source) return [];
    const rows = snapshotRows(source);
    const beforeByLabel = new Map(
        (before ? snapshotRows(before) : []).map((row) => [row.label, row.after]),
    );
    return rows.map((row) => ({ ...row, before: beforeByLabel.get(row.label) ?? "—" }));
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
                        const changed = row.before !== "—" && row.before !== row.after;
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
