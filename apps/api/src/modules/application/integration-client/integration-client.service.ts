import { Prisma, type IntegrationClientStatus } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import { BadRequestError, ConflictError, NotFoundError } from "../../../lib/errors.js";
import { generateIntegrationKey } from "../../../lib/integration-key.js";
import { bumpIntegrationAuthGeneration } from "../../../lib/integration-auth-registry.js";
import { isPrismaNotFoundError, isPrismaUniqueError } from "../../../lib/prisma-errors.js";
import { GetPagination } from "../../../lib/utils/pagination.js";
import type { PaginatedResponse } from "../../../types/index.js";
import {
    MAX_ACTIVE_INTEGRATION_KEYS, isIntegrationScope,
    type IntegrationApiKeyStatusDTO, type QueryIntegrationClientDTO, type RequestIntegrationApiKeyDTO,
    type RequestIntegrationClientDTO, type ResponseIntegrationApiKeyCreatedDTO, type ResponseIntegrationApiKeyDTO,
    type ResponseIntegrationClientDTO,
} from "./integration-client.schema.js";

const NOT_FOUND = "Client integrasi tidak ditemukan";
const KEY_NOT_FOUND = "API key tidak ditemukan";
const KEY_REVOKED = "API key sudah di-revoke";
const DUPLICATE_CODE = "Kode client sudah digunakan";
const KEY_PREFIX_ATTEMPTS = 3;

export type UpdateIntegrationClientInput = Partial<Omit<RequestIntegrationClientDTO, "code">>;

const CLIENT_INCLUDE = {
    api_keys: {
        orderBy: { created_at: "desc" },
        // key_hash sengaja tidak dipilih: response admin tidak pernah membutuhkannya.
        select: {
            key_prefix: true, label: true, expires_at: true, revoked_at: true, revoked_by: true,
            last_used_at: true, last_used_ip: true, created_by: true, created_at: true,
        },
    },
} satisfies Prisma.IntegrationClientInclude;
type ClientRow = Prisma.IntegrationClientGetPayload<{ include: typeof CLIENT_INCLUDE }>;
type KeyRow = ClientRow["api_keys"][number];

const keyStatus = (key: Pick<KeyRow, "revoked_at" | "expires_at">, now: Date): IntegrationApiKeyStatusDTO =>
    key.revoked_at ? "REVOKED" : key.expires_at && key.expires_at <= now ? "EXPIRED" : "ACTIVE";

const toKeyDTO = (key: KeyRow, now: Date): ResponseIntegrationApiKeyDTO => ({
    key_prefix: key.key_prefix, label: key.label, status: keyStatus(key, now),
    expires_at: key.expires_at, revoked_at: key.revoked_at, revoked_by: key.revoked_by,
    last_used_at: key.last_used_at, last_used_ip: key.last_used_ip, created_by: key.created_by, created_at: key.created_at,
});

const toClientDTO = (row: ClientRow): ResponseIntegrationClientDTO => {
    const now = new Date();
    const keys = row.api_keys.map((key) => toKeyDTO(key, now));
    const lastUsed = keys.reduce<Date | null>(
        (latest, key) => (key.last_used_at && (!latest || key.last_used_at > latest) ? key.last_used_at : latest), null);
    return {
        code: row.code, name: row.name, domain: row.domain, description: row.description,
        // Scope yang sudah dihapus dari registry disaring, bukan membuat response gagal parse di FE.
        scopes: row.scopes.filter(isIntegrationScope),
        status: row.status,
        active_key_count: keys.filter((key) => key.status === "ACTIVE").length,
        last_used_at: lastUsed,
        created_by: row.created_by, updated_by: row.updated_by, created_at: row.created_at, updated_at: row.updated_at,
        api_keys: keys,
    };
};

const blankToNull = (value: string | null | undefined): string | null | undefined =>
    value === undefined ? undefined : value === null || value.trim() === "" ? null : value.trim();

export const list = async (query: QueryIntegrationClientDTO): Promise<PaginatedResponse<ResponseIntegrationClientDTO, QueryIntegrationClientDTO>> => {
    const { skip, take } = GetPagination(Number(query.page ?? 1), Number(query.take ?? 25));
    const where: Prisma.IntegrationClientWhereInput = {
        ...(query.status ? { status: query.status } : {}),
        ...(query.search ? {
            OR: [
                { code: { contains: query.search, mode: "insensitive" } },
                { name: { contains: query.search, mode: "insensitive" } },
            ],
        } : {}),
    };
    const [rows, total] = await Promise.all([
        prisma.integrationClient.findMany({ where, include: CLIENT_INCLUDE, orderBy: { name: "asc" }, skip, take }),
        prisma.integrationClient.count({ where }),
    ]);
    return { items: rows.map(toClientDTO), total, page: Number(query.page ?? 1), take, query };
};

export const detail = async (code: string): Promise<ResponseIntegrationClientDTO> => {
    const row = await prisma.integrationClient.findUnique({ where: { code }, include: CLIENT_INCLUDE });
    if (!row) throw new NotFoundError(NOT_FOUND);
    return toClientDTO(row);
};

