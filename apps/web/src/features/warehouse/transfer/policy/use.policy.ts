import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef } from "react";
import { useSetAtom } from "jotai";
import { errorAtom, notificationAtom } from "@/shared/store";
import type { ApiClientError } from "@/lib/api";
import type { RequestStockTransferPolicyDTO, ResponseStockTransferPolicyDTO } from "@erp/shared/warehouse/transfer/policy/policy.schema";
import * as policyService from "./policy.service";
import { transferPolicyKey, transferPolicyQuery } from "./policy.queries";

export function useTransferPolicy() { return useQuery(transferPolicyQuery()); }
export function useActionUpdateTransferPolicy() {
  const qc = useQueryClient();
  const setError = useSetAtom(errorAtom);
  const setNotification = useSetAtom(notificationAtom);
  const pending = useRef<{ fingerprint: string; key: string } | null>(null);
  return useMutation<ResponseStockTransferPolicyDTO, ApiClientError, Omit<RequestStockTransferPolicyDTO, "idempotency_key">>({
    mutationFn: (body) => {
      const fingerprint = JSON.stringify(body);
      if (pending.current?.fingerprint !== fingerprint) pending.current = { fingerprint, key: crypto.randomUUID() };
      return policyService.updatePolicy({ ...body, idempotency_key: pending.current.key });
    },
    onSuccess: async () => { pending.current = null; setNotification({ title: "Pengaturan System", message: "Persetujuan Transfer Stok diperbarui" }); await qc.invalidateQueries({ queryKey: transferPolicyKey, type: "all" }); },
    onError: (error) => { if (error.status !== 409 && error.status !== 400 && error.status !== 422) setError({ message: error.message || "Gagal memperbarui kebijakan" }); },
  });
}
