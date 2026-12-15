import { Prisma, type MovementEntityType, type Warehouse, type WarehouseStockRole, type WarehouseType } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import { normalizeSlug } from "../../../lib/utils/normalize-slug.js";
import { GetPagination } from "../../../lib/utils/pagination.js";
import { NotFoundError, BadRequestError, ConflictError, ValidationError } from "../../../lib/errors.js";
import { isPrismaUniqueError, isPrismaNotFoundError, isPrismaForeignKeyError } from "../../../lib/prisma-errors.js";
import { roleDisplayName } from "../../../lib/rbac/role-name.js";
import { buildWarehouseReadKey } from "@erp/shared/rbac/scoped-keys";
import type { PaginatedResponse } from "../../../types/index.js";
import { NOT_SYSTEM_WAREHOUSE, scopedSlugWhere, warehouseScopeWhere, type SupplyChange, type WarehouseScope } from "./warehouse.shared.js";
import type {
    RequestWarehouseDTO,
    UpdateWarehouseDTO,
    RequestWarehouseMainDTO,
    ResponseWarehouseDTO,
    QueryWarehouseDTO,
    WarehouseSupplySummaryDTO,
} from "./warehouse.schema.js";

const mapResponse = (w: Warehouse): Omit<ResponseWarehouseDTO, "outlets"> => ({
    slug:       w.slug,
    name:       w.name,
    type:       w.type,
    stock_role: w.stock_role,
    main_kind:  w.main_kind,
    opname_tolerance_pct: Number(w.opname_tolerance_pct),
    address:    w.address,
    latitude:   w.latitude   != null ? Number(w.latitude)   : null,
    longitude:  w.longitude  != null ? Number(w.longitude)  : null,
    updated_by: w.updated_by,
    created_at: w.created_at,
    updated_at: w.updated_at,
    deleted_at: w.deleted_at,
});

// The related Warehouses of the supply relation (supply BR4). Each side holds at most 500 rows (S22, D10).
const RELATED_WAREHOUSE_SELECT = { slug: true, name: true, type: true } satisfies Prisma.WarehouseSelect;

const outletsInclude = {
    outlet_supplies: {
        where:   { outlet: { deleted_at: null } },
        include: { outlet: true },
    },
    supplied_from: {
        orderBy: [{ supplier_warehouse: { name: "asc" } }, { supplier_warehouse_id: "asc" }],
        take:    500,
        select:  { supplier_warehouse: { select: RELATED_WAREHOUSE_SELECT } },
    },
    supplies_to: {
        orderBy: [{ warehouse: { name: "asc" } }, { warehouse_id: "asc" }],
        take:    500,
        select:  { warehouse: { select: RELATED_WAREHOUSE_SELECT } },
    },
} satisfies Prisma.WarehouseInclude;

type WarehouseWithOutlets = Prisma.WarehouseGetPayload<{ include: typeof outletsInclude }>;

