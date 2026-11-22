import { Prisma, type MovementEntityType, type Warehouse, type WarehouseStockRole, type WarehouseType } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import { normalizeSlug } from "../../../lib/utils/normalize-slug.js";
import { GetPagination } from "../../../lib/utils/pagination.js";
import { NotFoundError, BadRequestError, ConflictError } from "../../../lib/errors.js";
import { isPrismaUniqueError, isPrismaNotFoundError, isPrismaForeignKeyError } from "../../../lib/prisma-errors.js";
import { roleDisplayName } from "../../../lib/rbac/role-name.js";
import { buildWarehouseReadKey } from "@erp/shared/rbac/scoped-keys";
import type { PaginatedResponse } from "../../../types/index.js";
import { scopedSlugWhere, warehouseScopeWhere, type WarehouseScope } from "./warehouse.shared.js";
import type {
    RequestWarehouseDTO,
    ResponseWarehouseDTO,
    QueryWarehouseDTO,
} from "./warehouse.schema.js";

const mapResponse = (w: Warehouse): Omit<ResponseWarehouseDTO, "outlets"> => ({
    slug:       w.slug,
    name:       w.name,
    type:       w.type,
    stock_role: w.stock_role,
    address:    w.address,
    latitude:   w.latitude   != null ? Number(w.latitude)   : null,
    longitude:  w.longitude  != null ? Number(w.longitude)  : null,
    updated_by: w.updated_by,
    created_at: w.created_at,
    updated_at: w.updated_at,
    deleted_at: w.deleted_at,
});

const outletsInclude = {
    outlet_supplies: {
        where:   { outlet: { deleted_at: null } },
        include: { outlet: true },
    },
};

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
});

// The system Warehouse "Dalam Perjalanan" (stock_role IN_TRANSIT, ADR 0009) is invisible and read-only
// here: list and detail never return it, every write on it answers 404, and no write can create one.
const NOT_SYSTEM_WAREHOUSE = { stock_role: { not: "IN_TRANSIT" } } satisfies Prisma.WarehouseWhereInput;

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

// The role is fixed once stock history, a PO reference, or a QC document reference exists (contract §3).
const assertStockRoleChangeable = async (tx: Prisma.TransactionClient, warehouseId: string): Promise<void> => {
    const [rmStock, fgStock, movement, po, receipt, qcIncoming, qcIssue, qcHandover] = await Promise.all([
        tx.rMStock.findFirst({ where: { location_id: warehouseId }, select: { id: true } }),
        tx.fGStock.findFirst({ where: { location_id: warehouseId }, select: { id: true } }),
        tx.stockMovement.findFirst({ where: { location_id: warehouseId }, select: { id: true } }),
        tx.purchaseOrder.findFirst({ where: { destination_warehouse_id: warehouseId }, select: { id: true } }),
        tx.purchaseReceipt.findFirst({ where: { warehouse_id: warehouseId }, select: { id: true } }),
        tx.qCIncoming.findFirst({ where: { OR: [{ qc_warehouse_id: warehouseId }, { destination_warehouse_id: warehouseId }] }, select: { id: true } }),
        tx.qCIssue.findFirst({ where: { qc_warehouse_id: warehouseId }, select: { id: true } }),
        tx.qCHandover.findFirst({ where: { OR: [{ source_warehouse_id: warehouseId }, { destination_warehouse_id: warehouseId }] }, select: { id: true } }),
    ]);
    if (rmStock || fgStock || movement || po || receipt || qcIncoming || qcIssue || qcHandover) {
        throw new BadRequestError(
            "Peran stok gudang tidak dapat diubah setelah ada histori stok atau referensi PO",
            "WAREHOUSE_STOCK_ROLE_LOCKED",
        );
    }
};

