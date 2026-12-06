import { Prisma, type MovementEntityType, type StockDomain, type StockOpnameStatus, type StockTransferStatus, type WarehouseStockRole, type WarehouseType } from "@prisma/client";
import type {
    ResponseStockTransferDTO,
    ResponseStockTransferEventDetailDTO,
    ResponseStockTransferEventDTO,
    ResponseStockTransferFrozenSideDTO,
    ResponseStockTransferItemDTO,
    ResponseStockTransferReceiptDTO,
    ResponseStockTransferResolutionDTO,
    StockTransferActorDTO,
    StockTransferStatusGroupEnumDTO,
} from "../transfer.schema.js";
import { ResponseStockTransferEventDetailSchema } from "../transfer.schema.js";
import { PERMISSIONS, type PermissionKey } from "@erp/shared/rbac/permissions";
import { warehouseScopeOf, type WarehouseScopeOfKeys } from "@erp/shared/rbac/warehouse-access";
import { AppError, BadRequestError, ConflictError, ForbiddenError, NotFoundError, ValidationError } from "../../../../../lib/errors.js";
import { jakartaToday } from "../../../../../lib/outlet-safety-stock.js";
import { hashRequest } from "../../../../../lib/idempotency.js";
import { lockItemStockOutlets } from "../../../../../lib/item-stock-ledger.js";
import { isPrismaUniqueError } from "../../../../../lib/prisma-errors.js";
import { assertWarehouseNotFrozen, lockStockWarehouse, postStockEntries, type StockPostingEntry } from "../../../../../lib/stock-ledger.js";
import type { RequestUser } from "../../../../../types/index.js";

// Shared helpers of the warehouse transfer services. Helpers take the caller's transaction client;
// only services import config/prisma. Lock order (flow.md → Lock order, L061, D14): policy advisory
// lock, transfer row FOR UPDATE, Warehouses FOR SHARE in sorted id order, then the ledger order.

export type TransferClient = Prisma.TransactionClient;
export type TransferActor = Pick<RequestUser, "id" | "email" | "perms" | "is_system">;

// ─── Errors (api.md → Error cases) ───────────────────────────────────────────
export const transferNotFound = () => new NotFoundError("Transfer stok tidak ditemukan", "NOT_FOUND");
export const transferInvalid = (message: string) => new BadRequestError(message, "STOCK_TRANSFER_INVALID");
export const quantityInvalid = (message: string) => new BadRequestError(message, "STOCK_TRANSFER_QUANTITY_INVALID");
export const stateInvalid = (message: string) => new ConflictError(message, "STOCK_TRANSFER_STATE_INVALID");
export const actorInvalid = (message: string) => new ConflictError(message, "STOCK_TRANSFER_ACTOR_INVALID");
export const pendingExists = () => new ConflictError("Pemeriksaan penerimaan sebelumnya masih menunggu persetujuan", "STOCK_TRANSFER_PENDING_EXISTS");
export const staleVersion = () => new ConflictError("Versi dokumen sudah berubah, muat ulang data", "STALE_VERSION");
export const idempotencyConflict = () => new ConflictError("Idempotency key sudah dipakai untuk payload lain", "IDEMPOTENCY_CONFLICT");
/** BR61: 409 with one entry per short key. `shortage_qty` is the Kurang of the key (reserved minus on hand). Nothing is written. */
export const transferHeld = (details: readonly { sku: string; shortage_qty: number }[]) =>
    new ConflictError("Transfer ditahan: stok Good di gudang asal kurang dari reservasi. Kurangi reservasi atau batalkan transfer.", "STOCK_TRANSFER_HELD", details);
export const reasonRequired = () => new ValidationError("Alasan wajib diisi");
export const routeInvalid = () => new BadRequestError("Gudang tujuan tidak dipasok dari gudang asal", "STOCK_TRANSFER_ROUTE_INVALID");
export const scopeForbidden = (side: TransferSide) =>
    new ForbiddenError(`Gudang ${side === "source" ? "asal" : "tujuan"} transfer ini di luar akses gudang Anda`, "STOCK_TRANSFER_SCOPE_FORBIDDEN");

// ─── Warehouse scope (README BR28–BR31) ──────────────────────────────────────
/** The side of a transfer that an action works on: the source Warehouse (BR29) or the destination (BR30). */
export type TransferSide = "source" | "destination";

/** The Warehouse scope of the actor, read from its token only (no query). */
export const scopeOfActor = (actor: Pick<TransferActor, "perms" | "is_system">): WarehouseScopeOfKeys =>
    warehouseScopeOf(actor.perms, actor.is_system);

export const slugInScope = (scope: WarehouseScopeOfKeys, slug: string): boolean => scope.all || scope.slugs.includes(slug);

/** BR31: the `where` part that keeps a transfer with a side in scope. Combine it with `AND`. */
export const transferScopeWhere = (scope: WarehouseScopeOfKeys): Prisma.StockTransferWhereInput =>
    scope.all ? {} : { OR: [{ source_warehouse: { slug: { in: scope.slugs } } }, { destination_warehouse: { slug: { in: scope.slugs } } }] };

/** Any of the eight transfer keys: a screen that an action key opens can then read what it shows (api.md). */
export const ANY_TRANSFER_KEYS: readonly PermissionKey[] = [
    PERMISSIONS.warehouse.transferRead, PERMISSIONS.warehouse.transferWrite, PERMISSIONS.warehouse.transferPrepare, PERMISSIONS.warehouse.transferApproveSend,
    PERMISSIONS.warehouse.transferSend, PERMISSIONS.warehouse.transferReceive, PERMISSIONS.warehouse.transferApproveReceive, PERMISSIONS.warehouse.transferApproveLoss,
];

const OUTLET_END_WHERE: Prisma.StockTransferWhereInput = { OR: [{ source_outlet_id: { not: null } }, { destination_outlet_id: { not: null } }] };

/**
 * BR31, BR85: the transfers that a reader may see. A holder of a transfer key sees the transfers with a Warehouse end in its scope. A
 * holder of `outlet:item-stock:read` sees every transfer with an outlet end (the key covers all outlets). A holder of only the outlet key
 * sees nothing else. Combine it with `AND`.
 */
export function transferVisibleWhere(actor: Pick<TransferActor, "perms" | "is_system">): Prisma.StockTransferWhereInput {
    const scope = transferScopeWhere(scopeOfActor(actor));
    if (actor.is_system || !actor.perms.includes(PERMISSIONS.outlet.itemStockRead)) return scope;
    if (!ANY_TRANSFER_KEYS.some((key) => actor.perms.includes(key))) return OUTLET_END_WHERE;
    return { OR: [scope, OUTLET_END_WHERE] };
}

