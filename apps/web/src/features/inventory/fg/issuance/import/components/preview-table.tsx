import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { FileUp, Loader2, PlayCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Form } from "@/components/ui/form/main";
import { MonthPicker } from "@/components/ui/form/month-picker";
import { SelectForm } from "@/components/ui/form/select";
import { handleApiFormError } from "@/lib/utils/error";
import { ApiClientError } from "@/lib/api";
import { useActiveChannels } from "../../use.issuance";
import { useFormFGIssuanceImportExecute } from "../use.import";
import {
    RequestExecuteFGIssuanceImportSchema,
    type RequestExecuteFGIssuanceImportDTO,
    type ResponseFGIssuanceImportPreviewDTO,
} from "@erp/shared/inventory/fg/issuance/import/import.schema";

interface Props {
    preview: ResponseFGIssuanceImportPreviewDTO;
    onExecuted: (importId: string) => void;
    onChangeFile: () => void;
}

export function PreviewTable({ preview, onExecuted, onChangeFile }: Props) {
    const { options: channels } = useActiveChannels();
    const execute = useFormFGIssuanceImportExecute();
    const [executeError, setExecuteError] = useState<string | null>(null);
    const now = new Date();
    const form = useForm<RequestExecuteFGIssuanceImportDTO>({
        resolver: zodResolver(RequestExecuteFGIssuanceImportSchema),
        defaultValues: {
            import_id: preview.import_id,
            year: now.getFullYear(),
            month: now.getMonth() + 1,
            channel_code: "ALL",
        },
    });

    const onExecute = async (body: RequestExecuteFGIssuanceImportDTO) => {
        setExecuteError(null);
        try {
            const data = await execute.mutateAsync(body);
            onExecuted(data.import_id);
        } catch (error) {
            if (!handleApiFormError(error, form.setError)) {
                setExecuteError(error instanceof ApiClientError ? error.message : "Import gagal dijalankan. Silakan coba lagi.");
            }
        }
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
                <Form methods={form} onSubmit={form.handleSubmit(onExecute)}>
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-end gap-2">
                        <Controller
                            control={form.control}
                            name="month"
                            render={({ field: monthField }) => (
                                <div className="w-full sm:w-44">
                                    <label className="block uppercase text-[10px] font-extrabold text-muted-foreground mb-1.5">Periode</label>
                                    <MonthPicker
                                        value={{ month: monthField.value, year: form.watch("year") }}
                                        onChange={(value) => {
                                            monthField.onChange(value.month);
                                            form.setValue("year", value.year, { shouldValidate: true });
                                        }}
                                    />
                                </div>
                            )}
                        />
                        <SelectForm
                            control={form.control}
                            name="channel_code"
                            label="Channel"
                            options={channels}
                            error={form.formState.errors.channel_code}
                            className="w-full sm:w-44"
                        />
                        <Button type="submit" size="sm" className="font-bold" disabled={preview.valid === 0 || execute.isPending}>
                            {execute.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <PlayCircle className="mr-2 h-4 w-4" />}
                            Jalankan Import
                        </Button>
                        <Button type="button" variant="outline" size="sm" className="font-bold" disabled={execute.isPending} onClick={onChangeFile}>
                            <FileUp className="mr-2 h-4 w-4" /> Ganti File
                        </Button>
                    </div>
                </Form>
                {executeError && <div role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-xs text-destructive">{executeError}</div>}
            </CardContent>
        </Card>
    );
}
