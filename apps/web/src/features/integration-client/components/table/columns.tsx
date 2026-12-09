import type { ColumnDef } from "@tanstack/react-table";
import { Link } from "@tanstack/react-router";
import { formatDistanceToNow } from "date-fns";
import { id as localeId } from "date-fns/locale";
import { Eye } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { ResponseIntegrationClientDTO } from "@erp/shared/integration/client/client.schema";
import { INTEGRATION_CLIENT_STATUS_LABELS, INTEGRATION_SCOPE_LABELS } from "@/features/integration-client/integration-client.labels";

export const pill = "rounded-full border px-2 py-0.5 text-[9px] font-black uppercase tracking-widest";

export const lastUsedLabel = (value: Date | null): string =>
    value ? formatDistanceToNow(value, { addSuffix: true, locale: localeId }) : "Belum pernah";

export const IntegrationClientColumns = (): ColumnDef<ResponseIntegrationClientDTO>[] => [
    {
        id: "client",
        meta: { label: "CLIENT" },
        header: () => <span className="text-[9px] uppercase">CLIENT</span>,
        cell: ({ row }) => (
            <div className="flex flex-col">
                <span className="text-sm font-bold text-foreground">{row.original.name}</span>
                <span className="font-mono text-[11px] text-muted-foreground">{row.original.code}</span>
            </div>
        ),
    },
    {
        id: "domain",
        meta: { label: "DOMAIN" },
        header: () => <span className="text-[9px] uppercase">DOMAIN</span>,
        cell: ({ row }) => <span className="text-sm text-muted-foreground">{row.original.domain ?? "—"}</span>,
    },
    {
        id: "scopes",
        meta: { label: "SCOPE" },
        header: () => <span className="text-[9px] uppercase">SCOPE</span>,
        cell: ({ row }) => (
            <div className="flex flex-wrap gap-1">
                {row.original.scopes.map((scope) => (
                    <span key={scope} className={cn(pill, "border-info/25 bg-info/10 text-info")}>{INTEGRATION_SCOPE_LABELS[scope].label}</span>
                ))}
            </div>
        ),
    },
    {
        id: "status",
        meta: { label: "STATUS" },
        header: () => <span className="text-[9px] uppercase">STATUS</span>,
        cell: ({ row }) => (
            <span className={cn(pill, row.original.status === "ACTIVE" ? "border-success/25 bg-success/10 text-success" : "border-warning/25 bg-warning/10 text-warning")}>
                {INTEGRATION_CLIENT_STATUS_LABELS[row.original.status]}
            </span>
        ),
    },
    {
        id: "keys",
        meta: { label: "KEY AKTIF" },
        header: () => <span className="text-[9px] uppercase">KEY AKTIF</span>,
        cell: ({ row }) => <span className="text-sm tabular-nums">{row.original.active_key_count}</span>,
    },
    {
        id: "last_used",
        meta: { label: "TERAKHIR DIPAKAI" },
        header: () => <span className="text-[9px] uppercase">TERAKHIR DIPAKAI</span>,
        cell: ({ row }) => <span className="text-sm text-muted-foreground">{lastUsedLabel(row.original.last_used_at)}</span>,
    },
    {
        id: "actions",
        meta: { label: "AKSI" },
        header: () => <span className="text-[9px] font-black uppercase">AKSI</span>,
        cell: ({ row }) => (
            <div className="flex justify-end">
                <Button asChild variant="outline" size="sm" className="h-7 border-border px-2 py-0 text-[10px] font-black uppercase text-foreground hover:bg-muted">
                    <Link to="/integration-client/$code" params={{ code: row.original.code }} aria-label={`Detail ${row.original.name}`}>
                        <Eye className="mr-1 size-3.5" /> Detail
                    </Link>
                </Button>
            </div>
        ),
    },
];
