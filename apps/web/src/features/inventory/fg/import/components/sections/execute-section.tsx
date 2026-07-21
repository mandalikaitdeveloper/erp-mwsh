import { Loader2 } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";

interface ExecuteSectionProps {
    shown: number;
    statusState?: string;
}

export function ExecuteSection({ shown, statusState }: ExecuteSectionProps) {
    return (
        <Card className="animate-in zoom-in-95 rounded-md border-slate-200 shadow-none bg-white">
            <CardContent className="flex flex-col items-center justify-center py-20 gap-8">
                <div className="relative">
                    <div className="w-20 h-20 rounded-full border-4 border-slate-100 flex items-center justify-center">
                        <Loader2 className="w-10 h-10 text-primary animate-spin" />
                    </div>
                    <div className="absolute -bottom-2 -right-2 bg-white rounded-full p-1 border border-slate-100">
                        <div className="bg-primary/10 rounded-full p-1.5 text-[10px] font-black text-primary">
                            {shown}%
                        </div>
                    </div>
                </div>
                <div className="text-center w-full max-w-sm space-y-4">
                    <h3 className="text-lg font-bold text-slate-800 uppercase tracking-tight">Sedang Memproses Import</h3>
                    <p className="text-sm text-slate-500">
                        Mohon jangan tutup halaman ini. Sistem sedang memasukkan data ke dalam database.
                    </p>
                    <Progress value={shown} className="h-2 rounded-full bg-slate-100" />
                    <div className="flex justify-between text-[10px] font-black uppercase tracking-widest text-slate-400">
                        <span>Status: {statusState}</span>
                        <span>{shown}% Selesai</span>
                    </div>
                </div>
            </CardContent>
        </Card>
    );
}
