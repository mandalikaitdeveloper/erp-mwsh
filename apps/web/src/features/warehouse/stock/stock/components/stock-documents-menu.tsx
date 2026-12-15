import { Link } from "@tanstack/react-router";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS, type PermissionKey } from "@/shared/permissions";
import { validateConditionSearch } from "@/features/warehouse/stock/condition/condition-search";
import { validateDisposalSearch } from "@/features/warehouse/stock/disposal/disposal-search";
import { validateOutletReturnSearch } from "@/features/warehouse/stock/outlet-return/outlet-return-search";

// Stok RM Item has one document list: the disposal at "Gudang QC" (S4-2c). Same keys as the route guard.
function RmDocumentsMenu({ has }: { has: (key: PermissionKey) => boolean }) {
    const disposal =
        has(PERMISSIONS.warehouse.itemStockRmRead) &&
        (has(PERMISSIONS.warehouse.itemStockRmDispose) || has(PERMISSIONS.warehouse.itemStockRmApproveDispose));
    if (!disposal) return null;
    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button type="button" variant="outline">
                    Dokumen
                    <ChevronDown aria-hidden="true" className="size-4" />
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
                <DropdownMenuItem asChild><Link to="/warehouse/stock/rm/disposal" search={validateDisposalSearch({})}>Pemusnahan</Link></DropdownMenuItem>
            </DropdownMenuContent>
        </DropdownMenu>
    );
}

/**
 * The header button "Dokumen" of Stok FG Item (ui.md, S7e): one menu for the lists of condition documents, outlet returns,
 * and disposals. An item shows only for a user with the keys of its list; with no item allowed the button is hidden.
 * UX only: the backend `requirePerm` decides (FA01).
 */
export function StockDocumentsMenu({ type = "fg" }: { type?: "fg" | "rm" }) {
    const { has } = usePermissions();
    if (type === "rm") return <RmDocumentsMenu has={has} />;
    const read = has(PERMISSIONS.warehouse.itemStockFgRead);
    const condition = read && (has(PERMISSIONS.warehouse.itemStockFgReject) || has(PERMISSIONS.warehouse.itemStockFgReturn));
    const outletReturn = read && has(PERMISSIONS.warehouse.itemStockFgOutletReturn);
    const disposal = read && (has(PERMISSIONS.warehouse.itemStockFgDispose) || has(PERMISSIONS.warehouse.itemStockFgApproveDispose));
    if (!condition && !outletReturn && !disposal) return null;
    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button type="button" variant="outline">
                    Dokumen
                    <ChevronDown aria-hidden="true" className="size-4" />
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
                {condition && (
                    <DropdownMenuItem asChild><Link to="/warehouse/stock/fg/condition" search={validateConditionSearch({})}>Riwayat Kondisi</Link></DropdownMenuItem>
                )}
                {outletReturn && (
                    <DropdownMenuItem asChild><Link to="/warehouse/stock/fg/outlet-return" search={validateOutletReturnSearch({})}>Retur Outlet</Link></DropdownMenuItem>
                )}
                {disposal && (
                    <DropdownMenuItem asChild><Link to="/warehouse/stock/fg/disposal" search={validateDisposalSearch({})}>Pemusnahan</Link></DropdownMenuItem>
                )}
            </DropdownMenuContent>
        </DropdownMenu>
    );
}
