import { Link } from "@tanstack/react-router";
import type { RecommendationUnitRefDTO } from "@erp/shared/forecast/recommendation/recommendation.schema";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { totalPurchaseSearch } from "./recommendation-unit-actions";

/**
 * The link "Total Pembelian" to the tab "Kebutuhan WO" with the period of the unit (ui.md:117, AC3). It shows only for a
 * holder of `forecast:rm:submit` or `forecast:rm:approve`: the tab guard refuses the other keys of this screen.
 */
export function TotalPurchaseLink({ unit }: { unit: RecommendationUnitRefDTO }) {
    const { hasAny } = usePermissions();
    if (!hasAny([PERMISSIONS.forecastRm.submit, PERMISSIONS.forecastRm.approve])) return null;
    return (
        <Link to="/purchase/po" search={totalPurchaseSearch(unit)} className="text-sm font-semibold text-primary hover:underline">
            Total Pembelian
        </Link>
    );
}
