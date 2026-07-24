import { createFileRoute } from "@tanstack/react-router";
import type { jotaiStore } from "@/lib/store";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";
import { IssuanceShell } from "@/features/inventory/issuance/components/issuance-shell";
import { IssuanceList } from "@/features/inventory/issuance/fg/components";

type Store = typeof jotaiStore;

export function guardFGIssuanceRoute(store: Store): void {
  requirePermission(store, PERMISSIONS.inventory.fgIssuanceRead);
}

export const Route = createFileRoute("/(application)/inventory/issuance/fg/")({
  beforeLoad: ({ context }) => guardFGIssuanceRoute(context.store),
  component: () => (
    <IssuanceShell>
      <IssuanceList />
    </IssuanceShell>
  ),
});
