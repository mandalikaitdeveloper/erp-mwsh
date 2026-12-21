import { useRef, useState } from "react";
import { useSetAtom } from "jotai";
import { ApiClientError } from "@/lib/api";
import { printHtmlInHost } from "@/lib/utils/print-host";
import { errorAtom } from "@/shared/store";
import { usePermissions } from "@/features/auth/use.permissions";
import { poPermission } from "@/features/purchase/po/po-permissions";
import { PERMISSIONS } from "@/shared/permissions";
import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";

/** Both keys of every lot document (lot-release ui.md → Permission matrix). */
export function useCanPrintLot(incoming: ResponseQCIncomingDTO): boolean {
  const { has } = usePermissions();
  return has(PERMISSIONS.qc.incomingRead) && has(poPermission(incoming.po.category, "read"));
}

/** Prints one document of a lot in the print tab. Call `print` in the click, so the browser lets the tab open. */
export function useActionLotPrint() {
  const setError = useSetAtom(errorAtom);
  const busy = useRef(false);
  const [isPending, setPending] = useState(false);

  async function print(render: () => string | Promise<string>): Promise<void> {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    try {
      await printHtmlInHost(async () => render());
    } catch (error) {
      setError({ message: error instanceof ApiClientError ? error.message : "Gagal menyiapkan cetak. Coba lagi." });
    } finally {
      busy.current = false;
      setPending(false);
    }
  }
  return { print, isPending };
}
