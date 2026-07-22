import prisma from "../../../../../../config/prisma.js";
import { GetPagination } from "../../../../../../lib/utils/pagination.js";
import { NotFoundError, BadRequestError } from "../../../../../../lib/errors.js";
import { isPrismaForeignKeyError, isPrismaUniqueError, isPrismaNotFoundError } from "../../../../../../lib/prisma-errors.js";
import type { PaginatedResponse } from "../../../../../../types/index.js";
import type { RequestChannelDTO, ResponseChannelDTO, QueryChannelDTO } from "./channel.schema.js";

const mapResponse = (ch: { id: number; code: string; name: string; is_active: boolean; created_at: Date }): ResponseChannelDTO => ({
    id: ch.id,
    code: ch.code,
    name: ch.name,
    is_active: ch.is_active,
    created_at: ch.created_at,
});

export const list = async (
    query: QueryChannelDTO,
): Promise<PaginatedResponse<ResponseChannelDTO, QueryChannelDTO>> => {
    const { skip, take } = GetPagination(1, 100);

    const where = query.is_active !== undefined ? { is_active: query.is_active } : undefined;

    const [items, total] = await Promise.all([
        prisma.fGIssuanceChannel.findMany({
            where,
            orderBy: { code: "asc" },
            skip,
            take,
        }),
        prisma.fGIssuanceChannel.count({ where }),
    ]);

    return {
        items: items.map(mapResponse),
        total,
        page: 1,
        take,
        query,
    };
};

export const detail = async (id: number): Promise<ResponseChannelDTO> => {
    const ch = await prisma.fGIssuanceChannel.findUnique({ where: { id } });
    if (!ch) throw new NotFoundError("Channel tidak ditemukan");
    return mapResponse(ch);
};

export const create = async (
    data: RequestChannelDTO,
    actorEmail: string,
): Promise<ResponseChannelDTO> => {
    try {
        const ch = await prisma.fGIssuanceChannel.create({
            data: {
                code: data.code,
                name: data.name,
                is_active: data.is_active ?? true,
                created_by: actorEmail,
                updated_by: actorEmail,
            },
        });
        return mapResponse(ch);
    } catch (err) {
        if (isPrismaUniqueError(err)) throw new BadRequestError("Kode channel sudah digunakan");
        throw err;
    }
};

export const update = async (
    id: number,
    data: Partial<RequestChannelDTO>,
    actorEmail: string,
): Promise<ResponseChannelDTO> => {
    if (data.code !== undefined) {
        throw new BadRequestError("Kode channel tidak dapat diubah", "CHANNEL_CODE_IMMUTABLE");
    }
    try {
        const ch = await prisma.fGIssuanceChannel.update({
            where: { id },
            data: {
                ...(data.name !== undefined && { name: data.name }),
                ...(data.is_active !== undefined && { is_active: data.is_active }),
                updated_by: actorEmail,
            },
        });
        return mapResponse(ch);
    } catch (err) {
        if (isPrismaNotFoundError(err)) throw new NotFoundError("Channel tidak ditemukan");
        if (isPrismaUniqueError(err)) throw new BadRequestError("Kode channel sudah digunakan");
        throw err;
    }
};

export const deleteChannel = async (id: number): Promise<void> => {
    const ch = await prisma.fGIssuanceChannel.findUnique({ where: { id } });
    if (!ch) throw new NotFoundError("Channel tidak ditemukan");

    const refCount = await prisma.fGIssuance.count({ where: { channel_id: id } });
    if (refCount > 0) throw new BadRequestError("Channel masih memiliki data pengeluaran FG");

    try {
        await prisma.fGIssuanceChannel.delete({ where: { id } });
    } catch (error) {
        if (isPrismaForeignKeyError(error)) {
            throw new BadRequestError("Channel masih memiliki data pengeluaran FG");
        }
        throw error;
    }
};
