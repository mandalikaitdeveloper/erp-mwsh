import { FGFormActions } from "./fg-form-actions";
import { FGProductFields, FGPlanningFields } from "./fg-form-fields";
import { useForm, type SubmitHandler } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Form } from "@/components/ui/form/main";
import { handleApiFormError, isPairUnitLocked } from "@/lib/utils/error";
import { Can } from "@/components/auth/can";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";

import { RequestFGSchemaForm as RequestFGSchema, type RequestFGDTO, type ResponseFGDTO } from "../../fg.schema";
import { useFormInventoryFG, useInventoryFG } from "../../use.fg";
import { EditForecastGroupFields, type EditGroupingHandle } from "./edit-forecast-group-fields";
import { RequestFGGroupingChangeSchema } from "@erp/shared/inventory/fg/grouping/grouping.schema";
import { ApiClientError } from "@/lib/api";
import { withFGForecastAccess } from "../../../forecast-parameter-payload";
import { PairedRmSection } from "./paired-rm-section";

interface Props {
    slug: string;
    onSuccess?: (data: ResponseFGDTO) => void;
    onCancel?: () => void;
}

export function EditFGBody({ slug, onSuccess, onCancel }: Props) {
    const { fg, isLoading, refetch } = useInventoryFG(undefined, slug);
    const { update } = useFormInventoryFG();
    const { hasAll } = usePermissions();
    const canEditGrouping = hasAll([PERMISSIONS.inventory.fgWrite, PERMISSIONS.forecast.read, PERMISSIONS.forecast.settingsManage]);
    const groupingRef = useRef<EditGroupingHandle>(null);
    const [groupingReloading, setGroupingReloading] = useState(false);
    const [groupCreating, setGroupCreating] = useState(false);
    const initializedSlug = useRef<string | null>(null);
    const canEditForecast = hasAll([PERMISSIONS.inventory.fgWrite, PERMISSIONS.inventory.fgForecastRead, PERMISSIONS.inventory.fgForecastWrite]);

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
            z_value: 1.65,
            lead_time: 30,
            distribution_percentage: 0,
            safety_percentage: 0,
        },
    });

    useEffect(() => {
        if (fg?.slug === slug && initializedSlug.current !== slug) {
            initializedSlug.current = slug;
            // Planning fields are nested under forecast_param (null when the BE
            // omitted them from a legacy response) — fall back to defaults.
            form.reset({
                code: fg.code,
                name: fg.name,
                gender: fg.gender,
                status: fg.status,
                size: fg.size ?? undefined,
                category: fg.category,
                unit: fg.unit,
                description: fg.description ?? "",
                is_others: fg.is_others ?? false,
                z_value: fg.forecast_param?.z_value ?? 1.65,
                lead_time: fg.forecast_param?.lead_time ?? 30,
                distribution_percentage: fg.forecast_param?.distribution_percentage ?? 0,
                safety_percentage: fg.forecast_param?.safety_percentage ?? 0,
            });
        }
    }, [fg, form, slug]);

    const onSubmit: SubmitHandler<RequestFGDTO> = async (data) => {
        if (groupingReloading || groupCreating) return;
        try {
            // Masked or unauthorized planning defaults must not overwrite
            // stored parameters during an ordinary Master edit.
            const {
                code: _immutableCode,
                forecast_group: _createOnlyGroup,
                paired_rm: _createOnlyPair,
                ...rest
            } = data;
            const body = withFGForecastAccess(rest, canEditForecast);
            const change = canEditGrouping ? groupingRef.current?.getChange() : undefined;
            const parsed = change === undefined ? undefined : RequestFGGroupingChangeSchema.safeParse(change);
            if (parsed && !parsed.success) {
                form.setError("forecast_group.version", { message: parsed.error.issues[0].message });
                return;
            }
            const res = await update.mutateAsync({ slug, body: { ...body, ...(parsed?.success ? { forecast_group_change: parsed.data } : {}) } });
            onSuccess?.(res);
        } catch (error) {
            // FG paired RM link P12: a paired FG keeps the unit of its paired RM.
            if (isPairUnitLocked(error)) {
                form.setError("unit", { type: "server", message: error.message });
                return;
            }
            if (error instanceof ApiClientError && error.status === 409) {
                form.setError("forecast_group.version", { message: error.message });
                return;
            }
            handleApiFormError(error, form.setError, {
                mapPath: path => {
                    const segments = Array.isArray(path) ? path.map(String) : path.split(".");
                    if (segments[0] !== "forecast_group_change") return null;
                    const field = segments.at(-1);
                    if (field === "role") return "forecast_group.role";
                    if (field === "id") return "forecast_group.id";
                    return "forecast_group.version";
                },
            });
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
                    <FGPlanningFields canEdit={canEditForecast} />
                </div>

                <Can allOf={[PERMISSIONS.inventory.fgWrite, PERMISSIONS.forecast.read, PERMISSIONS.forecast.settingsManage]}>
                    {fg && <EditForecastGroupFields key={slug} ref={groupingRef} fg={fg} refetchFG={refetch} onReloadingChange={setGroupingReloading} onCreatingChange={setGroupCreating} onReloaded={() => form.clearErrors("forecast_group")} eligible={["ACTIVE", "FAVOURITE"].includes(form.watch("status") ?? fg.status)} errors={{
                        id: form.formState.errors.forecast_group?.id?.message,
                        version: form.formState.errors.forecast_group?.version?.message,
                        role: form.formState.errors.forecast_group?.role?.message,
                    }} />}
                </Can>

                <PairedRmSection fg={fg} />
            </div>
            <FGFormActions onCancel={onCancel} pending={update.isPending} disabled={update.isPending || groupingReloading || groupCreating} label="Update Produk" />
        </Form>
    );
}
