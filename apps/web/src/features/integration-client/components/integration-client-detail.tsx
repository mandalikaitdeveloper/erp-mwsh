import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowLeft, KeyRound, Pencil, PauseCircle, PlayCircle } from "lucide-react";
import { usePageTitle } from "@/components/providers/page-title";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Can } from "@/components/auth/can";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { cn } from "@/lib/utils";
import { PERMISSIONS } from "@/shared/permissions";
import { MAX_ACTIVE_INTEGRATION_KEYS } from "@erp/shared/integration/client/client.schema";
import { INTEGRATION_CLIENT_STATUS_LABELS, INTEGRATION_SCOPE_LABELS } from "../integration-client.labels";
import { useActionIntegrationClient, useIntegrationClient } from "../use.integration-client";
import { lastUsedLabel, pill } from "./table/columns";
import { ApiKeyTable } from "./api-key-table";
import { ApiKeyCreateDialog } from "./api-key-create-dialog";
import { SsoSection } from "./sso-section";
import { IntegrationClientFormDialog } from "./integration-client-form-dialog";
import { IntegrationDocs } from "./integration-docs";

export function IntegrationClientDetail({ code }: { code: string }) {
    const { client } = useIntegrationClient(code);
    const { suspend, activate } = useActionIntegrationClient();
    const [editOpen, setEditOpen] = useState(false);
    const [keyOpen, setKeyOpen] = useState(false);
    usePageTitle(client ? `Integrasi: ${client.name}` : "Integrasi API");

    if (!client) return <p role="status" className="text-sm text-muted-foreground">Memuat client…</p>;
    const suspended = client.status === "SUSPENDED";
    const keyLimitReached = client.active_key_count >= MAX_ACTIVE_INTEGRATION_KEYS;

    return (
        <div className="flex w-full flex-col gap-5">
            <Link to="/integration-client" className="flex items-center gap-1 text-sm text-muted-foreground"><ArrowLeft className="size-4" /> Integrasi API</Link>
            <div className="flex flex-col justify-between gap-4 md:flex-row md:items-start">
                <div>
                    <div className="flex items-center gap-2">
                        <h1 className="text-2xl font-bold tracking-tight text-foreground">{client.name}</h1>
                        <span className={cn(pill, suspended ? "border-warning/25 bg-warning/10 text-warning" : "border-success/25 bg-success/10 text-success")}>
                            {INTEGRATION_CLIENT_STATUS_LABELS[client.status]}
                        </span>
                    </div>
                    <p className="font-mono text-sm text-muted-foreground">{client.code}</p>
                </div>
                <Can perm={PERMISSIONS.system.integrationManage}>
                    <div className="flex flex-wrap gap-2">
                        <Button size="sm" variant="outline" onClick={() => setEditOpen(true)}><Pencil className="mr-1 size-3.5" /> Ubah</Button>
                        {suspended ? (
                            <Button size="sm" variant="outline" disabled={activate.isPending} onClick={() => activate.mutate(client.code)}>
                                <PlayCircle className="mr-1 size-3.5" /> Aktifkan
                            </Button>
                        ) : (
                            <ConfirmDialog
                                trigger={<Button size="sm" variant="outline" className="text-warning"><PauseCircle className="mr-1 size-3.5" /> Tangguhkan</Button>}
                                title="Tangguhkan client?"
                                description="Semua API key client ini langsung ditolak sampai client diaktifkan lagi."
                                confirmLabel="Tangguhkan"
                                variant="destructive"
                                isPending={suspend.isPending}
                                onConfirm={() => suspend.mutateAsync(client.code).then(() => undefined)}
                            />
                        )}
                    </div>
                </Can>
            </div>

            <Card className="rounded-md border-border shadow-none">
                <CardContent className="grid gap-4 p-6 sm:grid-cols-2 lg:grid-cols-4">
                    <div><p className="text-[11px] uppercase text-muted-foreground">Domain (label)</p><p className="text-sm">{client.domain ?? "—"}</p></div>
                    <div>
                        <p className="text-[11px] uppercase text-muted-foreground">Scope</p>
                        <div className="mt-1 flex flex-wrap gap-1">
                            {client.scopes.map((scope) => <span key={scope} className={cn(pill, "border-info/25 bg-info/10 text-info")}>{INTEGRATION_SCOPE_LABELS[scope].label}</span>)}
                        </div>
                    </div>
                    {client.scopes.includes("integration:stock:write") && (
                        <div>
                            <p className="text-[11px] uppercase text-muted-foreground">Outlet stok</p>
                            {client.stock_outlets.length > 0 ? (
                                <div className="mt-1 flex flex-wrap gap-1">
                                    {client.stock_outlets.map((outlet) => (
                                        <span key={outlet.code} className={cn(pill, "border-border bg-muted text-foreground")}>{outlet.code}</span>
                                    ))}
                                </div>
                            ) : (
                                <p className="text-sm text-muted-foreground">Belum ada outlet</p>
                            )}
                        </div>
                    )}
                    <div><p className="text-[11px] uppercase text-muted-foreground">Terakhir dipakai</p><p className="text-sm">{lastUsedLabel(client.last_used_at)}</p></div>
                    <div><p className="text-[11px] uppercase text-muted-foreground">Dibuat oleh</p><p className="text-sm">{client.created_by}</p></div>
                    {client.description && <p className="text-sm text-muted-foreground sm:col-span-2 lg:col-span-4">{client.description}</p>}
                </CardContent>
            </Card>

            <Card className="rounded-md border-border shadow-none">
                <CardHeader className="flex flex-row items-center justify-between gap-3 p-4 md:p-6">
                    <div>
                        <h2 className="text-base font-bold">API Key</h2>
                        <p className="text-[11px] text-muted-foreground">{client.active_key_count} dari {MAX_ACTIVE_INTEGRATION_KEYS} key aktif</p>
                    </div>
                    <Can perm={PERMISSIONS.system.integrationManage}>
                        <Button size="sm" disabled={keyLimitReached} onClick={() => setKeyOpen(true)}>
                            <KeyRound className="mr-1 size-3.5" /> Buat API Key
                        </Button>
                    </Can>
                </CardHeader>
                <CardContent className="border-t border-border p-6">
                    <ApiKeyTable code={client.code} keys={client.api_keys} />
                </CardContent>
            </Card>

            <SsoSection client={client} />

            <IntegrationDocs scopes={client.scopes} />

            <IntegrationClientFormDialog client={client} open={editOpen} onOpenChange={setEditOpen} />
            <ApiKeyCreateDialog code={client.code} open={keyOpen} onClose={() => setKeyOpen(false)} />
        </div>
    );
}