// ─── Side check with an outlet end (S7f, ADR 0028 D6, BR85) ──────────────────────────────────────────────────────
// A transfer end is a Warehouse or an outlet. An outlet has no Warehouse scope: its steps need the outlet key
// `outlet:item-stock:transfer`, and the key covers every outlet. A Warehouse end keeps the S7c1 key and scope.
export type TransferEndKind = "WAREHOUSE" | "OUTLET";

/** The outlet key of the steps that an outlet takes: the Retur steps and the receipt of a Kiriman. */
export const OUTLET_TRANSFER_KEY: PermissionKey = PERMISSIONS.outlet.itemStockTransfer;

const holdsKey = (actor: Pick<TransferActor, "perms" | "is_system">, key: PermissionKey): boolean => actor.is_system || actor.perms.includes(key);

/**
 * The step side. `difference` is the Warehouse that records and decides a difference: the destination Warehouse, or the source
 * Warehouse of a Kiriman, because the outlet has no Warehouse scope (BR77, flow.md → S7f).
 */
export type TransferStepSide = TransferSide | "difference";

/**
 * What a step needs from its end. `dual`: a Warehouse end needs the S7c1 key and its scope, an outlet end needs the outlet key (the
 * Retur steps). `warehouse`: a Warehouse step; an outlet end does not take it. `outlet`: an outlet step; the end must be an outlet.
 */
export type TransferStepAccess = { side: TransferStepSide; key: PermissionKey; ends?: "dual" | "warehouse" | "outlet" };

type SideRow = Pick<LockedTransfer, "source_slug" | "destination_slug" | "source_kind" | "destination_kind">;

const sideOf = (row: SideRow, side: TransferStepSide): TransferSide =>
    side !== "difference" ? side : row.destination_kind === "WAREHOUSE" ? "destination" : "source";

const outletKeyRequired = () => new ForbiddenError("Langkah ini memerlukan izin transfer outlet", "STOCK_TRANSFER_OUTLET_KEY_REQUIRED");
const outletKeyForbidden = () => new ForbiddenError("Izin transfer outlet tidak berlaku untuk langkah gudang", "STOCK_TRANSFER_WAREHOUSE_KEY_REQUIRED");

/**
 * BR85: a write route accepts the S7c1 key or the outlet key, because the route cannot tell a Retur from a Kiriman. The service decides. The
 * holder of the outlet key without the step key never acts on a Warehouse step. An actor with neither key reaches the service only from a
 * direct call; the route has refused it.
 */
export function assertWarehouseKey(actor: Pick<TransferActor, "perms" | "is_system">, key: PermissionKey): void {
    if (!actor.is_system && actor.perms.includes(OUTLET_TRANSFER_KEY) && !actor.perms.includes(key)) throw outletKeyForbidden();
}

/** BR78, BR85: a Retur starts at an outlet, so its create needs the outlet key. A Warehouse key does not stand in for it. */
export function assertOutletKey(actor: Pick<TransferActor, "perms" | "is_system">): void {
    if (!holdsKey(actor, OUTLET_TRANSFER_KEY)) throw outletKeyRequired();
}

/** A Warehouse actor with no scope on any Warehouse end of the transfer gets the reply of a missing slug (BR31). */
function assertWarehouseVisible(row: SideRow, actor: TransferActor): void {
    const scope = scopeOfActor(actor);
    if (scope.all) return;
    const sourceIn = row.source_kind === "WAREHOUSE" && slugInScope(scope, row.source_slug);
    const destinationIn = row.destination_kind === "WAREHOUSE" && slugInScope(scope, row.destination_slug);
    if (!sourceIn && !destinationIn) throw transferNotFound();
}

/**
 * BR29, BR30, BR31, BR85: the Warehouse end of the step needs the S7c1 key and its scope. Neither Warehouse end in scope is a 404 (the reply of
 * a missing slug); the side of the action outside the scope is a 403 (A16). An outlet end needs the outlet key. The outlet key never opens a
 * Warehouse step, and a transfer without an outlet end answers 404 to its holder. Runs on the locked row, before the replay check (A23).
 */
export function assertTransferSide(locked: SideRow, actor: TransferActor, step: TransferStepAccess): void {
    const mode = step.ends ?? "dual";
    const side = sideOf(locked, step.side);
    const endKind = side === "source" ? locked.source_kind : locked.destination_kind;
    if (mode === "outlet" && endKind !== "OUTLET") throw transferNotFound();
    if (mode === "warehouse" && endKind === "OUTLET") {
        // S05, API1: the scope reply (404) comes before the state reply (409), so an out-of-scope actor never learns that the slug is a Kiriman.
        assertWarehouseVisible(locked, actor);
        throw stateInvalid("Kiriman ke outlet diterima di outlet dalam satu langkah, tanpa pemeriksaan penerimaan");
    }
    if (endKind === "OUTLET") {
        if (holdsKey(actor, OUTLET_TRANSFER_KEY)) return;
        assertWarehouseVisible(locked, actor);
        throw outletKeyRequired();
    }
    if (!actor.is_system && actor.perms.includes(OUTLET_TRANSFER_KEY) && !actor.perms.includes(step.key)) {
        if (locked.source_kind === "WAREHOUSE" && locked.destination_kind === "WAREHOUSE") throw transferNotFound();
        throw outletKeyForbidden();
    }
    const scope = scopeOfActor(actor);
    if (scope.all) return;
    const sourceIn = locked.source_kind === "WAREHOUSE" && slugInScope(scope, locked.source_slug);
    const destinationIn = locked.destination_kind === "WAREHOUSE" && slugInScope(scope, locked.destination_slug);
    if (!sourceIn && !destinationIn) throw transferNotFound();
    if (!(side === "source" ? sourceIn : destinationIn)) throw scopeForbidden(side);
}

// ─── Freeze (BR57, transfer flow.md → S7c2 side rule) ───────────────────────────
/** The statuses of an opname that freezes its Warehouse (BR8). */
export const ACTIVE_OPNAME_STATUSES = ["COUNTING", "COUNTED", "WAITING_APPROVAL"] as const satisfies readonly StockOpnameStatus[];

/** The statuses before Send: a reservation is still held, and a hold can apply (BR61). */
export const UNSENT_STATUSES = ["DRAFT", "PACKING_LIST", "PREPARED", "PENDING_SEND_APPROVAL", "READY_TO_SEND"] as const satisfies readonly StockTransferStatus[];

/**
 * BR57: 409 STOCK_WAREHOUSE_FROZEN when one of the Warehouses has an active opname. It reuses the guard of the stock ledger, so
 * the text and the code are the same. Call it after the Warehouse lock of the step, before any write.
 */
export const assertNotFrozen = (tx: TransferClient, warehouseIds: readonly string[]): Promise<void> => assertWarehouseNotFrozen(tx, [...warehouseIds]);

export type ActiveOpname = { warehouse_id: string; warehouse_name: string; opname_slug: string; document_number: string };

