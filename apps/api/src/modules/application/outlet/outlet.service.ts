import { Prisma } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import { normalizeSlug } from "../../../lib/utils/normalize-slug.js";
import { GetPagination } from "../../../lib/utils/pagination.js";
import { NotFoundError, BadRequestError, ConflictError } from "../../../lib/errors.js";
import { isPrismaUniqueError, isPrismaNotFoundError } from "../../../lib/prisma-errors.js";
import type { WarehouseScopeOfKeys } from "@erp/shared/rbac/warehouse-access";
import type { PaginatedResponse } from "../../../types/index.js";
import type {
    RequestOutletCreateDTO,
    ResponseOutletDTO,
    QueryOutletDTO,
    UpdateOutletDTO,
} from "./outlet.schema.js";

const supplyInclude = {
    supplies: {
        where:   { warehouse: { deleted_at: null } },
        include: { warehouse: true },
        orderBy: { priority: "asc" as const },
    },
};

type OutletWithSupplies = Prisma.OutletGetPayload<{ include: typeof supplyInclude }>;

const mapResponse = (o: OutletWithSupplies): ResponseOutletDTO => ({
    slug:       o.slug,
    code:       o.code,
    name:       o.name,
    type:       o.type,
    phone:      o.phone,
    address:    o.address,
    latitude:   o.latitude  != null ? Number(o.latitude)  : null,
    longitude:  o.longitude != null ? Number(o.longitude) : null,
    updated_by: o.updated_by,
    created_at: o.created_at,
    updated_at: o.updated_at,
    deleted_at: o.deleted_at,
    supplies: o.supplies.map((s) => ({
        warehouse_slug: s.warehouse.slug,
        name:           s.warehouse.name,
        priority:       s.priority,
    })),
});

const generateOutletSlug = async (name: string): Promise<string> => {
    const base = normalizeSlug(name);
    let slug = base;
    let counter = 2;
    while (await prisma.outlet.findFirst({ where: { slug }, select: { id: true } })) {
        if (counter > 100) throw new BadRequestError("Gagal generate slug unik — terlalu banyak duplikasi");
        slug = `${base}-${counter++}`;
    }
    return slug;
};

const generateOutletCode = async (name: string): Promise<string> => {
    const words = name.trim().split(/\s+/).filter(Boolean);
    const initials = words.length >= 2 ? words.map((w) => w[0]!).join("") : name.trim().slice(0, 3);
    const cleaned = initials.toUpperCase().replace(/[^A-Z0-9]/g, "");
    const base = cleaned ? `OUT-${cleaned}` : "OUT-OUTLET";
    let code = base;
    let counter = 2;
    while (await prisma.outlet.findFirst({ where: { code }, select: { id: true } })) {
        if (counter > 100) throw new BadRequestError("Gagal generate code unik — terlalu banyak duplikasi");
        code = `${base}-${counter++}`;
    }
    return code;
};

// Resolves supply slugs → warehouse ids in input order (priority = idx + 1).
// SEC-6 (D14): the named Warehouse rows take FOR SHARE, in id order, before any check. A soft delete takes FOR UPDATE and waits.
// SEC-7, SEC-8: a Warehouse that is missing, trashed, or outside the actor's scope gets one refusal and no hint of its type.
const resolveSupplyWarehouses = async (
    tx: Prisma.TransactionClient,
    slugs: string[],
    scope: WarehouseScopeOfKeys,
): Promise<string[]> => {
    if (slugs.length === 0) return [];
    // One locked read: the rows are locked and read in the same statement. type::text[] keeps the enum array as strings.
    const rows = await tx.$queryRaw<Array<{ id: string; slug: string; type: string[]; deleted_at: Date | null }>>`
        SELECT id, slug, type::text[] AS type, deleted_at FROM warehouses WHERE slug IN (${Prisma.join(slugs)}) ORDER BY id FOR SHARE`;
    const inScope = (slug: string): boolean => scope.all || scope.slugs.includes(slug);
    const bySlug = new Map(
        rows.filter((w) => w.deleted_at === null && inScope(w.slug)).map((w) => [w.slug, w]),
    );
    const refused = slugs.filter((s) => !bySlug.has(s));
    if (refused.length > 0) {
        throw new BadRequestError(
            `Gudang pemasok tidak ditemukan atau tidak bisa dipilih: ${refused.join(", ")}`,
        );
    }
    const nonFg = slugs.filter((s) => !bySlug.get(s)!.type.includes("FINISH_GOODS"));
    if (nonFg.length > 0) {
        throw new BadRequestError(`Warehouse berikut bukan tipe FINISH_GOODS: ${nonFg.join(", ")}`);
    }
    return slugs.map((s) => bySlug.get(s)!.id);
};

