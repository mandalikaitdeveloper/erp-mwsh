import { Prisma, type PurchaseChargeCategory } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { BadRequestError, ConflictError, NotFoundError, ValidationError } from "../../../../lib/errors.js";
import { isPrismaForeignKeyError, isPrismaNotFoundError, isPrismaUniqueError } from "../../../../lib/prisma-errors.js";
import { normalizeSlug } from "../../../../lib/utils/normalize-slug.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import type { PaginatedResponse } from "../../../../types/index.js";
import type { QueryChargeCategoryDTO, RequestChargeCategoryDTO, ResponseChargeCategoryDTO } from "./charge-category.schema.js";

const NOT_FOUND = "Jenis biaya tidak ditemukan";
const SYSTEM_LOCKED = "Jenis biaya sistem tidak dapat diubah atau dihapus";
// Keeps the PO picker (single page, take 500) complete without pagination; raise together with the picker's take.
export const ACTIVE_CHARGE_CATEGORY_LIMIT = 200;
// Transaction-scoped advisory lock: under READ COMMITTED two writers could both count 199 and both insert.
const CAPACITY_LOCK_NAMESPACE = "master:charge-category:capacity";

const acquireCapacityLock = async (client: Prisma.TransactionClient): Promise<void> => {
    await client.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${CAPACITY_LOCK_NAMESPACE}))`;
};
// Caller must already hold acquireCapacityLock in the same transaction (idempotent: xact locks are reentrant).
const assertActiveCapacity = async (client: Prisma.TransactionClient): Promise<void> => {
    await acquireCapacityLock(client);
    const active = await client.purchaseChargeCategory.count({ where: { is_active: true } });
    if (active >= ACTIVE_CHARGE_CATEGORY_LIMIT) {
        throw new ConflictError(`Batas ${ACTIVE_CHARGE_CATEGORY_LIMIT} jenis biaya aktif tercapai; nonaktifkan yang tidak dipakai`, "CHARGE_CATEGORY_LIMIT");
    }
};

const DUPLICATE_NAME = "Nama jenis biaya sudah digunakan";
// The unique index is case-sensitive; "Freight" and "freight" would read as one category to Accounting.
// Callers hold the capacity lock, so this check and the write are serialized.
const assertNameAvailable = async (client: Prisma.TransactionClient, name: string, excludedId?: number): Promise<void> => {
    const clash = await client.purchaseChargeCategory.findFirst({
        where: { name: { equals: name, mode: "insensitive" }, ...(excludedId !== undefined && { NOT: { id: excludedId } }) },
        select: { id: true },
    });
    if (clash) throw new BadRequestError(DUPLICATE_NAME);
};

// po-discount BR1 on the resolved row: a discount lowers the supplier payable, so only the supplier bills it.
// The shared schema refuses it on create; a partial PUT is checked here on the merged row (AC9). The DB CHECK is the backstop.
const assertDiscountBilledBySupplier = (row: Pick<PurchaseChargeCategory, "treatment" | "billed_by">): void => {
    if (row.treatment === "DISCOUNT" && row.billed_by !== "SUPPLIER") {
        throw new ValidationError("Diskon hanya bisa ditagih oleh Supplier", [{ path: ["billed_by"], message: "Diskon hanya bisa ditagih oleh Supplier" }]);
    }
};

const mapResponse =(row: PurchaseChargeCategory): ResponseChargeCategoryDTO => ({
    id: row.id, slug: row.slug, name: row.name, treatment: row.treatment, billed_by: row.billed_by,
    default_charge_type: row.default_charge_type, default_percent_value: row.default_percent_value?.toNumber() ?? null,
    is_active: row.is_active, is_system: row.is_system, created_at: row.created_at, updated_at: row.updated_at,
});

const generateUniqueSlug = async (client: Prisma.TransactionClient, name: string, excludedId?: number): Promise<string> => {
    const base = normalizeSlug(name);
    if (!base) throw new BadRequestError("Nama jenis biaya harus menghasilkan slug yang valid");
    let slug = base;
    let counter = 2;
    while (await client.purchaseChargeCategory.findFirst({ where: { slug, ...(excludedId !== undefined && { NOT: { id: excludedId } }) }, select: { id: true } })) {
        if (counter > 100) throw new BadRequestError("Gagal generate slug unik — terlalu banyak duplikasi");
        slug = `${base}-${counter++}`;
    }
    return slug;
};

export const list = async (query: QueryChargeCategoryDTO): Promise<PaginatedResponse<ResponseChargeCategoryDTO, QueryChargeCategoryDTO>> => {
    const { skip, take } = GetPagination(Number(query.page ?? 1), Number(query.take ?? 20));
    const where: Prisma.PurchaseChargeCategoryWhereInput = {
        ...(query.search ? { name: { contains: query.search, mode: "insensitive" } } : {}),
        ...(query.is_active === undefined ? {} : { is_active: query.is_active }),
    };
    const sortBy = query.sortBy ?? "name";
    const sortOrder = query.sortOrder === "desc" ? "desc" : "asc";
    const [items, total] = await Promise.all([
        prisma.purchaseChargeCategory.findMany({ where, orderBy: [{ [sortBy]: sortOrder }, { slug: "asc" }], skip, take }),
        prisma.purchaseChargeCategory.count({ where }),
    ]);
    return { items: items.map(mapResponse), total, page: Number(query.page ?? 1), take, query };
};

export const detail = async (id: number): Promise<ResponseChargeCategoryDTO> => {
    const row = await prisma.purchaseChargeCategory.findUnique({ where: { id } });
    if (!row) throw new NotFoundError(NOT_FOUND);
    return mapResponse(row);
};

const percentValue = (value: number | null | undefined): Prisma.Decimal | null =>
    value === null || value === undefined ? null : new Prisma.Decimal(value);

export const create = async (data: RequestChargeCategoryDTO, _actorEmail: string): Promise<ResponseChargeCategoryDTO> => {
    assertDiscountBilledBySupplier(data);
    try {
        const row = await prisma.$transaction(async (tx) => {
            await acquireCapacityLock(tx);
            if (data.is_active ?? true) await assertActiveCapacity(tx);
            const name = data.name.trim();
            await assertNameAvailable(tx, name);
            const slug = await generateUniqueSlug(tx, name);
            return tx.purchaseChargeCategory.create({ data: {
                name, slug, treatment: data.treatment, billed_by: data.billed_by,
                default_charge_type: data.default_charge_type ?? null,
                default_percent_value: percentValue(data.default_percent_value),
                is_active: data.is_active ?? true,
            } });
        });
        return mapResponse(row);
    } catch (error) {
        if (error instanceof ConflictError || error instanceof BadRequestError) throw error;
        if (isPrismaUniqueError(error)) throw new BadRequestError(DUPLICATE_NAME);
        throw error;
    }
};

export const update = async (id: number, data: Partial<RequestChargeCategoryDTO>, _actorEmail: string): Promise<ResponseChargeCategoryDTO> => {
    try {
        const row = await prisma.$transaction(async (tx) => {
            // Lock before reading: a concurrent deactivate+create must not let a stale snapshot re-activate this row.
            await acquireCapacityLock(tx);
            const existing = await tx.purchaseChargeCategory.findUnique({ where: { id } });
            if (!existing) throw new NotFoundError(NOT_FOUND);
            const identityTouched = (data.name !== undefined && data.name.trim() !== existing.name)
                || (data.treatment !== undefined && data.treatment !== existing.treatment)
                || (data.billed_by !== undefined && data.billed_by !== existing.billed_by);
            if (existing.is_system && identityTouched) throw new ConflictError(SYSTEM_LOCKED, "CHARGE_CATEGORY_SYSTEM");
            if (data.is_active === true && !existing.is_active) await assertActiveCapacity(tx);
            const name = data.name?.trim() ?? existing.name;
            if (name !== existing.name) await assertNameAvailable(tx, name, id);
            const slug = data.name === undefined || name === existing.name ? existing.slug : await generateUniqueSlug(tx, name, id);
            const defaultType = data.default_charge_type === undefined ? existing.default_charge_type : data.default_charge_type;
            const defaultPercent = data.default_percent_value === undefined ? existing.default_percent_value : percentValue(data.default_percent_value);
            // The PUT body is validated by the base schema (no refine); enforce the percent/type rule on the merged result.
            if (defaultPercent !== null && defaultType !== "PERCENT") {
                throw new ValidationError("Persentase default hanya untuk tipe Persentase", [{ path: ["default_percent_value"], message: "Persentase default hanya untuk tipe Persentase" }]);
            }
            const treatment = data.treatment ?? existing.treatment;
            const billedBy = data.billed_by ?? existing.billed_by;
            assertDiscountBilledBySupplier({ treatment, billed_by: billedBy });
            return tx.purchaseChargeCategory.update({ where: { id }, data: {
                name, slug, treatment, billed_by: billedBy,
                default_charge_type: defaultType,
                default_percent_value: defaultPercent,
                // Never rewrite is_active from the snapshot: only an explicit value changes it.
                ...(data.is_active === undefined ? {} : { is_active: data.is_active }),
            } });
        });
        return mapResponse(row);
    } catch (error) {
        if (error instanceof NotFoundError || error instanceof ConflictError || error instanceof ValidationError || error instanceof BadRequestError) throw error;
        if (isPrismaNotFoundError(error)) throw new NotFoundError(NOT_FOUND);
        if (isPrismaUniqueError(error)) throw new BadRequestError(DUPLICATE_NAME);
        throw error;
    }
};

export const remove = async (id: number, _actorEmail: string): Promise<{ deleted: number }> => {
    try {
        return await prisma.$transaction(async (tx) => {
            await acquireCapacityLock(tx); // same serialization point as create/update
            const row = await tx.purchaseChargeCategory.findUnique({ where: { id }, select: { id: true, is_system: true, _count: { select: { charges: true } } } });
            if (!row) throw new NotFoundError(NOT_FOUND);
            if (row.is_system) throw new ConflictError(SYSTEM_LOCKED, "CHARGE_CATEGORY_SYSTEM");
            if (row._count.charges > 0) throw new ConflictError("Jenis biaya masih dipakai oleh Purchase Order; nonaktifkan saja", "CHARGE_CATEGORY_IN_USE");
            await tx.purchaseChargeCategory.delete({ where: { id } });
            return { deleted: 1 };
        });
    } catch (error) {
        if (error instanceof NotFoundError || error instanceof ConflictError) throw error;
        if (isPrismaNotFoundError(error)) throw new NotFoundError(NOT_FOUND);
        // FK Restrict is the last line of defence if a charge lands between the count and the delete.
        if (isPrismaForeignKeyError(error)) throw new ConflictError("Jenis biaya masih dipakai oleh Purchase Order; nonaktifkan saja", "CHARGE_CATEGORY_IN_USE");
        throw error;
    }
};