/** The active opname of each given Warehouse, in one query (D09). A Warehouse without one is absent. */
export async function activeOpnamesAt(client: TransferClient | Prisma.DefaultPrismaClient, warehouseIds: readonly string[]): Promise<Map<string, ActiveOpname>> {
    const unique = [...new Set(warehouseIds)];
    if (unique.length === 0) return new Map();
    const rows = await client.$queryRaw<ActiveOpname[]>`
        SELECT so.warehouse_id, w.name AS warehouse_name, so.slug AS opname_slug, so.document_number
        FROM stock_opnames so
        JOIN warehouses w ON w.id = so.warehouse_id
        WHERE so.warehouse_id IN (${Prisma.join(unique)})
          AND so.status::text = ANY(${[...ACTIVE_OPNAME_STATUSES]}::text[])
        ORDER BY so.document_number DESC
    `;
    // One active opname per Warehouse is the rule. If data ever holds two, the lowest document number wins (the last row of the DESC order).
    return new Map(rows.map((row) => [row.warehouse_id, row]));
}

/** The frozen sides of a transfer for the detail (api.md → Read additions): SOURCE first, then DESTINATION. */
export function frozenSidesOf(
    transfer: { source_warehouse_id: string | null; destination_warehouse_id: string | null },
    active: ReadonlyMap<string, ActiveOpname>,
): ResponseStockTransferFrozenSideDTO[] {
    const sides = [["SOURCE", transfer.source_warehouse_id], ["DESTINATION", transfer.destination_warehouse_id]] as const;
    // An outlet end has no opname and no freeze (BR86), so only a Warehouse end can be frozen.
    return sides.flatMap(([side, id]) => {
        const opname = id === null ? undefined : active.get(id);
        return opname ? [{ side, warehouse_name: opname.warehouse_name, opname_slug: opname.opname_slug, document_number: opname.document_number }] : [];
    });
}

// ─── Dates ───────────────────────────────────────────────────────────────────
/** The server business date (A12): the posting period is the first day of the Jakarta month. */
export function serverPeriod(now = new Date()): { today: string; key: string; period: Date } {
    const today = jakartaToday(now);
    return { today, key: today.slice(0, 7).replace("-", ""), period: new Date(`${today.slice(0, 7)}-01T00:00:00.000Z`) };
}

// ─── Quantities ──────────────────────────────────────────────────────────────
export const dec = (value: Prisma.Decimal.Value): Prisma.Decimal => new Prisma.Decimal(value);
// "+ 0" turns a negative zero into 0 on the wire.
export const toQty = (value: Prisma.Decimal.Value): number => Number(new Prisma.Decimal(value).toFixed(2)) + 0;

// ─── Idempotency and history (S11, S14, S17) ─────────────────────────────────
type Canonical = string | number | boolean | null | Canonical[] | { [key: string]: Canonical | undefined };

const canonicalize = (value: Canonical | undefined): Canonical => {
    if (value === undefined || value === null) return null;
    if (Array.isArray(value)) return value.map(canonicalize);
    if (typeof value === "object") {
        return Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonicalize(value[key])]));
    }
    return value;
};

export type TransferIdempotency = { scope: string; key: string; hash: string };

/** One scope per action and actor, so a key never crosses actions or actors (AC31, T08). */
export const transferIdempotency = (
    action: TransferAction,
    actor: Pick<TransferActor, "id">,
    key: string,
    payload: { [key: string]: Canonical | undefined },
): TransferIdempotency => ({
    scope: `${action.toLowerCase()}:${actor.id}`,
    key,
    hash: hashRequest(canonicalize({ action, ...payload })),
});

export const TRANSFER_ACTIONS = [
    "CREATE", "EDIT", "SUBMIT", "CANCEL", "PREPARE", "REQUEST_SEND", "APPROVE_SEND", "REJECT_SEND", "SEND",
    "RECEIPT_SAVE", "RECEIPT_APPROVE", "RECEIPT_REJECT", "RESOLUTION_RECORD", "RETURN_CONFIRM",
    "LOSS_APPROVE", "LOSS_REJECT", "RESOLUTION_CANCEL", "RESERVATION_REDUCED", "OUTLET_RECEIPT",
] as const;
export type TransferAction = (typeof TRANSFER_ACTIONS)[number];

export type ResolvedActor = { id: string; email: string; name: string };

const personName = (user: { first_name: string; last_name: string | null } | null | undefined, fallback: string): string =>
    user ? [user.first_name, user.last_name].filter(Boolean).join(" ") || fallback : fallback;

/** The actor with the display name that the history row keeps as a snapshot. One query. */
export async function resolveActor(tx: TransferClient, actor: TransferActor): Promise<ResolvedActor> {
    const user = await tx.user.findUnique({ where: { account_id: actor.id }, select: { first_name: true, last_name: true } });
    return { id: actor.id, email: actor.email, name: personName(user, actor.email) };
}

/** Display names of accounts for a response, in one query. An account without a user row shows its email. */
export async function loadActorNames(client: TransferClient | Prisma.DefaultPrismaClient, ids: readonly (string | null)[]): Promise<Map<string, string>> {
    const unique = [...new Set(ids.filter((id): id is string => id !== null))];
    if (unique.length === 0) return new Map();
    const users = await client.user.findMany({ where: { account_id: { in: unique } }, select: { account_id: true, first_name: true, last_name: true } });
    return new Map(users.map((user) => [user.account_id, personName(user, "")]));
}

export const mapActor = (id: string | null, email: string | null, names: Map<string, string>): StockTransferActorDTO | null =>
    id === null || email === null ? null : { id, email, name: names.get(id) || email };

export type TransferEventInput = {
    transfer_id: string;
    action: TransferAction;
    status_before: StockTransferStatus | null;
    status_after: StockTransferStatus | null;
    reason?: string | null;
    // Only a reservation reduction sets details (transfer data.md → S7c1); every other event stores null.
    details?: ResponseStockTransferEventDetailDTO[] | null;
    actor: ResolvedActor;
    idempotency: TransferIdempotency;
};

/** Writes the immutable history and idempotency row of one write, in the transaction of its effect. */
export async function writeEvent(tx: TransferClient, input: TransferEventInput): Promise<void> {
    try {
        await tx.stockTransferEvent.create({
            data: {
                transfer_id: input.transfer_id,
                action: input.action,
                status_before: input.status_before,
                status_after: input.status_after,
                reason: input.reason ?? null,
                details: input.details ?? Prisma.DbNull,
                actor_id: input.actor.id,
                actor_email: input.actor.email,
                actor_name: input.actor.name,
                idempotency_scope: input.idempotency.scope,
                idempotency_key: input.idempotency.key,
                request_hash: input.idempotency.hash,
            },
        });
    } catch (err) {
        // The key lock of a create and the row lock of an action do not meet when one key names two transfers (E03, B1-F4).
        // The loser rolls back, and the key stays with the first request.
        if (isPrismaUniqueError(err)) throw idempotencyConflict();
        throw err;
    }
}

