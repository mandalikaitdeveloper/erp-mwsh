import { useMemo } from "react";
import { useAtomValue } from "jotai";
import { actAsCanStartAtom } from "@/features/auth/auth.store";
import { usePermissions } from "@/features/auth/use.permissions";
import { useGlobalSettings } from "@/features/forecast/settings/use.settings";
import { PURCHASE_ORDER_READ_PERMISSIONS, anyPurchaseApprovePermission } from "@/features/purchase/po/po-permissions";
import { usePendingApprovalCount, usePurchaseSettings } from "@/features/purchase/po/use.po";
import { PERMISSIONS, type PermissionKey } from "@/shared/permissions";
import { ACCOUNT_MENU_ITEMS } from "./account-menu.config";
import { applyApprovalInbox, filterSidebarGroups, filterSidebarItems, SIDEBAR_GROUPS } from "./sidebar.config";

/** Keep shell navigation on the same permission and settings snapshot. */
export function useNavigation() {
    const { hasAny, hasScoped } = usePermissions();
    const { data: settings } = useGlobalSettings(hasAny([PERMISSIONS.forecastRm.read]));
    const fgForecastActive = settings?.fg_forecast_active ?? true;
    const { poApprovalEnabled, isReady: approvalReady } = usePurchaseSettings(hasAny(PURCHASE_ORDER_READ_PERMISSIONS));
    const approvalActive = approvalReady && poApprovalEnabled;
    const canStartActAs = useAtomValue(actAsCanStartAtom) === true;
    const { count: pendingCount } = usePendingApprovalCount(hasAny(anyPurchaseApprovePermission()));

    return useMemo(() => {
        const can = (perm: PermissionKey | PermissionKey[]) =>
            hasAny(Array.isArray(perm) ? perm : [perm]);
        return {
            sidebarGroups: applyApprovalInbox(filterSidebarGroups(SIDEBAR_GROUPS, can, fgForecastActive, { canStartActAs, holdsScoped: hasScoped }), {
                approvalActive, pendingCount,
            }),
            accountItems: filterSidebarItems(ACCOUNT_MENU_ITEMS, can),
        };
    }, [hasAny, hasScoped,fgForecastActive, approvalActive, pendingCount, canStartActAs]);
}