// D05: the keys are the shared enum of the query; each key names its column.
const OUTLET_SORT_COLUMN: Record<NonNullable<QueryOutletDTO["sortBy"]>, keyof Prisma.OutletOrderByWithRelationInput> = {
    code: "code", name: "name", type: "type", created_at: "created_at", updated_at: "updated_at",
};

export const list = async (
    query: QueryOutletDTO,
): Promise<PaginatedResponse<ResponseOutletDTO, QueryOutletDTO>> => {
    const { skip, take } = GetPagination(Number(query.page ?? 1), Number(query.take ?? 25));

    const where: Prisma.OutletWhereInput = {
        deleted_at: query.trash ? { not: null } : null,
        ...(query.type && { type: query.type }),
        ...(query.search && {
            OR: [
                { name: { contains: query.search, mode: "insensitive" } },
                { code: { contains: query.search, mode: "insensitive" } },
            ],
        }),
    };

    const sortKey = OUTLET_SORT_COLUMN[query.sortBy ?? "updated_at"];
    const sortDir = query.sortOrder === "asc" ? "asc" : "desc";

    const [items, total] = await Promise.all([
        prisma.outlet.findMany({ where, skip, take, orderBy: [{ [sortKey]: sortDir }, { slug: "asc" }], include: supplyInclude }),
        prisma.outlet.count({ where }),
    ]);

    return {
        items: items.map(mapResponse),
        total,
        page: Number(query.page ?? 1),
        take,
        query,
    };
};

export const detail = async (slug: string): Promise<ResponseOutletDTO> => {
    const o = await prisma.outlet.findFirst({ where: { slug }, include: supplyInclude });
    if (!o) throw new NotFoundError("Outlet tidak ditemukan");
    return mapResponse(o);
};

export const create = async (
    data: RequestOutletCreateDTO,
    actorEmail: string,
    scope: WarehouseScopeOfKeys,
): Promise<ResponseOutletDTO> => {
    // BR23: "Gudang Pemasok Utama" becomes the only supplier at priority 1.
    const supplySlugs = [data.primary_warehouse_slug];
    try {
        const slug = await generateOutletSlug(data.name);
        const code = data.code ?? (await generateOutletCode(data.name));
        const created = await prisma.$transaction(async (tx) => {
            const warehouseIds = await resolveSupplyWarehouses(tx, supplySlugs, scope);
            const outlet = await tx.outlet.create({
                data: {
                    slug,
                    code,
                    name:       data.name,
                    type:       data.type,
                    phone:      data.phone   ?? null,
                    address:    data.address ?? null,
                    latitude:   data.latitude  != null ? Number(data.latitude)  : null,
                    longitude:  data.longitude != null ? Number(data.longitude) : null,
                    updated_by: actorEmail,
                },
            });
            await tx.outletWarehouse.createMany({
                data: warehouseIds.map((warehouse_id, idx) => ({
                    outlet_id: outlet.id,
                    warehouse_id,
                    priority: idx + 1,
                })),
            });
            return tx.outlet.findUniqueOrThrow({ where: { id: outlet.id }, include: supplyInclude });
        });
        return mapResponse(created);
    } catch (err) {
        if (isPrismaUniqueError(err)) throw new BadRequestError("Kode/slug outlet sudah digunakan");
        throw err;
    }
};

export const update = async (
    slug: string,
    data: UpdateOutletDTO,
    actorEmail: string,
): Promise<ResponseOutletDTO> => {
    const existing = await prisma.outlet.findFirst({ where: { slug }, select: { id: true } });
    if (!existing) throw new NotFoundError("Outlet tidak ditemukan");
    try {
        const updated = await prisma.$transaction(async (tx) => {
            // BR20: the outlet code is the integration key. The row lock serializes a code change with a client save.
            const [locked] = await tx.$queryRaw<Array<{ code: string }>>`
                SELECT code FROM outlets WHERE id = ${existing.id} FOR UPDATE
            `;
            if (!locked) throw new NotFoundError("Outlet tidak ditemukan");
            if (data.code != null && data.code !== locked.code) {
                const assigned = await tx.integrationStockLocation.count({ where: { outlet_id: existing.id, removed_at: null } });
                if (assigned > 0) {
                    throw new ConflictError(
                        "Kode outlet terkunci selama outlet dipakai client integrasi untuk dokumen stok",
                        "OUTLET_CODE_LOCKED_BY_INTEGRATION",
                    );
                }
            }
            // BR23: an Outlet update never changes outlet_warehouses; Detail Gudang edits them (BR8).
            await tx.outlet.update({
                where: { id: existing.id },
                data: {
                    code:       data.code ?? undefined, // null/absent = keep; slug never regenerated
                    name:       data.name,
                    type:       data.type,
                    phone:      data.phone,
                    address:    data.address,
                    latitude:   data.latitude  !== undefined ? (data.latitude  != null ? Number(data.latitude)  : null) : undefined,
                    longitude:  data.longitude !== undefined ? (data.longitude != null ? Number(data.longitude) : null) : undefined,
                    updated_by: actorEmail,
                },
            });
            return tx.outlet.findUniqueOrThrow({ where: { id: existing.id }, include: supplyInclude });
        });
        return mapResponse(updated);
    } catch (err) {
        if (isPrismaUniqueError(err))   throw new BadRequestError("Kode/slug outlet sudah digunakan");
        if (isPrismaNotFoundError(err)) throw new NotFoundError("Outlet tidak ditemukan");
        throw err;
    }
};