/** The transfer and the stored response of an identical earlier request; the same key with another payload is a 409. */
export async function findReplay(tx: TransferClient, idempotency: TransferIdempotency): Promise<{ transfer_id: string; response: Prisma.JsonValue | null } | null> {
    const event = await tx.stockTransferEvent.findUnique({
        where: { idempotency_scope_idempotency_key: { idempotency_scope: idempotency.scope, idempotency_key: idempotency.key } },
        select: { transfer_id: true, request_hash: true, response: true },
    });
    if (!event) return null;
    if (event.request_hash !== idempotency.hash) throw idempotencyConflict();
    return { transfer_id: event.transfer_id, response: event.response };
}

/** The wire form of a response (ISO dates, no undefined fields), as the event row stores it. */
// reason: JSON.parse returns any; the round trip gives the wire form of the response.
export const toResponseJson = (value: object): Prisma.InputJsonObject => JSON.parse(JSON.stringify(value)) as Prisma.InputJsonObject;

/** Stores the first response on the event row of the write, in the caller's transaction (S11, F2). */
export async function storeResponse(tx: TransferClient, idempotency: TransferIdempotency, response: object): Promise<void> {
    await tx.stockTransferEvent.update({
        where: { idempotency_scope_idempotency_key: { idempotency_scope: idempotency.scope, idempotency_key: idempotency.key } },
        data: { response: toResponseJson(response) },
    });
}

