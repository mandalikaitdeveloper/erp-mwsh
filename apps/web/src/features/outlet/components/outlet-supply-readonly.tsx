import { Link } from "@tanstack/react-router";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import type { ResponseOutletDTO } from "@erp/shared/outlet/outlet.schema";

export const OUTLET_SUPPLY_HINT = "Gudang pemasok diatur di Detail Gudang, bagian Outlet yang Disuplai.";

interface Props {
    supplies: ResponseOutletDTO["supplies"];
}

/**
 * Read-only list of the Warehouses that supply an Outlet (BR24). A reader with
 * `warehouse:read` gets a link to each Detail Gudang; others see the name as text.
 * The parent renders the label. Supply is edited only in Detail Gudang (BR8).
 */
export function OutletSupplyReadonly({ supplies }: Props) {
    const { has } = usePermissions();
    const canOpenWarehouse = has(PERMISSIONS.warehouse.read);
    const sorted = [...supplies].sort((a, b) => a.priority - b.priority);

    return (
        <div className="flex flex-col gap-1.5">
            {sorted.length > 0 ? (
                <ul className="flex flex-col gap-1">
                    {sorted.map((s) => (
                        <li key={s.warehouse_slug} className="flex items-center gap-2 text-sm">
                            {canOpenWarehouse ? (
                                <Link
                                    to="/warehouse/$slug"
                                    params={{ slug: s.warehouse_slug }}
                                    className="font-semibold text-foreground hover:text-primary hover:underline"
                                >
                                    {s.name}
                                </Link>
                            ) : (
                                <span className="font-semibold text-foreground">{s.name}</span>
                            )}
                            <span className="text-[10px] font-medium text-muted-foreground">Prioritas {s.priority}</span>
                        </li>
                    ))}
                </ul>
            ) : (
                <span className="text-sm font-medium text-foreground">—</span>
            )}
            <p className="text-[11px] font-medium text-muted-foreground">{OUTLET_SUPPLY_HINT}</p>
        </div>
    );
}
