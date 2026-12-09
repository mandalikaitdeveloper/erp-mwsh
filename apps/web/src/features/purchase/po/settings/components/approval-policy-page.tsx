import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useSetAtom } from "jotai";
import { AlertCircle } from "lucide-react";
import { Can } from "@/components/auth/can";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Form } from "@/components/ui/form/main";
import { SelectForm } from "@/components/ui/form/select";
import { TextareaForm } from "@/components/ui/form/text.area";
import { usePageTitle } from "@/components/providers/page-title";
import { ApiClientError } from "@/lib/api";
import { handleApiFormError } from "@/lib/utils/error";
import { PERMISSIONS } from "@/shared/permissions";
import { errorAtom, notificationAtom } from "@/shared/store";
import type { ResponsePurchaseApprovalPolicyDTO } from "@erp/shared/purchase/po/settings.schema";
import { isApprovalPolicyConflict } from "@/features/purchase/po/po-approval-policy";
import { useFormPurchaseApprovalPolicy, usePurchaseApprovalPolicy } from "@/features/purchase/po/use.po";
import {
    APPROVAL_MODE_OPTIONS,
    ApprovalPolicyFormSchema,
    approvalModeLabel,
    approvalModeValue,
    toApprovalPolicyRequest,
    type ApprovalPolicyFormValues,
} from "../approval-policy-form.schema";

// The wire field `po_approval_enabled` is the form control `mode`.
const policyFieldPath = (path: string | Array<string | number>): "mode" | null =>
    (Array.isArray(path) ? path.join(".") : path) === "po_approval_enabled" ? "mode" : null;

const MODE_OPTIONS = APPROVAL_MODE_OPTIONS.map((option) => ({ value: option.value, label: option.label }));

/** Pengaturan System: the saved "Persetujuan PO" mode, and a form that changes it with a required reason. */
export function ApprovalPolicyPage() {
    usePageTitle("Pengaturan System");
    const { policy, isLoading, isError, isFetching, refetch } = usePurchaseApprovalPolicy(true);

    return (
        <div className="flex w-full flex-col gap-5">
            <div className="space-y-1">
                <h1 className="text-2xl font-bold tracking-tight text-primary">Pengaturan System</h1>
                <p className="text-sm text-muted-foreground">Atur kebijakan yang berlaku untuk seluruh sistem.</p>
            </div>
            <section aria-labelledby="persetujuan-po-title">
            <Card className="rounded-md border-border shadow-none">
                <CardHeader className="p-4 md:p-6">
                    <h2 id="persetujuan-po-title" className="text-base font-bold">Persetujuan PO</h2>
                </CardHeader>
                <CardContent className="flex flex-col gap-4 border-t border-border p-4 md:p-6">
                    {isLoading && <Skeleton className="h-40 w-full" />}
                    {isError && policy === undefined && (
                        <div role="alert" className="flex flex-col items-start gap-3">
                            <p className="text-sm font-semibold">Gagal memuat pengaturan persetujuan PO</p>
                            <Button variant="outline" size="sm" onClick={() => void refetch()}>Coba lagi</Button>
                        </div>
                    )}
                    {policy !== undefined && (
                        <Can perm={PERMISSIONS.system.settingsManage} fallback={<ApprovalPolicyReadOnly policy={policy} />}>
                            <ApprovalPolicyForm policy={policy} refreshing={isFetching} onRetry={() => void refetch()} />
                        </Can>
                    )}
                </CardContent>
            </Card>
            </section>
        </div>
    );
}

function ApprovalPolicyReadOnly({ policy }: { policy: ResponsePurchaseApprovalPolicyDTO }) {
    return (
        <div className="flex flex-col gap-1">
            <p className="text-sm font-semibold text-foreground">Mode saat ini: {approvalModeLabel(policy.po_approval_enabled)}</p>
            <p className="text-xs text-muted-foreground">Anda tidak punya akses mengubah pengaturan ini.</p>
        </div>
    );
}

type ApprovalPolicyFormProps ={ policy: ResponsePurchaseApprovalPolicyDTO; refreshing: boolean; onRetry: () => void };