/** Serializes identical requests that have no row to lock yet (a create). Take it first. */
export async function lockIdempotencyKey(tx: TransferClient, idempotency: TransferIdempotency): Promise<void> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`${idempotency.scope}:${idempotency.key}`}))`;
}

// ─── Locks and guards ────────────────────────────────────────────────────────
// S7f: an end is a Warehouse or an outlet, so each id is nullable. `*_slug` is the slug of whichever end the row has.
export type LockedTransfer = {
    id: string; slug: string; status: StockTransferStatus; version: number; entity_type: MovementEntityType; stock_domain: StockDomain;
    source_warehouse_id: string | null; destination_warehouse_id: string | null; source_outlet_id: string | null; destination_outlet_id: string | null;
    source_slug: string; destination_slug: string; source_kind: TransferEndKind; destination_kind: TransferEndKind;
};

/** A transfer whose source is a Warehouse: every S7c1 step and every Kiriman step. A Retur (outlet source) has its own steps. */
export type WarehouseSourceTransfer = LockedTransfer & { source_warehouse_id: string };

const integrityError = () => new AppError("Data transfer stok tidak lengkap. Hubungi admin.", 500, "STOCK_TRANSFER_INTEGRITY");

/** The source Warehouse of a step that only a Warehouse source takes, read from a route that may have an outlet source (a Retur). */
export function requireWarehouseId(id: string | null): string {
    if (id === null) throw integrityError();
    return id;
}

/** A step that only a Warehouse source takes (submit, prepare, the send approval): a Retur from an outlet answers 409, before the replay check. */
export const returStepRefused = () => stateInvalid("Langkah ini tidak berlaku untuk retur dari outlet");

/** The source outlet of a Retur step. A Kiriman has none, so the CHECK of the table makes this a data error. */
export function requireSourceOutlet(locked: LockedTransfer): string {
    if (locked.source_outlet_id === null) throw integrityError();
    return locked.source_outlet_id;
}

export function requireSourceWarehouse(locked: LockedTransfer): WarehouseSourceTransfer {
    if (locked.source_warehouse_id === null) throw integrityError();
    return locked as WarehouseSourceTransfer;
}

/** The destination Warehouse of a step that only a Warehouse destination takes (a receipt, a LEGACY document). */
export function requireDestinationWarehouse(row: { destination_warehouse_id: string | null }): string {
    if (row.destination_warehouse_id === null) throw integrityError();
    return row.destination_warehouse_id;
}

/** Locks the transfer row FOR UPDATE (level 2), and reads the slugs and kinds of its two ends. A missing slug is a 404. */
export async function lockTransfer(tx: TransferClient, slug: string): Promise<LockedTransfer> {
    const [row] = await tx.$queryRaw<LockedTransfer[]>`
        SELECT t.id, t.slug, t.status, t.version, t.entity_type, t.stock_domain,
               t.source_warehouse_id, t.destination_warehouse_id, t.source_outlet_id, t.destination_outlet_id,
               COALESCE(sw.slug, sout.slug) AS source_slug, COALESCE(dw.slug, dout.slug) AS destination_slug,
               CASE WHEN t.source_outlet_id IS NULL THEN 'WAREHOUSE' ELSE 'OUTLET' END AS source_kind,
               CASE WHEN t.destination_outlet_id IS NULL THEN 'WAREHOUSE' ELSE 'OUTLET' END AS destination_kind
        FROM stock_transfers t
        LEFT JOIN warehouses sw ON sw.id = t.source_warehouse_id
        LEFT JOIN warehouses dw ON dw.id = t.destination_warehouse_id
        LEFT JOIN outlets sout ON sout.id = t.source_outlet_id
        LEFT JOIN outlets dout ON dout.id = t.destination_outlet_id
        WHERE t.slug = ${slug} FOR UPDATE OF t
    `;
    if (!row) throw transferNotFound();
    return row;
}

/** D12: every write on an existing transfer names the version it read. A missing version is a 422, a stale one a 409. */
export function assertVersion(locked: Pick<LockedTransfer, "version">, expected: number | undefined): void {
    if (expected === undefined) throw new ValidationError("Versi dokumen wajib diisi");
    if (expected !== locked.version) throw staleVersion();
}

export type WarehouseCheck = { id: string; slug: string; name: string; type: WarehouseType[]; stock_role: WarehouseStockRole; deleted_at: Date | null };

const REQUIRED_TYPE = { RM: "RAW_MATERIAL", FG: "FINISH_GOODS" } as const satisfies Record<MovementEntityType, WarehouseType>;

/**
 * Locks the Warehouses FOR SHARE in sorted id order (level 3), then reads their committed state, so an
 * archive, role change, or type change (FOR UPDATE) and this write never both commit. Each id comes back
 * or the call fails with 400 (L045).
 */
export async function lockWarehouses(tx: TransferClient, ids: readonly string[]): Promise<Map<string, WarehouseCheck>> {
    const sorted = [...new Set(ids)].sort();
    for (const id of sorted) {
        if ((await lockStockWarehouse(tx, id)) === null) throw transferInvalid("Gudang tidak ditemukan");
    }
    const rows = await tx.warehouse.findMany({
        where: { id: { in: sorted } },
        select: { id: true, slug: true, name: true, type: true, stock_role: true, deleted_at: true },
    });
    if (rows.length !== sorted.length) throw transferInvalid("Gudang tidak ditemukan");
    return new Map(rows.map((row) => [row.id, row]));
}

/** BR3: the Warehouse is live, has the STANDARD role, and holds the type of the entity. */
export function assertWarehouseUsable(entity: MovementEntityType, warehouse: WarehouseCheck): void {
    if (warehouse.deleted_at !== null) throw transferInvalid(`Gudang ${warehouse.name} sudah diarsipkan`);
    if (warehouse.stock_role !== "STANDARD") throw transferInvalid(`Gudang ${warehouse.name} tidak berperan STANDARD`);
    if (!warehouse.type.includes(REQUIRED_TYPE[entity])) {
        throw transferInvalid(`Gudang ${warehouse.name} tidak bertipe ${REQUIRED_TYPE[entity]}`);
    }
}

/** BR34, one direction: the Warehouse `warehouseId` is supplied from `supplierId`. One query on `warehouse_supplies`. */
async function hasSupplyRoute(tx: TransferClient, warehouseId: string, supplierId: string): Promise<boolean> {
    const route = await tx.warehouseSupply.findUnique({
        where: { warehouse_id_supplier_warehouse_id: { warehouse_id: warehouseId, supplier_warehouse_id: supplierId } },
        select: { warehouse_id: true },
    });
    return route !== null;
}

/**
 * BR34: the destination is supplied from the source. Read after the Warehouse locks, so a relation save (FOR UPDATE on both
 * Warehouses) and this write never both commit (D14, supply AB3). LEGACY documents and every route check of a GOOD line use it.
 */
export async function assertSupplyRoute(tx: TransferClient, sourceId: string, destinationId: string): Promise<void> {
    if (!(await hasSupplyRoute(tx, destinationId, sourceId))) throw routeInvalid();
}

/** The route refusal of a REJECT or RETURN only document (S7e, BR71, AC143). */
export const returnRouteInvalid = () =>
    new BadRequestError("Gudang tujuan tidak memiliki rute pasokan dengan gudang asal", "STOCK_TRANSFER_ROUTE_INVALID");

/**
 * BR71: a document with a GOOD line needs the supply route (the destination is supplied from the source, BR34). A document with
 * only REJECT and RETURN lines accepts the route in either direction: the destination is supplied from the source, or the source
 * is supplied from the destination. Read after the Warehouse locks (D14).
 */
export async function assertItemRoute(tx: TransferClient, sourceId: string, destinationId: string, conditions: readonly string[]): Promise<void> {
    if (await hasSupplyRoute(tx, destinationId, sourceId)) return;
    const onlyReturns = conditions.length > 0 && conditions.every((condition) => condition === "REJECT" || condition === "RETURN");
    if (!onlyReturns) throw routeInvalid();
    if (!(await hasSupplyRoute(tx, sourceId, destinationId))) throw returnRouteInvalid();
}

// ─── Outlet end (S7f, BR77, BR79) ────────────────────────────────────────────
export const outletInvalid = () => new BadRequestError("Outlet tidak dapat dipakai untuk stok item", "STOCK_LOCATION_INVALID");
export const outletRouteInvalid = () => new BadRequestError("Gudang ini tidak memasok outlet terpilih", "STOCK_TRANSFER_ROUTE_INVALID");

export type OutletCheck = { id: string; deleted_at: Date | null };

/**
 * Locks the outlets FOR SHARE in id order (level 3, after the Warehouses and before the items) and returns their committed state. Each id
 * comes back or the call fails with 400 (L045). The ledger does not lock an outlet itself.
 */
export async function lockOutlets(tx: TransferClient, ids: readonly string[]): Promise<Map<string, OutletCheck>> {
    const unique = [...new Set(ids)];
    const rows = await lockItemStockOutlets(tx, unique);
    if (rows.length !== unique.length) throw transferInvalid("Outlet tidak ditemukan");
    return new Map(rows.map((row) => [row.id, row]));
}

/** BR76: only a live outlet takes item stock. */
export function assertOutletUsable(outlet: OutletCheck): void {
    if (outlet.deleted_at !== null) throw outletInvalid();
}

/** BR77, BR79: the Warehouse supplies the outlet (`outlet_warehouses`, any priority). Read after the Warehouse and outlet locks (D14). */
export async function assertOutletSupply(tx: TransferClient, outletId: string, warehouseId: string): Promise<void> {
    const route = await tx.outletWarehouse.findUnique({
        where: { outlet_id_warehouse_id: { outlet_id: outletId, warehouse_id: warehouseId } },
        select: { outlet_id: true },
    });
    if (route === null) throw outletRouteInvalid();
}

/** The outlet lock, the live check, and the supply route of one Kiriman destination. The caller holds the Warehouse locks. */
export async function lockAndCheckSuppliedOutlet(tx: TransferClient, outletId: string, warehouseId: string): Promise<void> {
    const outlet = (await lockOutlets(tx, [outletId])).get(outletId);
    if (!outlet) throw transferInvalid("Outlet tidak ditemukan");
    assertOutletUsable(outlet);
    await assertOutletSupply(tx, outletId, warehouseId);
}

/** BR2, BR3: the Warehouses differ and both are usable. */
export function assertWarehousesUsable(entity: MovementEntityType, source: WarehouseCheck, destination: WarehouseCheck): void {
    if (source.id === destination.id) throw transferInvalid("Gudang asal dan tujuan harus berbeda");
    assertWarehouseUsable(entity, source);
    assertWarehouseUsable(entity, destination);
}

// ─── Status groups (api.md → List query) ─────────────────────────────────────
export const STATUS_GROUPS = {
    draft: ["DRAFT"],
    preparing: ["PACKING_LIST", "PREPARED"],
    pending_approval: ["PENDING_SEND_APPROVAL"],
    ready_to_send: ["READY_TO_SEND"],
    in_transit: ["IN_TRANSIT"],
    completed: ["COMPLETED"],
    cancelled: ["CANCELLED"],
} as const satisfies Record<StockTransferStatusGroupEnumDTO, readonly StockTransferStatus[]>;

export const groupOfStatus = (status: StockTransferStatus): StockTransferStatusGroupEnumDTO =>
    (Object.keys(STATUS_GROUPS) as StockTransferStatusGroupEnumDTO[]).find((group) => (STATUS_GROUPS[group] as readonly StockTransferStatus[]).includes(status)) ?? "draft";

// ─── Response mapping (H04) ──────────────────────────────────────────────────
// The four ends of a transfer: two Warehouses and two outlets, each one nullable (S7f). One of each side is set.
export const END_INCLUDE = {
    source_warehouse: { select: { slug: true, name: true } },
    destination_warehouse: { select: { slug: true, name: true } },
    source_outlet: { select: { slug: true, name: true } },
    destination_outlet: { select: { slug: true, name: true } },
} satisfies Prisma.StockTransferInclude;

export const DETAIL_INCLUDE = {
    ...END_INCLUDE,
    items: {
        include: {
            raw_material: { select: { slug: true, barcode: true, name: true } },
            finish_good: { select: { slug: true, code: true, name: true } },
            item: { select: { id: true, sku: true, name: true, type: true } },
        },
        orderBy: [{ created_at: "asc" }, { id: "asc" }],
    },
    receipts: { include: { items: true }, orderBy: { sequence: "asc" } },
    resolutions: { orderBy: [{ created_at: "asc" }, { id: "asc" }] },
    events: { orderBy: [{ created_at: "asc" }, { id: "asc" }] },
} satisfies Prisma.StockTransferInclude;

export type TransferDetailRow = Prisma.StockTransferGetPayload<{ include: typeof DETAIL_INCLUDE }>;
export type TransferHeaderRow = Prisma.StockTransferGetPayload<{ include: typeof END_INCLUDE }>;
type ItemRow = TransferDetailRow["items"][number];

/** Free difference: sent − received − returned − lost − pending (README → Business rules). */
export const freeQty = (item: Pick<ItemRow, "sent_qty" | "received_qty" | "returned_qty" | "lost_qty" | "pending_qty">): Prisma.Decimal =>
    item.sent_qty.minus(item.received_qty).minus(item.returned_qty).minus(item.lost_qty).minus(item.pending_qty);

/** Open difference: sent − received − returned − lost. */
export const openQty = (item: Pick<ItemRow, "sent_qty" | "received_qty" | "returned_qty" | "lost_qty">): Prisma.Decimal =>
    item.sent_qty.minus(item.received_qty).minus(item.returned_qty).minus(item.lost_qty);

export type ItemSums = { count: number; requested: Prisma.Decimal; prepared: Prisma.Decimal; sent: Prisma.Decimal; open: Prisma.Decimal };

const mapItem = (item: ItemRow): ResponseStockTransferItemDTO => {
    // S7c1: an ITEM line names the item master row; a LEGACY line keeps the old record shape (A30).
    const ref = item.item
        ? { id: item.item.id, sku: item.item.sku, name: item.item.name, type: item.item.type }
        : item.raw_material
        ? { slug: item.raw_material.slug, code: item.raw_material.barcode, name: item.raw_material.name }
        : { slug: item.finish_good?.slug ?? "", code: item.finish_good?.code ?? null, name: item.finish_good?.name ?? "" };
    return {
        id: item.id,
        stock_domain: item.stock_domain,
        item: ref,
        stock_condition: item.stock_condition === "REJECT" || item.stock_condition === "RETURN" ? item.stock_condition : "GOOD",
        requested_qty: toQty(item.requested_qty),
        reserved_qty: toQty(item.reserved_qty),
        prepared_qty: toQty(item.prepared_qty),
        sent_qty: toQty(item.sent_qty),
        received_qty: toQty(item.received_qty),
        returned_qty: toQty(item.returned_qty),
        lost_qty: toQty(item.lost_qty),
        pending_qty: toQty(item.pending_qty),
        free_qty: toQty(freeQty(item)),
    };
};

export const sumItems = (items: readonly Pick<ItemRow, "requested_qty" | "prepared_qty" | "sent_qty" | "received_qty" | "returned_qty" | "lost_qty">[]): ItemSums => ({
    count: items.length,
    requested: items.reduce((sum, item) => sum.plus(item.requested_qty), dec(0)),
    prepared: items.reduce((sum, item) => sum.plus(item.prepared_qty), dec(0)),
    sent: items.reduce((sum, item) => sum.plus(item.sent_qty), dec(0)),
    open: items.reduce((sum, item) => sum.plus(openQty(item)), dec(0)),
});

export type TransferEnd = { kind: TransferEndKind; slug: string; name: string };

/**
 * The two ends of a row as a location reference (S7f, ADR 0028). Each side has a Warehouse or an outlet; a side with neither breaks the
 * CHECK of the table, so it is a 500, not a 404.
 */
export function endsOf(row: TransferHeaderRow): { source: TransferEnd; destination: TransferEnd } {
    const end = (warehouse: { slug: string; name: string } | null, outlet: { slug: string; name: string } | null): TransferEnd => {
        if (warehouse) return { kind: "WAREHOUSE", slug: warehouse.slug, name: warehouse.name };
        if (outlet) return { kind: "OUTLET", slug: outlet.slug, name: outlet.name };
        throw integrityError();
    };
    return { source: end(row.source_warehouse, row.source_outlet), destination: end(row.destination_warehouse, row.destination_outlet) };
}

/** The Warehouse ids of the ends that are Warehouses: the ids that an opname can freeze. */
export const warehouseIdsOf = (row: { source_warehouse_id: string | null; destination_warehouse_id: string | null }): string[] =>
    [row.source_warehouse_id, row.destination_warehouse_id].filter((id): id is string => id !== null);

export function mapHeader(row: TransferHeaderRow, sums: ItemSums, names: Map<string, string>): ResponseStockTransferDTO {
    const { source, destination } = endsOf(row);
    return {
        slug: row.slug,
        document_number: row.document_number,
        entity_type: row.entity_type,
        stock_domain: row.stock_domain,
        status: row.status,
        version: row.version,
        // The shared schema keeps `source_warehouse` and `destination_warehouse` required, so an outlet end fills the old field with the
        // outlet reference. `source` and `destination` carry the kind (api.md says null for an outlet end; see the T12 hand-off).
        source_warehouse: { slug: source.slug, name: source.name },
        destination_warehouse: { slug: destination.slug, name: destination.name },
        source: { kind: source.kind, slug: source.slug, name: source.name },
        destination: { kind: destination.kind, slug: destination.slug, name: destination.name },
        notes: row.notes,
        send_approval_required: row.send_approval_required,
        sent_by: mapActor(row.sent_by_id, row.sent_by, names),
        sent_at: row.sent_at,
        send_posting_group_id: row.send_posting_group_id,
        cancel_reason: row.cancel_reason,
        cancelled_by: mapActor(row.cancelled_by_id, row.cancelled_by, names),
        cancelled_at: row.cancelled_at,
        created_by: row.created_by,
        created_at: row.created_at,
        updated_at: row.updated_at,
        summary: {
            line_count: sums.count,
            total_requested: toQty(sums.requested),
            total_prepared: toQty(sums.prepared),
            total_sent: toQty(sums.sent),
            total_open: toQty(sums.open),
        },
    };
}

const mapReceipt = (receipt: TransferDetailRow["receipts"][number], names: Map<string, string>): ResponseStockTransferReceiptDTO => ({
    id: receipt.id,
    sequence: receipt.sequence,
    status: receipt.status,
    approval_required: receipt.approval_required,
    checked_by: mapActor(receipt.checked_by_id, receipt.checked_by, names) ?? { id: receipt.checked_by_id, email: receipt.checked_by, name: receipt.checked_by },
    decided_by: mapActor(receipt.decided_by_id, receipt.decided_by, names),
    decided_at: receipt.decided_at,
    reject_reason: receipt.reject_reason,
    posting_group_id: receipt.posting_group_id,
    created_at: receipt.created_at,
    items: receipt.items.map((item) => ({ line_id: item.transfer_item_id, qty: toQty(item.qty) })),
});

const mapResolution = (resolution: TransferDetailRow["resolutions"][number], names: Map<string, string>): ResponseStockTransferResolutionDTO => ({
    id: resolution.id,
    line_id: resolution.transfer_item_id,
    kind: resolution.kind,
    status: resolution.status,
    qty: toQty(resolution.qty),
    reason: resolution.reason,
    recorded_by: mapActor(resolution.recorded_by_id, resolution.recorded_by, names) ?? { id: resolution.recorded_by_id, email: resolution.recorded_by, name: resolution.recorded_by },
    decided_by: mapActor(resolution.decided_by_id, resolution.decided_by, names),
    decided_at: resolution.decided_at,
    reject_reason: resolution.reject_reason,
    posting_group_id: resolution.posting_group_id,
    created_at: resolution.created_at,
});

/** The line changes of a reservation reduction; every other event has none (null). */
const eventDetails = (value: Prisma.JsonValue | null): ResponseStockTransferEventDetailDTO[] | null => {
    const parsed = ResponseStockTransferEventDetailSchema.array().safeParse(value);
    return parsed.success ? parsed.data : null;
};

const mapEvent = (event: TransferDetailRow["events"][number]): ResponseStockTransferEventDTO => ({
    action: event.action,
    status_before: event.status_before,
    status_after: event.status_after,
    reason: event.reason,
    details: eventDetails(event.details),
    actor: { id: event.actor_id, email: event.actor_email, name: event.actor_name },
    created_at: event.created_at,
});

/** The account ids whose names the detail shows. */
export const detailActorIds = (row: TransferDetailRow): (string | null)[] => [
    row.sent_by_id, row.cancelled_by_id,
    ...row.receipts.flatMap((receipt) => [receipt.checked_by_id, receipt.decided_by_id]),
    ...row.resolutions.flatMap((resolution) => [resolution.recorded_by_id, resolution.decided_by_id]),
];

export function mapDetail(row: TransferDetailRow, names: Map<string, string>): ResponseStockTransferDTO {
    return {
        ...mapHeader(row, sumItems(row.items), names),
        items: row.items.map(mapItem),
        receipts: row.receipts.map((receipt) => mapReceipt(receipt, names)),
        resolutions: row.resolutions.map((resolution) => mapResolution(resolution, names)),
        timeline: row.events.map(mapEvent),
    };
}

// ─── Approval policy lock and read (BR21, flow.md → Lock order level 1) ──────
// One deployment-wide row. Its advisory lock serializes a policy change with a request-send and a saved
// receipt check, so each reads one policy and stores it on its own row. Own key: not the purchase key.
export const STOCK_TRANSFER_POLICY_ID = 1;
export const STOCK_TRANSFER_POLICY_LOCK = 7_302_101;

export const stalePolicy = (): ConflictError =>
    new ConflictError("Pengaturan approval sudah berubah, muat ulang halaman", "STOCK_TRANSFER_POLICY_STALE");

/** A policy change: waits for every shared holder, then blocks them until commit. Take it first. */
export async function takeExclusivePolicyLock(tx: TransferClient): Promise<void> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${STOCK_TRANSFER_POLICY_LOCK}::bigint)`;
}

