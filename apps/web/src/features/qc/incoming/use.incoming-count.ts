import { useEffect, useState } from "react";
import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { invalidateAllRMStockCaches } from "@/features/inventory/rm/stock/use.stock";
import * as incomingCountService from "./incoming-count.service";
import { useQCMutation } from "./qc-mutation";
import { INCOMING_PURCHASE_KEYS, incomingOwnKeys } from "./use.incoming";

// One session per opened dialog of the count or of its correction. A new session gives a new idempotency key.
export function useIncomingMutationSession(open: boolean): string {
  const [sessionId, setSessionId] = useState("");
  useEffect(() => {
    setSessionId(open ? crypto.randomUUID() : "");
  }, [open]);
  return sessionId;
}

// The hook owns idempotency_key (see useQCMutation); callers send the rest of the body.
export function useIncomingCount(slug: string, sessionId: string) {
  return useQCMutation<ResponseQCIncomingDTO, Omit<Parameters<typeof incomingCountService.count>[1], "idempotency_key">>({
    mutationFn: (body, idempotency_key) => incomingCountService.count(slug, { ...body, idempotency_key }),
    fingerprint: (body) => ({ sessionId, body }),
    invalidates: () => [...incomingOwnKeys(slug), ...INCOMING_PURCHASE_KEYS],
    alsoInvalidate: invalidateAllRMStockCaches,
    reloads: () => incomingOwnKeys(slug),
  });
}
