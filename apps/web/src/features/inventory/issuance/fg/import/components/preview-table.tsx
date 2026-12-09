import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { AlertCircle, ArrowRight, CheckCircle2, Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Form } from "@/components/ui/form/main";
import { MonthPicker } from "@/components/ui/form/month-picker";
import { latestClosedPeriod } from "@erp/shared/lib/period-month";
import { SelectForm } from "@/components/ui/form/select";
import { cn } from "@/lib/utils";
import { handleApiFormError } from "@/lib/utils/error";
import { ApiClientError } from "@/lib/api";
import { useActiveChannels } from "@/features/inventory/issuance/fg/use.issuance";
import { useFormFGIssuanceImportExecute } from "../use.import";
import {
    RequestExecuteFGIssuanceImportSchema,
    type RequestExecuteFGIssuanceImportDTO,
    type ResponseFGIssuanceImportPreviewDTO,
} from "@erp/shared/inventory/issuance/fg/import/import.schema";

interface Props {
    preview: ResponseFGIssuanceImportPreviewDTO;
    onExecuted: (importId: string) => void;
    onChangeFile: () => void;
}

export function PreviewTable({ preview, onExecuted, onChangeFile }: Props) {
    const { options: channels } = useActiveChannels();
    const execute = useFormFGIssuanceImportExecute();
    const [executeError, setExecuteError] = useState<string | null>(null);
    const isMulti = preview.mode === "multi";
    const latest = latestClosedPeriod();
    const form = useForm<RequestExecuteFGIssuanceImportDTO>({
        resolver: zodResolver(RequestExecuteFGIssuanceImportSchema),
        defaultValues: {
            import_id: preview.import_id,
            year: latest.year,
            month: latest.month,
            ...(isMulti ? {} : { channel_code: "ALL" }),
        },
    });

    const onExecute = async (body: RequestExecuteFGIssuanceImportDTO) => {
        setExecuteError(null);
        try {
            const data = await execute.mutateAsync(isMulti
                ? { import_id: preview.import_id, year: body.year, month: body.month }
                : body);
            onExecuted(data.import_id);
        } catch (error) {
            if (!handleApiFormError(error, form.setError)) {
                setExecuteError(error instanceof ApiClientError ? error.message : "Import gagal dijalankan. Silakan coba lagi.");
            }
        }
    };

    return (
        <Card className="rounded-md border-border shadow-none">
            <CardContent className="flex flex-col gap-6 p-4 md:p-6">
                <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                    <Badge variant="outline" className="rounded-full border-primary/20 bg-primary/5 px-3 py-1 text-[10px] font-black uppercase tracking-widest text-primary">
                        {preview.total} {isMulti ? "Entry Tulis" : "Baris"}
                    </Badge>
                    <Badge variant="outline" className="rounded-full border-success/25 bg-success/10 px-3 py-1 text-[10px] font-black uppercase tracking-widest text-success">
                        {preview.valid} Valid
                    </Badge>
                    {preview.invalid > 0 && (
                        <Badge variant="outline" className="rounded-full border-destructive/25 bg-destructive/10 px-3 py-1 text-[10px] font-black uppercase tracking-widest text-destructive">
                            {preview.invalid} Invalid
                        </Badge>
                    )}
                </div>
                {isMulti && (
                    <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
                        <span>{preview.source_rows} Baris CSV</span>
                        <span>{preview.empty_cells} Sel Kosong</span>
                        <span>Channel: {preview.channels?.map((channel) => `${channel.code} (${channel.name})`).join(", ")}</span>
                    </div>
                )}
                {preview.invalid > 0 && preview.valid > 0 && (
                    <p role="status" className="rounded-md border border-warning/25 bg-warning/10 p-3 text-xs text-warning">
                        Hanya {preview.valid} entry valid akan diterapkan. {preview.invalid} entry tidak valid akan dilewati.
                    </p>
                )}
                <div className="max-h-72 overflow-auto border border-border rounded-md">
                    <table className="w-full text-xs [&_th]:border-r [&_th]:border-border [&_th:last-child]:border-r-0 [&_td]:border-r [&_td]:border-border [&_td:last-child]:border-r-0">
                        <thead className="sticky top-0 bg-muted">
                            <tr className="border-b border-border">
                                <th className="text-left px-3 py-2 text-[9px] font-black uppercase">Status</th>
                                <th className="text-left px-3 py-2 text-[9px] font-black uppercase">{isMulti ? "SKU" : "Code"}</th>
                                {isMulti && <th className="text-left px-3 py-2 text-[9px] font-black uppercase">Channel</th>}
                                {isMulti && <th className="text-right px-3 py-2 text-[9px] font-black uppercase">Baris CSV</th>}
                                <th className="text-right px-3 py-2 text-[9px] font-black uppercase">Qty</th>
                                <th className="text-left px-3 py-2 text-[9px] font-black uppercase">Error</th>
                            </tr>
                        </thead>
                        <tbody>
                            {preview.rows.map((row, index) => {
                                const hasError = row.errors.length > 0;
                                return (
                                    <tr key={`${row.code}-${index}`} className={cn("border-b border-border align-top last:border-0 hover:bg-muted/30", hasError && "bg-destructive/10")}>
                                        <td className="p-2">
                                            {hasError
                                                ? <AlertCircle aria-label="Baris tidak valid" className="h-4 w-4 text-destructive" />
                                                : <CheckCircle2 aria-label="Baris valid" className="h-4 w-4 text-success" />}
                                        </td>
                                        <td className="p-2 font-mono text-[10px] font-bold text-foreground">{row.code}</td>
                                        {isMulti && <td className="p-2 text-foreground">{row.channel_code}</td>}
                                        {isMulti && <td className="p-2 text-right tabular-nums text-muted-foreground">{row.source_row}</td>}
                                        <td className="p-2 text-right font-mono text-xs text-muted-foreground">{row.qty}</td>
                                        <td className="p-2">
                                            {row.errors.map((message) => <p key={message} className="text-[10px] font-medium text-destructive">{message}</p>)}
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
                <Form methods={form} onSubmit={form.handleSubmit(onExecute)}>
                    <div
                        data-testid="fg-import-execute-grid"
                        className={cn(
                            "grid gap-3 sm:grid-cols-2 lg:items-end",
                            // Multi-channel has no Channel field; keep the action
                            // column wide so the buttons never overlap Periode.
                            isMulti ? "lg:grid-cols-[11rem_1fr]" : "lg:grid-cols-[11rem_11rem_1fr]",
                        )}
                    >
                        <Controller
                            control={form.control}
                            name="month"
                            render={({ field }) => (
                                <div aria-label="Periode" className="w-full">
                                    <label className="mb-1.5 block text-[10px] font-extrabold uppercase text-muted-foreground">Periode</label>
                                    <MonthPicker
                                        max={latest}
                                        value={{ month: field.value, year: form.watch("year") }}
                                        onChange={(value) => {
                                            field.onChange(value.month);
                                            form.setValue("year", value.year, { shouldValidate: true });
                                        }}
                                    />
                                </div>
                            )}
                        />
                        {!isMulti && <SelectForm
                            control={form.control}
                            name="channel_code"
                            label="Channel"
                            options={channels}
                            error={form.formState.errors.channel_code}
                        />}
                        <div className="flex min-w-0 flex-col-reverse gap-2 sm:col-span-2 sm:flex-row sm:justify-end lg:col-span-1">
                            <Button type="button" variant="ghost" className="font-bold text-muted-foreground" disabled={execute.isPending} onClick={onChangeFile}>
                                Ganti File
                            </Button>
                            <Button type="submit" className="font-black uppercase tracking-widest" disabled={preview.valid === 0 || execute.isPending}>
                                {execute.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ArrowRight className="mr-2 h-4 w-4" />}
                                Jalankan Import
                            </Button>
                        </div>
                    </div>
                </Form>
                {executeError && <div role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-xs text-destructive">{executeError}</div>}
            </CardContent>
        </Card>
    );
}
