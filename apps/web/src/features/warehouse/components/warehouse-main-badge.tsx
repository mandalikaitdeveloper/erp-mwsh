import type { ResponseWarehouseDTO } from "@erp/shared/warehouse/warehouse.schema";
import { StatusPill } from "@/components/ui/status-pill";
import { WAREHOUSE_MAIN_BADGE_LABELS } from "../warehouse.constants";

/** "Gudang Utama RM" or "Gudang Utama FG" for a holder of the main mark; nothing without a mark (supply AC16). */
export function WarehouseMainBadge({ mainKind }: { mainKind: ResponseWarehouseDTO["main_kind"] }) {
    if (mainKind == null) return null;
    return (
        <StatusPill className="border-primary/25 bg-primary/10 text-primary normal-case tracking-normal">
            {WAREHOUSE_MAIN_BADGE_LABELS[mainKind]}
        </StatusPill>
    );
}