/** A request-send or a saved receipt check: runs with the others, waits for a policy change. Take it first. */
export async function takeSharedPolicyLock(tx: TransferClient): Promise<void> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock_shared(${STOCK_TRANSFER_POLICY_LOCK}::bigint)`;
}

/** The two switches and the revision. Call it after the policy lock, in the same transaction. */
export async function readPolicySwitches(tx: TransferClient): Promise<{ send: boolean; receive: boolean; revision: number }> {
    const row = await tx.stockTransferApprovalPolicy.findUniqueOrThrow({ where: { id: STOCK_TRANSFER_POLICY_ID } });
    return { send: row.send_approval_enabled, receive: row.receive_approval_enabled, revision: row.revision };
}

// ─── Lines, counters, and postings ───────────────────────────────────────────
export type LineRow = Prisma.StockTransferItemGetPayload<object>;

export const loadLines = (tx: TransferClient, transferId: string): Promise<LineRow[]> =>
    tx.stockTransferItem.findMany({ where: { transfer_id: transferId }, orderBy: [{ created_at: "asc" }, { id: "asc" }] });

/** The line of this transfer by id, or a 400 (a foreign or unknown line id). */
export function lineOf(lines: readonly LineRow[], lineId: string): LineRow {
    const line = lines.find((row) => row.id === lineId);
    if (!line) throw transferInvalid("Baris tidak ditemukan pada transfer ini");
    return line;
}

/** A line id appears once per request; FG quantities are whole numbers (A2). */
export function assertLineInputs(entity: MovementEntityType, entries: readonly { line_id: string; qty: number }[]): void {
    if (new Set(entries.map((entry) => entry.line_id)).size !== entries.length) throw transferInvalid("Baris tidak boleh duplikat");
    if (entity === "FG" && entries.some((entry) => !Number.isInteger(entry.qty))) throw quantityInvalid("Qty FG harus bilangan bulat");
}

/** Sets the prepared quantity of several lines in one statement (D09). The CHECKs bound it by the request. */
export async function savePrepared(tx: TransferClient, rows: readonly { line_id: string; qty: number }[]): Promise<void> {
    if (rows.length === 0) return;
    const values = rows.map((row) => Prisma.sql`(${row.line_id}::uuid, ${dec(row.qty).toFixed(2)}::numeric)`);
    await tx.$executeRaw`
        UPDATE stock_transfer_items AS item
        SET prepared_qty = changed.qty, updated_at = NOW() AT TIME ZONE 'UTC'
        FROM (VALUES ${Prisma.join(values)}) AS changed(id, qty)
        WHERE item.id = changed.id
    `;
}

export async function preparedTotal(tx: TransferClient, transferId: string): Promise<Prisma.Decimal> {
    const sum = await tx.stockTransferItem.aggregate({ where: { transfer_id: transferId }, _sum: { prepared_qty: true } });
    return sum._sum.prepared_qty ?? dec(0);
}

/** The send sets every sent quantity to the prepared quantity, in one statement. */
export async function markSent(tx: TransferClient, transferId: string): Promise<void> {
    await tx.$executeRaw`
        UPDATE stock_transfer_items SET sent_qty = prepared_qty, updated_at = NOW() AT TIME ZONE 'UTC'
        WHERE transfer_id = ${transferId}::uuid
    `;
}

export type CounterDelta = { line_id: string; pending?: Prisma.Decimal; received?: Prisma.Decimal; returned?: Prisma.Decimal; lost?: Prisma.Decimal };

/**
 * Adds signed deltas to the counters of several lines in one atomic statement (D08, D09). The outcome CHECK
 * (received + returned + lost + pending ≤ sent) is the database backstop of the service guards (D13).
 */
export async function bumpCounters(tx: TransferClient, deltas: readonly CounterDelta[]): Promise<void> {
    if (deltas.length === 0) return;
    const num = (value: Prisma.Decimal | undefined) => (value ?? dec(0)).toFixed(2);
    const values = deltas.map((delta) =>
        Prisma.sql`(${delta.line_id}::uuid, ${num(delta.pending)}::numeric, ${num(delta.received)}::numeric, ${num(delta.returned)}::numeric, ${num(delta.lost)}::numeric)`);
    await tx.$executeRaw`
        UPDATE stock_transfer_items AS item
        SET pending_qty = item.pending_qty + changed.pending, received_qty = item.received_qty + changed.received,
            returned_qty = item.returned_qty + changed.returned, lost_qty = item.lost_qty + changed.lost,
            updated_at = NOW() AT TIME ZONE 'UTC'
        FROM (VALUES ${Prisma.join(values)}) AS changed(id, pending, received, returned, lost)
        WHERE item.id = changed.id
    `;
}

/** BR18: every line has an open difference of 0 and nothing waits. Call it after the counters changed. */
export async function isClosed(tx: TransferClient, transferId: string): Promise<boolean> {
    const open = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM stock_transfer_items
        WHERE transfer_id = ${transferId}::uuid
          AND (sent_qty - received_qty - returned_qty - lost_qty <> 0 OR pending_qty <> 0)
        LIMIT 1
    `;
    return open.length === 0;
}

