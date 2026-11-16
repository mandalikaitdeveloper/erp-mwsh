import { format } from "date-fns";
import { id as localeId } from "date-fns/locale";
import { Ban } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Can } from "@/components/auth/can";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { PERMISSIONS } from "@/shared/permissions";
import type { ResponseIntegrationApiKeyDTO } from "@erp/shared/integration/client/client.schema";
import { INTEGRATION_API_KEY_STATUS_LABELS } from "../integration-client.labels";
import { lastUsedLabel, pill } from "./table/columns";
import { useActionIntegrationClient } from "../use.integration-client";

const STATUS_CLASS: Record<ResponseIntegrationApiKeyDTO["status"], string> = {
    ACTIVE: "border-success/25 bg-success/10 text-success",
    EXPIRED: "border-border bg-muted text-muted-foreground",
    REVOKED: "border-destructive/25 bg-destructive/10 text-destructive",
};

export const dateLabel = (value: Date | null): string => (value ? format(value, "d MMM yyyy", { locale: localeId }) : "—");

export function ApiKeyTable({ code, keys }: { code: string; keys: ResponseIntegrationApiKeyDTO[] }) {
    const { revokeKey } = useActionIntegrationClient();
    if (keys.length === 0) return <p className="text-sm text-muted-foreground">Belum ada API key.</p>;
    return (
        <Table>
            <TableHeader>
                <TableRow>
                    <TableHead>Prefix</TableHead>
                    <TableHead>Label</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Kedaluwarsa</TableHead>
                    <TableHead>Terakhir dipakai</TableHead>
                    <TableHead>Dibuat</TableHead>
                    <TableHead className="text-right">Aksi</TableHead>
                </TableRow>
            </TableHeader>
            <TableBody>
                {keys.map((key) => (
                    <TableRow key={key.key_prefix}>
                        <TableCell className="font-mono text-xs">erp_{key.key_prefix}_…</TableCell>
                        <TableCell>{key.label}</TableCell>
                        <TableCell><span className={cn(pill, STATUS_CLASS[key.status])}>{INTEGRATION_API_KEY_STATUS_LABELS[key.status]}</span></TableCell>
                        <TableCell>{dateLabel(key.expires_at)}</TableCell>
                        <TableCell className="text-muted-foreground">
                            {lastUsedLabel(key.last_used_at)}{key.last_used_ip ? ` · ${key.last_used_ip}` : ""}
                        </TableCell>
                        <TableCell className="text-muted-foreground">{dateLabel(key.created_at)} · {key.created_by}</TableCell>
                        <TableCell className="text-right">
                            {key.status === "ACTIVE" && (
                                <Can perm={PERMISSIONS.system.integrationManage}>
                                    <ConfirmDialog
                                        trigger={<Button size="sm" variant="outline" className="text-destructive"><Ban className="mr-1 size-3.5" /> Revoke</Button>}
                                        title="Revoke API key?"
                                        description={`Key erp_${key.key_prefix}_… langsung berhenti berfungsi dan tidak dapat diaktifkan lagi.`}
                                        confirmLabel="Revoke"
                                        variant="destructive"
                                        isPending={revokeKey.isPending}
                                        onConfirm={() => revokeKey.mutateAsync({ code, prefix: key.key_prefix }).then(() => undefined)}
                                    />
                                </Can>
                            )}
                        </TableCell>
                    </TableRow>
                ))}
            </TableBody>
        </Table>
    );
}
