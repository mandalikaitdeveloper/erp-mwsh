import { useState } from "react";
import { Download, Upload } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Can } from "@/components/auth/can";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn, ParseDate } from "@/lib/utils";
import { PERMISSIONS } from "@/shared/permissions";
import { useIntegrationSsoCatalog } from "../use.integration-client";
import { pill } from "./table/columns";
import { downloadSsoCatalogFile } from "./sso-catalog.file";
import { SsoCatalogUploadDialog } from "./sso-catalog-upload-dialog";

interface Props {
    code: string;
    name: string;
}

// Part "Katalog izin aplikasi" of the SSO section (docs/modules/sso/ui.md). The parent mounts it only for a client with an access key.
export function SsoCatalogSection({ code, name }: Props) {
    const { catalog, isLoading, isError, refetch } = useIntegrationSsoCatalog(code, true);
    const [uploadOpen, setUploadOpen] = useState(false);
    const retiredCount = catalog?.permissions.filter((permission) => permission.retired_at !== null).length ?? 0;
    const activeCount = (catalog?.permissions.length ?? 0) - retiredCount;

    return (
        <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-3">
                <div>
                    <h3 className="text-sm font-bold">Katalog izin aplikasi</h3>
                    {catalog && catalog.permissions.length > 0 && (
                        <p className="text-[11px] text-muted-foreground">
                            {activeCount} aktif · {retiredCount} tidak dipakai lagi
                            {catalog.catalog_updated_at ? ` · diperbarui ${ParseDate(catalog.catalog_updated_at)}` : ""}
                        </p>
                    )}
                </div>
                <div className="flex items-center gap-2">
                    <Button size="sm" variant="outline" disabled={!catalog || activeCount === 0} onClick={() => catalog && downloadSsoCatalogFile(code, catalog)}>
                        <Download className="mr-1 size-3.5" aria-hidden /> Unduh katalog
                    </Button>
                    <Can perm={PERMISSIONS.system.integrationManage}>
                        <Button size="sm" onClick={() => setUploadOpen(true)}><Upload className="mr-1 size-3.5" aria-hidden /> Upload katalog</Button>
                    </Can>
                </div>
            </div>

            {isLoading && <div className="flex flex-col gap-2" aria-busy="true"><Skeleton className="h-8" /><Skeleton className="h-8" /><Skeleton className="h-8" /></div>}
            {isError && (
                <Alert variant="destructive">
                    <AlertDescription className="flex items-center justify-between gap-3">
                        Katalog izin tidak bisa dimuat.
                        <Button size="sm" variant="outline" onClick={() => void refetch()}>Coba lagi</Button>
                    </AlertDescription>
                </Alert>
            )}
            {catalog && catalog.permissions.length === 0 && (
                <p className="text-sm text-muted-foreground">
                    Belum ada katalog izin. Upload file katalog dari aplikasi ini, atau biarkan kosong bila aplikasi mengatur izinnya sendiri.
                </p>
            )}
            {catalog && catalog.permissions.length > 0 && (
                <Table>
                    <TableHeader>
                        <TableRow>
                            <TableHead>Key</TableHead>
                            <TableHead>Deskripsi</TableHead>
                            <TableHead>Grup</TableHead>
                            <TableHead>Level</TableHead>
                            <TableHead>Butuh</TableHead>
                            <TableHead>Status</TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {catalog.permissions.map((permission) => (
                            <TableRow key={permission.key}>
                                <TableCell className="font-mono text-xs">{permission.key}</TableCell>
                                <TableCell>{permission.description}</TableCell>
                                <TableCell>{permission.group}</TableCell>
                                <TableCell>{permission.level}</TableCell>
                                <TableCell className="font-mono text-xs">{permission.depends_on.length > 0 ? permission.depends_on.join(", ") : "—"}</TableCell>
                                <TableCell>
                                    <span className={cn(pill, permission.retired_at ? "border-warning/25 bg-warning/10 text-warning" : "border-success/25 bg-success/10 text-success")}>
                                        {permission.retired_at ? "Tidak dipakai lagi" : "Aktif"}
                                    </span>
                                </TableCell>
                            </TableRow>
                        ))}
                    </TableBody>
                </Table>
            )}
            <SsoCatalogUploadDialog code={code} name={name} open={uploadOpen} onClose={() => setUploadOpen(false)} />
        </div>
    );
}