export async function systemWarehouseId(tx: TransferClient): Promise<string> {
    const row = await tx.warehouse.findFirstOrThrow({ where: { stock_role: "IN_TRANSIT" }, select: { id: true } });
    return row.id;
}

export type StockMove = { line: LineRow; qty: Prisma.Decimal; from: string | null; to: string | null };

/** One posting group for the moves of one step: `from` loses the quantity, `to` gains it (BR10, BR14, BR16, BR17). */
export async function postMoves(tx: TransferClient, entity: MovementEntityType, moves: readonly StockMove[], context: { actor: string; reason: string }): Promise<string> {
    const { period } = serverPeriod();
    const entries: StockPostingEntry[] = moves.filter((move) => move.qty.greaterThan(0)).flatMap((move) => {
        const entityId = entity === "RM" ? move.line.rm_id : move.line.fg_id;
        if (!entityId) throw transferInvalid("Baris tidak punya item");
        const base = { entity_type: entity, entity_id: entityId, stock_condition: move.line.stock_condition, period_month: period } as const;
        return [
            ...(move.from ? [{ ...base, location_id: move.from, delta: move.qty.negated() }] : []),
            ...(move.to ? [{ ...base, location_id: move.to, delta: move.qty }] : []),
        ];
    });
    if (entries.length === 0) throw quantityInvalid("Tidak ada kuantitas untuk diposting");
    const postingGroupId = crypto.randomUUID();
    await postStockEntries(tx, entries, { posting_group_id: postingGroupId, actor: context.actor, reason: context.reason.slice(0, 255) });
    return postingGroupId;
}

