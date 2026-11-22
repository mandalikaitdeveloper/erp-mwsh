import type { Context } from "hono";
import { Prisma, type MovementEntityType, type StockOpnameStatus } from "@prisma/client";
import { buildWarehouseReadKey } from "@erp/shared/rbac/scoped-keys";
import { AppError, BadRequestError, ConflictError, ForbiddenError, NotFoundError } from "../../../../lib/errors.js";
import type { RequestUser } from "../../../../types/index.js";
import { resolveWarehouseScope, warehouseScopeWhere, type WarehouseScope } from "../warehouse.shared.js";
import type {
    ResponseStockOpnameDTO, ResponseStockOpnameItemDTO, ResponseStockOpnameListItemDTO,
} from "@erp/shared/warehouse/stock-opname/stock-opname.schema";

// Rules shared by the sub-features of the stock opname: scope, PJ, status guards, error factories,
// the item result (BR14-BR16), and the response mappers.

export type OpnameActor = Pick<RequestUser, "id" | "email" | "is_system" | "perms">;
export type OpnameClient = Prisma.TransactionClient;

export const OPNAME_WRITE_KEY = "warehouse:opname:write";
export const OPNAME_APPROVE_KEY = "warehouse:opname:approve";
export const ACTIVE_STATUSES = ["COUNTING", "COUNTED", "WAITING_APPROVAL"] as const satisfies readonly StockOpnameStatus[];
export const isActiveStatus = (status: StockOpnameStatus): boolean => (ACTIVE_STATUSES as readonly StockOpnameStatus[]).includes(status);

// ─── Errors ─────────────────────────────────────────────────────────────
export const opnameNotFound = () => new NotFoundError("Stock opname tidak ditemukan");
export const warehouseNotFound = () => new NotFoundError("Gudang tidak ditemukan");
export const warehouseInvalid = () =>
    new BadRequestError("Stock opname hanya untuk gudang STANDARD yang aktif", "STOCK_OPNAME_WAREHOUSE_INVALID");
export const statusConflict = (message: string) => new ConflictError(message, "STOCK_OPNAME_STATUS_CONFLICT");
export const idempotencyConflict = () => new ConflictError("Idempotency key sudah dipakai untuk payload lain", "IDEMPOTENCY_CONFLICT");
export const pjInvalid = () =>
    new AppError("PJ harus akun aktif dengan izin kelola Stock Opname dan akses ke gudang ini", 422, "STOCK_OPNAME_PJ_INVALID");
export const notPj = () => new ForbiddenError("Hanya PJ stock opname ini yang dapat melakukan aksi ini");

// ─── Dates (Asia/Jakarta business calendar) ─────────────────────────────
export const toDay = (value: string): Date => new Date(`${value}T00:00:00.000Z`);
export const toMonth = (value: string): Date => new Date(`${value}-01T00:00:00.000Z`);
export const dayText = (value: Date): string => value.toISOString().slice(0, 10);
export const monthText = (value: Date): string => value.toISOString().slice(0, 7);

export function jakartaToday(now: Date = new Date()): { today: string; month: Date } {
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
    return { today, month: toMonth(today.slice(0, 7)) };
}

const monthIndex = (yearMonth: string): number => {
    const [year, month] = yearMonth.split("-").map(Number);
    return (year ?? 0) * 12 + (month ?? 0);
};

/** BR3: the period is the month of the date or the next month. Both arguments are YYYY-MM. */
export const periodFits = (month: string, period: string): boolean => {
    const gap = monthIndex(period) - monthIndex(month);
    return gap === 0 || gap === 1;
};

// ─── Scope and actor ────────────────────────────────────────────────────
/** The actor of the request and its Warehouse scope (access-scope BR2, BR16). */
export const requestContext = (c: Context): { actor: OpnameActor; scope: WarehouseScope } => {
    const user = c.get("user") as RequestUser;
    return { actor: user, scope: resolveWarehouseScope(user) };
};