export const create = async (data: RequestIntegrationClientDTO, actorEmail: string): Promise<ResponseIntegrationClientDTO> => {
    try {
        const row = await prisma.integrationClient.create({
            data: {
                code: data.code, name: data.name.trim(), domain: blankToNull(data.domain) ?? null,
                description: blankToNull(data.description) ?? null, scopes: [...new Set(data.scopes)], created_by: actorEmail,
            },
            include: CLIENT_INCLUDE,
        });
        return toClientDTO(row);
    } catch (error) {
        if (isPrismaUniqueError(error)) throw new BadRequestError(DUPLICATE_CODE);
        throw error;
    }
};

export const update = async (code: string, data: UpdateIntegrationClientInput, actorEmail: string): Promise<ResponseIntegrationClientDTO> => {
    try {
        const row = await prisma.integrationClient.update({
            where: { code },
            data: {
                ...(data.name !== undefined ? { name: data.name.trim() } : {}),
                ...(data.domain !== undefined ? { domain: blankToNull(data.domain) } : {}),
                ...(data.description !== undefined ? { description: blankToNull(data.description) } : {}),
                ...(data.scopes !== undefined ? { scopes: [...new Set(data.scopes)] } : {}),
                updated_by: actorEmail,
            },
            include: CLIENT_INCLUDE,
        });
        // Setelah commit: registry generasi lama tidak dibaca lagi (spec §6.2).
        await bumpIntegrationAuthGeneration();
        return toClientDTO(row);
    } catch (error) {
        if (isPrismaNotFoundError(error)) throw new NotFoundError(NOT_FOUND);
        throw error;
    }
};

export const setStatus = async (code: string, status: IntegrationClientStatus, actorEmail: string): Promise<ResponseIntegrationClientDTO> => {
    try {
        const row = await prisma.integrationClient.update({ where: { code }, data: { status, updated_by: actorEmail }, include: CLIENT_INCLUDE });
        await bumpIntegrationAuthGeneration();
        return toClientDTO(row);
    } catch (error) {
        if (isPrismaNotFoundError(error)) throw new NotFoundError(NOT_FOUND);
        throw error;
    }
};

const insertKeyWithinCap = async (code: string, data: RequestIntegrationApiKeyDTO, actorEmail: string): Promise<ResponseIntegrationApiKeyCreatedDTO> => {
    const generated = generateIntegrationKey();
    const row = await prisma.$transaction(async (tx) => {
        // Row lock pada client menyerialkan pembuatan key paralel (TOCTOU kuota, spec §8).
        const locked = await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM integration_clients WHERE code = ${code} FOR UPDATE`;
        const client = locked[0];
        if (!client) throw new NotFoundError(NOT_FOUND);
        const now = new Date();
        const active = await tx.integrationApiKey.count({
            where: { client_id: client.id, revoked_at: null, OR: [{ expires_at: null }, { expires_at: { gt: now } }] },
        });
        if (active >= MAX_ACTIVE_INTEGRATION_KEYS) {
            throw new ConflictError(`Maksimal ${MAX_ACTIVE_INTEGRATION_KEYS} API key aktif per client; revoke key lama terlebih dahulu`, "INTEGRATION_KEY_LIMIT");
        }
        return tx.integrationApiKey.create({
            data: {
                client_id: client.id, key_prefix: generated.prefix, key_hash: generated.hash, label: data.label.trim(),
                expires_at: data.expires_at ? new Date(data.expires_at) : null, created_by: actorEmail,
            },
        });
    });
    // Setelah commit: registry dibangun ulang pada request berikutnya sehingga key baru langsung berlaku.
    await bumpIntegrationAuthGeneration();
    return { ...toKeyDTO(row, new Date()), api_key: generated.apiKey };
};

export const createKey = async (code: string, data: RequestIntegrationApiKeyDTO, actorEmail: string): Promise<ResponseIntegrationApiKeyCreatedDTO> => {
    for (let attempt = 1; ; attempt++) {
        try {
            return await insertKeyWithinCap(code, data, actorEmail);
        } catch (error) {
            // Tabrakan prefix acak (36^8) sangat jarang; ulangi dengan key baru.
            if (isPrismaUniqueError(error) && attempt < KEY_PREFIX_ATTEMPTS) continue;
            throw error;
        }
    }
};

export const revokeKey = async (code: string, prefix: string, actorEmail: string): Promise<ResponseIntegrationClientDTO> => {
    await prisma.$transaction(async (tx) => {
        const key = await tx.integrationApiKey.findFirst({
            where: { key_prefix: prefix, client: { code } },
            select: { id: true, revoked_at: true },
        });
        if (!key) throw new NotFoundError(KEY_NOT_FOUND);
        if (key.revoked_at) throw new ConflictError(KEY_REVOKED, "INTEGRATION_KEY_REVOKED");
        const result = await tx.integrationApiKey.updateMany({
            where: { id: key.id, revoked_at: null },
            data: { revoked_at: new Date(), revoked_by: actorEmail },
        });
        if (result.count === 0) throw new ConflictError(KEY_REVOKED, "INTEGRATION_KEY_REVOKED");
    });
    await bumpIntegrationAuthGeneration();
    return detail(code);
};
