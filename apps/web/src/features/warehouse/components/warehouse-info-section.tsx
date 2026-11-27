import type { ReactNode } from "react";
import type { ResponseWarehouseDTO } from "@erp/shared/warehouse/warehouse.schema";
import { Card, CardContent } from "@/components/ui/card";
import { ParseDate } from "@/lib/utils";

interface Props { warehouse: ResponseWarehouseDTO }

/** Tab "Informasi": location and record history. These facts rarely drive a decision, so they leave the header. */
export function WarehouseInfoSection({ warehouse }: Props) {
    const hasCoordinates = warehouse.latitude != null && warehouse.longitude != null;
    return (
        <Card className="rounded-md border-border py-0 shadow-none">
            <CardContent className="grid gap-6 p-4 md:grid-cols-2 md:p-6">
                <InfoGroup title="Lokasi">
                    <InfoRow label="Alamat">{warehouse.address ?? "—"}</InfoRow>
                    <InfoRow label="Koordinat">
                        <span className="font-mono text-xs">{hasCoordinates ? `${warehouse.latitude}, ${warehouse.longitude}` : "—"}</span>
                    </InfoRow>
                </InfoGroup>
                <InfoGroup title="Riwayat Data">
                    <InfoRow label="Dibuat">{ParseDate(warehouse.created_at)}</InfoRow>
                    <InfoRow label="Diperbarui">{ParseDate(warehouse.updated_at)}</InfoRow>
                    <InfoRow label="Diperbarui oleh"><span className="font-mono text-xs">{warehouse.updated_by ?? "—"}</span></InfoRow>
                </InfoGroup>
            </CardContent>
        </Card>
    );
}

function InfoGroup({ title, children }: { title: string; children: ReactNode }) {
    return (
        <section aria-label={title} className="flex flex-col gap-3">
            <h2 className="text-sm font-semibold text-foreground">{title}</h2>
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
