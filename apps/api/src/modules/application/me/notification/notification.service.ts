import { Prisma } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { NotFoundError } from "../../../../lib/errors.js";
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

/** BR32 scope filter: own rows, readable categories. */
const scopeWhere = (reader: Reader, categories: PurchaseOrderCategoryDTO[]): Prisma.NotificationWhereInput =>
    ({ account_id: reader.id, category: { in: categories } });

const notificationSelect = {
    slug: true, type: true, created_at: true, read_at: true,
    po: { select: { slug: true, po_number: true, currency: true } },
    payment: { select: { amount: true } },
    count: {
        select: {
            delta_qty: true,
            lot: {
                select: {
                    incoming: { select: { tracking_shipment: { select: { transport_method: true, reference: true } } } },
                    incoming_item: {
                        select: {
                            uom_snapshot: true,
                            po_item: { select: { rm_name_snapshot: true, rm: { select: { name: true, unit: { select: { name: true } } } } } },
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
                            po_item: { select: { rm_name_snapshot: true, rm: { select: { name: true, unit: { select: { name: true } } } } } },
                        },
                    },
                },
            },
        },
    },
} satisfies Prisma.NotificationSelect;

type NotificationRow = Prisma.NotificationGetPayload<{ select: typeof notificationSelect }>;

/** Lot-inspection BR34. Item name and unit follow the QC Incoming detail (`qc/internal/lot-unit.shared.ts`), which `me` cannot import (A02). */
const toCountDifference = ({ delta_qty, lot: { incoming, incoming_item: item } }: NonNullable<NotificationRow["count"]>): NotificationCountDifferenceDTO => ({
    transport_method: incoming.tracking_shipment?.transport_method ?? null,
    shipment_reference: incoming.tracking_shipment?.reference ?? null,
    item_name: item.po_item.rm_name_snapshot || item.po_item.rm.name,
    unit: item.uom_snapshot ?? item.po_item.rm.unit?.name ?? null,
    difference_qty: delta_qty.toNumber(),
});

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
        return [{
            item_name: item.po_item.rm_name_snapshot || item.po_item.rm.name,
            unit: item.uom_snapshot ?? item.po_item.rm.unit?.name ?? null,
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

const toNotification = (row: NotificationRow): ResponseNotificationDTO => ({
    slug: row.slug,
    type: row.type,
    message: NOTIFICATION_MESSAGE[row.type],
    po: { slug: row.po.slug, po_number: row.po.po_number },
    payment: row.payment && { amount: row.payment.amount.toNumber(), currency: row.po.currency },
    count_difference: row.count && toCountDifference(row.count),
    receive_difference: row.receipt && toReceiveDifference(row.receipt),
    created_at: row.created_at,
    read_at: row.read_at,
});

export async function listNotifications(reader: Reader, query: QueryNotificationDTO): Promise<ResponseNotificationListDTO> {
    const categories = readableCategories(reader);
    if (categories.length === 0) return { items: [], total: 0, page: query.page, take: query.take };
    const where = scopeWhere(reader, categories);
    const { skip, take } = GetPagination(query.page, query.take);
    const [rows, total] = await Promise.all([
        prisma.notification.findMany({ where, select: notificationSelect, orderBy: [{ created_at: "desc" }, { id: "desc" }], skip, take }),
        prisma.notification.count({ where }),
    ]);
    return { items: rows.map(toNotification), total, page: query.page, take };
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
    return { data: toNotification(row), changed: updated.count === 1 };
}

const notificationNotFound = (): NotFoundError => new NotFoundError("Notifikasi tidak ditemukan");
