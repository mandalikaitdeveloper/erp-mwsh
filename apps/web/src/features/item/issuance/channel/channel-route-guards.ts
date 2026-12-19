import type { jotaiStore } from "@/lib/store";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";

type Store = typeof jotaiStore;

/** UX guard only; the API `requirePerm` is the authority. The channel key keeps its legacy name (BR16). */
export function guardIssuanceChannelsRoute(store: Store): void {
    requirePermission(store, PERMISSIONS.inventory.issuanceChannelManage);
}