function ApprovalPolicyForm({ policy, refreshing, onRetry }: ApprovalPolicyFormProps) {
    const update = useFormPurchaseApprovalPolicy();
    const setError = useSetAtom(errorAtom);
    const setNotification = useSetAtom(notificationAtom);
    const [conflict, setConflict] = useState(false);
    // The revision the server rejected. It stays unusable until a different revision loads: a failed or unchanged reload
    // keeps the old policy in the cache, and that policy is neither the current mode nor safe to send again.
    const [rejectedRevision, setRejectedRevision] = useState<string | null>(null);
    const stale = rejectedRevision === policy.revision;
    // Defaults are read once: a refetch after a conflict must not replace the proposal under review.
    const form = useForm<ApprovalPolicyFormValues>({
        resolver: zodResolver(ApprovalPolicyFormSchema),
        defaultValues: { mode: approvalModeValue(policy.po_approval_enabled), reason: "" },
    });
    const mode = useWatch({ control: form.control, name: "mode" });
    const unchanged = mode === approvalModeValue(policy.po_approval_enabled);

    const onSubmit = async (values: ApprovalPolicyFormValues) => {
        setConflict(false);
        try {
            const saved = await update.mutateAsync(toApprovalPolicyRequest(values, policy.revision));
            setNotification({ title: "Pengaturan System", message: `Persetujuan PO ${approvalModeLabel(saved.po_approval_enabled).toLowerCase()}` });
            form.reset({ mode: approvalModeValue(saved.po_approval_enabled), reason: "" });
        } catch (error) {
            if (isApprovalPolicyConflict(error) || (error instanceof ApiClientError && error.status === 409)) {
                setConflict(true);
                setRejectedRevision(policy.revision);
                return;
            }
            // A path with no control of its own (such as the revision) shows in the form message, not on a hidden field.
            const setFieldError: typeof form.setError = (name, issue) => form.setError(name === "mode" || name === "reason" ? name : "root.server", issue);
            const handled = handleApiFormError(error, setFieldError, { onUnmappedIssue: (message) => setError({ message }), mapPath: policyFieldPath });
            if (!handled) setError({ message: error instanceof Error && error.message ? error.message : "Gagal menyimpan pengaturan" });
        }
    };

    return (
        <Form methods={form} onSubmit={form.handleSubmit(onSubmit)} noValidate className="flex w-full max-w-xl flex-col gap-4">
            <p className="text-sm font-semibold text-foreground">
                {stale ? "Mode saat ini belum dimuat ulang" : `Mode saat ini: ${approvalModeLabel(policy.po_approval_enabled)}`}
            </p>
            {form.formState.errors.root?.server?.message && (
                <Alert variant="destructive" className="py-2.5">
                    <AlertCircle className="size-4" aria-hidden />
                    <AlertDescription className="text-xs">{form.formState.errors.root.server.message}</AlertDescription>
                </Alert>
            )}
            {conflict && (
                <Alert variant="destructive" className="py-2.5">
                    <AlertCircle className="size-4" aria-hidden />
                    <AlertDescription className="flex flex-col items-start gap-2 text-xs">
                        <span>
                            Pengaturan sudah diubah pengguna lain.{" "}
                            {stale
                                ? refreshing
                                    ? "Memuat pengaturan terbaru..."
                                    : "Gagal memuat pengaturan terbaru. Penerapan ditahan sampai pengaturan yang baru berhasil dimuat."
                                : `Mode tersimpan sekarang: ${approvalModeLabel(policy.po_approval_enabled)}. Tinjau pilihan dan catatan Anda, lalu tekan Terapkan lagi.`}
                        </span>
                        {stale && !refreshing && <Button type="button" variant="outline" size="sm" onClick={onRetry}>Coba lagi</Button>}
                    </AlertDescription>
                </Alert>
            )}
            <div className="max-w-xs">
                <SelectForm name="mode" control={form.control} label="Mode persetujuan PO" options={MODE_OPTIONS} error={form.formState.errors.mode} required />
            </div>
            <TextareaForm
                name="reason"
                control={form.control}
                label="Catatan perubahan"
                placeholder="Jelaskan catatan perubahan ini"
                maxLength={500}
                error={form.formState.errors.reason}
                required
            />
            {unchanged && <p className="text-xs text-muted-foreground">Pilih mode yang berbeda dari mode saat ini untuk menerapkan perubahan.</p>}
            <footer className="flex justify-end border-t border-border pt-4">
                <Button type="submit" disabled={unchanged || update.isPending || refreshing || stale}>
                    {update.isPending ? "Menerapkan..." : "Terapkan"}
                </Button>
            </footer>
        </Form>
    );
}
