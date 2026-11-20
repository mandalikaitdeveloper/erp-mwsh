import { useState } from "react";
import { Ban, KeyRound, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Can } from "@/components/auth/can";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { PERMISSIONS } from "@/shared/permissions";
import { MAX_ACTIVE_INTEGRATION_SSO_SECRETS, type ResponseIntegrationClientDetailDTO } from "@erp/shared/integration/client/client.schema";
import { INTEGRATION_SSO_SECRET_STATUS_LABELS } from "../integration-client.labels";
import { useActionIntegrationClient } from "../use.integration-client";
import { lastUsedLabel, pill } from "./table/columns";
import { dateLabel } from "./api-key-table";
import { SsoSettingsDialog } from "./sso-settings-dialog";
import { SsoSecretCreateDialog } from "./sso-secret-create-dialog";
import { SsoCatalogSection } from "./sso-catalog-section";

const STATUS_CLASS = {
    ACTIVE: "border-success/25 bg-success/10 text-success",
    REVOKED: "border-destructive/25 bg-destructive/10 text-destructive",
} as const;

const Field = ({ label, children }: { label: string; children: React.ReactNode }) => (
    <div><p className="text-[11px] uppercase text-muted-foreground">{label}</p><div className="text-sm">{children}</div></div>
);

// Section "SSO" of the client detail (docs/modules/sso/ui.md). Both controls need `system:integration:manage`; the reader sees values only.
export function SsoSection({ client }: { client: ResponseIntegrationClientDetailDTO }) {
    const { revokeSsoSecret } = useActionIntegrationClient();
    const [settingsOpen, setSettingsOpen] = useState(false);
    const [secretOpen, setSecretOpen] = useState(false);
    const activeSecrets = client.sso_secrets.filter((secret) => secret.status === "ACTIVE").length;

    return (
        <Card className="rounded-md border-border shadow-none">
            <CardHeader className="flex flex-row items-center justify-between gap-3 p-4 md:p-6">
                <h2 className="text-base font-bold">SSO</h2>
                <Can perm={PERMISSIONS.system.integrationManage}>
                    <Button size="sm" variant="outline" onClick={() => setSettingsOpen(true)}><ShieldCheck className="mr-1 size-3.5" aria-hidden /> Atur SSO</Button>
                </Can>
            </CardHeader>
            <CardContent className="flex flex-col gap-6 border-t border-border p-6">
                {client.sso_enabled ? (
                    <div className="grid gap-4 sm:grid-cols-2">
                        <Field label="Status"><span className={cn(pill, STATUS_CLASS.ACTIVE)}>Aktif</span></Field>
                        <Field label="Kunci akses"><span className="font-mono">{client.sso_access_permission ?? "—"}</span></Field>
                        <Field label="Redirect URI">
                            <ul className="flex flex-col gap-0.5">{client.sso_redirect_uris.map((uri) => <li key={uri} className="break-all">{uri}</li>)}</ul>
                        </Field>
                        <Field label="Logout URI"><span className="break-all">{client.sso_backchannel_logout_uri ?? "—"}</span></Field>
                        <Field label="URL aplikasi"><span className="break-all">{client.sso_launch_url ?? "—"}</span></Field>
                    </div>
                ) : (
                    <p className="text-sm text-muted-foreground">SSO belum aktif untuk client ini.</p>
                )}

                <div className="flex flex-col gap-3">
                    <div className="flex items-center justify-between gap-3">
                        <div>
                            <h3 className="text-sm font-bold">Secret SSO</h3>
                            <p className="text-[11px] text-muted-foreground">{activeSecrets} dari {MAX_ACTIVE_INTEGRATION_SSO_SECRETS} secret aktif</p>
                        </div>
                        <Can perm={PERMISSIONS.system.integrationManage}>
                            <Button size="sm" variant="outline" disabled={activeSecrets >= MAX_ACTIVE_INTEGRATION_SSO_SECRETS} onClick={() => setSecretOpen(true)}>
                                <KeyRound className="mr-1 size-3.5" aria-hidden /> Buat secret
                            </Button>
                        </Can>
                    </div>
                    {client.sso_secrets.length === 0 ? (
                        <p className="text-sm text-muted-foreground">Belum ada secret SSO.</p>
                    ) : (
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Prefix</TableHead>
                                    <TableHead>Label</TableHead>
                                    <TableHead>Status</TableHead>
                                    <TableHead>Terakhir dipakai</TableHead>
                                    <TableHead>Dibuat</TableHead>
                                    <TableHead className="text-right">Aksi</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {client.sso_secrets.map((secret) => (
                                    <TableRow key={secret.secret_prefix}>
                                        <TableCell className="font-mono text-xs">erpsso_{secret.secret_prefix}_…</TableCell>
                                        <TableCell>{secret.label}</TableCell>
                                        <TableCell>
                                            <span className={cn(pill, STATUS_CLASS[secret.status])}>{INTEGRATION_SSO_SECRET_STATUS_LABELS[secret.status]}</span>
                                            {secret.revoked_at && <span className="ml-2 text-[11px] text-muted-foreground">{dateLabel(secret.revoked_at)}</span>}
                                        </TableCell>
                                        <TableCell className="text-muted-foreground">{lastUsedLabel(secret.last_used_at)}</TableCell>
                                        <TableCell className="text-muted-foreground">{dateLabel(secret.created_at)} · {secret.created_by}</TableCell>
                                        <TableCell className="text-right">
                                            {secret.status === "ACTIVE" && (
                                                <Can perm={PERMISSIONS.system.integrationManage}>
                                                    <ConfirmDialog
                                                        trigger={<Button size="sm" variant="outline" className="text-destructive"><Ban className="mr-1 size-3.5" aria-hidden /> Cabut</Button>}
                                                        title={`Cabut secret ${secret.secret_prefix}?`}
                                                        description="Secret ini langsung berhenti berfungsi dan tidak dapat diaktifkan lagi."
                                                        confirmLabel="Cabut"
                                                        variant="destructive"
                                                        isPending={revokeSsoSecret.isPending}
                                                        onConfirm={() => revokeSsoSecret.mutateAsync({ code: client.code, prefix: secret.secret_prefix }).then(() => undefined)}
                                                    />
                                                </Can>
                                            )}
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    )}
                </div>

                {client.sso_access_permission && <SsoCatalogSection code={client.code} name={client.name} />}
            </CardContent>
            <SsoSettingsDialog client={client} open={settingsOpen} onOpenChange={setSettingsOpen} />
            <SsoSecretCreateDialog code={client.code} open={secretOpen} onClose={() => setSecretOpen(false)} />
        </Card>
    );
}
