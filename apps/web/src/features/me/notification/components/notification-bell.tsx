import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useAtomValue } from "jotai";
import { Bell } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { isActAsAtom } from "@/features/auth/auth.store";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { QueryPurchaseTrackingSchema } from "@erp/shared/purchase/tracking/tracking.schema";
import type { ResponseNotificationDTO } from "@erp/shared/me/notification/notification.schema";
import { useActionNotificationRead, useNotificationCount } from "../use.notification";
import { NotificationList } from "./notification-list";

const BADGE_MAX = 99;

// "Draft PO disesuaikan" goes to the creator of the draft and to the holders of the order key of its category (transaction-control BR18).
// A user draft needs the write key (POST /purchase/po). The drafts of a Recommendation approve have the system actor as creator, so
// `forecast:rm:approve` is no recipient key.
const PO_DRAFT_RECIPIENT_KEYS = [
    PERMISSIONS.purchase.fragranceOrder, PERMISSIONS.purchase.importOrder, PERMISSIONS.purchase.localOrder,
    PERMISSIONS.purchase.fragranceWrite, PERMISSIONS.purchase.importWrite, PERMISSIONS.purchase.localWrite,
];

/**
 * Topbar bell for holders of `purchase:tracking:read` (receive-quantity-difference BR9) or `purchase:payment:read`
 * (purchase-payment BR15), and for holders of `forecast:rm:submit` (transaction-control BR11), and for holders of any `purchase:po:<category>:order` or `:write` key (BR18). UX only, the API is the authority and lists only the rows of the token (BR32).
 */
export function NotificationBell() {
    const { has } = usePermissions();
    // The PPIC holder of `forecast:rm:submit` receives "WO dikembalikan Purchase" (transaction-control BR11, ui.md → Permission matrix).
    const holdsRecipientKey = PO_DRAFT_RECIPIENT_KEYS.some((key) => has(key));
    if (!has(PERMISSIONS.purchase.trackingRead) && !has(PERMISSIONS.purchase.paymentRead) && !has(PERMISSIONS.forecastRm.submit) && !holdsRecipientKey) return null;
    return <NotificationBellButton />;
}

function NotificationBellButton() {
    const [open, setOpen] = useState(false);
    const navigate = useNavigate();
    const isActAs = useAtomValue(isActAsAtom);
    const count = useNotificationCount();
    const markRead = useActionNotificationRead();
    const unread = count.data?.unread_count ?? 0;

    // Navigation does not wait for the mark read. Act-as never writes the target's read state (AC45).
    const select = (row: ResponseNotificationDTO) => {
        if (row.read_at === null && !isActAs) markRead.mutate(row.slug);
        setOpen(false);
        // A count or receive difference opens the shipments of the PO (lot-inspection D11, receive-quantity-difference AC14);
        // a payment opens its production. A counted or received shipment has arrived, so the way back is the tab "Semua".
        if (row.type === "QC_COUNT_DIFFERENCE" || row.type === "QC_RECEIVE_DIFFERENCE") {
            void navigate({ to: "/purchase/delivery/$poSlug", params: { poSlug: row.po.slug }, search: { tab: "all" } });
            return;
        }
        // A WO return opens the screen of its unit (transaction-control ui.md → Bell popover, AC17).
        if (row.type === "RECOMMENDATION_WO_RETURNED" && row.recommendation_unit) {
            const { scope, planning_group: group, prodev_projection_slug: projection, month, year } = row.recommendation_unit;
            if (scope === "PRODEV" && projection) {
                void navigate({ to: "/prodev/$id", params: { id: projection }, search: { tab: "rekomendasi", month, year } });
            } else if (scope === "DISCONTINUE") {
                void navigate({ to: "/forecast/discontinue", search: { tab: "material", month, year, page: 1, take: 20, order: "asc" } });
            } else {
                void navigate({ to: "/forecast/rm", search: { group: group ?? undefined, start_month: month, start_year: year } });
            }
            return;
        }
        // A draft adjustment opens the draft; a deleted draft shows the not-found state of the detail (AC26).
        if (row.type === "DRAFT_PO_ADJUSTED") {
            void navigate({ to: "/purchase/po/$slug", params: { slug: row.po.slug } });
            return;
        }
        // A payment reminder opens the open terms of its PO on the payment page (purchase-payment D5, AC17).
        if (row.type === "PO_PAYMENT_TERM_REMINDER") {
            void navigate({ to: "/purchase/payment", search: { tab: "terms", set: "open", ...(row.po.po_number ? { search: row.po.po_number } : {}) } });
            return;
        }
        void navigate({
            to: "/purchase/tracking/$poSlug",
            params: { poSlug: row.po.slug },
            search: QueryPurchaseTrackingSchema.parse({ tab: "active" }),
        });
    };

    return (
        <Popover open={open} onOpenChange={setOpen}>
            <Tooltip>
                <TooltipTrigger asChild>
                    <PopoverTrigger asChild>
                        <Button variant="ghost" size="icon" aria-label="Notifikasi" className="relative">
                            <Bell className="size-4.5" aria-hidden />
                            {unread > 0 && (
                                <span
                                    data-testid="notification-badge"
                                    className="absolute -right-0.5 -top-0.5 grid min-w-4 place-items-center rounded-full bg-destructive px-1 text-[10px] font-bold leading-4 text-destructive-foreground"
                                >
                                    {unread > BADGE_MAX ? `${BADGE_MAX}+` : unread}
                                </span>
                            )}
                        </Button>
                    </PopoverTrigger>
                </TooltipTrigger>
                <TooltipContent>Notifikasi</TooltipContent>
            </Tooltip>
            <PopoverContent align="end" className="w-90 max-w-[calc(100vw-2rem)] p-0">
                <p className="border-b border-border px-3 py-2 text-sm font-semibold">Notifikasi</p>
                <NotificationList onSelect={select} />
            </PopoverContent>
        </Popover>
    );
}