export const softDelete = async (slug: string, actorEmail: string): Promise<{ deleted: boolean }> => {
    // Plan 2 (BR6): the outlet row lock serializes the trash with an integration client save of this outlet.
    return prisma.$transaction(async (tx) => {
        const [o] = await tx.$queryRaw<Array<{ id: string; deleted_at: Date | null }>>`
            SELECT id, deleted_at FROM outlets WHERE slug = ${slug} FOR UPDATE
        `;
        if (!o)            throw new NotFoundError("Outlet tidak ditemukan");
        if (o.deleted_at)  throw new BadRequestError("Outlet sudah berada di trash");
        const assigned = await tx.integrationStockLocation.count({ where: { outlet_id: o.id, removed_at: null } });
        if (assigned > 0) {
            throw new ConflictError("Outlet masih dipakai client integrasi untuk dokumen stok", "OUTLET_INTEGRATION_ASSIGNED");
        }
        // S7f A34, as a Warehouse (BR48): a balance that is not zero, or a transfer that is not finished, keeps the outlet live.
        // The ledger and every transfer step take this row FOR SHARE, so none commits between this check and the update (D14).
        const balance = await tx.itemStockBalance.findFirst({
            where: { outlet_id: o.id, OR: [{ qty: { not: 0 } }, { reserved_qty: { not: 0 } }] },
            select: { id: true },
        });
        const openTransfer = balance ? null : await tx.stockTransfer.findFirst({
            where: {
                OR: [{ source_outlet_id: o.id }, { destination_outlet_id: o.id }],
                status: { notIn: ["COMPLETED", "CANCELLED"] },
            },
            select: { id: true },
        });
        if (balance || openTransfer) {
            throw new ConflictError("Outlet masih punya stok item atau transfer yang belum selesai", "OUTLET_ITEM_STOCK_EXISTS");
        }
        await tx.outlet.update({ where: { id: o.id }, data: { deleted_at: new Date(), updated_by: actorEmail } });
        return { deleted: true };
    });
};

export const restore = async (slug: string, actorEmail: string): Promise<{ restored: boolean }> => {
    const o = await prisma.outlet.findFirst({ where: { slug }, select: { id: true, deleted_at: true } });
    if (!o)            throw new NotFoundError("Outlet tidak ditemukan");
    if (!o.deleted_at) throw new BadRequestError("Outlet tidak di trash");
    try {
        await prisma.outlet.update({
            where: { id: o.id },
            data:  { deleted_at: null, updated_by: actorEmail },
        });
        return { restored: true };
    } catch (err) {
        if (isPrismaNotFoundError(err)) throw new NotFoundError("Outlet tidak ditemukan");
        throw err;
    }
};

export const clean = async (_actorEmail: string): Promise<{ deleted: number }> => {
    const count = await prisma.outlet.count({ where: { deleted_at: { not: null } } });
    if (count === 0) throw new BadRequestError("Tidak ada outlet di trash");
    // BR17: an outlet with any assignment row, active or ended, stays (Restrict FK; the rows are its history).
    // S7e (plan N4): an outlet with an outlet return receipt stays too (Restrict FK; the receipt is its history).
    // S7f (plan N4): so does an outlet with any item stock row: a balance, a movement, a condition document, or a transfer end.
    const res = await prisma.outlet.deleteMany({
        where: {
            deleted_at: { not: null },
            integration_stock_locations: { none: {} },
            item_stock_outlet_returns: { none: {} },
            item_stock_balances: { none: {} },
            item_stock_movements: { none: {} },
            item_stock_condition_documents: { none: {} },
            stock_transfers_as_source: { none: {} },
            stock_transfers_as_destination: { none: {} },
        },
    });
    return { deleted: res.count };
};