// A warehouse with an active QC Incoming, QC stock, open loan, or open handover cannot be archived (contract §3).
const assertNoActiveQcDocuments = async (tx: Prisma.TransactionClient, warehouseId: string): Promise<void> => {
    const [incoming, lot, loan, handover] = await Promise.all([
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
        tx.qCHandover.findFirst({
            where: {
                OR: [{ source_warehouse_id: warehouseId }, { destination_warehouse_id: warehouseId }],
                status: { in: ["DRAFT", "PENDING_QC_APPROVAL", "PENDING_RM_APPROVAL", "APPROVED"] },
            },
            select: { id: true },
        }),
    ]);
    if (incoming || lot || loan || handover) {
        throw new BadRequestError(
            "Gudang masih memiliki dokumen QC aktif (Incoming, stok QC, pinjaman, atau penyerahan)",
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
// `entityTypes` narrows the check to transfers of those entity types (a type change).
const assertNoOpenTransfer = async (
    tx: Prisma.TransactionClient,
    warehouseId: string,
    entityTypes?: readonly MovementEntityType[],
): Promise<void> => {
    const open = await tx.stockTransfer.findFirst({
        where: {
            ...namesWarehouse(warehouseId),
            status: OPEN_TRANSFER_STATUS,
            ...(entityTypes && { entity_type: { in: [...entityTypes] } }),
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

// Reserved: the transfer route sits beside /warehouse/:slug, and the migration owns the system slug (api.md).
const RESERVED_WAREHOUSE_SLUGS = new Set(["transfer", "dalam-perjalanan"]);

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

const WAREHOUSE_SORT_KEYS = new Set(["updated_at", "created_at", "name", "slug"]);

export const list = async (
    query: QueryWarehouseDTO,
    scope: WarehouseScope,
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

    const sortKey = WAREHOUSE_SORT_KEYS.has(String(query.sortBy)) ? query.sortBy! : "updated_at";
    const sortDir = query.sortOrder === "asc" ? "asc" : "desc";

    const [items, total] = await Promise.all([
        prisma.warehouse.findMany({ where, skip, take, orderBy: { [sortKey]: sortDir } }),
        prisma.warehouse.count({ where }),
    ]);

    return {
        items: items.map(mapResponse),
        total,
        page: Number(query.page ?? 1),
        take,
        query,
    };
};

export const detail = async (slug: string, scope: WarehouseScope): Promise<ResponseWarehouseDTO> => {
    const w = await prisma.warehouse.findFirst({ where: { ...scopedSlugWhere(slug, scope), ...NOT_SYSTEM_WAREHOUSE }, include: outletsInclude });
    if (!w) throw new NotFoundError("Gudang tidak ditemukan");
    return mapDetail(w);
};

export const create = async (
    data: RequestWarehouseDTO,
    actorEmail: string,
): Promise<ResponseWarehouseDTO> => {
    assertStockRoleMatchesType(data.stock_role ?? "STANDARD", data.type);
    try {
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
        if (isPrismaUniqueError(err)) throw new BadRequestError("Nama/slug gudang sudah digunakan");
        throw err;
    }
};

export const update = async (
    slug: string,
    data: Partial<RequestWarehouseDTO>,
    actorEmail: string,
    scope: WarehouseScope,
): Promise<ResponseWarehouseDTO> => {
    const existing = await prisma.warehouse.findFirst({ where: { ...scopedSlugWhere(slug, scope), ...NOT_SYSTEM_WAREHOUSE } });
    if (!existing) throw new NotFoundError("Gudang tidak ditemukan");
    const nextType = data.type;
    try {
        await prisma.$transaction(async (tx) => {
            // Row lock first (FOR UPDATE; lock order in lib/stock-ledger.ts): stock writers hold FOR SHARE on this row,
            // so a PO destination or stock posting cannot attach between the history check and the role write.
            await tx.$queryRaw`SELECT id FROM warehouses WHERE id = ${existing.id} FOR UPDATE`;
            const locked = await tx.warehouse.findUniqueOrThrow({
                where: { id: existing.id },
                select: { stock_role: true, type: true },
            });
            assertStockRoleMatchesType(data.stock_role ?? locked.stock_role, data.type ?? locked.type);
            const roleChanges = data.stock_role !== undefined && data.stock_role !== locked.stock_role;
            // A9: an open transfer needs the role and the types it was created with.
            if (roleChanges) await assertNoOpenTransfer(tx, existing.id);
            else if (nextType !== undefined) {
                const removed = locked.type.filter((type) => !nextType.includes(type));
                const needed = entityTypesNeedingTypes(removed);
                if (needed.length > 0) await assertNoOpenTransfer(tx, existing.id, needed);
            }
            if (roleChanges) {
                await assertStockRoleChangeable(tx, existing.id);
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
                    updated_by: actorEmail,
                },
            });
        });
        const withOutlets = await prisma.warehouse.findUniqueOrThrow({
            where: { id: existing.id },
            include: outletsInclude,
        });
        return mapDetail(withOutlets);
    } catch (err) {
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

export const softDelete = async (slug: string, actorEmail: string, scope: WarehouseScope): Promise<{ deleted: boolean }> => {
    const w = await prisma.warehouse.findFirst({ where: { ...scopedSlugWhere(slug, scope), ...NOT_SYSTEM_WAREHOUSE } });
    if (!w)            throw new NotFoundError("Gudang tidak ditemukan");
    if (w.deleted_at)  throw new BadRequestError("Gudang sudah berada di trash");

    const activeSupplies = await prisma.outletWarehouse.findMany({
        where: { warehouse_id: w.id, outlet: { deleted_at: null } },
        select: { outlet: { select: { code: true } } },
    });
    if (activeSupplies.length > 0) {
        const codes = activeSupplies.map((s) => s.outlet.code).join(", ");
        throw new BadRequestError(
            `Gudang masih menjadi pemasok outlet aktif: ${codes}. Lepas dulu di edit outlet.`,
        );
    }

    try {
        await prisma.$transaction(async (tx) => {
            // Row lock first: QC writers hold FOR SHARE on this row, so no QC document attaches during the check.
            await tx.$queryRaw`SELECT id FROM warehouses WHERE id = ${w.id} FOR UPDATE`;
            // Recheck under the lock (D12, D14): a parallel delete may have trashed the row after the read above.
            const locked = await tx.warehouse.findUniqueOrThrow({ where: { id: w.id }, select: { deleted_at: true } });
            if (locked.deleted_at) throw new BadRequestError("Gudang sudah berada di trash");
            await assertNoRoleHoldsWarehouseKey(tx, w.slug);
            await assertNoActiveQcDocuments(tx, w.id);
            await assertNoOpenTransfer(tx, w.id);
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

export const clean = async (_actorEmail: string): Promise<{ deleted: number }> => {
    try {
        return await prisma.$transaction(async (tx) => {
            // The trashed rows are locked FOR UPDATE in sorted id order before any reference is read (flow.md → Lock order, D14):
            // a reference writer holds a share lock on the row, so a reference cannot appear between the check and the delete.
            const locked = await tx.$queryRaw<Array<{ id: string }>>`
                SELECT id FROM warehouses WHERE deleted_at IS NOT NULL AND stock_role <> 'IN_TRANSIT' ORDER BY id FOR UPDATE
            `;
            if (locked.length === 0) throw new BadRequestError("Tidak ada gudang di trash");
            const scope = { id: { in: locked.map((row) => row.id) } } satisfies Prisma.WarehouseWhereInput;

            const referenced = await tx.warehouse.findMany({ where: { ...scope, outlet_supplies: { some: {} } }, select: { slug: true } });
            if (referenced.length > 0) {
                throw new ConflictError(`Gudang masih direferensikan outlet: ${referenced.map((r) => r.slug).join(", ")}`);
            }

            // QC documents keep their warehouses (ON DELETE RESTRICT); QC writes refuse trashed warehouses.
            const qcReferenced = await tx.warehouse.findMany({
                where: {
                    ...scope,
                    OR: [
                        { qc_incomings_as_qc: { some: {} } },
                        { qc_incomings_as_destination: { some: {} } },
                        { qc_issues: { some: {} } },
                        { qc_handovers_as_source: { some: {} } },
                        { qc_handovers_as_destination: { some: {} } },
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

            const result = await tx.warehouse.deleteMany({ where: scope });
            return { deleted: result.count };
        }, { maxWait: 10_000, timeout: 30_000 });
    } catch (err) {
        // Defense in depth: a foreign key still stops the delete as a 409, never as a 500 (E03).
        if (isPrismaForeignKeyError(err)) throw new ConflictError("Gudang masih direferensikan dokumen lain", "WAREHOUSE_REFERENCED");
        throw err;
    }
};

