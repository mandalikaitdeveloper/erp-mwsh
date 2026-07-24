import { createFileRoute } from "@tanstack/react-router";
import type { jotaiStore } from "@/lib/store";
import { requirePermission } from "@/features/auth/require-permission";
import { IssuanceShell } from "@/features/inventory/issuance/components/issuance-shell";
import { PERMISSIONS } from "@/shared/permissions";

type Store = typeof jotaiStore;

export function guardRMIssuanceRoute(store: Store): void {
  requirePermission(store, PERMISSIONS.inventory.rmIssuanceRead);
}

export const Route = createFileRoute("/(application)/inventory/issuance/rm/")({
  beforeLoad: ({ context }) => guardRMIssuanceRoute(context.store),
  component: RMIssuanceSkeleton,
});

function RMIssuanceSkeleton() {
  return (
    <IssuanceShell>
      <div className="rounded-md border border-border bg-background p-4 text-sm text-muted-foreground">
        Raw Material issuance workspace
      </div>
    </IssuanceShell>
  );
}
