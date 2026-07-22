import { CheckCircle2, Loader2, XCircle } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { useFGIssuanceImportStatus } from "../use.import";

interface Props {
    importId: string;
}

export function ProgressPanel({ importId }: Props) {
    const { data } = useFGIssuanceImportStatus(importId);
    if (!data) return null;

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
                        <span className="text-sm font-bold">Import gagal, hubungi admin jika berulang</span>
                    </div>
                ) : (
                    <div className="flex items-center gap-2 text-slate-500">
                        <Loader2 className="h-5 w-5 animate-spin" />
                        <span className="text-sm font-bold">Memproses... {data.progress}%</span>
                    </div>
                )}
                <Progress value={data.progress} className="h-2" />
                {data.result && (
                    <p className="text-xs text-muted-foreground">
                        Diterapkan: {data.result.applied}, Dilewati: {data.result.skipped}
                    </p>
                )}
            </CardContent>
        </Card>
    );
}