export const scopedOpnameWhere = (slug: string, scope: WarehouseScope): Prisma.StockOpnameWhereInput =>
    ({ AND: [{ slug }, { warehouse: warehouseScopeWhere(scope) }] });

export const hasKey = (actor: OpnameActor, key: string): boolean => actor.is_system || actor.perms.includes(key);

/** BR7: the PJ of the opname or a system position. */
export const assertPj = (actor: OpnameActor, opname: { pj_account_id: string }): void => {
    if (!actor.is_system && actor.id !== opname.pj_account_id) throw notPj();
};

/** BR2: an ACTIVE Account that holds the write key and reads the Warehouse, or a system position. */
export const pjEligibleWhere = (warehouseSlug: string): Prisma.AccountWhereInput => ({
    status: "ACTIVE",
    role: {
        OR: [
            { position: { is_system: true } },
            {
                AND: [
                    { permissions: { has: OPNAME_WRITE_KEY } },
                    { OR: [{ permissions: { has: "warehouse:read" } }, { permissions: { has: buildWarehouseReadKey(warehouseSlug) } }] },
                ],
            },
        ],
    },
});

export const accountName = (account: { email: string; user: { first_name: string; last_name: string | null } | null }): string =>
    [account.user?.first_name, account.user?.last_name].filter(Boolean).join(" ") || account.email;

// ─── Locks ──────────────────────────────────────────────────────────────
/** Lock level 1 (flow.md → Lock order): the opname row FOR UPDATE. Answers the committed row, 404 outside the scope. */
export async function lockOpname(tx: OpnameClient, slug: string, scope: WarehouseScope) {
    const found = await tx.stockOpname.findFirst({ where: scopedOpnameWhere(slug, scope), select: { id: true } });
    if (!found) throw opnameNotFound();
    await tx.$queryRaw`SELECT id FROM stock_opnames WHERE id = ${found.id}::uuid FOR UPDATE`;
    // Read after the lock: a parallel action that held it has committed and its status is visible now.
    const row = await tx.stockOpname.findUnique({ where: { id: found.id }, include: { warehouse: { select: { id: true, slug: true, type: true } } } });
    if (!row) throw opnameNotFound();
    return row;
}

// ─── Item result (BR14-BR16) ────────────────────────────────────────────
export type ItemResult = { difference: number; difference_pct: number | null; within_tolerance: boolean };

/** Difference = counted - system. The percent has two decimals; system 0 with a count above 0 has none and is outside. */
export function itemResult(systemQty: Prisma.Decimal.Value, countedQty: Prisma.Decimal.Value, tolerancePct: Prisma.Decimal.Value): ItemResult {
    const system = new Prisma.Decimal(systemQty);
    const difference = new Prisma.Decimal(countedQty).minus(system);
    if (difference.isZero()) return { difference: 0, difference_pct: 0, within_tolerance: true };
    if (system.isZero()) return { difference: difference.toNumber(), difference_pct: null, within_tolerance: false };
    const pct = difference.dividedBy(system).times(100).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
    // Tolerance 0: only an item without a difference is within (BR15), also when the rounded percent shows 0.
    const within = new Prisma.Decimal(tolerancePct).greaterThan(0) && pct.abs().lessThanOrEqualTo(tolerancePct);
    return { difference: difference.toNumber(), difference_pct: pct.toNumber(), within_tolerance: within };
}

type CountedItem = { system_qty: Prisma.Decimal; counted_qty: Prisma.Decimal | null };

/** Summary numbers over all items. `outside` and `accuracy` need every item counted to mean anything: uncounted items add nothing. */
export function summarizeItems(items: CountedItem[], tolerancePct: Prisma.Decimal.Value) {
    let counted = 0;
    let outside = 0;
    let exact = 0;
    for (const item of items) {
        if (item.counted_qty === null) continue;
        counted += 1;
        const result = itemResult(item.system_qty, item.counted_qty, tolerancePct);
        if (!result.within_tolerance) outside += 1;
        if (result.difference === 0) exact += 1;
    }
    return { item_count: items.length, counted_count: counted, outside_count: outside, accuracy_pct: accuracyPct(exact, items.length) };
}

