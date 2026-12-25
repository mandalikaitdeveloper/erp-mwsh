import { Prisma } from "@prisma/client";
import { RECOMMENDATION_APPROVAL_ERROR_CODE, type RecommendationItemRowDTO } from "@erp/shared/forecast/recommendation/recommendation.schema";
import { SIGN_OFF_ERROR_CODE } from "@erp/shared/forecast/sign-off/sign-off.schema";
import { ConflictError, ValidationError } from "../../../../lib/errors.js";
import { itemRowCauseOf } from "./recommendation.blockers.shared.js";
import { chunked } from "./recommendation.read.shared.js";

/**
 * The lock steps of the submit that come after the unit lock (recommendation-approval flow.md → Lock order: 3 supplier rows,
 * 5 item rows, 7 WO rows, all `FOR UPDATE` in ascending id) and the preferred supplier rule (BR5, A23). Every statement runs
 * over chunks of 1000 ids, so the query count depends on the row count only (D09).
 */
type PreferredSuppliers = Map<string, number[]>;

const staleContent = () => new ConflictError("Isi rekomendasi berubah. Muat ulang, lalu coba lagi.", SIGN_OFF_ERROR_CODE.SIGN_OFF_STALE);

const ascending = <T extends string | number>(list: Iterable<T>): T[] => [...new Set(list)].sort((left, right) => (left < right ? -1 : left > right ? 1 : 0));

/** The items of the WOs above 0 (the items that BR5 checks), in ascending id. A WO of quantity 0 needs no supplier. */
const loadPositiveItemIds = async (tx: Prisma.TransactionClient, workOrderIds: readonly number[]): Promise<string[]> => {
    const itemIds: string[] = [];
    for (const part of chunked(workOrderIds)) {
        const rows = await tx.rMWorkOrder.findMany({ where: { id: { in: part }, quantity: { gt: 0 } }, select: { item_id: true } });
        for (const row of rows) if (row.item_id !== null) itemIds.push(row.item_id);
    }
    return ascending(itemIds);
};

/** The active preferred suppliers of each item (supplier not in Trash), ids in ascending order. An item with none maps to []. */
const loadPreferredSuppliers = async (tx: Prisma.TransactionClient, itemIds: readonly string[]): Promise<PreferredSuppliers> => {
    const suppliers: PreferredSuppliers = new Map(itemIds.map((id) => [id, []]));
    for (const part of chunked(itemIds)) {
        const rows = await tx.itemSupplier.findMany({
            where: { item_id: { in: part }, is_preferred: true, supplier: { deleted_at: null } },
            select: { item_id: true, supplier_id: true },
        });
        for (const row of rows) suppliers.get(row.item_id)?.push(row.supplier_id);
    }
    for (const list of suppliers.values()) list.sort((left, right) => left - right);
    return suppliers;
};

/** Locks the rows of one table `FOR UPDATE` in ascending id and returns how many came back (a missing row is a stale read). */
const lockRows = async <T extends string | number>(
    tx: Prisma.TransactionClient,
    ids: readonly T[],
    select: (part: T[]) => Prisma.Sql,
): Promise<number> => {
    let locked = 0;
    for (const part of chunked(ascending(ids))) locked += (await tx.$queryRaw<Array<{ id: T }>>(select(part))).length;
    return locked;
};

const sameSuppliers = (left: readonly number[] | undefined, right: readonly number[] | undefined): boolean =>
    (left ?? []).join(",") === (right ?? []).join(",");

/**
 * Locks 3, 5, and 7 of a submit and runs the supplier rule (BR5, A23). The first read finds the preferred supplier of each
 * item with a WO above 0 and so the supplier rows to lock. The preferred supplier changes under the item row lock
 * (`item-supplier.service.ts`), so the read runs again after the item locks: a difference answers 409
 * RECOMMENDATION_SUPPLIER_CHANGED (AC55b), and an item without exactly one preferred supplier answers 422
 * RECOMMENDATION_SUPPLIER_MISSING with its row (AC5). The caller holds the unit lock and SUPPLIER_CATEGORY shared.
 */
export const lockAndCheckSuppliers = async (tx: Prisma.TransactionClient, workOrderIds: readonly number[]): Promise<void> => {
    const itemIds = await loadPositiveItemIds(tx, workOrderIds);
    const first = await loadPreferredSuppliers(tx, itemIds);
    await lockRows(tx, [...first.values()].flat(), (part) => Prisma.sql`SELECT id FROM "suppliers" WHERE id IN (${Prisma.join(part)}) ORDER BY id FOR UPDATE`);
    const lockedItems = await lockRows(tx, itemIds, (part) => Prisma.sql`SELECT id FROM "items" WHERE id IN (${Prisma.join(part)}) ORDER BY id FOR UPDATE`);
    if (lockedItems !== itemIds.length) throw staleContent();
    const lockedOrders = await lockRows(tx, workOrderIds, (part) => Prisma.sql`SELECT id FROM "rm_work_orders" WHERE id IN (${Prisma.join(part)}) ORDER BY id FOR UPDATE`);
    if (lockedOrders !== workOrderIds.length) throw staleContent();

    const second = await loadPreferredSuppliers(tx, itemIds);
    if (itemIds.some((id) => !sameSuppliers(first.get(id), second.get(id)))) {
        throw new ConflictError("Supplier utama item berubah. Muat ulang, lalu coba lagi.", RECOMMENDATION_APPROVAL_ERROR_CODE.RECOMMENDATION_SUPPLIER_CHANGED);
    }
    const blocked = itemIds.flatMap((id) => {
        const cause = itemRowCauseOf(second.get(id)?.length ?? 0);
        return cause ? [{ id, cause }] : [];
    });
    if (blocked.length === 0) return;
    const items = await tx.item.findMany({ where: { id: { in: blocked.map((row) => row.id) } }, select: { id: true, sku: true, name: true } });
    const byId = new Map(items.map((item) => [item.id, item]));
    const rows: RecommendationItemRowDTO[] = blocked.map(({ id, cause }) => ({ item_id: id, sku: byId.get(id)?.sku ?? "", name: byId.get(id)?.name ?? "", cause }));
    rows.sort((left, right) => left.sku.localeCompare(right.sku) || left.item_id.localeCompare(right.item_id));
    throw new ValidationError(
        "Supplier utama belum lengkap untuk item di unit ini", { rows }, 422, RECOMMENDATION_APPROVAL_ERROR_CODE.RECOMMENDATION_SUPPLIER_MISSING,
    );
};
