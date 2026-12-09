import { FGFormActions } from "./fg-form-actions";
import { FGProductFields } from "./fg-form-fields";
import { useForm, type SubmitHandler } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { useEffect, useRef } from "react";

import { Form } from "@/components/ui/form/main";
import { handleApiFormError, isPairUnitLocked } from "@/lib/utils/error";

import { RequestFGSchemaForm as RequestFGSchema, toFGFormValues, type RequestFGDTO, type ResponseFGDTO } from "@/features/inventory/fg/fg.schema";
import { useFormInventoryFG, useInventoryFG } from "@/features/inventory/fg/use.fg";
import { PairedRmSection } from "./paired-rm-section";
import { RmRecommendationFields } from "./rm-recommendation-fields";

interface Props {
    slug: string;
    onSuccess?: (data: ResponseFGDTO) => void;
    onCancel?: () => void;
}

export function EditFGBody({ slug, onSuccess, onCancel }: Props) {
    const { fg, isLoading } = useInventoryFG(undefined, slug);
    const { update } = useFormInventoryFG();
    const initializedSlug = useRef<string | null>(null);

    const form = useForm({
        resolver: zodResolver(RequestFGSchema),
        defaultValues: {
            code: "",
            name: "",
            gender: "UNISEX",
            status: "ACTIVE",
            category: "",
            unit: "",
            description: "",
            is_others: false,
        },
    });

    useEffect(() => {
        if (fg?.slug === slug && initializedSlug.current !== slug) {
            initializedSlug.current = slug;
            form.reset(toFGFormValues(fg));
        }
    }, [fg, form, slug]);

    const onSubmit: SubmitHandler<RequestFGDTO> = async (data) => {
        try {
            const { code: _immutableCode, paired_rm: _createOnlyPair, ...body } = data;
            const res = await update.mutateAsync({ slug, body });
            onSuccess?.(res);
        } catch (error) {
            // FG paired RM link P12: a paired FG keeps the unit of its paired RM.
            if (isPairUnitLocked(error)) {
                form.setError("unit", { type: "server", message: error.message });
                return;
            }
            handleApiFormError(error, form.setError);
        }
    };

    if (isLoading || !fg) {
        return (
            <div className="flex flex-col items-center justify-center py-20 gap-3">
                <Loader2 className="h-8 w-8 animate-spin text-primary" />
                <span className="text-sm font-medium text-muted-foreground">Memuat data produk...</span>
            </div>

        );
    }

    return (
        <Form methods={form} onSubmit={form.handleSubmit(onSubmit)} className="flex min-h-0 flex-1 flex-col overflow-hidden">
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4 sm:px-6">
                <p className="text-xs text-muted-foreground">Kolom bertanda <span className="font-semibold text-destructive">*</span> wajib diisi.</p>
                <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
                    <FGProductFields codeReadOnly />
                    <div className="flex min-w-0 flex-col gap-4">
                        <RmRecommendationFields name="count_fg_stock_in_rm_planning" showPairHint={fg.paired_rm === null} />
                    </div>
                </div>

                <PairedRmSection fg={fg} />
            </div>
            <FGFormActions onCancel={onCancel} pending={update.isPending} disabled={update.isPending} label="Update Produk" />
        </Form>
    );
}
