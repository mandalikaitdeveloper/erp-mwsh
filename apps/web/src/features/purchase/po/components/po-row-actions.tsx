import { Link } from "@tanstack/react-router";
import { ArrowLeftRight, Ellipsis, FileText, Merge } from "lucide-react";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { usePermissions } from "@/features/auth/use.permissions";
import { formatPoNumberLabel } from "../po-number-label";
import { poPermission } from "../po-permissions";
import type { PurchaseOrderPanelRequest } from "./po-action-panels";
import { PurchaseOrderListDetailLink } from "./po-list-detail-link";
import { usePanelMenu } from "./use-panel-menu";

interface PurchaseOrderRowActionsProps {
    po: Pick<ResponsePurchaseOrderDTO, "slug" | "po_number" | "status" | "category" | "item_count"> & { supplier: Pick<ResponsePurchaseOrderDTO["supplier"], "name"> };
    /** Without it the row has no panel to open, so it keeps the detail link. */
    onOpenPanel?: (request: PurchaseOrderPanelRequest) => void;
}

/**
 * The action cell of a PO row and card (BR1, BR2; DS-G04): the menu "Pilih aksi" on a `DRAFT` that the user may write, and the
 * direct detail link on every other row. A draft without lines has nothing to move, so it has no "Ubah Supplier". The check is UX only; the server decides (FS01).
 */
export function PurchaseOrderRowActions({ po, onOpenPanel }: PurchaseOrderRowActionsProps) {
    const { has } = usePermissions();
    const menu = usePanelMenu(onOpenPanel);
    if (!onOpenPanel || po.status !== "DRAFT" || !has(poPermission(po.category, "write"))) return <PurchaseOrderListDetailLink po={po} />;
    const label = formatPoNumberLabel(po);
    return (
        <DropdownMenu>
            <Tooltip>
                <TooltipTrigger asChild>
                    <DropdownMenuTrigger asChild>
                        <Button
                            ref={menu.trigger} type="button" variant="ghost" size="icon" className="mx-auto flex size-11 shrink-0 text-info lg:size-9"
                            aria-label={po.po_number ? `Pilih aksi untuk ${label}` : `Pilih aksi untuk ${label} ${po.supplier.name}`}
                        >
                            <Ellipsis aria-hidden className="size-4" />
                        </Button>
                    </DropdownMenuTrigger>
                </TooltipTrigger>
                <TooltipContent>Pilih aksi</TooltipContent>
            </Tooltip>
            <DropdownMenuContent align="end" onCloseAutoFocus={menu.onCloseAutoFocus}>
                <DropdownMenuItem asChild>
                    <Link to="/purchase/po/$slug" params={{ slug: po.slug }}><FileText aria-hidden /> Detail</Link>
                </DropdownMenuItem>
                {po.item_count > 0 && (
                    <DropdownMenuItem onSelect={() => menu.choose({ kind: "move", slug: po.slug })}><ArrowLeftRight aria-hidden /> Ubah Supplier</DropdownMenuItem>
                )}
                <DropdownMenuItem onSelect={() => menu.choose({ kind: "merge", slugs: [po.slug] })}><Merge aria-hidden /> Gabung Draft</DropdownMenuItem>
            </DropdownMenuContent>
        </DropdownMenu>
    );
}
