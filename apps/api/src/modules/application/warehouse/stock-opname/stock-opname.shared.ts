import type { Context } from "hono";
import { Prisma, type ItemType, type MovementEntityType, type StockDomain, type StockOpnameStatus, type WarehouseStockRole } from "@prisma/client";
import { buildWarehouseReadKey } from "@erp/shared/rbac/scoped-keys";
import { AppError, BadRequestError, ConflictError, ForbiddenError, NotFoundError } from "../../../../lib/errors.js";
import type { RequestUser } from "../../../../types/index.js";
import { resolveWarehouseScope, warehouseScopeWhere, type WarehouseScope } from "../warehouse.shared.js";
import type {
    ResponseStockOpnameCorrectionDTO, ResponseStockOpnameDTO, ResponseStockOpnameItemDTO, ResponseStockOpnameListItemDTO,
} from "@erp/shared/warehouse/stock-opname/stock-opname.schema";
import type {
    WarehouseNextStepCodeEnumDTO, WarehouseNextStepDTO, WarehouseNextStepRoleEnumDTO, WarehouseNextStepReasonEnumDTO,
} from "@erp/shared/warehouse/next-step.schema";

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
    new BadRequestError("Stock opname hanya untuk gudang STANDARD atau Gudang QC yang aktif", "STOCK_OPNAME_WAREHOUSE_INVALID");
/**
 * The Warehouse roles an opname accepts: STANDARD, and the QC Warehouse (po-qc-items BR49, S4-2c). The system Warehouse
 * "Dalam Perjalanan" (IN_TRANSIT) stays refused. At the QC Warehouse the opname counts GOOD only and lists the items with a balance.
 */
export const isOpnameWarehouseRole = (role: WarehouseStockRole): boolean => role === "STANDARD" || role === "QC_INCOMING";
export const statusConflict = (message: string) => new ConflictError(message, "STOCK_OPNAME_STATUS_CONFLICT");
/** A LEGACY opname refuses the actions that exist for an ITEM opname only (api.md rule 3, A30). No shared error-code list exists (plan decision q). */
export const domainInvalid = (message: string) => new ConflictError(message, "STOCK_OPNAME_DOMAIN_INVALID");
export const idempotencyConflict = () => new ConflictError("Idempotency key sudah dipakai untuk payload lain", "IDEMPOTENCY_CONFLICT");
export const picInvalid = () =>
    new AppError("PJ harus akun aktif dengan izin kelola Stock Opname dan akses ke gudang ini", 422, "STOCK_OPNAME_PIC_INVALID");
export const notPic = () => new ForbiddenError("Hanya PJ stock opname ini yang dapat melakukan aksi ini");

// ─── Dates (Asia/Jakarta business calendar) ─────────────────────────────
export const toDay = (value: string): Date => new Date(`${value}T00:00:00.000Z`);
export const toMonth = (value: string): Date => new Date(`${value}-01T00:00:00.000Z`);
export const dayText = (value: Date): string => value.toISOString().slice(0, 10);
export const monthText = (value: Date): string => value.toISOString().slice(0, 7);

export function jakartaToday(now: Date = new Date()): { today: string; month: Date } {
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
    return { today, month: toMonth(today.slice(0, 7)) };
}

// ─── LEGACY rows ────────────────────────────────────────────────────────
// Since S7c2 a header may have no stock_period and a line may have no entity identity (an ITEM opname). The CHECKs
// stock_opnames_period_domain_check and stock_opname_items_identity_check guarantee them for a LEGACY row, so a missing value
// here is a programming error (a 500), never a client error. The ITEM branches come with their own tasks.
const legacyFieldMissing = (field: string) => new Error(`A LEGACY stock opname row has no ${field}`);

/** The stock period of a LEGACY header. */
export function legacyPeriod(period: Date | null): Date {
    if (period === null) throw legacyFieldMissing("stock_period");
    return period;
}

export type LegacyLine<T> = T & { entity_type: MovementEntityType; entity_id: string };

/** A LEGACY line with its entity identity. */
export function legacyLine<T extends { entity_type: MovementEntityType | null; entity_id: string | null }>(row: T): LegacyLine<T> {
    if (row.entity_type === null || row.entity_id === null) throw legacyFieldMissing("entity identity");
    return { ...row, entity_type: row.entity_type, entity_id: row.entity_id };
}

export const legacyLines = <T extends { entity_type: MovementEntityType | null; entity_id: string | null }>(rows: T[]): Array<LegacyLine<T>> =>
    rows.map(legacyLine);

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

/** BR7: the PIC (PJ) of the opname or a system position. */
export const assertPic = (actor: OpnameActor, opname: { pic_account_id: string }): void => {
    if (!actor.is_system && actor.id !== opname.pic_account_id) throw notPic();
};

