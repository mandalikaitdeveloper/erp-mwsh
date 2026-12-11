import type { Prisma } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { NotFoundError } from "../../../../lib/errors.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import type { PurchaseOrderCategoryDTO } from "@erp/shared";
import type { RequestUser } from "../../../../types/index.js";
import {
    NOTIFICATION_MESSAGE,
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
} satisfies Prisma.NotificationSelect;

type NotificationRow = Prisma.NotificationGetPayload<{ select: typeof notificationSelect }>;

const toNotification = (row: NotificationRow): ResponseNotificationDTO => ({
    slug: row.slug,
    type: row.type,
    message: NOTIFICATION_MESSAGE[row.type],
    po: { slug: row.po.slug, po_number: row.po.po_number },
    payment: { amount: row.payment.amount.toNumber(), currency: row.po.currency },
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