/** BR16: items without a difference over all items, two decimals. No item at all is 100. */
export const accuracyPct = (exactCount: number, itemCount: number): number =>
    itemCount === 0 ? 100 : new Prisma.Decimal(exactCount).dividedBy(itemCount).times(100).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP).toNumber();

/**
 * BR10, A2: the result is hidden while the first count runs, and for an opname cancelled before its first
 * "Selesai hitung" (the cancel must not open it, AC40). A return keeps `finished_at`, so a later cancel stays visible.
 */
export const isResultHidden = (opname: { status: StockOpnameStatus; count_round: number; finished_at: Date | null }): boolean =>
    (opname.status === "COUNTING" && opname.count_round === 1) || (opname.status === "CANCELLED" && opname.finished_at === null);

/** A plan has no result yet; the first count hides it (BR10). The summary and the list accuracy follow this one rule. */
const isSummaryHidden = (opname: { status: StockOpnameStatus; count_round: number; finished_at: Date | null }): boolean =>
    opname.status === "PLANNED" || isResultHidden(opname);

// ─── Response mappers ───────────────────────────────────────────────────
export const opnameInclude = {
    warehouse: { select: { slug: true, name: true, type: true } },
    pj: { select: { id: true, email: true, user: { select: { first_name: true, last_name: true } } } },
    created_by: { select: { email: true } },
} satisfies Prisma.StockOpnameInclude;
type OpnameRow = Prisma.StockOpnameGetPayload<{ include: typeof opnameInclude }>;

type OpnameHeader = Omit<ResponseStockOpnameListItemDTO, "accuracy_pct">;

const toHeader = (row: OpnameRow): OpnameHeader => ({
    slug: row.slug,
    document_number: row.document_number,
    status: row.status,
    warehouse: { slug: row.warehouse.slug, name: row.warehouse.name, type: row.warehouse.type },
    scheduled_on: dayText(row.scheduled_on),
    stock_period: monthText(row.stock_period),
    count_month: row.count_month ? monthText(row.count_month) : null,
    count_round: row.count_round,
    tolerance_pct: Number(row.tolerance_pct),
    pj: { id: row.pj.id, name: accountName(row.pj) },
    created_by: row.created_by.email,
    started_at: row.started_at,
    finished_at: row.finished_at,
    posted_at: row.posted_at,
    cancelled_at: row.cancelled_at,
    cancel_reason: row.cancel_reason,
    updated_at: row.updated_at,
});

export const toListItem = (row: OpnameRow, accuracyPctValue: number | null): ResponseStockOpnameListItemDTO =>
    ({ ...toHeader(row), accuracy_pct: accuracyPctValue });

/**
 * Accuracy of each visible row of a list page (BR16), by opname id. One grouped query for the whole page (D09).
 * A hidden or PLANNED row has no entry; a visible row without items is 100, like the detail summary.
 */
export async function loadListAccuracies(client: OpnameClient, rows: OpnameRow[]): Promise<Map<string, number>> {
    const ids = rows.filter((row) => !isSummaryHidden(row)).map((row) => row.id);
    if (ids.length === 0) return new Map();
    const groups = await client.$queryRaw<Array<{ stock_opname_id: string; item_count: number; exact_count: number }>>`
        SELECT stock_opname_id, COUNT(*)::int AS item_count,
               (COUNT(*) FILTER (WHERE counted_qty IS NOT NULL AND counted_qty = system_qty))::int AS exact_count
        FROM stock_opname_items
        WHERE stock_opname_id = ANY(${ids}::uuid[])
        GROUP BY stock_opname_id`;
    const byOpname = new Map(groups.map((group) => [group.stock_opname_id, group]));
    return new Map(ids.map((id) => {
        const group = byOpname.get(id);
        return [id, accuracyPct(group?.exact_count ?? 0, group?.item_count ?? 0)];
    }));
}