/** The accounts that prepared or requested the send of this transfer, at any time (BR6, A15). */
export async function preparerIds(tx: TransferClient, transferId: string): Promise<Set<string>> {
    const events = await tx.stockTransferEvent.findMany({
        where: { transfer_id: transferId, action: { in: ["PREPARE", "REQUEST_SEND"] } },
        select: { actor_id: true },
    });
    return new Set(events.map((event) => event.actor_id));
}

/** The accounts that entered a receipt check of this transfer (BR17). */
export async function receiptCheckerIds(tx: TransferClient, transferId: string): Promise<Set<string>> {
    const receipts = await tx.stockTransferReceipt.findMany({ where: { transfer_id: transferId }, select: { checked_by_id: true } });
    return new Set(receipts.map((receipt) => receipt.checked_by_id));
}

// ─── Writes of receipts and outcomes (single statements, guarded by status) ──
export async function insertReceipt(tx: TransferClient, input: {
    transfer_id: string; sequence: number; approval_required: boolean; actor: ResolvedActor; posting_group_id: string | null;
    lines: readonly { line_id: string; qty: Prisma.Decimal }[];
}): Promise<void> {
    await tx.stockTransferReceipt.create({
        data: {
            transfer_id: input.transfer_id, sequence: input.sequence, approval_required: input.approval_required,
            status: input.approval_required ? "PENDING_APPROVAL" : "ACCEPTED",
            checked_by_id: input.actor.id, checked_by: input.actor.email, posting_group_id: input.posting_group_id,
            items: { create: input.lines.map((line) => ({ transfer_item_id: line.line_id, qty: line.qty })) },
        },
    });
}

/** Decides a waiting receipt in one conditional write; a count of 0 means it is no longer waiting. */
export async function decideReceipt(tx: TransferClient, receiptId: string, data: Prisma.StockTransferReceiptUncheckedUpdateManyInput): Promise<void> {
    const updated = await tx.stockTransferReceipt.updateMany({ where: { id: receiptId, status: "PENDING_APPROVAL" }, data });
    if (updated.count !== 1) throw stateInvalid("Pemeriksaan penerimaan sudah diputuskan");
}

export async function insertResolution(tx: TransferClient, input: {
    transfer_id: string; line_id: string; kind: "RETURN" | "LOSS"; qty: number; reason: string; actor: ResolvedActor;
}): Promise<void> {
    await tx.stockTransferResolution.create({
        data: {
            transfer_id: input.transfer_id, transfer_item_id: input.line_id, kind: input.kind, qty: input.qty, reason: input.reason,
            recorded_by_id: input.actor.id, recorded_by: input.actor.email,
        },
    });
}

/** Decides a waiting outcome in one conditional write. */
export async function decideResolution(tx: TransferClient, resolutionId: string, data: Prisma.StockTransferResolutionUncheckedUpdateManyInput): Promise<void> {
    const updated = await tx.stockTransferResolution.updateMany({ where: { id: resolutionId, status: "PENDING" }, data });
    if (updated.count !== 1) throw stateInvalid("Penyelesaian selisih sudah diputuskan");
}
