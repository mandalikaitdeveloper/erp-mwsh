import { useState } from "react";
import { Loader2, PlayCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { MonthPicker } from "@/components/ui/form/month-picker";
import { SelectFilter } from "@/components/ui/form/select";
import { useActiveChannels } from "../../use.issuance";
import { useFormFGIssuanceImportExecute } from "../use.import";
import type { ResponseFGIssuanceImportPreviewDTO } from "../import.schema";

interface Props {
    preview: ResponseFGIssuanceImportPreviewDTO;
    onExecuted: (importId: string) => void;
}

export function PreviewTable({ preview, onExecuted }: Props) {
    const { options: channels } = useActiveChannels();
    const execute = useFormFGIssuanceImportExecute();
    const now = new Date();
    const [period, setPeriod] = useState({ year: now.getFullYear(), month: now.getMonth() + 1 });
    const [channelCode, setChannelCode] = useState("ALL");

    const onExecute = () => {
        execute.mutate(
            { import_id: preview.import_id, year: period.year, month: period.month, channel_code: channelCode },
            { onSuccess: (data) => onExecuted(data.import_id) },
        );
    };

    return (
        <Card className="rounded-md border-border shadow-none">
            <CardHeader className="p-4 md:p-6">
                <p className="text-sm font-bold">
                    {preview.valid} baris valid, {preview.invalid} baris tidak valid dari {preview.total} total
                </p>
            </CardHeader>
            <CardContent className="p-6 border-t border-border flex flex-col gap-4">
                <div className="max-h-72 overflow-auto border border-border rounded-md">
                    <table className="w-full text-xs">
                        <thead>
                            <tr className="bg-slate-50 border-b border-border">
                                <th className="text-left px-3 py-2 text-[9px] font-black uppercase">CODE</th>
                                <th className="text-right px-3 py-2 text-[9px] font-black uppercase">QTY</th>
                                <th className="text-left px-3 py-2 text-[9px] font-black uppercase">ERRORS</th>
                            </tr>
                        </thead>
                        <tbody>
                            {preview.rows.map((row, index) => (
                                <tr key={`${row.code}-${index}`} className="border-b border-border">
                                    <td className="px-3 py-1.5 font-mono">{row.code}</td>
                                    <td className="px-3 py-1.5 text-right font-mono">{row.qty}</td>
                                    <td className="px-3 py-1.5 text-destructive">{row.errors.join(", ")}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                    <MonthPicker value={period} onChange={setPeriod} className="w-full sm:w-40" />
                    <SelectFilter value={channelCode} onChange={(value) => setChannelCode(String(value))} options={channels} className="w-full sm:w-40" />
                    <Button size="sm" className="font-bold" disabled={preview.valid === 0 || execute.isPending} onClick={onExecute}>
                        {execute.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <PlayCircle className="mr-2 h-4 w-4" />}
                        Jalankan Import
                    </Button>
                </div>
                {execute.isError && <p className="text-xs text-destructive">{execute.error.message}</p>}
            </CardContent>
        </Card>
    );
}
