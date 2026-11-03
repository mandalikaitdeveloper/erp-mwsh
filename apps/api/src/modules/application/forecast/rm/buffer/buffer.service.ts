import type { Prisma } from "@prisma/client";
import prisma from "../../../../../config/prisma.js";
import { ConflictError, NotFoundError } from "../../../../../lib/errors.js";
import { isPrismaNotFoundError, isPrismaUniqueError, isPrismaUniqueErrorOn } from "../../../../../lib/prisma-errors.js";
import { GetPagination } from "../../../../../lib/utils/pagination.js";
import type { PaginatedResponse } from "../../../../../types/index.js";
import type {
    QueryRmForecastBufferDTO,
    RequestRmForecastBufferDTO,
    RequestUpdateRmForecastBufferDTO,
    ResponseActiveRmForecastBufferDTO,
    ResponseRmForecastBufferDTO,
} from "./buffer.schema.js";

const MAX_BUFFERS = 100;

const BUFFER_SELECT = {
    id: true,
    name: true,
    percentage: true,
    is_active: true,
    created_by: true,
    updated_by: true,
    created_at: true,
    updated_at: true,
} satisfies Prisma.RmForecastBufferSelect;

type BufferRow = Prisma.RmForecastBufferGetPayload<{ select: typeof BUFFER_SELECT }>;

const toResponse = (row: BufferRow): ResponseRmForecastBufferDTO => ({
    ...row,
    percentage: row.percentage.toNumber(),
});

/** BR1: trimmed, spaces collapsed, lower case. The client never sends it. */
const toNameKey = (name: string): string => name.trim().replace(/\s+/g, " ").toLowerCase();

const nameTaken = () => new ConflictError("Nama buffer sudah dipakai", "CONFLICT", [{ path: ["name"], message: "Nama buffer sudah dipakai" }]);
const activeChanged = () => new ConflictError("Buffer aktif berubah, muat ulang");
const notFound = () => new NotFoundError("Buffer tidak ditemukan");

/**
 * P2002 on name_key is a taken name; on the one-active partial index it is a lost activation race (BR3).
 * Any other P2002 is not ours to explain: return the original error.
 */
function conflictFor(error: unknown): unknown {
    if (isPrismaUniqueErrorOn(error, "name_key")) return nameTaken();
    if (isPrismaUniqueErrorOn(error, "is_active")) return activeChanged();
    return error;
}

export const list = async (query: QueryRmForecastBufferDTO): Promise<PaginatedResponse<ResponseRmForecastBufferDTO, QueryRmForecastBufferDTO>> => {
    const page = query.page ?? 1;
    const { skip, take } = GetPagination(page, query.take ?? 20);
    const search = query.search?.trim();
    const where: Prisma.RmForecastBufferWhereInput = {
        ...(search ? { name: { contains: search, mode: "insensitive" } } : {}),
        ...(query.is_active === undefined ? {} : { is_active: query.is_active }),
    };
    const [total, rows] = await Promise.all([
        prisma.rmForecastBuffer.count({ where }),
        prisma.rmForecastBuffer.findMany({
            where,
            orderBy: [{ is_active: "desc" }, { name: "asc" }, { id: "asc" }],
            skip,
            take,
            select: BUFFER_SELECT,
        }),
    ]);
    return { items: rows.map(toResponse), total, page, take, query };
};

export const active = async (): Promise<ResponseActiveRmForecastBufferDTO> => {
    const row = await prisma.rmForecastBuffer.findFirst({ where: { is_active: true }, select: BUFFER_SELECT });
    return row ? toResponse(row) : null;
};

export const create = async (body: RequestRmForecastBufferDTO, actorEmail: string): Promise<ResponseRmForecastBufferDTO> => {
    try {
        const row = await prisma.$transaction(async (tx) => {
            await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('rm_forecast_buffers_cap'))`;
            if ((await tx.rmForecastBuffer.count()) >= MAX_BUFFERS) throw new ConflictError(`Jumlah buffer sudah mencapai batas ${MAX_BUFFERS}`);
            if (body.is_active) await tx.rmForecastBuffer.updateMany({ where: { is_active: true }, data: { is_active: false, updated_by: actorEmail } });
            return tx.rmForecastBuffer.create({
                data: {
                    name: body.name,
                    name_key: toNameKey(body.name),
                    percentage: body.percentage,
                    is_active: body.is_active ?? false,
                    created_by: actorEmail,
                    updated_by: actorEmail,
                },
                select: BUFFER_SELECT,
            });
        });
        return toResponse(row);
    } catch (error) {
        if (isPrismaUniqueError(error)) throw conflictFor(error);
        throw error;
    }
};

export const update = async (id: number, body: RequestUpdateRmForecastBufferDTO, actorEmail: string): Promise<ResponseRmForecastBufferDTO> => {
    try {
        const row = await prisma.$transaction(async (tx) => {
            if (body.is_active === true) {
                await tx.rmForecastBuffer.updateMany({ where: { is_active: true, id: { not: id } }, data: { is_active: false, updated_by: actorEmail } });
            }
            return tx.rmForecastBuffer.update({
                where: { id },
                data: {
                    ...(body.name === undefined ? {} : { name: body.name, name_key: toNameKey(body.name) }),
                    ...(body.percentage === undefined ? {} : { percentage: body.percentage }),
                    ...(body.is_active === undefined ? {} : { is_active: body.is_active }),
                    updated_by: actorEmail,
                },
                select: BUFFER_SELECT,
            });
        });
        return toResponse(row);
    } catch (error) {
        if (isPrismaNotFoundError(error)) throw notFound();
        if (isPrismaUniqueError(error)) throw conflictFor(error);
        throw error;
    }
};

export const remove = async (id: number): Promise<{ id: number; name: string }> => {
    try {
        return await prisma.rmForecastBuffer.delete({ where: { id }, select: { id: true, name: true } });
    } catch (error) {
        if (isPrismaNotFoundError(error)) throw notFound();
        throw error;
    }
};
