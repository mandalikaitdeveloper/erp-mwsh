import { createFileRoute } from "@tanstack/react-router";
import type { jotaiStore } from "@/lib/store";
import { requirePermission } from "@/features/auth/require-permission";
import { IssuanceShell } from "@/features/inventory/issuance/components/issuance-shell";
import { PERMISSIONS } from "@/shared/permissions";

type Store = typeof jotaiStore;

export function guardIssuanceChannelsRoute(store: Store): void {
  requirePermission(store, PERMISSIONS.inventory.issuanceChannelManage);
}

export const Route = createFileRoute("/(application)/inventory/issuance/channels/")({
  beforeLoad: ({ context }) => guardIssuanceChannelsRoute(context.store),
  component: IssuanceChannelsSkeleton,
});

function IssuanceChannelsSkeleton() {
  return (
    <IssuanceShell>
      <div className="rounded-md border border-border bg-background p-4 text-sm text-muted-foreground">
        Issuance channel workspace
      </div>
    </IssuanceShell>
  );
}
