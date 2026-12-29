import { Prisma } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { NotFoundError } from "../../../../lib/errors.js";
import { logger } from "../../../../lib/logger.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import type { PurchaseOrderCategoryDTO } from "@erp/shared";
import type { RequestUser } from "../../../../types/index.js";
import {
    NOTIFICATION_MESSAGE,
    type NotificationCountDifferenceDTO,
    type NotificationReceiveDifferenceDTO,
    type QueryNotificationDTO,
    type ResponseNotificationDTO,
    type ResponseNotificationListDTO,
    type ResponseNotificationUnreadCountDTO,
} from "./notification.schema.js";

type Reader = Pick<RequestUser, "id" | "perms" | "is_system">;

/** The read key of each PO category. The `me` module maps keys from `@erp/shared` only and never imports `purchase/internal`. */
const CATEGORY_READ_KEY: Record<PurchaseOrderCategoryDTO, string> = {
    FRAGRANCE: PERMISSIONS.purchase.fragranceRead,
    IMPORT: PERMISSIONS.purchase.importRead,
    LOCAL: PERMISSIONS.purchase.localRead,
};

/** BR32: the categories the token can still read. A system position reads every category. */
const readableCategories = (reader: Reader): PurchaseOrderCategoryDTO[] =>
    (Object.keys(CATEGORY_READ_KEY) as PurchaseOrderCategoryDTO[])
        .filter((category) => reader.is_system || reader.perms.includes(CATEGORY_READ_KEY[category]));

/**
 * BR32 scope filter: own rows, readable categories.
 * BE-SEC-03: a count row of a lot without its item (an old RM lot) is outside the scope, so the rows, the total, and the unread count agree on every page.
 */
const scopeWhere = (reader: Reader, categories: PurchaseOrderCategoryDTO[]): Prisma.NotificationWhereInput => ({
    account_id: reader.id,
    category: { in: categories },
    // Payment BR15: a reminder row also needs `purchase:payment:read`. The list, the count, and mark read share this filter (AB4).
    ...(reader.is_system || reader.perms.includes(PERMISSIONS.purchase.paymentRead) ? {} : { type: { not: "PO_PAYMENT_TERM_REMINDER" as const } }),
    OR: [{ count_id: null }, { count: { lot: { incoming_item: { po_item: { item: { isNot: null } } } } } }],
});

const notificationSelect = {
    slug: true, type: true, created_at: true, read_at: true,
    po: { select: { slug: true, po_number: true, currency: true } },
    payment: { select: { amount: true } },
    reminder: { select: { term_slug: true, term_number: true, due_date: true, offset_days: true, remaining_amount: true, currency: true, missing_invoice: true } },
    count: {
        select: {
            delta_qty: true,
            lot: {
                select: {
                    incoming: { select: { tracking_shipment: { select: { transport_method: true, reference: true } } } },
                    incoming_item: {
                        select: {
                            uom_snapshot: true,
                            po_item: { select: { item: { select: { name: true, unit: { select: { name: true } } } } } },
                        },
                    },
                },
            },
        },
    },
    receipt: {
        select: {
            items: { select: { po_item_id: true, qty: true } },
            qc_incomings: {
                select: {
                    tracking_shipment: { select: { slug: true, transport_method: true, reference: true } },
                    // The order of the QC Incoming detail (`qc/incoming/internal/incoming-read.shared.ts`).
                    items: {
                        orderBy: [{ created_at: "asc" }, { id: "asc" }],
                        select: {
                            po_item_id: true, receive_reference_qty: true, uom_snapshot: true,
                            po_item: { select: { item: { select: { name: true, unit: { select: { name: true } } } } } },
                        },
                    },
                },
            },
        },
    },
} satisfies Prisma.NotificationSelect;

type NotificationRow = Prisma.NotificationGetPayload<{ select: typeof notificationSelect }>;

/**
 * Lot-inspection BR34. Item name and unit follow the QC Incoming detail (`qc/internal/lot-unit.shared.ts`), which `me` cannot import (A02).
 * BR29, BR18: a count of an item lot names its item through the PO line. A lot without it is an old row: null, so the caller skips it (BE-SEC-03).
 */
const toCountDifference = ({ delta_qty, lot: { incoming, incoming_item } }: NonNullable<NotificationRow["count"]>): NotificationCountDifferenceDTO | null => {
    const item = incoming_item?.po_item?.item;
    if (!incoming_item || !item) return null;
    return {
        transport_method: incoming.tracking_shipment?.transport_method ?? null,
        shipment_reference: incoming.tracking_shipment?.reference ?? null,
        item_name: item.name,
        unit: incoming_item.uom_snapshot ?? item.unit?.name ?? null,
        difference_qty: delta_qty.toNumber(),
    };
};

