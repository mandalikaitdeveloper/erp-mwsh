import { createFileRoute } from "@tanstack/react-router";
import type { jotaiStore } from "@/lib/store";
import { requirePermission } from "@/features/auth/require-permission";
import { IssuanceShell } from "@/features/inventory/issuance/components/issuance-shell";
import { PERMISSIONS } from "@/shared/permissions";

type Store = typeof jotaiStore;

export function guardFGIssuanceRoute(store: Store): void {
  requirePermission(store, PERMISSIONS.inventory.fgIssuanceRead);
}

export const Route = createFileRoute("/(application)/inventory/issuance/fg/")({
  beforeLoad: ({ context }) => guardFGIssuanceRoute(context.store),
  component: FGIssuanceSkeleton,
});

function FGIssuanceSkeleton() {
  return (
    <IssuanceShell>
      <div className="rounded-md border border-border bg-background p-4 text-sm text-muted-foreground">
        Finished Good issuance workspace
      </div>
    </IssuanceShell>
  );
}
