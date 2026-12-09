import { FGFormActions } from "./fg-form-actions";
import { FGProductFields } from "./fg-form-fields";
import { RmRecommendationFields } from "./rm-recommendation-fields";
import { CreatePairedRmFields } from "./create-paired-rm-fields";
import { ApiClientError } from "@/lib/api";
import { useSetAtom } from "jotai";
import { errorAtom } from "@/shared/store";
import { useForm, type SubmitHandler } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";

import { Form } from "@/components/ui/form/main";
import { handleApiFormError } from "@/lib/utils/error";

import { RequestFGSchemaForm as RequestFGSchema, type RequestFGDTO, type ResponseFGDTO } from "@/features/inventory/fg/fg.schema";
import { useFormInventoryFG } from "@/features/inventory/fg/use.fg";

interface Props {
    onSuccess?: (data: ResponseFGDTO) => void;
    onCancel?: () => void;
}

// Category, size and unit are combobox-backed by `/master/fg-category`,
// `/master/size` and `/master/unit` — select existing or type a new value;
// the FG create/update endpoint getOrCreates category/unit by name and size
// by value either way. The forecast group and parameters live on the FG item (S8 BR13).
export function CreateFGBody({ onSuccess, onCancel }: Props) {
    const { create } = useFormInventoryFG();
    const setError = useSetAtom(errorAtom);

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

    const onSubmit: SubmitHandler<RequestFGDTO> = async (data) => {
        try {
            const res = await create.mutateAsync(data);
            onSuccess?.(res);
        } catch (error) {
            if (handleApiFormError(error, form.setError)) {
                return;
            } else if (data.paired_rm && error instanceof ApiClientError && [404, 409, 422].includes(error.status)) {
                // README PC1: a refused pair creates no FG; show the server message at the RM Pasangan block.
                form.setError("paired_rm", { type: "server", message: error.message });
            } else {
                setError({ message: error instanceof ApiClientError ? error.message : "Gagal menyimpan produk" });
            }
        }
    };

    return (
        <Form methods={form} onSubmit={form.handleSubmit(onSubmit)} className="flex min-h-0 flex-1 flex-col overflow-hidden">
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4 sm:px-6">
                <p className="text-xs text-muted-foreground">Kolom bertanda <span className="font-semibold text-destructive">*</span> wajib diisi.</p>
                <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
                    <FGProductFields />
                    <div className="flex min-w-0 flex-col gap-4">
                        {/* The hint shows only for "Tanpa RM pasangan": CreatePairedRmFields clears paired_rm for it (FG ui.md item 3). */}
                        <RmRecommendationFields name="count_fg_stock_in_rm_planning" showPairHint={!form.watch("paired_rm")} />
                    </div>
                </div>

                <CreatePairedRmFields />
            </div>
            <FGFormActions onCancel={onCancel} pending={create.isPending} disabled={create.isPending} label="Simpan Produk" />
        </Form>
    );
}