/** The detail: header, summary, and decisions. Blind summary fields are null during the first count (BR10). */
export async function loadDetail(client: OpnameClient, id: string): Promise<ResponseStockOpnameDTO> {
    const row = await client.stockOpname.findUnique({ where: { id }, include: opnameInclude });
    if (!row) throw opnameNotFound();
    const [items, decisions] = await Promise.all([
        client.stockOpnameItem.findMany({ where: { stock_opname_id: id }, select: { system_qty: true, counted_qty: true } }),
        client.stockOpnameDecision.findMany({
            where: { stock_opname_id: id },
            orderBy: [{ decided_at: "asc" }, { id: "asc" }],
            include: { decided_by: { select: { id: true, email: true, user: { select: { first_name: true, last_name: true } } } } },
        }),
    ]);
    const summary = summarizeItems(items, row.tolerance_pct);
    const hidden = isSummaryHidden(row);
    return {
        ...toHeader(row),
        summary: { ...summary, outside_count: hidden ? null : summary.outside_count, accuracy_pct: hidden ? null : summary.accuracy_pct },
        decisions: decisions.map((decision) => ({
            type: decision.type, note: decision.note, round: decision.round,
            decided_by: { id: decision.decided_by.id, name: accountName(decision.decided_by) },
            decided_at: decision.decided_at,
        })),
    };
}

// ─── Item identity ──────────────────────────────────────────────────────
export type ItemIdentity = { code: string; name: string };

/** Code and name of the items, one query per type (D09). RM code is the barcode. */
export async function loadItemIdentities(
    client: OpnameClient,
    items: Array<{ entity_type: MovementEntityType; entity_id: string }>,
): Promise<Map<string, ItemIdentity>> {
    const ids = (type: MovementEntityType) => items.filter((item) => item.entity_type === type).map((item) => item.entity_id);
    const [fgs, rms] = await Promise.all([
        client.finishGood.findMany({ where: { id: { in: ids("FG") } }, select: { id: true, code: true, name: true } }),
        client.rawMaterial.findMany({ where: { id: { in: ids("RM") } }, select: { id: true, barcode: true, name: true } }),
    ]);
    return new Map<string, ItemIdentity>([
        ...fgs.map((fg): [string, ItemIdentity] => [`FG|${fg.id}`, { code: fg.code, name: fg.name }]),
        ...rms.map((rm): [string, ItemIdentity] => [`RM|${rm.id}`, { code: rm.barcode ?? "", name: rm.name }]),
    ]);
}

export const identityKey = (item: { entity_type: MovementEntityType; entity_id: string }): string => `${item.entity_type}|${item.entity_id}`;

export type ItemRow = {
    id: string; entity_type: MovementEntityType; entity_id: string;
    system_qty: Prisma.Decimal; counted_qty: Prisma.Decimal | null; counted_at: Date | null;
};

export function toItemResponse(row: ItemRow, identity: ItemIdentity | undefined, tolerancePct: Prisma.Decimal.Value, hidden: boolean): ResponseStockOpnameItemDTO {
    const result = !hidden && row.counted_qty !== null ? itemResult(row.system_qty, row.counted_qty, tolerancePct) : null;
    return {
        id: row.id,
        entity_type: row.entity_type,
        code: identity?.code ?? "",
        name: identity?.name ?? "",
        counted_qty: row.counted_qty === null ? null : row.counted_qty.toNumber(),
        counted_at: row.counted_at,
        system_qty: hidden ? null : row.system_qty.toNumber(),
        difference: result?.difference ?? null,
        difference_pct: result?.difference_pct ?? null,
        within_tolerance: result?.within_tolerance ?? null,
    };
}
