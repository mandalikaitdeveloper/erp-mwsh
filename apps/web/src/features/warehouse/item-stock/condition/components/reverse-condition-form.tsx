import { Form } from "@/components/ui/form/main";
import { TextareaForm } from "@/components/ui/form/text.area";
import type { UseFormReturn } from "react-hook-form";

export function ReverseConditionForm({ form, readOnly }: { form: UseFormReturn<{ reason: string }>; readOnly: boolean }) {
    return (
        <Form methods={form}>
            <TextareaForm name="reason" label="Alasan" required maxLength={500} readOnly={readOnly} error={form.formState.errors.reason} />
        </Form>
    );
}