/** BR2: an ACTIVE Account that holds the write key and reads the Warehouse, or a system position. */
export const picEligibleWhere = (warehouseSlug: string): Prisma.AccountWhereInput => ({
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

/**
 * `itemResult` in SQL, so `outside_only` and the percent sort run before LIMIT and OFFSET (S22). The join `result` has `pct` and `outside`.
 * `pct` is null for an uncounted line and for system 0 with a count above 0; `outside` is false for an uncounted line. The rules and the
 * rounding match `itemResult`: a zero difference is 0 and within, tolerance 0 lets only a zero difference pass, and a percent rounds half
 * away from zero (decimal ROUND_HALF_UP and PostgreSQL `ROUND` agree). The columns are fixed fragments of the caller (D05).
 */
export function itemResultJoinSql(system: Prisma.Sql, counted: Prisma.Sql, tolerancePct: Prisma.Decimal.Value): Prisma.Sql {
    const tolerance = Prisma.sql`${new Prisma.Decimal(tolerancePct).toFixed()}::numeric`;
    return Prisma.sql`
        CROSS JOIN LATERAL (
            SELECT d.pct,
                   (${counted} IS NOT NULL
                    AND NOT (${counted} = ${system} OR (${system} <> 0 AND ${tolerance} > 0 AND ABS(d.pct) <= ${tolerance}))) AS outside
            FROM (
                SELECT CASE
                    WHEN ${counted} IS NULL THEN NULL
                    WHEN ${counted} = ${system} THEN 0::numeric
                    WHEN ${system} = 0 THEN NULL
                    ELSE ROUND((${counted} - ${system}) / ${system} * 100, 2)
                END AS pct
            ) AS d
        ) AS result`;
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
    pic: { select: { id: true, email: true, user: { select: { first_name: true, last_name: true } } } },
    created_by: { select: { email: true } },
} satisfies Prisma.StockOpnameInclude;
type OpnameRow = Prisma.StockOpnameGetPayload<{ include: typeof opnameInclude }>;

type OpnameHeader = Omit<ResponseStockOpnameListItemDTO, "accuracy_pct">;

const toHeader = (row: OpnameRow): OpnameHeader => ({
    slug: row.slug,
    document_number: row.document_number,
    stock_domain: row.stock_domain,
    status: row.status,
    warehouse: { slug: row.warehouse.slug, name: row.warehouse.name, type: row.warehouse.type },
    scheduled_on: dayText(row.scheduled_on),
    stock_period: row.stock_period ? monthText(row.stock_period) : null,
    count_month: row.count_month ? monthText(row.count_month) : null,
    count_round: row.count_round,
    tolerance_pct: Number(row.tolerance_pct),
    pic: { id: row.pic.id, name: accountName(row.pic) },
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

/** A LEGACY line response: the identity fields are always set. */
export type LegacyItemResponse = ResponseStockOpnameItemDTO & { entity_type: MovementEntityType; code: string };

export function toItemResponse(row: ItemRow, identity: ItemIdentity | undefined, tolerancePct: Prisma.Decimal.Value, hidden: boolean): LegacyItemResponse {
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

// ─── ITEM lines (S7c2) ──────────────────────────────────────────────────
/** A joined ITEM line: the line columns and the item identity. `sku` and `name` come from `items` and are not copied (data.md). */
export type ItemLineRow = {
    id: string; item_id: string; item_type: ItemType; sku: string; name: string;
    system_qty: Prisma.Decimal; counted_qty: Prisma.Decimal | null; initial_counted_qty: Prisma.Decimal | null; counted_at: Date | null;
};

/**
 * An ITEM line response (api.md → Response fields). While the result is hidden, `system_qty`, the difference fields, the tolerance
 * flag, and `initial_counted_qty` are null in every response path (L414). `id` is the line identity, `item_id` the Item identity.
 */
export function toItemLineResponse(row: ItemLineRow, tolerancePct: Prisma.Decimal.Value, hidden: boolean): ResponseStockOpnameItemDTO {
    const result = !hidden && row.counted_qty !== null ? itemResult(row.system_qty, row.counted_qty, tolerancePct) : null;
    return {
        id: row.id,
        item_id: row.item_id,
        item_type: row.item_type,
        sku: row.sku,
        name: row.name,
        counted_qty: row.counted_qty === null ? null : row.counted_qty.toNumber(),
        counted_at: row.counted_at,
        system_qty: hidden ? null : row.system_qty.toNumber(),
        difference: result?.difference ?? null,
        difference_pct: result?.difference_pct ?? null,
        within_tolerance: result?.within_tolerance ?? null,
        initial_counted_qty: hidden || row.initial_counted_qty === null ? null : row.initial_counted_qty.toNumber(),
    };
}

/** An ITEM line as the Prisma row with its item joined (`item: { select: { sku, name } }`). The identity CHECK guarantees the item for an ITEM line. */
export type ItemLineSource = Omit<ItemLineRow, "item_id" | "item_type" | "sku" | "name"> & {
    item_id: string | null;
    item_type: ItemType | null;
    item: { sku: string; name: string } | null;
};

export function itemLineRowOf(row: ItemLineSource): ItemLineRow {
    if (row.item_id === null || row.item_type === null || row.item === null) throw new Error("An ITEM stock opname line has no item identity");
    return { ...row, item_id: row.item_id, item_type: row.item_type, sku: row.item.sku, name: row.item.name };
}

// ─── ITEM-only actions: add item, item options, corrections (S7c2) ──────
/** The ITEM-only routes refuse a LEGACY opname (api.md rule 3, ARC decision 6). */
export function assertItemDomain(opname: { stock_domain: StockDomain }): void {
    if (opname.stock_domain !== "ITEM") throw domainInvalid("Aksi ini hanya untuk stock opname item");
}

/** An FG count is a whole number; the request schema allows two decimals because the type comes from the line (api.md → Request fields). */
export const isFractionalFgCount = (type: ItemType, qty: number): boolean => type === "FG" && !Number.isInteger(qty);
export const FG_WHOLE_MESSAGE = "Qty FG harus bilangan bulat";

/** A quantity in the fixed two-decimal text of the columns and of the request hashes. */
export const quantityText = (qty: Prisma.Decimal.Value): string => new Prisma.Decimal(qty).toFixed(2);

export const likeEscape = (value: string): string => value.replace(/[\\%_]/g, (char) => `\\${char}`);

export type CorrectionRow = {
    id: string; stock_opname_item_id: string; before_qty: Prisma.Decimal; corrected_qty: Prisma.Decimal; reason: string;
    actor_id: string; actor_name: string; created_at: Date;
};

/** One correction row of the history. `actor.name` is the stored snapshot, so no account lookup runs per row (D09). */
export const toCorrectionResponse = (row: CorrectionRow, item: { sku: string; name: string }): ResponseStockOpnameCorrectionDTO => ({
    id: row.id,
    line_id: row.stock_opname_item_id,
    sku: item.sku,
    name: item.name,
    before_qty: row.before_qty.toNumber(),
    corrected_qty: row.corrected_qty.toNumber(),
    reason: row.reason,
    actor: { id: row.actor_id, name: row.actor_name },
    created_at: row.created_at,
});

// ─── Next steps (BR20, flow.md → Next steps, N3, N4) ────────────────────
// One table gives the open steps of one opname for one actor (`opnameNextSteps`). The same conditions in Prisma form
// (`opnameMyTasksWhere`) feed the list filter `view=my_tasks`, so the filter and the detail never disagree.

/** The loaded fields that the steps read. The list and the detail load the opname with `opnameInclude`. */
export type OpnameNextStepSnapshot = {
    status: StockOpnameStatus;
    stock_domain: StockDomain;
    scheduled_on: string;
    pic_account_id: string;
    pic_name: string;
    warehouse: { slug: string; name: string };
};

type OpnameStep = {
    code: WarehouseNextStepCodeEnumDTO;
    label: string;
    role: WarehouseNextStepRoleEnumDTO;
    /** The permission key of the step. A system position passes it (hasKey). */
    key: string;
    /** The PIC steps S1–S3 (opname BR7): the PIC name is shown on them. */
    pic: boolean;
    /** The condition on the opname (the step exists when true). */
    open: (s: OpnameNextStepSnapshot) => boolean;
    /** The actor rule (true when none bars the actor). A system position passes the PIC rule (assertPic). */
    allowed: (s: OpnameNextStepSnapshot, actor: OpnameActor) => boolean;
    /** S1 before the scheduled date: the step exists, but the actor cannot act yet. */
    notYet?: (s: OpnameNextStepSnapshot, today: string) => boolean;
    /** The same condition and actor rule as `open` and `allowed`, in Prisma form. */
    where: (actorId: string, today: string) => Prisma.StockOpnameWhereInput;
};

const picAllowed = (s: OpnameNextStepSnapshot, actor: OpnameActor): boolean => actor.is_system || actor.id === s.pic_account_id;

// The table, in the order of flow.md (S1–S4). Labels and roles are the flow.md and README A6 values.
const OPNAME_STEPS: readonly OpnameStep[] = [
    {
        code: "START", label: "Mulai hitung", role: "pic", key: OPNAME_WRITE_KEY, pic: true,
        open: (s) => s.status === "PLANNED",
        allowed: picAllowed,
        notYet: (s, today) => s.scheduled_on > today,
        where: (actorId, today) => ({ status: "PLANNED", scheduled_on: { lte: toDay(today) }, pic_account_id: actorId }),
    },
    {
        code: "COUNT", label: "Isi dan selesaikan hitungan", role: "pic", key: OPNAME_WRITE_KEY, pic: true,
        open: (s) => s.status === "COUNTING",
        allowed: picAllowed,
        where: (actorId) => ({ status: "COUNTING", pic_account_id: actorId }),
    },
    {
        code: "POST", label: "Posting hasil", role: "pic", key: OPNAME_WRITE_KEY, pic: true,
        open: (s) => s.status === "COUNTED",
        allowed: picAllowed,
        where: (actorId) => ({ status: "COUNTED", pic_account_id: actorId }),
    },
    {
        code: "DECIDE", label: "Setujui atau kembalikan", role: "head", key: OPNAME_APPROVE_KEY, pic: false,
        open: (s) => s.status === "WAITING_APPROVAL",
        // BR18: the approver is never the PIC, a system position included. BR60: an ITEM opname lets its PIC approve with the key
        // (the approve key is the step key). "Kembalikan" stays not-PIC in the service (decision.service.ts).
        allowed: (s, actor) => s.stock_domain === "ITEM" || actor.id !== s.pic_account_id,
        where: (actorId) => ({ status: "WAITING_APPROVAL", OR: [{ stock_domain: "ITEM" }, { pic_account_id: { not: actorId } }] }),
    },
];

const slugInScope = (scope: WarehouseScope, slug: string): boolean => scope.all || scope.slugs.includes(slug);

/** The first failing check, in the order NO_PERMISSION, OUT_OF_SCOPE, ACTOR_RULE, NOT_YET; null when the actor can act. */
function opnameReasonOf(step: OpnameStep, s: OpnameNextStepSnapshot, actor: OpnameActor, scope: WarehouseScope, today: string): WarehouseNextStepReasonEnumDTO | null {
    if (!hasKey(actor, step.key)) return "NO_PERMISSION";
    if (!slugInScope(scope, s.warehouse.slug)) return "OUT_OF_SCOPE";
    if (!step.allowed(s, actor)) return "ACTOR_RULE";
    if (step.notYet?.(s, today)) return "NOT_YET";
    return null;
}

/** Every open step of one opname for one actor, in flow order. The detail shows all of them (C7). */
export function opnameNextSteps(s: OpnameNextStepSnapshot, actor: OpnameActor, scope: WarehouseScope, today: string): WarehouseNextStepDTO[] {
    return OPNAME_STEPS.filter((step) => step.open(s)).map((step) => {
        const reason = opnameReasonOf(step, s, actor, scope, today);
        return {
            code: step.code,
            label: step.label,
            role: step.role,
            ...(step.pic ? { pic_name: s.pic_name } : {}),
            warehouse: { slug: s.warehouse.slug, name: s.warehouse.name },
            can_act: reason === null,
            reason,
        };
    });
}

const isPicStep = (code: string): boolean => OPNAME_STEPS.some((step) => step.pic && step.code === code);

/**
 * The steps of a list row: the steps the actor can take now, and a PIC step (S1–S3) only for the PIC of the row.
 * The filter `view=my_tasks` matches a PIC step by `pic_account_id` only, so a system position that is not the PIC sees none (N3, SEC-3).
 */
export function opnameListNextSteps(s: OpnameNextStepSnapshot, actor: OpnameActor, scope: WarehouseScope, today: string): WarehouseNextStepDTO[] {
    const isPic = s.pic_account_id === actor.id;
    return opnameNextSteps(s, actor, scope, today).filter((step) => step.can_act && (isPic || !isPicStep(step.code)));
}

/**
 * The `where` of `view=my_tasks`: one branch per step the actor holds the key of, with the step's condition and actor
 * rule. The Warehouse scope applies to every branch. One query, no loop per row (N3).
 */
export function opnameMyTasksWhere(actor: OpnameActor, scope: WarehouseScope, today: string): Prisma.StockOpnameWhereInput {
    const branches = OPNAME_STEPS.filter((step) => hasKey(actor, step.key)).map((step) => step.where(actor.id, today));
    return { AND: [{ warehouse: warehouseScopeWhere(scope) }, branches.length === 0 ? { id: { in: [] } } : { OR: branches }] };
}

/** The step snapshot of a loaded opname row (`opnameInclude`). */
export const opnameNextStepSnapshot = (row: {
    status: StockOpnameStatus;
    stock_domain: StockDomain;
    scheduled_on: Date;
    pic_account_id: string;
    pic: Parameters<typeof accountName>[0];
    warehouse: { slug: string; name: string };
}): OpnameNextStepSnapshot => ({
    status: row.status,
    stock_domain: row.stock_domain,
    scheduled_on: dayText(row.scheduled_on),
    pic_account_id: row.pic_account_id,
    pic_name: accountName(row.pic),
    warehouse: { slug: row.warehouse.slug, name: row.warehouse.name },
});