const mapDetail = (w: WarehouseWithOutlets): ResponseWarehouseDTO => ({
    ...mapResponse(w),
    outlets: w.outlet_supplies
        .map((s) => ({
            slug:       s.outlet.slug,
            code:       s.outlet.code,
            name:       s.outlet.name,
            type:       s.outlet.type,
            priority:   s.priority,
            deleted_at: s.outlet.deleted_at,
        }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    supplied_from: w.supplied_from.map((s) => s.supplier_warehouse),
    supplies_to:   w.supplies_to.map((s) => s.warehouse),
});

// QC_INCOMING requires the RAW_MATERIAL type (contract §3); the database CHECK enforces the same rule.
// IN_TRANSIT is refused at runtime: the request schema keeps the shared enum (plan note N1).
const assertStockRoleMatchesType = (stockRole: WarehouseStockRole, type: readonly WarehouseType[]): void => {
    if (stockRole === "IN_TRANSIT") {
        throw new BadRequestError("Peran gudang IN_TRANSIT dikelola sistem dan tidak dapat dipilih", "WAREHOUSE_STOCK_ROLE_INVALID");
    }
    if (stockRole === "QC_INCOMING" && !type.includes("RAW_MATERIAL")) {
        throw new BadRequestError("Gudang QC_INCOMING wajib bertipe RAW_MATERIAL", "WAREHOUSE_STOCK_ROLE_INVALID");
    }
};

// A P2002 names its constraint in the message or the meta of the driver error (the partial unique indexes have no field list).
const isUniqueViolationOf = (err: unknown, constraint: string): boolean => {
    if (!isPrismaUniqueError(err)) return false;
    const meta: unknown = typeof err === "object" && err !== null && "meta" in err ? err.meta : undefined;
    return `${err instanceof Error ? err.message : ""} ${JSON.stringify(meta) ?? ""}`.includes(constraint);
};

// Po-qc-items BR35: one QC_INCOMING Warehouse, live or trashed. `warehouses_one_qc_incoming_key` decides a parallel write.
const qcIncomingExists = (): ConflictError => new ConflictError("Gudang QC sudah ada", "WAREHOUSE_QC_INCOMING_EXISTS");
const mainLocked = (): ConflictError => new ConflictError("Pindahkan gudang utama dulu", "WAREHOUSE_MAIN_LOCKED");

const assertNoOtherQcIncoming = async (tx: Prisma.TransactionClient, exceptId?: string): Promise<void> => {
    const other = await tx.warehouse.findFirst({
        where: { stock_role: "QC_INCOMING", ...(exceptId && { id: { not: exceptId } }) },
        select: { id: true },
    });
    if (other) throw qcIncomingExists();
};

// The role is fixed once stock history, a PO reference, or a QC document reference exists (contract §3).
// BR18: item stock history (any balance row or movement) counts too, read under the Warehouse lock of the caller.
const assertStockRoleChangeable = async (tx: Prisma.TransactionClient, warehouseId: string): Promise<void> => {
    const [itemBalance, itemMovement, rmStock, fgStock, movement, po, receipt, qcIncoming, qcIssue] = await Promise.all([
        tx.itemStockBalance.findFirst({ where: { warehouse_id: warehouseId }, select: { id: true } }),
        tx.itemStockMovement.findFirst({ where: { warehouse_id: warehouseId }, select: { id: true } }),
        tx.rMStock.findFirst({ where: { location_id: warehouseId }, select: { id: true } }),
        tx.fGStock.findFirst({ where: { location_id: warehouseId }, select: { id: true } }),
        tx.stockMovement.findFirst({ where: { location_id: warehouseId }, select: { id: true } }),
        tx.purchaseOrder.findFirst({ where: { destination_warehouse_id: warehouseId }, select: { id: true } }),
        tx.purchaseReceipt.findFirst({ where: { warehouse_id: warehouseId }, select: { id: true } }),
        tx.qCIncoming.findFirst({ where: { OR: [{ qc_warehouse_id: warehouseId }, { destination_warehouse_id: warehouseId }] }, select: { id: true } }),
        tx.qCIssue.findFirst({ where: { qc_warehouse_id: warehouseId }, select: { id: true } }),
    ]);
    if (itemBalance || itemMovement || rmStock || fgStock || movement || po || receipt || qcIncoming || qcIssue) {
        throw new BadRequestError(
            "Peran stok gudang tidak dapat diubah setelah ada histori stok atau referensi PO",
            "WAREHOUSE_STOCK_ROLE_LOCKED",
        );
    }
};

// The active set of an opname (BR8, BR9): it freezes its Warehouse. A PLANNED opname is not active. The domain does not matter.
const ACTIVE_OPNAME_STATUSES = ["COUNTING", "COUNTED", "WAITING_APPROVAL"] as const;

// BR9: a Warehouse with a counting, counted, or waiting stock opname keeps its role and type, and stays active until the opname ends.
const assertNoActiveStockOpname = async (tx: Prisma.TransactionClient, warehouseId: string): Promise<void> => {
    const active = await tx.stockOpname.findFirst({
        where: { warehouse_id: warehouseId, status: { in: [...ACTIVE_OPNAME_STATUSES] } },
        select: { document_number: true },
    });
    if (active) {
        throw new ConflictError(
            `Gudang sedang stock opname ${active.document_number}. Selesaikan atau batalkan dulu.`,
            "WAREHOUSE_STOCK_OPNAME_ACTIVE",
        );
    }
};

// A warehouse with an active QC Incoming, QC stock, or open loan cannot be archived (contract §3).
const assertNoActiveQcDocuments = async (tx: Prisma.TransactionClient, warehouseId: string): Promise<void> => {
    const [incoming, lot, loan] = await Promise.all([
        tx.qCIncoming.findFirst({
            where: {
                OR: [{ qc_warehouse_id: warehouseId }, { destination_warehouse_id: warehouseId }],
                status: { in: ["AWAITING_RECEIPT", "QUANTITY_CHECK", "QUALITY_CHECK"] },
            },
            select: { id: true },
        }),
        tx.qCLot.findFirst({
            where: {
                OR: [{ qc_warehouse_id: warehouseId }, { destination_warehouse_id: warehouseId }],
                AND: [{ OR: [{ good_qty: { gt: 0 } }, { hold_qty: { gt: 0 } }, { reject_qty: { gt: 0 } }, { loan_outstanding_qty: { gt: 0 } }] }],
            },
            select: { id: true },
        }),
        tx.qCIssue.findFirst({ where: { qc_warehouse_id: warehouseId, type: "LOAN", status: { in: ["POSTED", "PARTIALLY_RETURNED"] } }, select: { id: true } }),
    ]);
    if (incoming || lot || loan) {
        throw new BadRequestError(
            "Gudang masih memiliki dokumen QC aktif (Incoming, stok QC, atau pinjaman)",
            "WAREHOUSE_QC_DOCUMENT_ACTIVE",
        );
    }
};

// A transfer that is not COMPLETED or CANCELLED still needs both of its Warehouses (A9).
const OPEN_TRANSFER_STATUS = { notIn: ["COMPLETED", "CANCELLED"] } satisfies Prisma.EnumStockTransferStatusFilter;
const namesWarehouse = (warehouseId: string) => ({
    OR: [{ source_warehouse_id: warehouseId }, { destination_warehouse_id: warehouseId }],
}) satisfies Prisma.StockTransferWhereInput;

const warehouseHasTransfer = (): ConflictError =>
    new ConflictError("Gudang masih dipakai transfer stok yang belum selesai", "WAREHOUSE_HAS_TRANSFER");

// Called under the Warehouse FOR UPDATE lock. A transfer create or edit holds FOR SHARE on the same
// row while it reads the Warehouse, so the check and the write never both commit (flow.md → Lock order).
// `entityTypes` narrows the check to LEGACY transfers of those entity types (a type change). An ITEM transfer
// may cross Warehouse types, so it never blocks a type change (item-stock README BR12).
const assertNoOpenTransfer = async (
    tx: Prisma.TransactionClient,
    warehouseId: string,
    entityTypes?: readonly MovementEntityType[],
): Promise<void> => {
    const open = await tx.stockTransfer.findFirst({
        where: {
            ...namesWarehouse(warehouseId),
            status: OPEN_TRANSFER_STATUS,
            ...(entityTypes && { stock_domain: "LEGACY", entity_type: { in: [...entityTypes] } }),
        },
        select: { id: true },
    });
    if (open) throw warehouseHasTransfer();
};

// The entity types of transfers that stop working when `removed` types leave the Warehouse (BR3).
const entityTypesNeedingTypes = (removed: readonly WarehouseType[]): MovementEntityType[] => [
    ...(removed.includes("RAW_MATERIAL") ? ["RM" as const] : []),
    ...(removed.includes("FINISH_GOODS") ? ["FG" as const] : []),
];

// Reserved: the transfer and stock opname routes sit beside /warehouse/:slug, and the migration owns the system slug (api.md).
const RESERVED_WAREHOUSE_SLUGS = new Set(["transfer", "stock-opname", "dalam-perjalanan", "item-stock", "stock"]);

const generateWarehouseSlug = async (name: string): Promise<string> => {
    const base = normalizeSlug(name);
    let slug = base;
    let counter = 2;
    while (RESERVED_WAREHOUSE_SLUGS.has(slug) || await prisma.warehouse.findFirst({ where: { slug }, select: { id: true } })) {
        if (counter > 100) throw new BadRequestError("Gagal generate slug unik — terlalu banyak duplikasi");
        slug = `${base}-${counter++}`;
    }
    return slug;
};

// D05: the keys are the shared enum of the query; each key names its column.
const WAREHOUSE_SORT_COLUMN: Record<NonNullable<QueryWarehouseDTO["sortBy"]>, keyof Prisma.WarehouseOrderByWithRelationInput> = {
    updated_at: "updated_at", created_at: "created_at", name: "name",
};

// `transfers` is true only for a holder of warehouse:transfer:read (or a system position), BR2.
export type ListOptions = { transfers: boolean };

// Open transfers per source and per destination, for the ids of one page (BR2). A transfer never has the same
// Warehouse on both sides (CHECK stock_transfers source <> destination), so the two sums count each transfer once.
const openTransferCountsOf = async (ids: string[]) => {
    const [bySource, byDestination] = await Promise.all([
        prisma.stockTransfer.groupBy({ by: ["source_warehouse_id"], where: { source_warehouse_id: { in: ids }, status: { notIn: ["COMPLETED", "CANCELLED"] } }, _count: { _all: true } }),
        prisma.stockTransfer.groupBy({ by: ["destination_warehouse_id"], where: { destination_warehouse_id: { in: ids }, status: { notIn: ["COMPLETED", "CANCELLED"] } }, _count: { _all: true } }),
    ]);
    return {
        bySource:      new Map(bySource.map((row) => [row.source_warehouse_id, row._count._all])),
        byDestination: new Map(byDestination.map((row) => [row.destination_warehouse_id, row._count._all])),
    };
};

// The supply summary of one page (ux-flow api.md C1). One groupBy per source for all ids of the page (N2, data.md).
// The supply counts include partners outside the reader's scope (BR2): the counts use the page ids, not the scope.
const supplySummaryOf = async (ids: string[], transfers: boolean): Promise<Map<string, WarehouseSupplySummaryDTO>> => {
    if (ids.length === 0) return new Map();
    const [receivers, suppliers, outlets, transfer] = await Promise.all([
        prisma.warehouseSupply.groupBy({ by: ["warehouse_id"], where: { warehouse_id: { in: ids } }, _count: { _all: true } }),
        prisma.warehouseSupply.groupBy({ by: ["supplier_warehouse_id"], where: { supplier_warehouse_id: { in: ids } }, _count: { _all: true } }),
        prisma.outletWarehouse.groupBy({ by: ["warehouse_id"], where: { warehouse_id: { in: ids }, outlet: { deleted_at: null } }, _count: { _all: true } }),
        transfers ? openTransferCountsOf(ids) : null,
    ]);
    const receiverCount = new Map(receivers.map((row) => [row.warehouse_id, row._count._all]));
    const supplierCount = new Map(suppliers.map((row) => [row.supplier_warehouse_id, row._count._all]));
    const outletCount   = new Map(outlets.map((row) => [row.warehouse_id, row._count._all]));
    return new Map(ids.map((id) => [id, {
        supplied_from_count: receiverCount.get(id) ?? 0,
        supplies_to_count:   supplierCount.get(id) ?? 0,
        outlet_count:        outletCount.get(id) ?? 0,
        ...(transfer && { active_transfer_count: (transfer.bySource.get(id) ?? 0) + (transfer.byDestination.get(id) ?? 0) }),
    }]));
};

export const list = async (
    query: QueryWarehouseDTO,
    scope: WarehouseScope,
    options: ListOptions = { transfers: false },
): Promise<PaginatedResponse<Omit<ResponseWarehouseDTO, "outlets">, QueryWarehouseDTO>> => {
    const { skip, take } = GetPagination(Number(query.page ?? 1), Number(query.take ?? 25));

    const where: Prisma.WarehouseWhereInput = {
        ...warehouseScopeWhere(scope),
        deleted_at: query.trash ? { not: null } : null,
        ...(query.search && { name: { contains: query.search, mode: "insensitive" } }),
        ...(query.type && { type: { has: query.type } }),
        // The role filter accepts STANDARD and QC_INCOMING only; without it the system row stays out.
        stock_role: query.stock_role ?? NOT_SYSTEM_WAREHOUSE.stock_role,
    };

    const sortKey = WAREHOUSE_SORT_COLUMN[query.sortBy ?? "updated_at"];
    const sortDir = query.sortOrder === "asc" ? "asc" : "desc";

    const [items, total] = await Promise.all([
        prisma.warehouse.findMany({ where, skip, take, orderBy: [{ [sortKey]: sortDir }, { slug: "asc" }] }),
        prisma.warehouse.count({ where }),
    ]);
    const summaries = await supplySummaryOf(items.map((w) => w.id), options.transfers);

    return {
        items: items.map((w) => ({ ...mapResponse(w), supply_summary: summaries.get(w.id) })),
        total,
        page: Number(query.page ?? 1),
        take,
        query,
    };
};

export const detail = async (slug: string, scope: WarehouseScope): Promise<ResponseWarehouseDTO> => {
    const w = await prisma.warehouse.findFirst({ where: { ...scopedSlugWhere(slug, scope), ...NOT_SYSTEM_WAREHOUSE }, include: outletsInclude });
    if (!w) throw new NotFoundError("Gudang tidak ditemukan");
    // S7c2: the one opname of the Warehouse in the active set, of any domain (item-stock api.md → Changed responses). One read.
    const active = await prisma.stockOpname.findFirst({
        where: { warehouse_id: w.id, status: { in: [...ACTIVE_OPNAME_STATUSES] } },
        select: { slug: true, document_number: true, status: true, stock_domain: true },
    });
    return { ...mapDetail(w), active_opname: active };
};

export const create = async (
    data: RequestWarehouseDTO,
    actorEmail: string,
): Promise<ResponseWarehouseDTO> => {
    assertStockRoleMatchesType(data.stock_role ?? "STANDARD", data.type);
    try {
        if (data.stock_role === "QC_INCOMING") await assertNoOtherQcIncoming(prisma);
        const slug = await generateWarehouseSlug(data.name);
        const created = await prisma.warehouse.create({
            data: {
                slug,
                name:       data.name,
                type:       data.type,
                stock_role: data.stock_role,
                address:    data.address  != null ? String(data.address)  : null,
                latitude:   data.latitude != null ? Number(data.latitude)  : null,
                longitude:  data.longitude != null ? Number(data.longitude) : null,
                updated_by: actorEmail,
            },
        });
        return { ...mapResponse(created), outlets: [] };
    } catch (err) {
        if (isUniqueViolationOf(err, "warehouses_one_qc_incoming_key")) throw qcIncomingExists();
        if (isPrismaUniqueError(err)) throw new BadRequestError("Nama/slug gudang sudah digunakan");
        throw err;
    }
};

// Supply relation (docs/modules/warehouse/supply, BR2, BR6, BR8). Every partner row is read after the
// sorted FOR UPDATE, so a parallel save of the relation or of a type sees this one (D14).
const supplyInvalid = (message: string): BadRequestError => new BadRequestError(message, "WAREHOUSE_SUPPLY_INVALID");
const supplyHeld = (message: string): ConflictError => new ConflictError(message, "WAREHOUSE_HAS_SUPPLY");

type SupplyLink = { warehouse_id: string; supplier_warehouse_id: string };
type LockedWarehouse = Pick<Warehouse, "id" | "slug" | "name" | "type" | "stock_role" | "deleted_at" | "main_kind">;

// A save finds that the locked set no longer covers the partners it needs: roll back and lock again.
class SupplyLockSetStale extends Error {}
const MAX_SUPPLY_ATTEMPTS = 3;

// Every row must be read, because a partial read would break the lock set; above the cap the save refuses (D10, S22).
const MAX_SUPPLY_LINKS = 1000;

const supplyLinksOf = async (tx: Prisma.TransactionClient, warehouseId: string): Promise<SupplyLink[]> => {
    const links = await tx.warehouseSupply.findMany({
        where:  { OR: [{ warehouse_id: warehouseId }, { supplier_warehouse_id: warehouseId }] },
        select: { warehouse_id: true, supplier_warehouse_id: true },
        take:   MAX_SUPPLY_LINKS + 1,
    });
    if (links.length > MAX_SUPPLY_LINKS) throw new ConflictError("Gudang punya terlalu banyak relasi pasokan untuk diubah");
    return links;
};



// "from" = the Warehouses this one is supplied from; "to" = the Warehouses it supplies.
const partnersOf = (links: readonly SupplyLink[], warehouseId: string, side: "from" | "to"): string[] =>
    side === "from"
        ? links.filter((l) => l.warehouse_id === warehouseId).map((l) => l.supplier_warehouse_id)
        : links.filter((l) => l.supplier_warehouse_id === warehouseId).map((l) => l.warehouse_id);

// Which Warehouses one save locks: the edited one, the request, and the current partners of each replaced side
// ("changed-sides"); or also every partner, when a type goes away or a retry found a stale lock set ("all-partners").
type LockScope = "changed-sides" | "all-partners";

type UpdateInput = { existing: Pick<Warehouse, "id" | "type">; data: UpdateWarehouseDTO; actorEmail: string };
type RequestedRows = { rows: Array<{ id: string; slug: string }>; idOfSlug: Map<string, string> };

// A save reads the relations only when it can change or depend on them: a relation field, a role change, or a type change (flow.md).
const checksSupply = (data: UpdateWarehouseDTO): boolean =>
    data.supplies_to_warehouse_slugs !== undefined
    || data.stock_role !== undefined || data.type !== undefined;

const resolveRequested = async (tx: Prisma.TransactionClient, data: UpdateWarehouseDTO): Promise<RequestedRows> => {
    const slugs = [...new Set(data.supplies_to_warehouse_slugs ?? [])];
    const rows = slugs.length > 0 ? await tx.warehouse.findMany({ where: { slug: { in: slugs } }, select: { id: true, slug: true } }) : [];
    const missing = slugs.filter((s) => !rows.some((r) => r.slug === s));
    if (missing.length > 0) throw supplyInvalid(`Gudang tidak ditemukan: ${missing.join(", ")}`);
    return { rows, idOfSlug: new Map(rows.map((r) => [r.slug, r.id])) };
};

// The ids a save must hold locked, from the relation rows read at that moment.
const lockIdsFor = (input: UpdateInput, requested: RequestedRows, links: readonly SupplyLink[], scope: LockScope): Set<string> => {
    const { existing, data } = input;
    const ids = new Set<string>([existing.id, ...requested.rows.map((r) => r.id)]);
    if (scope === "all-partners") partnersOf(links, existing.id, "from").forEach((id) => ids.add(id));
    if (data.supplies_to_warehouse_slugs !== undefined || scope === "all-partners") partnersOf(links, existing.id, "to").forEach((id) => ids.add(id));
    return ids;
};

// One sorted FOR UPDATE statement (D14), then the committed state of every locked row.
const lockWarehouseSet = async (tx: Prisma.TransactionClient, ids: ReadonlySet<string>): Promise<Map<string, LockedWarehouse>> => {
    await tx.$queryRaw`SELECT id FROM warehouses WHERE id IN (${Prisma.join([...ids])}) ORDER BY id FOR UPDATE`;
    const rows: LockedWarehouse[] = await tx.warehouse.findMany({
        where:  { id: { in: [...ids] } },
        select: { id: true, slug: true, name: true, type: true, stock_role: true, deleted_at: true, main_kind: true },
    });
    return new Map(rows.map((w) => [w.id, w]));
};

type NextState = { role: WarehouseStockRole; type: WarehouseType[]; removedTypes: WarehouseType[] };

// BR2: each slug of Gudang yang Dipasok, checked against the next state of the edited Warehouse.
const assertRequestedPartners = (locked: LockedWarehouse, next: NextState, input: UpdateInput, ctx: { byId: Map<string, LockedWarehouse>; requested: RequestedRows }): void => {
    const slugs = input.data.supplies_to_warehouse_slugs;
    if (!slugs || slugs.length === 0) return;
    const problems: string[] = [];
    if (locked.deleted_at) problems.push(`Gudang ${locked.name} ada di trash`);
    if (next.role !== "STANDARD") problems.push(`Gudang ${locked.name} bukan gudang STANDARD`);
    for (const partnerSlug of slugs) {
        const partner = ctx.byId.get(ctx.requested.idOfSlug.get(partnerSlug) ?? "");
        if (!partner) continue;
        if (partner.id === locked.id) problems.push(`Gudang ${locked.name} tidak boleh berelasi dengan dirinya sendiri`);
        else if (partner.deleted_at) problems.push(`Gudang ${partner.name} ada di trash`);
        else if (partner.stock_role !== "STANDARD") problems.push(`Gudang ${partner.name} bukan gudang STANDARD`);
        // BR12: a main Warehouse is never the receiver of a relation. The partner row is locked, so a move waits for this save.
        else if (partner.main_kind !== null) problems.push(`Gudang ${partner.name} adalah gudang utama dan tidak boleh dipasok gudang lain`);
    }
    if (problems.length > 0) throw supplyInvalid([...new Set(problems)].join("; "));
};

// A9 and the stock history lock: the existing role and type rules of the update.
const assertRoleAndTypeRules = async (tx: Prisma.TransactionClient, locked: LockedWarehouse, next: NextState, data: UpdateWarehouseDTO): Promise<void> => {
    const roleChanges = data.stock_role !== undefined && data.stock_role !== locked.stock_role;
    // BR13: a holder keeps its role and the type of its mark. The row lock is held, so a move cannot race this check.
    if (locked.main_kind && (roleChanges || (data.type !== undefined && !data.type.includes(locked.main_kind)))) throw mainLocked();
    // BR35: one QC_INCOMING Warehouse. The partial unique index decides a parallel write (mapped in the update).
    if (roleChanges && data.stock_role === "QC_INCOMING") await assertNoOtherQcIncoming(tx, locked.id);
    if (roleChanges) await assertNoOpenTransfer(tx, locked.id);
    else if (data.type !== undefined) {
        const needed = entityTypesNeedingTypes(next.removedTypes);
        if (needed.length > 0) await assertNoOpenTransfer(tx, locked.id, needed);
    }
    // S7c2 (ARC decision 2): the type set changes when a type is added or removed. The same set again is no change.
    const typeChanges = data.type !== undefined
        && (new Set(data.type).size !== new Set(locked.type).size || data.type.some((type) => !locked.type.includes(type)));
    // Security review L5: no role change while the Warehouse has an active stock opname. S7c2: the same for a type change,
    // of an opname of either domain. The Warehouse row lock is held, so an opname start serializes with this check.
    if (roleChanges || typeChanges) await assertNoActiveStockOpname(tx, locked.id);
    if (roleChanges) await assertStockRoleChangeable(tx, locked.id);
};

// BR6: the relations that remain after the request are the rows of a side not in the request plus the new rows.
// A route may join Warehouses of different types (decision l), so a type change never strands a partner.
const assertRemainingSupply = async (
    tx: Prisma.TransactionClient,
    kept: { ids: readonly string[]; newCount: number },
    next: NextState,
    byId: Map<string, LockedWarehouse>,
): Promise<void> => {
    // Nothing can be refused for a STANDARD Warehouse: skip the name query (SB2-F1).
    if (next.role === "STANDARD") return;
    // A partner of an unchanged side is not locked for a role-only change: read its name (the message never shows an id).
    const unknown = kept.ids.filter((id) => !byId.has(id));
    const extra = unknown.length > 0 ? await tx.warehouse.findMany({ where: { id: { in: unknown } }, select: { id: true, name: true } }) : [];
    const extraNames = new Map(extra.map((w) => [w.id, w.name]));
    const nameOf = (id: string): string => byId.get(id)?.name ?? extraNames.get(id) ?? "gudang lain";
    if (kept.ids.length + kept.newCount > 0) {
        throw supplyHeld(`Gudang masih terhubung di jaringan pasokan: ${[...new Set(kept.ids.map(nameOf))].join(", ")}. Keluarkan hubungan itu dulu.`);
    }
};

const sideChange = (before: readonly string[], next: readonly string[]) => ({
    added: next.filter((slug) => !before.includes(slug)),
    removed: before.filter((slug) => !next.includes(slug)),
});

// Replaces each side in the request (D03: two writes, one transaction), then writes the Warehouse fields.
const writeSupplySides = async (
    tx: Prisma.TransactionClient,
    input: UpdateInput,
    idOfSlug: Map<string, string>,
): Promise<void> => {
    const { existing, data } = input;
    if (data.supplies_to_warehouse_slugs !== undefined) {
        await tx.warehouseSupply.deleteMany({ where: { supplier_warehouse_id: existing.id } });
        await tx.warehouseSupply.createMany({
            data: data.supplies_to_warehouse_slugs.map((s) => ({ warehouse_id: idOfSlug.get(s) as string, supplier_warehouse_id: existing.id })),
        });
    }
    await tx.warehouse.update({
        where: { id: existing.id },
        data: {
            ...(data.name       !== undefined && { name:       data.name }),
            ...(data.type       !== undefined && { type:       data.type }),
            ...(data.stock_role !== undefined && { stock_role: data.stock_role }),
            ...(data.address    !== undefined && { address:    data.address   != null ? String(data.address)   : null }),
            ...(data.latitude   !== undefined && { latitude:   data.latitude  != null ? Number(data.latitude)  : null }),
            ...(data.longitude  !== undefined && { longitude:  data.longitude != null ? Number(data.longitude) : null }),
            updated_by: input.actorEmail,
        },
    });
};

const applyWarehouseUpdate = async (tx: Prisma.TransactionClient, input: UpdateInput, lockScope: LockScope): Promise<SupplyChange> => {
    const { existing, data } = input;
    const requested = await resolveRequested(tx, data);
    // A plain update locks one row and reads no relation.
    const reads = checksSupply(data);
    const unlockedLinks = reads ? await supplyLinksOf(tx, existing.id) : [];
    const hintRemovesType = data.type !== undefined && existing.type.some((type) => !data.type?.includes(type));
    const lockIds = lockIdsFor(input, requested, unlockedLinks, hintRemovesType ? "all-partners" : lockScope);
    const byId = await lockWarehouseSet(tx, lockIds);
    const locked = byId.get(existing.id);
    if (!locked) throw new NotFoundError("Gudang tidak ditemukan");
    const gone = requested.rows.filter((r) => !byId.has(r.id));
    if (gone.length > 0) throw supplyInvalid(`Gudang tidak ditemukan: ${gone.map((g) => g.slug).join(", ")}`);

    // Rows read before the lock may be stale; the locked set must still cover what the checks read.
    const links = reads ? await supplyLinksOf(tx, existing.id) : [];
    const type = data.type ?? locked.type;
    const next: NextState = { role: data.stock_role ?? locked.stock_role, type, removedTypes: locked.type.filter((t) => !type.includes(t)) };
    const stale = next.removedTypes.length > 0 ? lockIdsFor(input, requested, links, "all-partners") : lockIdsFor(input, requested, links, "changed-sides");
    if ([...stale].some((id) => !lockIds.has(id))) throw new SupplyLockSetStale();

    assertStockRoleMatchesType(next.role, next.type);
    assertRequestedPartners(locked, next, input, { byId, requested });
    await assertRoleAndTypeRules(tx, locked, next, data);
    const { supplies_to_warehouse_slugs: toSlugs } = data;
    // The supplied-from side is not in the request: every partner of it stays (BR6, BR8).
    const keptIds = [
        ...partnersOf(links, existing.id, "from"),
        ...(toSlugs === undefined ? partnersOf(links, existing.id, "to") : []),
    ];
    await assertRemainingSupply(tx, { ids: keptIds, newCount: toSlugs?.length ?? 0 }, next, byId);

    const slugOf = (id: string): string => byId.get(id)?.slug ?? id;
    const change: SupplyChange = toSlugs === undefined ? {} : { to: sideChange(partnersOf(links, existing.id, "to").map(slugOf), toSlugs) };
    await writeSupplySides(tx, input, requested.idOfSlug);
    return change;
};

export const update = async (slug: string, data: UpdateWarehouseDTO, actorEmail: string, scope: WarehouseScope): Promise<ResponseWarehouseDTO> =>
    (await updateWithSupplyChange(slug, data, actorEmail, scope)).data;

export const updateWithSupplyChange = async (
    slug: string,
    data: UpdateWarehouseDTO,
    actorEmail: string,
    scope: WarehouseScope,
): Promise<{ data: ResponseWarehouseDTO; change: SupplyChange }> => {
    const existing = await prisma.warehouse.findFirst({ where: { ...scopedSlugWhere(slug, scope), ...NOT_SYSTEM_WAREHOUSE } });
    if (!existing) throw new NotFoundError("Gudang tidak ditemukan");
    try {
        let change: SupplyChange = {};
        for (let attempt = 1; ; attempt += 1) {
            try {
                // Lock order in lib/stock-ledger.ts: stock writers hold FOR SHARE on the row, so a PO destination or
                // stock posting cannot attach between the history check and the role write.
                change = await prisma.$transaction(
                    (tx) => applyWarehouseUpdate(tx, { existing, data, actorEmail }, attempt > 1 ? "all-partners" : "changed-sides"),
                    { maxWait: 10_000, timeout: 30_000 },
                );
                break;
            } catch (err) {
                if (!(err instanceof SupplyLockSetStale)) throw err;
                if (attempt >= MAX_SUPPLY_ATTEMPTS) throw new ConflictError("Relasi gudang sedang berubah, coba lagi");
            }
        }
        const withOutlets = await prisma.warehouse.findUniqueOrThrow({
            where: { id: existing.id },
            include: outletsInclude,
        });
        return { data: mapDetail(withOutlets), change };
    } catch (err) {
        if (isUniqueViolationOf(err, "warehouses_one_qc_incoming_key")) throw qcIncomingExists();
        if (isPrismaNotFoundError(err)) throw new NotFoundError("Gudang tidak ditemukan");
        throw err;
    }
};

// BR11: a Role that holds `warehouse:read:<slug>` blocks the soft delete. Read `roles` after the Warehouse
// row lock (plan N2): the Role save takes a shared lock on this row, so no save adds the key meanwhile.
const assertNoRoleHoldsWarehouseKey = async (tx: Prisma.TransactionClient, slug: string): Promise<void> => {
    const roles = await tx.role.findMany({
        where: { permissions: { has: buildWarehouseReadKey(slug) } },
        select: { slug: true, division: { select: { name: true } }, position: { select: { name: true } } },
        orderBy: { slug: "asc" },
    });
    if (roles.length > 0) {
        const names = roles.map((r) => roleDisplayName(r.division, r.position)).join(", ");
        throw new ConflictError(
            `Gudang masih menjadi akses Jabatan: ${names}. Pindahkan hak akses gudang itu dulu.`,
        );
    }
};

// Supply BR5: a Warehouse with a relation on either side cannot go to the trash. Called under the Warehouse lock.
const assertNoSupplyRelation = async (tx: Prisma.TransactionClient, warehouseId: string): Promise<void> => {
    const links = await tx.warehouseSupply.findMany({
        where:  { OR: [{ warehouse_id: warehouseId }, { supplier_warehouse_id: warehouseId }] },
        select: { warehouse: { select: { id: true, name: true } }, supplier_warehouse: { select: { id: true, name: true } } },
        orderBy: [{ warehouse_id: "asc" }, { supplier_warehouse_id: "asc" }],
        take:   20,
    });
    if (links.length === 0) return;
    const names = [...new Set(links.map((l) => (l.warehouse.id === warehouseId ? l.supplier_warehouse.name : l.warehouse.name)))];
    throw supplyHeld(`Gudang masih terhubung di jaringan pasokan: ${names.join(", ")}. Keluarkan hubungan itu dulu.`);
};

export const softDelete = async (slug: string, actorEmail: string, scope: WarehouseScope): Promise<{ deleted: boolean }> => {
    const w = await prisma.warehouse.findFirst({ where: { ...scopedSlugWhere(slug, scope), ...NOT_SYSTEM_WAREHOUSE } });
    if (!w)            throw new NotFoundError("Gudang tidak ditemukan");
    if (w.deleted_at)  throw new BadRequestError("Gudang sudah berada di trash");

    try {
        await prisma.$transaction(async (tx) => {
            // Row lock first: QC writers hold FOR SHARE on this row, so no QC document attaches during the check.
            await tx.$queryRaw`SELECT id FROM warehouses WHERE id = ${w.id} FOR UPDATE`;
            // Recheck under the lock (D12, D14): a parallel delete may have trashed the row after the read above.
            const locked = await tx.warehouse.findUniqueOrThrow({ where: { id: w.id }, select: { deleted_at: true, main_kind: true } });
            if (locked.deleted_at) throw new BadRequestError("Gudang sudah berada di trash");
            // BR13: a holder of the main mark cannot go to the trash; the CHECK warehouses_main_kind_check is the backstop.
            if (locked.main_kind) throw mainLocked();
            // SEC-1 (D14): the Outlet links are read after the lock, so a link that a save committed before the lock is seen.
            const activeSupplies = await tx.outletWarehouse.findMany({
                where: { warehouse_id: w.id, outlet: { deleted_at: null } },
                select: { outlet: { select: { code: true } } },
            });
            if (activeSupplies.length > 0) {
                const codes = activeSupplies.map((s) => s.outlet.code).join(", ");
                throw new BadRequestError(
                    `Gudang masih menjadi pemasok outlet aktif: ${codes}. Lepas dulu di edit outlet.`,
                );
            }
            await assertNoActiveStockOpname(tx, w.id);
            await assertNoRoleHoldsWarehouseKey(tx, w.slug);
            await assertNoActiveQcDocuments(tx, w.id);
            await assertNoOpenTransfer(tx, w.id);
            await assertNoSupplyRelation(tx, w.id);
            await tx.warehouse.update({
                where: { id: w.id },
                data:  { deleted_at: new Date(), updated_by: actorEmail },
            });
        });
        return { deleted: true };
    } catch (err) {
        if (isPrismaNotFoundError(err)) throw new NotFoundError("Gudang tidak ditemukan");
        throw err;
    }
};

export const restore = async (slug: string, actorEmail: string, scope: WarehouseScope): Promise<{ restored: boolean }> => {
    const w = await prisma.warehouse.findFirst({ where: { ...scopedSlugWhere(slug, scope), ...NOT_SYSTEM_WAREHOUSE } });
    if (!w)             throw new NotFoundError("Gudang tidak ditemukan");
    if (!w.deleted_at)  throw new BadRequestError("Gudang tidak di trash");
    try {
        await prisma.warehouse.update({
            where: { id: w.id },
            data:  { deleted_at: null, updated_by: actorEmail },
        });
        return { restored: true };
    } catch (err) {
        if (isPrismaNotFoundError(err)) throw new NotFoundError("Gudang tidak ditemukan");
        throw err;
    }
};

// Main mark (supply BR9-BR12, flow.md → Main mark move). `previous` is the holder that lost the mark (null when none or
// when nothing changed); `changed` is false for a repeat move to the holder, which writes nothing.
export type MainMarkMove = { data: ResponseWarehouseDTO; previous: { slug: string; name: string } | null; changed: boolean };

// The holder read after the lock no longer is the one read before it: roll back and lock again.
class MainHolderStale extends Error {}
const MAX_MAIN_ATTEMPTS = 3;

const mainInvalid = (): ValidationError =>
    new ValidationError("Gudang ini tidak dapat menjadi gudang utama untuk tipe ini", undefined, 422, "WAREHOUSE_MAIN_INVALID");

const moveMainMark = async (tx: Prisma.TransactionClient, target: Warehouse, kind: WarehouseType, actorEmail: string): Promise<Omit<MainMarkMove, "data">> => {
    // Step 2: the holder is read before the lock; step 3 locks the target and that holder in one sorted statement.
    const holderBefore = await tx.warehouse.findFirst({ where: { main_kind: kind }, select: { id: true } });
    const ids = [...new Set([target.id, ...(holderBefore ? [holderBefore.id] : [])])];
    await tx.$queryRaw`SELECT id FROM warehouses WHERE id IN (${Prisma.join(ids)}) ORDER BY id FOR UPDATE`;
    const now = await tx.warehouse.findUnique({ where: { id: target.id } });
    if (!now) throw new NotFoundError("Gudang tidak ditemukan");
    const holder = await tx.warehouse.findFirst({ where: { main_kind: kind }, select: { id: true, slug: true, name: true } });
    if ((holder?.id ?? null) !== (holderBefore?.id ?? null)) throw new MainHolderStale();

    // Step 4: a repeat move is idempotent by state.
    if (now.main_kind === kind) return { previous: null, changed: false };
    if (now.deleted_at !== null || now.stock_role !== "STANDARD" || !now.type.includes(kind) || now.main_kind !== null) throw mainInvalid();

    // Step 5, BR12: a holder is never the receiver of a relation. The relation save locks this row, so the read is stable.
    const suppliers = await tx.warehouseSupply.findMany({
        where: { warehouse_id: now.id },
        select: { supplier_warehouse: { select: { name: true } } },
        orderBy: { supplier_warehouse: { name: "asc" } },
        take: 20,
    });
    if (suppliers.length > 0) {
        const names = suppliers.map((s) => s.supplier_warehouse.name).join(", ");
        throw supplyHeld(`Gudang masih dipasok dari: ${names}. Keluarkan hubungan itu dulu.`);
    }

    // Step 6: clear the old holder first, so the partial unique stays true after each statement.
    if (holder) await tx.warehouse.update({ where: { id: holder.id }, data: { main_kind: null, updated_by: actorEmail } });
    await tx.warehouse.update({ where: { id: now.id }, data: { main_kind: kind, updated_by: actorEmail } });
    return { previous: holder ? { slug: holder.slug, name: holder.name } : null, changed: true };
};

export const setMain = async (slug: string, data: RequestWarehouseMainDTO, actorEmail: string, scope: WarehouseScope): Promise<MainMarkMove> => {
    const target = await prisma.warehouse.findFirst({ where: { ...scopedSlugWhere(slug, scope), ...NOT_SYSTEM_WAREHOUSE } });
    if (!target) throw new NotFoundError("Gudang tidak ditemukan");
    try {
        for (let attempt = 1; ; attempt += 1) {
            try {
                const moved = await prisma.$transaction((tx) => moveMainMark(tx, target, data.main_kind, actorEmail), { maxWait: 10_000, timeout: 30_000 });
                const withOutlets = await prisma.warehouse.findUniqueOrThrow({ where: { id: target.id }, include: outletsInclude });
                return { data: mapDetail(withOutlets), ...moved };
            } catch (err) {
                if (!(err instanceof MainHolderStale)) throw err;
                if (attempt >= MAX_MAIN_ATTEMPTS) throw new ConflictError("Gudang utama sedang berubah, coba lagi");
            }
        }
    } catch (err) {
        if (isUniqueViolationOf(err, "warehouses_one_main_per_kind_key")) throw new ConflictError("Gudang utama sedang berubah, coba lagi");
        if (isPrismaNotFoundError(err)) throw new NotFoundError("Gudang tidak ditemukan");
        throw err;
    }
};

// BR48: one query finds the Warehouses with item stock history (any balance row, movement, outlet return receipt, or disposal) (D09).
// S7e (ADR 0027): a receipt and a disposal name their Warehouse in the header, so the header is the history.
const protectedWarehouseIds = async (tx: Prisma.TransactionClient, ids: string[]): Promise<Set<string>> => {
    const rows = await tx.$queryRaw<Array<{ warehouse_id: string }>>`
        SELECT warehouse_id FROM item_stock_balances WHERE warehouse_id = ANY(${ids}::text[])
        UNION
        SELECT warehouse_id FROM item_stock_movements WHERE warehouse_id = ANY(${ids}::text[])
        UNION
        SELECT warehouse_id FROM item_stock_outlet_returns WHERE warehouse_id = ANY(${ids}::text[])
        UNION
        SELECT warehouse_id FROM item_stock_disposals WHERE warehouse_id = ANY(${ids}::text[])
    `;
    return new Set(rows.map((row) => row.warehouse_id));
};

// AC81: the foreign key of an item stock table names its constraint in the error text or its meta.
const ITEM_STOCK_CONSTRAINT = /item_stock_(balances|movements|condition_documents)_/;
const isItemStockForeignKey = (err: Error): boolean => {
    const meta: unknown = "meta" in err ? err.meta : undefined;
    return ITEM_STOCK_CONSTRAINT.test(`${err.message} ${JSON.stringify(meta) ?? ""}`);
};

// Maps a delete that reached a foreign key to its business error. Any other error maps to null: the caller rethrows it.
export const mapCleanTrashError = (err: unknown): ConflictError | null => {
    if (!isPrismaForeignKeyError(err)) return null;
    if (err instanceof Error && isItemStockForeignKey(err)) {
        return new ConflictError("Gudang punya riwayat stok item", "WAREHOUSE_HAS_ITEM_STOCK");
    }
    // Defense in depth: a foreign key still stops the delete as a 409, never as a 500 (E03).
    return new ConflictError("Gudang masih direferensikan dokumen lain", "WAREHOUSE_REFERENCED");
};

export const clean = async (_actorEmail: string): Promise<{ deleted: number; skipped: number }> => {
    try {
        return await prisma.$transaction(async (tx) => {
            // The trashed rows are locked FOR UPDATE in sorted id order before any reference is read (flow.md → Lock order, D14):
            // a reference writer holds a share lock on the row, so a reference cannot appear between the check and the delete.
            const locked = await tx.$queryRaw<Array<{ id: string }>>`
                SELECT id FROM warehouses WHERE deleted_at IS NOT NULL AND stock_role <> 'IN_TRANSIT' ORDER BY id FOR UPDATE
            `;
            if (locked.length === 0) throw new BadRequestError("Tidak ada gudang di trash");
            // BR48: the protected ids leave the batch after the lock. The reference checks below see the batch only (AC82).
            const protectedIds = await protectedWarehouseIds(tx, locked.map((row) => row.id));
            const batch = locked.map((row) => row.id).filter((id) => !protectedIds.has(id));
            const skipped = protectedIds.size;
            if (batch.length === 0) return { deleted: 0, skipped };
            const scope = { id: { in: batch } } satisfies Prisma.WarehouseWhereInput;

            const referenced = await tx.warehouse.findMany({ where: { ...scope, outlet_supplies: { some: {} } }, select: { slug: true } });
            if (referenced.length > 0) {
                throw new ConflictError(`Gudang masih direferensikan outlet: ${referenced.map((r) => r.slug).join(", ")}`);
            }

            // Supply BR5: a relation names the Warehouse on either side (the foreign keys are the backstop).
            const supplyReferenced = await tx.warehouse.findMany({
                where: { ...scope, OR: [{ supplied_from: { some: {} } }, { supplies_to: { some: {} } }] },
                select: { slug: true },
            });
            if (supplyReferenced.length > 0) {
                throw supplyHeld(`Gudang masih terhubung di jaringan pasokan: ${supplyReferenced.map((r) => r.slug).join(", ")}. Keluarkan hubungan itu dulu.`);
            }

            // QC documents keep their warehouses (ON DELETE RESTRICT); QC writes refuse trashed warehouses.
            const qcReferenced = await tx.warehouse.findMany({
                where: {
                    ...scope,
                    OR: [
                        { qc_incomings_as_qc: { some: {} } },
                        { qc_incomings_as_destination: { some: {} } },
                        { qc_issues: { some: {} } },
                    ],
                },
                select: { slug: true },
            });
            if (qcReferenced.length > 0) {
                throw new ConflictError(`Gudang masih direferensikan dokumen QC: ${qcReferenced.map((r) => r.slug).join(", ")}`);
            }

            // Transfers keep their Warehouses, finished ones included (ON DELETE RESTRICT; A9).
            const transferReferenced = await tx.warehouse.findMany({
                where: { ...scope, OR: [{ stock_transfers_as_source: { some: {} } }, { stock_transfers_as_destination: { some: {} } }] },
                select: { slug: true },
            });
            if (transferReferenced.length > 0) {
                throw new ConflictError(`Gudang masih direferensikan transfer stok: ${transferReferenced.map((r) => r.slug).join(", ")}`, "WAREHOUSE_HAS_TRANSFER");
            }

            // S7c2: an opname header of either domain, of any status, keeps its Warehouse (ON DELETE RESTRICT). The precheck
            // gives the business error; the foreign key stays as the backstop.
            const opnameReferenced = await tx.warehouse.findMany({ where: { ...scope, stock_opnames: { some: {} } }, select: { slug: true } });
            if (opnameReferenced.length > 0) {
                throw new ConflictError(`Gudang masih direferensikan stock opname: ${opnameReferenced.map((r) => r.slug).join(", ")}`, "WAREHOUSE_REFERENCED");
            }

            const result = await tx.warehouse.deleteMany({ where: scope });
            return { deleted: result.count, skipped };
        }, { maxWait: 10_000, timeout: 30_000 });
    } catch (err) {
        throw mapCleanTrashError(err) ?? err;
    }
};

