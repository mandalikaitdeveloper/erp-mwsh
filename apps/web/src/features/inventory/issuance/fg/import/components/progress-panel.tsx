import { useEffect } from "react";
import { AlertTriangle, CheckCircle2, Loader2, RotateCcw, XCircle } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardFooter } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { useFGIssuanceImportStatus } from "../use.import";

interface Props {
    importId: string;
    phase: "execute" | "result";
    onCompleted: () => void;
    onRestart: () => void;
    onBack: () => void;
}

function StatusCard({ children, className = "text-muted-foreground" }: { children: ReactNode; className?: string }) {
    return <Card className="rounded-md border-border shadow-none"><CardContent className={`p-6 flex items-center gap-3 ${className}`}>{children}</CardContent></Card>;
}

export function ProgressPanel({ importId, phase, onCompleted, onRestart, onBack }: Props) {
    const status = useFGIssuanceImportStatus(importId);
    const { data } = status;

    useEffect(() => {
        if (data?.state === "completed" && data.result) onCompleted();
    }, [onCompleted, data?.result, data?.state]);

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
        return (
            <StatusCard className="text-warning">
                <AlertTriangle className="h-5 w-5" />
                <div className="flex flex-1 flex-col gap-2">
                    <span className="text-sm font-bold">Status import belum tersedia</span>
                    <div className="flex flex-wrap gap-2">
                        <Button type="button" variant="outline" size="sm" className="font-bold" disabled={status.isFetching} onClick={() => void status.refetch()}>
                            {status.isFetching && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Coba Lagi
                        </Button>
                        <Button type="button" variant="outline" size="sm" className="font-bold" onClick={onRestart}>
                            <RotateCcw className="mr-2 h-4 w-4" /> Mulai Import Baru
                        </Button>
                    </div>
                </div>
            </StatusCard>
        );
    }

    if (data.state === "unknown") {
        return (
            <StatusCard className="text-warning">
                <AlertTriangle className="h-5 w-5" />
                <div className="flex flex-1 flex-col gap-2">
                    <span className="text-sm font-bold">Status import tidak diketahui</span>
                    <Button type="button" variant="outline" size="sm" className="w-fit font-bold" onClick={onRestart}>
                        <RotateCcw className="mr-2 h-4 w-4" /> Mulai Import Baru
                    </Button>
                </div>
            </StatusCard>
        );
    }

    if (data.state === "failed") {
        return (
            <StatusCard className="text-destructive">
                <XCircle className="h-5 w-5" />
                <div className="flex flex-1 flex-col gap-2">
                    <span className="text-sm font-bold">{data.failedReason || "Import gagal, hubungi admin jika berulang"}</span>
                    <Button type="button" variant="outline" size="sm" className="w-fit font-bold" onClick={onRestart}>
                        <RotateCcw className="mr-2 h-4 w-4" /> Mulai Import Baru
                    </Button>
                </div>
            </StatusCard>
        );
    }

    if (data.state === "completed" && !data.result) {
        return (
            <StatusCard className="text-destructive">
                <XCircle className="h-5 w-5" />
                <div className="flex flex-1 flex-col gap-2">
                    <span className="text-sm font-bold">Hasil import tidak tersedia</span>
                    <span className="text-xs">Import selesai, tetapi ringkasan hasil tidak dapat dibaca.</span>
                    <Button type="button" variant="outline" size="sm" className="w-fit font-bold" onClick={onRestart}>
                        <RotateCcw className="mr-2 h-4 w-4" /> Mulai Import Baru
                    </Button>
                </div>
            </StatusCard>
        );
    }

    if (data.state === "completed" && phase === "result" && data.result) {
        return (
            <Card className="overflow-hidden rounded-md border-border shadow-none">
                <CardHeader className="pt-10 text-center">
                    <div className="mx-auto mb-6 w-fit rounded-full border border-success/25 bg-success/10 p-5">
                        <CheckCircle2 className="h-12 w-12 text-success" />
                    </div>
                    <h2 className="text-2xl font-bold uppercase tracking-tight text-foreground">Import Selesai</h2>
                    <p className="mt-1 text-sm font-medium text-muted-foreground">Data Pengeluaran FG telah selesai diproses.</p>
                </CardHeader>
                <CardContent className="space-y-6 py-8">
                    <div className="rounded-md border border-border bg-muted/30 p-4 text-sm text-muted-foreground">
                        <p>Periode: {String(data.result.month).padStart(2, "0")}/{data.result.year}</p>
                        <p className="mt-1">Channel: {data.result.mode === "multi" ? data.result.channel_codes?.join(", ") : data.result.channel_code}</p>
                        {data.result.mode === "multi" && (
                            <p className="mt-1">{data.result.source_rows} Baris CSV · {data.result.total} Entry Tulis · {data.result.empty_cells} Sel Kosong (tidak diubah)</p>
                        )}
                    </div>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div className="rounded-md border border-success/25 bg-success/10 p-5 text-center text-success">
                            <p className="mb-2 text-[10px] font-black uppercase tracking-widest">Diterapkan</p>
                            <p className="font-mono text-3xl font-black">{data.result.applied ?? 0}</p>
                        </div>
                        <div className="rounded-md border border-warning/25 bg-warning/10 p-5 text-center text-warning">
                            <p className="mb-2 text-[10px] font-black uppercase tracking-widest">Dilewati</p>
                            <p className="font-mono text-3xl font-black">{data.result.skipped ?? 0}</p>
                        </div>
                    </div>
                    {(data.result.warnings.length ?? 0) > 0 && (
                        <div className="rounded-md border border-warning/25 bg-warning/10 p-5">
                            <div className="mb-3 flex items-center gap-2 text-warning">
                                <AlertTriangle className="h-4 w-4" />
                                <h3 className="text-[11px] font-black uppercase tracking-widest">
                                    Peringatan ({data.result.warnings.length})
                                </h3>
                            </div>
                            <ul className="max-h-40 list-disc space-y-1 overflow-auto pl-5 text-xs font-medium text-warning">
                                {data.result.warnings.map((warning, index) => (
                                    <li key={`${index}-${warning}`}>{warning}</li>
                                ))}
                            </ul>
                        </div>
                    )}
                </CardContent>
                <CardFooter className="flex flex-col-reverse gap-2 border-t border-border bg-muted/30 px-6 py-6 sm:flex-row sm:justify-center">
                    <Button variant="outline" className="font-bold" onClick={onRestart}>Mulai Import Baru</Button>
                    <Button className="font-bold" onClick={onBack}>Kembali ke Pengeluaran FG</Button>
                </CardFooter>
            </Card>
        );
    }

    return (
        <Card className="rounded-md border-border shadow-none">
            <CardContent className="flex flex-col gap-3 p-6">
                <div className="flex items-center gap-2 text-muted-foreground">
                    <Loader2 className="h-5 w-5 animate-spin" />
                    <span className="text-sm font-bold">Memproses... {data.progress}%</span>
                </div>
                <Progress value={data.progress} className="h-2" />
                <p className="text-center text-[10px] font-medium text-muted-foreground">Mohon jangan tutup halaman ini.</p>
            </CardContent>
        </Card>
    );
}
