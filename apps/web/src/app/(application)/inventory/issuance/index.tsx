import { createFileRoute, redirect } from "@tanstack/react-router";
import type { jotaiStore } from "@/lib/store";
import { currentUserAtom, isSuperAdminAtom } from "@/features/auth/auth.store";
import { ApiClientError } from "@/lib/api";
import { PERMISSIONS } from "@/shared/permissions";

type Store = typeof jotaiStore;

export function resolveIssuanceLanding(store: Store): never {
  const user = store.get(currentUserAtom);
  const permissions = user?.permissions ?? [];
  const isSuperAdmin = store.get(isSuperAdminAtom);

  if (isSuperAdmin || permissions.includes(PERMISSIONS.inventory.fgIssuanceRead)) {
    throw redirect({ to: "/inventory/issuance/fg" });
  }
  if (permissions.includes(PERMISSIONS.inventory.rmIssuanceRead)) {
    throw redirect({ to: "/inventory/issuance/rm" });
  }

  throw new ApiClientError(403, "Permission required: inventory issuance read");
}

export const Route = createFileRoute("/(application)/inventory/issuance/")({
  beforeLoad: ({ context }) => resolveIssuanceLanding(context.store),
});
