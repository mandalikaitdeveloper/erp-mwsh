import type { ResponseQCSamplingStandardDTO } from "@erp/shared/qc/sampling-standard/sampling-standard.schema";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { formatNumber } from "@/lib/utils";
import { QCField } from "@/features/qc/components/qc-ui";
import { formatAuditTime, formatBusinessDate } from "@/features/qc/qc-format";
import { formatAql } from "../sampling-standard.labels";

export function SamplingStandardInfo({ version }: { version: ResponseQCSamplingStandardDTO }) {
    return (
        <Card>
            <CardHeader><h2 className="text-base font-semibold">Info Umum</h2></CardHeader>
            <CardContent className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <QCField label="Nama Versi">{version.name}</QCField>
                    <QCField label="Nilai AQL">{formatAql(version.aql)}</QCField>
                    <QCField label="Level Inspeksi">{version.default_level}</QCField>
                    <QCField label="Batas Inspeksi Penuh">{formatNumber(version.full_inspection_limit)}</QCField>
                </div>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <QCField label="Kode Dokumen">{version.document_code || "—"}</QCField>
                    <QCField label="Revisi">{version.revision || "—"}</QCField>
                    <QCField label="Dasar Standar">{version.basis || "—"}</QCField>
                    <QCField label="Catatan">{version.notes || "—"}</QCField>
                </div>
                <div className="grid gap-4 border-t pt-4 sm:grid-cols-2 lg:grid-cols-4">
                    <QCField label="Dibuat oleh">{version.created_by} · {formatAuditTime(version.created_at)}</QCField>
                    <QCField label="Diterbitkan oleh">
                        {version.published_by ? `${version.published_by} · ${formatAuditTime(version.published_at)}` : "—"}
                    </QCField>
                    {/* AC30: the date of a legacy version stays readable; an ISO version has none to show. */}
                    {!version.iso_based && <QCField label="Tanggal berlaku (lama)">{formatBusinessDate(version.effective_from)}</QCField>}
                </div>
            </CardContent>
        </Card>
    );
}
