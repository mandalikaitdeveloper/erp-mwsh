import type { ReactNode } from "react";
import { Pencil } from "lucide-react";
import type { ResponseWarehouseDTO } from "@erp/shared/warehouse/warehouse.schema";
import { Can } from "@/components/auth/can";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { PERMISSIONS } from "@/shared/permissions";
import { ParseDate, formatQuantity } from "@/lib/utils";
import { WAREHOUSE_STOCK_ROLE_LABELS, WAREHOUSE_TYPE_LABELS } from "../warehouse.constants";

interface Props {
    warehouse: ResponseWarehouseDTO;
    onEdit: () => void;
    onEditTolerance: () => void;
}

/**
 * Tab "Informasi": Data Gudang and Stock Opname each hold one "Ubah" for a holder of its keys,
 * and Riwayat Data is read only (ui.md → tab Informasi, BR4). A trashed Warehouse shows no "Ubah".
 */
export function WarehouseInfoSection({ warehouse, onEdit, onEditTolerance }: Props) {
    const isTrashed = warehouse.deleted_at != null;
    const hasCoordinates = warehouse.latitude != null && warehouse.longitude != null;
    return (
        <Card className="rounded-md border-border py-0 shadow-none">
            <CardContent className="flex flex-col gap-6 p-4 md:p-6">
                <InfoSection
                    title="Data Gudang"
                    action={
                        !isTrashed && (
                            <Can allOf={[PERMISSIONS.warehouse.read, PERMISSIONS.warehouse.update]}>
                                <Button type="button" variant="ghost" size="sm" onClick={onEdit}>
                                    <Pencil aria-hidden="true" /> Ubah
                                </Button>
                            </Can>
                        )
                    }
                >
                    <InfoRow label="Nama">{warehouse.name}</InfoRow>
                    <InfoRow label="Tipe">{warehouse.type.map((type) => WAREHOUSE_TYPE_LABELS[type]).join(", ")}</InfoRow>
                    <InfoRow label="Peran Stok">{WAREHOUSE_STOCK_ROLE_LABELS[warehouse.stock_role] ?? warehouse.stock_role}</InfoRow>
                    <InfoRow label="Alamat">{warehouse.address ?? "—"}</InfoRow>
                    <InfoRow label="Koordinat">
                        <span className="font-mono text-xs">{hasCoordinates ? `${warehouse.latitude}, ${warehouse.longitude}` : "—"}</span>
                    </InfoRow>
                </InfoSection>

                {warehouse.stock_role === "STANDARD" && (
                    <InfoSection
                        title="Stock Opname"
                        action={
                            !isTrashed && (
                                <Can perm={PERMISSIONS.warehouse.opnameTolerance}>
                                    <Button type="button" variant="ghost" size="sm" onClick={onEditTolerance}>
                                        <Pencil aria-hidden="true" /> Ubah
                                    </Button>
                                </Can>
                            )
                        }
                    >
                        <InfoRow label="Toleransi selisih">
                            <span className="tabular-nums">{formatQuantity(warehouse.opname_tolerance_pct, 2)} %</span>
                        </InfoRow>
                    </InfoSection>
                )}

                <InfoSection title="Riwayat Data">
                    <InfoRow label="Dibuat">{ParseDate(warehouse.created_at)}</InfoRow>
                    <InfoRow label="Diperbarui">{ParseDate(warehouse.updated_at)}</InfoRow>
                    <InfoRow label="Diperbarui oleh"><span className="font-mono text-xs">{warehouse.updated_by ?? "—"}</span></InfoRow>
                </InfoSection>
            </CardContent>
        </Card>
    );
}

interface InfoSectionProps {
    title: string;
    action?: ReactNode;
    children: ReactNode;
}

function InfoSection({ title, action, children }: InfoSectionProps) {
    return (
        <section aria-label={title} className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-foreground">{title}</h2>
                {action}
            </div>
            <dl className="flex flex-col gap-3">{children}</dl>
        </section>
    );
}

function InfoRow({ label, children }: { label: string; children: ReactNode }) {
    return (
        <div className="grid gap-0.5 sm:grid-cols-[10rem_minmax(0,1fr)] sm:gap-3">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="text-sm text-foreground">{children}</dd>
        </div>
    );
}
