import { useEffect, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Can } from "@/components/auth/can";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Form } from "@/components/ui/form/main";
import { TextareaForm } from "@/components/ui/form/text.area";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { PERMISSIONS } from "@/shared/permissions";
import { useTransferPolicy, useActionUpdateTransferPolicy } from "../use.policy";
import { RequestStockTransferPolicySchema } from "@erp/shared/warehouse/transfer/policy/policy.schema";
import type { ResponseStockTransferPolicyDTO } from "@erp/shared/warehouse/transfer/policy/policy.schema";
import { handleApiFormError } from "@/lib/utils/error";
import { ApiClientError } from "@/lib/api";
import { formatWib } from "@/lib/utils";

const FormSchema = RequestStockTransferPolicySchema.omit({ idempotency_key: true, expected_revision: true });
type FormValues = { send_approval_enabled: boolean; receive_approval_enabled: boolean; reason: string };

export function TransferPolicyCard() {
  const policy = useTransferPolicy();
  return <Card><CardHeader><h2 className="text-base font-bold">Persetujuan Transfer Stok</h2></CardHeader><CardContent className="border-t border-border p-4 md:p-6">
    {policy.isPending && <Skeleton className="h-36 w-full" />}
    {policy.isError && <div role="alert" className="space-y-2"><p>Gagal memuat kebijakan transfer.</p><Button variant="outline" onClick={() => void policy.refetch()}>Coba lagi</Button></div>}
    {policy.data && <Can perm={PERMISSIONS.system.settingsManage} fallback={<PolicyReadOnly policy={policy.data} />}><PolicyEditor policy={policy.data} onReload={() => void policy.refetch()} /></Can>}
  </CardContent></Card>;
}

interface PolicyReadOnlyProps { policy: ResponseStockTransferPolicyDTO }

function PolicyReadOnly({ policy }: PolicyReadOnlyProps) {
  return <div className="space-y-2 text-sm"><p>Persetujuan sebelum kirim: {policy.send_approval_enabled ? "Aktif" : "Nonaktif"}</p><p>Persetujuan saat penerimaan: {policy.receive_approval_enabled ? "Aktif" : "Nonaktif"}</p><p className="text-xs text-muted-foreground">Anda tidak punya akses mengubah pengaturan ini.</p><PolicyHistory policy={policy} /></div>;
}

interface PolicyEditorProps { policy: ResponseStockTransferPolicyDTO; onReload: () => void }

function PolicyEditor({ policy, onReload }: PolicyEditorProps) {
  const update = useActionUpdateTransferPolicy();
  const [conflict, setConflict] = useState(false);
  const form = useForm<FormValues>({ resolver: zodResolver(FormSchema), defaultValues: { send_approval_enabled: policy.send_approval_enabled, receive_approval_enabled: policy.receive_approval_enabled, reason: "" } });
  useEffect(() => {
    form.reset({ send_approval_enabled: policy.send_approval_enabled, receive_approval_enabled: policy.receive_approval_enabled, reason: "" });
    setConflict(false);
  }, [form, policy.revision, policy.send_approval_enabled, policy.receive_approval_enabled]);
  const sendEnabled = useWatch({ control: form.control, name: "send_approval_enabled" });
  const receiveEnabled = useWatch({ control: form.control, name: "receive_approval_enabled" });
  const unchanged = sendEnabled === policy.send_approval_enabled && receiveEnabled === policy.receive_approval_enabled;
  const apply = async (values: FormValues) => {
    setConflict(false);
    try {
      const saved = await update.mutateAsync({ ...values, expected_revision: policy.revision });
      form.reset({ send_approval_enabled: saved.send_approval_enabled, receive_approval_enabled: saved.receive_approval_enabled, reason: "" });
    } catch (error) {
      const mapped = handleApiFormError(error, form.setError, { onUnmappedIssue: (message) => form.setError("root.server", { message }) });
      if (error instanceof ApiClientError && error.status === 409) {
        setConflict(true);
      } else if (!mapped) {
        form.setError("root.server", { message: error instanceof Error ? error.message : "Gagal memperbarui kebijakan" });
      }
    }
  };
  return <div className="space-y-4">
    {conflict && <Alert variant="destructive"><AlertDescription>Pengaturan sudah berubah. Muat ulang halaman. <Button type="button" variant="outline" size="sm" onClick={onReload}>Muat ulang</Button></AlertDescription></Alert>}
    <Form methods={form} onSubmit={form.handleSubmit(apply)} noValidate className="space-y-4">
      <label className="flex items-center justify-between gap-3 text-sm">Persetujuan sebelum kirim<Switch checked={sendEnabled} onCheckedChange={(value) => form.setValue("send_approval_enabled", value, { shouldDirty: true })} /></label>
      <label className="flex items-center justify-between gap-3 text-sm">Persetujuan saat penerimaan<Switch checked={receiveEnabled} onCheckedChange={(value) => form.setValue("receive_approval_enabled", value, { shouldDirty: true })} /></label>
      <TextareaForm control={form.control} name="reason" label="Alasan perubahan" placeholder="Jelaskan alasan perubahan" maxLength={500} required error={form.formState.errors.reason} />
      {form.formState.errors.root?.server?.message && <Alert variant="destructive"><AlertDescription>{form.formState.errors.root.server.message}</AlertDescription></Alert>}
      <div className="flex justify-end"><Button type="submit" disabled={unchanged || update.isPending}>{update.isPending ? "Menerapkan..." : "Terapkan"}</Button></div>
    </Form>
    <PolicyHistory policy={policy} />
  </div>;
}

function PolicyHistory({ policy }: PolicyReadOnlyProps) {
  return <section aria-label="Riwayat perubahan" className="space-y-2"><h3 className="text-sm font-bold">Riwayat perubahan</h3>{policy.history.length === 0 ? <p className="text-xs text-muted-foreground">Belum ada perubahan.</p> : <ul className="space-y-2">{policy.history.map((entry) => <li key={entry.revision} className="border-t border-border pt-2 text-xs"><p className="font-bold">Revisi {entry.revision} · {entry.actor.email} · {formatWib(entry.created_at)}</p><p>Kirim {entry.before_send_enabled ? "aktif" : "nonaktif"} → {entry.after_send_enabled ? "aktif" : "nonaktif"}; penerimaan {entry.before_receive_enabled ? "aktif" : "nonaktif"} → {entry.after_receive_enabled ? "aktif" : "nonaktif"}.</p><p>{entry.reason}</p></li>)}</ul>}</section>;
}