/**
 * Receive-quantity-difference BR4, BR8: every Incoming item whose received total differs from the reference stored at the
 * receive (`receive_reference_qty`, BR1). An item without a receipt row was marked absent. The receipt holds one Incoming.
 */
const toReceiveDifference = ({ items: receiptItems, qc_incomings: [incoming] }: NonNullable<NotificationRow["receipt"]>): NotificationReceiveDifferenceDTO | null => {
    if (!incoming) return null;
    const items = incoming.items.flatMap((item) => {
        if (item.receive_reference_qty === null) return [];
        const rows = receiptItems.filter((row) => row.po_item_id === item.po_item_id);
        const received = rows.reduce((sum, row) => sum.plus(row.qty), new Prisma.Decimal(0));
        if (received.equals(item.receive_reference_qty)) return [];
        // BR29, BR18: the item of the PO line names the row, as in the count notification; an old row without its item is left out.
        const named = item.po_item?.item;
        if (!named) return [];
        return [{
            item_name: named.name,
            unit: item.uom_snapshot ?? named.unit?.name ?? null,
            reference_qty: item.receive_reference_qty.toNumber(),
            received_qty: received.toNumber(),
            difference_qty: received.minus(item.receive_reference_qty).toNumber(),
            is_absent: rows.length === 0,
        }];
    });
    return {
        shipment_slug: incoming.tracking_shipment?.slug ?? null,
        transport_method: incoming.tracking_shipment?.transport_method ?? null,
        shipment_reference: incoming.tracking_shipment?.reference ?? null,
        items,
    };
};

/** Null for a count row of a lot without its item: the row is skipped and logged (E04), and one broken row never fails the list. */
const toNotification = (row: NotificationRow): ResponseNotificationDTO | null => {
    const countDifference = row.count ? toCountDifference(row.count) : null;
    if (row.count && !countDifference) {
        logger.warn("Notification skipped: count of a lot without its item", { notification: row.slug });
        return null;
    }
    return {
        slug: row.slug,
        type: row.type,
        message: NOTIFICATION_MESSAGE[row.type],
        po: { slug: row.po.slug, po_number: row.po.po_number },
        payment: row.payment && { amount: row.payment.amount.toNumber(), currency: row.po.currency },
        count_difference: countDifference,
        receive_difference: row.receipt && toReceiveDifference(row.receipt),
        // Payment BR21: the snapshot at job time (the `Missing Invoice` flag included). `due_date` is a calendar day.
        payment_term_reminder: row.reminder && { ...row.reminder, due_date: row.reminder.due_date.toISOString().slice(0, 10), remaining_amount: row.reminder.remaining_amount.toNumber() },
        created_at: row.created_at,
        read_at: row.read_at,
    };
};

export async function listNotifications(reader: Reader, query: QueryNotificationDTO): Promise<ResponseNotificationListDTO> {
    const categories = readableCategories(reader);
    if (categories.length === 0) return { items: [], total: 0, page: query.page, take: query.take };
    const where = scopeWhere(reader, categories);
    const { skip, take } = GetPagination(query.page, query.take);
    const [rows, total] = await Promise.all([
        prisma.notification.findMany({ where, select: notificationSelect, orderBy: [{ created_at: "desc" }, { id: "desc" }], skip, take }),
        prisma.notification.count({ where }),
    ]);
    const items = rows.map(toNotification).filter((item): item is ResponseNotificationDTO => item !== null);
    // The scope already drops a count row without its item; the mapper skip is a guard for a row that changes between the two reads.
    return { items, total, page: query.page, take };
}

export async function countUnreadNotifications(reader: Reader): Promise<ResponseNotificationUnreadCountDTO> {
    const categories = readableCategories(reader);
    if (categories.length === 0) return { unread_count: 0 };
    return { unread_count: await prisma.notification.count({ where: { ...scopeWhere(reader, categories), read_at: null } }) };
}

/**
 * Mark one own notification read. `updateMany` with `read_at: null` is the atomic guard: a repeat changes nothing and the row keeps
 * its first `read_at` (no check-then-act race). `changed` tells the controller whether to log the activity.
 * A slug outside the own rows or the readable categories is a 404 (AB4, AB6).
 */
export async function markNotificationRead(reader: Reader, slug: string): Promise<{ data: ResponseNotificationDTO; changed: boolean }> {
    const categories = readableCategories(reader);
    if (categories.length === 0) throw notificationNotFound();
    const where = { ...scopeWhere(reader, categories), slug };
    const updated = await prisma.notification.updateMany({ where: { ...where, read_at: null }, data: { read_at: new Date() } });
    const row = await prisma.notification.findFirst({ where, select: notificationSelect });
    if (!row) throw notificationNotFound();
    const data = toNotification(row);
    if (!data) throw notificationNotFound();
    return { data, changed: updated.count === 1 };
}

const notificationNotFound = (): NotFoundError => new NotFoundError("Notifikasi tidak ditemukan");
