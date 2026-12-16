import { FORECAST_ROLE_LABEL } from "@erp/shared";
import type { ResponseProdevProjectionDTO } from "@erp/shared/prodev/projection.schema";
import { InfoField } from "@/components/ui/info-field";
import { StatusPill } from "@/components/ui/status-pill";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatWib } from "@/lib/utils";
import { formatLaunchPeriod, formatPlanRange, PRODEV_ADOPTED_GROUP_BADGE, PRODEV_CREATED_FG_BADGE } from "@/features/prodev/prodev.labels";

interface Props {
    projection: ResponseProdevProjectionDTO;
}

/** Ringkasan tab: the saved settings and the members with their SKU and reference FG item (DS-G02). */
export function SummaryTab({ projection }: Props) {
    const members = projection.members ?? [];
    return (
        <div className="flex flex-col gap-5">
            <div className="grid gap-4 rounded-md border border-border p-4 sm:grid-cols-2 lg:grid-cols-3">
                <InfoField label="Grup">
                    <span className="flex flex-wrap items-center gap-2">
                        {projection.group_name}
                        {projection.group_adopted && (
                            <StatusPill className={PRODEV_ADOPTED_GROUP_BADGE.className}>{PRODEV_ADOPTED_GROUP_BADGE.label}</StatusPill>
                        )}
                    </span>
                </InfoField>
                <InfoField label="Grup referensi">{projection.reference_group_name}</InfoField>
                <InfoField label="Launch">{formatLaunchPeriod(projection.launch_month, projection.launch_year)}</InfoField>
                <InfoField label="Horizon">{`${projection.horizon} bulan`}</InfoField>
                <InfoField label="Rentang forecast">
                    {formatPlanRange(projection.launch_month, projection.launch_year, projection.horizon)}
                </InfoField>
                <InfoField label="Jumlah FG">{projection.member_count}</InfoField>
                <InfoField label="Work Order">
                    {`${projection.work_order_count} (draft ${projection.draft_work_order_count})`}
                </InfoField>
                <InfoField label="Dibuat">{`${projection.created_by} · ${formatWib(projection.created_at)}`}</InfoField>
                <InfoField label="Diubah">
                    {projection.updated_by ? `${projection.updated_by} · ${formatWib(projection.updated_at)}` : "—"}
                </InfoField>
            </div>
            <Table>
                <TableHeader>
                    <TableRow>
                        <TableHead>SKU</TableHead>
                        <TableHead>Nama</TableHead>
                        <TableHead>Role</TableHead>
                        <TableHead>FG referensi</TableHead>
                    </TableRow>
                </TableHeader>
                <TableBody>
                    {members.length === 0 ? (
                        <TableRow>
                            <TableCell colSpan={4} className="py-6 text-center text-sm text-muted-foreground">
                                Proyeksi belum punya FG.
                            </TableCell>
                        </TableRow>
                    ) : (
                        members.map((member) => (
                            <TableRow key={member.item_id}>
                                <TableCell>
                                    <span className="block text-sm font-bold">{member.sku}</span>
                                    {member.fg_created && (
                                        <StatusPill className={`mt-1 ${PRODEV_CREATED_FG_BADGE.className}`}>{PRODEV_CREATED_FG_BADGE.label}</StatusPill>
                                    )}
                                </TableCell>
                                <TableCell className="text-sm">{member.name}</TableCell>
                                <TableCell className="text-sm">{member.role ? FORECAST_ROLE_LABEL[member.role] : "—"}</TableCell>
                                <TableCell>
                                    <span className="block text-sm">{member.reference_name}</span>
                                    <span className="block text-xs text-muted-foreground">{member.reference_sku}</span>
                                </TableCell>
                            </TableRow>
                        ))
                    )}
                </TableBody>
            </Table>
        </div>
    );
}
