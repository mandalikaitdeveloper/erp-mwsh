import { AlertTriangle, CheckCircle2, Loader2, RotateCcw, XCircle } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { useFGIssuanceImportStatus } from "../use.import";

interface Props {
    importId: string;
    onRestart: () => void;
}

export function ProgressPanel({ importId, onRestart }: Props) {
    const status = useFGIssuanceImportStatus(importId);
    const { data } = status;

    if (status.isLoading) {
        return <StatusCard><Loader2 className="h-5 w-5 animate-spin" /><span className="text-sm font-bold">Memuat status import...</span></StatusCard>;
    }

    if (status.isError) {
        return (
            <StatusCard className="text-destructive">
                <XCircle className="h-5 w-5" />
                <div className="flex flex-1 flex-col gap-2">
                    <span className="text-sm font-bold">Gagal memuat status import</span>
                    <span className="text-xs">{status.error.message}</span>
                    <Button type="button" variant="outline" size="sm" className="w-fit font-bold" disabled={status.isFetching} onClick={() => void status.refetch()}>
                        {status.isFetching && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Coba Lagi
                    </Button>
                </div>
            </StatusCard>
        );
    }

    if (!data) {
        return <StatusCard className="text-amber-700"><AlertTriangle className="h-5 w-5" /><span className="text-sm font-bold">Status import belum tersedia</span></StatusCard>;
    }

    return (
        <Card className="rounded-md border-border shadow-none">
            <CardContent className="p-6 flex flex-col gap-3">
                {data.state === "completed" ? (
                    <div className="flex items-center gap-2 text-emerald-600">
                        <CheckCircle2 className="h-5 w-5" />
                        <span className="text-sm font-bold">Import selesai</span>
                    </div>
                ) : data.state === "failed" ? (
                    <div className="flex items-center gap-2 text-destructive">
                        <XCircle className="h-5 w-5" />
                        <span className="text-sm font-bold">{data.failedReason || "Import gagal, hubungi admin jika berulang"}</span>
                    </div>
                ) : data.state === "unknown" ? (
                    <div className="flex items-center gap-2 text-amber-700">
                        <AlertTriangle className="h-5 w-5" />
                        <span className="text-sm font-bold">Status import tidak diketahui</span>
                    </div>
                ) : (
                    <div className="flex items-center gap-2 text-slate-500">
                        <Loader2 className="h-5 w-5 animate-spin" />
                        <span className="text-sm font-bold">Memproses... {data.progress}%</span>
                    </div>
                )}
                <Progress value={data.progress} className="h-2" />
                {data.result && (
                    <div className="flex flex-col gap-2">
                        <p className="text-xs text-muted-foreground">Diterapkan: {data.result.applied}, Dilewati: {data.result.skipped}</p>
                        {data.result.warnings.length > 0 && (
                            <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
                                <p className="mb-1 font-bold">Peringatan hasil import</p>
                                <ul className="list-disc space-y-1 pl-4">{data.result.warnings.map((warning, index) => <li key={`${index}-${warning}`}>{warning}</li>)}</ul>
                            </div>
                        )}
                    </div>
                )}
                {(data.state === "completed" || data.state === "failed" || data.state === "unknown") && (
                    <Button type="button" variant="outline" size="sm" className="w-fit font-bold" onClick={onRestart}>
                        <RotateCcw className="mr-2 h-4 w-4" /> Mulai Import Baru
                    </Button>
                )}
            </CardContent>
        </Card>
    );
}

function StatusCard({ children, className = "text-slate-500" }: { children: ReactNode; className?: string }) {
    return <Card className="rounded-md border-border shadow-none"><CardContent className={`p-6 flex items-center gap-3 ${className}`}>{children}</CardContent></Card>;
}
