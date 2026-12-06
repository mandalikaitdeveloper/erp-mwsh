import { useMemo, useRef } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { CsvRulesAlert } from "@/components/import/csv-rules-alert";
import { Button } from "@/components/ui/button";
import { DatePickerForm } from "@/components/ui/form/date-picker";
import { Form } from "@/components/ui/form/main";
import { createOutletSalesPreviewFormSchema, jakartaBusinessDate, type OutletSalesPreviewFormValues } from "../outlet-sales-form.schema";
import { OUTLET_SALES_FORMAT_HELP } from "../outlet-sales-wizard";

interface Props {
    pending: boolean;
    templatePending?: boolean;
    onFile: (file: File, salesDate: string) => void;
    onTemplate: () => void;
}

/**
 * Step 1 of the wizard: the sales date (no default, BR88), the template, and the CSV file. "Pilih File" opens the file picker only
 * after the date passes its check, as the S7d Gudang field does. The calendar leaves a later day open on purpose: the field error
 * names the rule, and the server stays the authority (STOCK_DATE_INVALID).
 */
export function OutletSalesUploadSection({ pending, templatePending, onFile, onTemplate }: Props) {
    const input = useRef<HTMLInputElement>(null);
    // The upper limit is today in Asia/Jakarta, read when the section mounts.
    const schema = useMemo(() => createOutletSalesPreviewFormSchema(jakartaBusinessDate()), []);
    const form = useForm<OutletSalesPreviewFormValues>({ resolver: zodResolver(schema), defaultValues: { sales_date: "" } });

    const openFilePicker = async () => {
        if (await form.trigger("sales_date")) input.current?.click();
    };

    return (
        <Form methods={form} className="grid gap-3">
            <CsvRulesAlert />
            <div className="flex flex-wrap items-end gap-3">
                {/* A fixed width: the picker sits in a flex row with two buttons (L388). */}
                <div className="w-56">
                    <DatePickerForm
                        name="sales_date"
                        control={form.control}
                        label="Tanggal Penjualan"
                        required
                        disabled={pending}
                        error={form.formState.errors.sales_date}
                    />
                </div>
                <Button type="button" variant="outline" onClick={onTemplate} disabled={pending || templatePending}>
                    {templatePending ? "Mengunduh..." : "Unduh Template"}
                </Button>
                <Button type="button" variant="outline" onClick={() => void openFilePicker()} disabled={pending}>
                    Pilih File
                </Button>
                <input
                    ref={input}
                    type="file"
                    accept=".csv,text/csv"
                    className="hidden"
                    aria-label="File CSV"
                    onChange={(event) => {
                        const file = event.target.files?.[0];
                        // Clear the value, so that the same file can be picked again after an upload.
                        event.target.value = "";
                        if (file) onFile(file, form.getValues("sales_date"));
                    }}
                />
            </div>
            <p className="text-sm text-muted-foreground">{OUTLET_SALES_FORMAT_HELP}</p>
            {pending && <p className="text-sm text-muted-foreground">Memproses file...</p>}
        </Form>
    );
}
