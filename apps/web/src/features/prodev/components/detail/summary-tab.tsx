import { FORECAST_ROLE_LABEL } from "@erp/shared";
import type { ResponseProdevProjectionDTO } from "@erp/shared/prodev/projection.schema";
import { InfoField } from "@/components/ui/info-field";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatWib } from "@/lib/utils";
import { formatLaunchPeriod, formatPlanRange } from "../../prodev.labels";

interface Props {
    projection: ResponseProdevProjectionDTO;
}

/** Ringkasan tab: the saved settings and the members with their reference FG. */
export function SummaryTab({ projection }: Props) {
    const members = projection.members ?? [];
    return (
        <div className="flex flex-col gap-5">
            <div className="grid gap-4 rounded-md border border-border p-4 sm:grid-cols-2 lg:grid-cols-3">
                <InfoField label="Grup">{projection.group_name}</InfoField>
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
                        <TableHead>FG baru</TableHead>
                        <TableHead>Role</TableHead>
                        <TableHead>FG referensi</TableHead>
                    </TableRow>
                </TableHeader>
                <TableBody>
                    {members.length === 0 ? (
                        <TableRow>
                            <TableCell colSpan={3} className="py-6 text-center text-sm text-muted-foreground">
                                Proyeksi belum punya FG.
                            </TableCell>
                        </TableRow>
                    ) : (
                        members.map((member) => (
                            <TableRow key={member.fg_slug}>
                                <TableCell>
                                    <span className="block text-sm font-medium">{member.fg_name}</span>
                                    {member.fg_code && (
                                        <span className="block text-xs text-muted-foreground">{member.fg_code}</span>
                                    )}
                                </TableCell>
                                <TableCell className="text-sm">{member.role ? FORECAST_ROLE_LABEL[member.role] : "—"}</TableCell>
                                <TableCell className="text-sm">{member.reference_fg_name}</TableCell>
                            </TableRow>
                        ))
                    )}
                </TableBody>
            </Table>
        </div>
    );
}
