import type { ResponseQCSamplingStandardDTO } from "@erp/shared/qc/sampling-standard/sampling-standard.schema";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { formatNumber, formatQuantity } from "@/lib/utils";
import { formatAuditTime, formatBusinessDate, QCField } from "@/features/qc/components/qc-ui";

export function SamplingStandardInfo({ version }: { version: ResponseQCSamplingStandardDTO }) {
    return (
        <Card>
            <CardHeader><h2 className="text-base font-semibold">Info Umum</h2></CardHeader>
            <CardContent className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <QCField label="Tanggal Berlaku">{formatBusinessDate(version.effective_from)}</QCField>
                    <QCField label="Level Inspeksi">{version.default_level}</QCField>
                    <QCField label="Nilai AQL">{formatQuantity(version.aql, 3)}</QCField>
                    <QCField label="Batas Inspeksi Penuh">{formatNumber(version.full_inspection_limit)}</QCField>
                </div>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <QCField label="Kode Dokumen">{version.document_code || "—"}</QCField>
                    <QCField label="Revisi">{version.revision || "—"}</QCField>
                    <QCField label="Dasar Standar">{version.basis || "—"}</QCField>
                    <QCField label="Catatan">{version.notes || "—"}</QCField>
                </div>
                <div className="grid gap-4 border-t pt-4 sm:grid-cols-2">
                    <QCField label="Dibuat oleh">{version.created_by} · {formatAuditTime(version.created_at)}</QCField>
                    <QCField label="Diterbitkan oleh">
                        {version.published_by ? `${version.published_by} · ${formatAuditTime(version.published_at)}` : "—"}
                    </QCField>
                </div>
            </CardContent>
        </Card>
    );
}
