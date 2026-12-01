import { useMemo } from "react";
import { useAtomValue } from "jotai";
import { actAsCanStartAtom, rmIssuanceEnabledAtom } from "@/features/auth/auth.store";
import { usePermissions } from "@/features/auth/use.permissions";
import { useGlobalSettings } from "@/features/forecast/settings/use.settings";
import { PURCHASE_ORDER_READ_PERMISSIONS, anyPurchaseApprovePermission } from "@/features/purchase/po/po-permissions";
import { useMyTasksCount } from "@/features/warehouse/my-tasks/use.my-tasks";
import { usePendingApprovalCount, usePurchaseSettings } from "@/features/purchase/po/use.po";
import { PERMISSIONS, type PermissionKey } from "@/shared/permissions";
import { ACCOUNT_MENU_ITEMS } from "./account-menu.config";
import { applyApprovalInbox, applyMyTasksBadges, filterSidebarGroups, filterSidebarItems, SIDEBAR_GROUPS } from "./sidebar.config";

/** Keep shell navigation on the same permission and settings snapshot. */
export function useNavigation() {
    const { hasAny, hasScoped } = usePermissions();
    const { data: settings } = useGlobalSettings(hasAny([PERMISSIONS.forecastRm.read]));
    const fgForecastActive = settings?.fg_forecast_active ?? true;
    const { poApprovalEnabled, isReady: approvalReady } = usePurchaseSettings(hasAny(PURCHASE_ORDER_READ_PERMISSIONS));
    const approvalActive = approvalReady && poApprovalEnabled;
    const canStartActAs = useAtomValue(actAsCanStartAtom) === true;
    // BR4: the RM Issuance menu follows the flag of `/api/auth/me`, not the settings query above (false until /me answers).
    const rmIssuanceEnabled = useAtomValue(rmIssuanceEnabledAtom);
    const { count: pendingCount } = usePendingApprovalCount(hasAny(anyPurchaseApprovePermission()));
    // BR17: the count query runs with either read key; each badge reads only its own field (plan T19).
    const myTasks = useMyTasksCount(hasAny([PERMISSIONS.warehouse.transferRead, PERMISSIONS.warehouse.opnameRead]));

    return useMemo(() => {
        const can = (perm: PermissionKey | PermissionKey[]) =>
            hasAny(Array.isArray(perm) ? perm : [perm]);
        return {
            sidebarGroups: applyMyTasksBadges(applyApprovalInbox(filterSidebarGroups(SIDEBAR_GROUPS, can, fgForecastActive, { canStartActAs, holdsScoped: hasScoped, rmIssuanceEnabled }), {
                approvalActive, pendingCount,
            }), { transfer: myTasks.transfer, opname: myTasks.opname }),
            accountItems: filterSidebarItems(ACCOUNT_MENU_ITEMS, can),
        };
    }, [hasAny, hasScoped,fgForecastActive, approvalActive, pendingCount, canStartActAs, rmIssuanceEnabled, myTasks.transfer, myTasks.opname]);
}
