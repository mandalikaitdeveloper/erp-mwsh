import { Prisma } from "@prisma/client";
import prisma from "../../../../../config/prisma.js";
import { GetPagination } from "../../../../../lib/utils/pagination.js";
import { NotFoundError, BadRequestError, ConflictError } from "../../../../../lib/errors.js";
import { isPrismaForeignKeyError, isPrismaUniqueError, isPrismaNotFoundError } from "../../../../../lib/prisma-errors.js";
import type { PaginatedResponse } from "../../../../../types/index.js";
import type {
    RequestIssuanceChannelDTO,
    ResponseIssuanceChannelDTO,
    QueryIssuanceChannelDTO,
} from "./channel.schema.js";

const mapResponse = (channel: { id: number; code: string; name: string; is_active: boolean; created_at: Date }): ResponseIssuanceChannelDTO => ({
    id: channel.id,
    code: channel.code,
    name: channel.name,
    is_active: channel.is_active,
    created_at: channel.created_at,
});

export const list = async (
    query: QueryIssuanceChannelDTO,
): Promise<PaginatedResponse<ResponseIssuanceChannelDTO, QueryIssuanceChannelDTO>> => {
    const page = Number(query.page ?? 1);
    const { skip, take } = GetPagination(page, Number(query.take ?? 20));

    const where: Prisma.IssuanceChannelWhereInput | undefined = typeof query.is_active === "boolean" ? { is_active: query.is_active } : undefined;

    const [items, total] = await Promise.all([
        prisma.issuanceChannel.findMany({
            where,
            orderBy: { code: "asc" },
            skip,
            take,
        }),
        prisma.issuanceChannel.count({ where }),
    ]);

    return {
        items: items.map(mapResponse),
        total,
        page,
        take,
        query,
    };
};

export const detail = async (id: number): Promise<ResponseIssuanceChannelDTO> => {
    const channel = await prisma.issuanceChannel.findUnique({ where: { id } });
    if (!channel) throw new NotFoundError("Channel tidak ditemukan");
    return mapResponse(channel);
};

export const create = async (
    data: RequestIssuanceChannelDTO,
    actorEmail: string,
): Promise<ResponseIssuanceChannelDTO> => {
    try {
        const channel = await prisma.issuanceChannel.create({
            data: {
                code: data.code,
                name: data.name,
                is_active: data.is_active ?? true,
                created_by: actorEmail,
                updated_by: actorEmail,
            },
        });
        return mapResponse(channel);
    } catch (err) {
        if (isPrismaUniqueError(err)) throw new BadRequestError("Kode channel sudah digunakan");
        throw err;
    }
};

export const update = async (
    id: number,
    data: Partial<RequestIssuanceChannelDTO>,
    actorEmail: string,
): Promise<ResponseIssuanceChannelDTO> => {
    if (data.code !== undefined) {
        throw new BadRequestError("Kode channel tidak dapat diubah", "CHANNEL_CODE_IMMUTABLE");
    }
    try {
        const channel = await prisma.issuanceChannel.update({
            where: { id },
            data: {
                ...(data.name !== undefined && { name: data.name }),
                ...(data.is_active !== undefined && { is_active: data.is_active }),
                updated_by: actorEmail,
            },
        });
        return mapResponse(channel);
    } catch (err) {
        if (isPrismaNotFoundError(err)) throw new NotFoundError("Channel tidak ditemukan");
        if (isPrismaUniqueError(err)) throw new BadRequestError("Kode channel sudah digunakan");
        throw err;
    }
};

export const deleteChannel = async (id: number): Promise<void> => {
    try {
        await prisma.issuanceChannel.delete({ where: { id } });
    } catch (error) {
        if (isPrismaNotFoundError(error)) throw new NotFoundError("Channel tidak ditemukan");
        if (isPrismaForeignKeyError(error)) {
            throw new ConflictError(
                "Channel tidak dapat dihapus karena masih memiliki data pengeluaran",
                "CHANNEL_HAS_ISSUANCES",
            );
        }
        throw error;
    }
};
