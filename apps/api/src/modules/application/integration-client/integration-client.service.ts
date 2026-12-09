import { Prisma, type IntegrationClientStatus } from "@prisma/client";
import { isReservedSsoClientCode, ssoAccessKeyOf } from "@erp/shared/rbac/satellite";
import prisma from "../../../config/prisma.js";
import { env } from "../../../config/env.js";
import { BadRequestError, ConflictError, NotFoundError, ValidationError } from "../../../lib/errors.js";
import { generateIntegrationKey, generateSsoSecret } from "../../../lib/integration-key.js";
import { bumpIntegrationAuthGeneration } from "../../../lib/integration-auth-registry.js";
import { isPrismaNotFoundError, isPrismaUniqueError, isPrismaUniqueErrorOn } from "../../../lib/prisma-errors.js";
import { GetPagination } from "../../../lib/utils/pagination.js";
import type { PaginatedResponse } from "../../../types/index.js";
import {
    MAX_ACTIVE_INTEGRATION_KEYS, MAX_ACTIVE_INTEGRATION_SSO_SECRETS, isIntegrationScope,
    type IntegrationApiKeyStatusDTO, type QueryIntegrationClientDTO, type QueryIntegrationStockLocationOptionDTO,
    type RequestIntegrationApiKeyDTO, type RequestIntegrationClientDTO, type ResponseIntegrationApiKeyCreatedDTO,
    type ResponseIntegrationApiKeyDTO, type ResponseIntegrationClientDTO, type ResponseIntegrationClientDetailDTO,
    type RequestIntegrationSsoSecretDTO, type RequestIntegrationSsoSettingsDTO, type ResponseIntegrationSsoSecretCreatedDTO,
    type ResponseIntegrationSsoSecretDTO, type ResponseIntegrationStockLocationOptionDTO, type ResponseIntegrationStockOutletDTO,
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
    sso_secrets: {
        orderBy: { created_at: "desc" },
        // secret_hash is never selected: the admin response never needs it.
        select: {
            secret_prefix: true, label: true, revoked_at: true, revoked_by: true,
            last_used_at: true, created_by: true, created_at: true,
        },
    },
} satisfies Prisma.IntegrationClientInclude;
type ClientRow = Prisma.IntegrationClientGetPayload<{ include: typeof CLIENT_INCLUDE }>;
type KeyRow = ClientRow["api_keys"][number];
type SsoSecretRow = ClientRow["sso_secrets"][number];

const keyStatus = (key: Pick<KeyRow, "revoked_at" | "expires_at">, now: Date): IntegrationApiKeyStatusDTO =>
    key.revoked_at ? "REVOKED" : key.expires_at && key.expires_at <= now ? "EXPIRED" : "ACTIVE";

const toKeyDTO = (key: KeyRow, now: Date): ResponseIntegrationApiKeyDTO => ({
    key_prefix: key.key_prefix, label: key.label, status: keyStatus(key, now),
    expires_at: key.expires_at, revoked_at: key.revoked_at, revoked_by: key.revoked_by,
    last_used_at: key.last_used_at, last_used_ip: key.last_used_ip, created_by: key.created_by, created_at: key.created_at,
});

const toSsoSecretDTO = (secret: SsoSecretRow): ResponseIntegrationSsoSecretDTO => ({
    secret_prefix: secret.secret_prefix, label: secret.label, status: secret.revoked_at ? "REVOKED" : "ACTIVE",
    revoked_at: secret.revoked_at, revoked_by: secret.revoked_by, last_used_at: secret.last_used_at,
    created_by: secret.created_by, created_at: secret.created_at,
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

// Outlets of a client (docs/modules/integration/stock-document BR5, flow.md → Plan 2: outlets of a client).
const STOCK_WRITE_SCOPE = "integration:stock:write";
const OUTLET_SELECT = { code: true, name: true } satisfies Prisma.OutletSelect;
type OutletChanges = { added: string[]; removed: string[] };
export type IntegrationClientSaveResult = { client: ResponseIntegrationClientDetailDTO; outlets: OutletChanges };

const byCode = (left: { code: string }, right: { code: string }) => left.code.localeCompare(right.code);

async function activeStockOutlets(db: Prisma.TransactionClient, clientId: string): Promise<ResponseIntegrationStockOutletDTO[]> {
    const rows = await db.integrationStockLocation.findMany({
        where: { client_id: clientId, removed_at: null },
        select: { outlet: { select: OUTLET_SELECT } },
    });
    return rows.map((row) => row.outlet).sort(byCode);
}

/**
 * Sets the outlets of one client inside the caller's transaction. The caller locked the client row.
 * Order (flow.md → Lock order): changed outlet rows FOR UPDATE in id order, then the checks, then the writes.
 */
async function applyStockOutlets(
    tx: Prisma.TransactionClient,
    clientId: string,
    scopes: string[],
    requestedCodes: string[] | undefined,
    actorEmail: string,
): Promise<OutletChanges> {
    const hasScope = scopes.includes(STOCK_WRITE_SCOPE);
    if (!hasScope && requestedCodes && requestedCodes.length > 0) {
        throw new ValidationError("Validasi gagal", [
            { code: "custom", path: ["stock_outlet_codes"], message: "Outlet stok butuh scope Dokumen stok (tulis)" },
        ]);
    }
    const current = await tx.integrationStockLocation.findMany({
        where: { client_id: clientId, removed_at: null },
        select: { outlet_id: true, outlet: { select: { code: true } } },
    });
    const currentCodes = current.map((row) => row.outlet.code);
    const desiredCodes = !hasScope ? [] : requestedCodes ?? currentCodes;

    const desired = desiredCodes.length > 0
        ? await tx.outlet.findMany({ where: { code: { in: desiredCodes } }, select: { id: true, code: true } })
        : [];
    const unknown = desiredCodes.filter((code) => !desired.some((outlet) => outlet.code === code));
    if (unknown.length > 0) throw new NotFoundError(`Outlet tidak ditemukan: ${unknown.slice(0, 5).join(", ")}`);

    const currentIds = new Set(current.map((row) => row.outlet_id));
    const desiredIds = new Set(desired.map((outlet) => outlet.id));
    const addedIds = [...desiredIds].filter((id) => !currentIds.has(id));
    const removedIds = [...currentIds].filter((id) => !desiredIds.has(id));
    if (addedIds.length === 0 && removedIds.length === 0) return { added: [], removed: [] };

    const locked = await tx.$queryRaw<Array<{ id: string; code: string; deleted_at: Date | null }>>`
        SELECT id, code, deleted_at FROM outlets WHERE id IN (${Prisma.join([...addedIds, ...removedIds])}) ORDER BY id FOR UPDATE
    `;
    const codeById = new Map(locked.map((row) => [row.id, row.code]));
    // Between the read above and this lock, outlet clean may delete a trashed outlet (the lock skips its row)
    // or an outlet update may change its code (BR20). Either way the requested code no longer names that outlet.
    const desiredCodeById = new Map(desired.map((outlet) => [outlet.id, outlet.code]));
    const gone = addedIds.filter((id) => codeById.get(id) !== desiredCodeById.get(id));
    if (gone.length > 0) {
        throw new NotFoundError(`Outlet tidak ditemukan: ${gone.map((id) => desiredCodeById.get(id)).slice(0, 5).join(", ")}`);
    }
    const trashed = locked.filter((row) => addedIds.includes(row.id) && row.deleted_at !== null);
    if (trashed.length > 0) throw new NotFoundError(`Outlet sudah dihapus: ${trashed.map((row) => row.code).slice(0, 5).join(", ")}`);

    if (addedIds.length > 0) {
        // Read after the lock: a save of another client that holds one of these rows has committed or waits.
        const taken = await tx.integrationStockLocation.findMany({
            where: { outlet_id: { in: addedIds }, removed_at: null, client_id: { not: clientId } },
            select: { outlet: { select: { code: true } } },
        });
        if (taken.length > 0) {
            throw new ConflictError(
                `Outlet sudah dipakai client lain: ${taken.map((row) => row.outlet.code).sort().slice(0, 5).join(", ")}`,
                "STOCK_LOCATION_ALREADY_ASSIGNED",
            );
        }
    }

    const now = new Date();
    if (removedIds.length > 0) {
        await tx.integrationStockLocation.updateMany({
            where: { client_id: clientId, outlet_id: { in: removedIds }, removed_at: null },
            data: { removed_at: now, removed_by: actorEmail },
        });
    }
    if (addedIds.length > 0) {
        await tx.integrationStockLocation.createMany({
            data: addedIds.map((outletId) => ({ client_id: clientId, outlet_id: outletId, created_by: actorEmail, created_at: now })),
        });
    }
    const codes = (ids: string[]) => ids.map((id) => codeById.get(id)!).sort();
    return { added: codes(addedIds), removed: codes(removedIds) };
}

const toClientDetailDTO = async (db: Prisma.TransactionClient, row: ClientRow): Promise<ResponseIntegrationClientDetailDTO> => ({
    ...toClientDTO(row),
    stock_outlets: await activeStockOutlets(db, row.id),
    sso_enabled: row.sso_enabled,
    sso_access_permission: row.sso_access_permission,
    sso_redirect_uris: row.sso_redirect_uris,
    sso_backchannel_logout_uri: row.sso_backchannel_logout_uri,
    sso_launch_url: row.sso_launch_url,
    sso_secrets: row.sso_secrets.map(toSsoSecretDTO),
});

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
        prisma.integrationClient.findMany({ where, include: CLIENT_INCLUDE, orderBy: [{ name: "asc" }, { code: "asc" }], skip, take }),
        prisma.integrationClient.count({ where }),
    ]);
    return { items: rows.map(toClientDTO), total, page: Number(query.page ?? 1), take, query };
};

export const detail = async (code: string): Promise<ResponseIntegrationClientDetailDTO> => {
    const row = await prisma.integrationClient.findUnique({ where: { code }, include: CLIENT_INCLUDE });
    if (!row) throw new NotFoundError(NOT_FOUND);
    return toClientDetailDTO(prisma, row);
};

export const create = async (data: RequestIntegrationClientDTO, actorEmail: string): Promise<IntegrationClientSaveResult> => {
    const scopes = [...new Set(data.scopes)];
    try {
        return await prisma.$transaction(async (tx) => {
            const row = await tx.integrationClient.create({
                data: {
                    code: data.code, name: data.name.trim(), domain: blankToNull(data.domain) ?? null,
                    description: blankToNull(data.description) ?? null, scopes, created_by: actorEmail,
                },
                include: CLIENT_INCLUDE,
            });
            const outlets = await applyStockOutlets(tx, row.id, scopes, data.stock_outlet_codes, actorEmail);
            return { client: await toClientDetailDTO(tx, row), outlets };
        });
    } catch (error) {
        if (isPrismaUniqueErrorOn(error, "code")) throw new BadRequestError(DUPLICATE_CODE);
        if (isPrismaUniqueErrorOn(error, "outlet_id")) throw new ConflictError("Outlet sudah dipakai client lain", "STOCK_LOCATION_ALREADY_ASSIGNED");
        throw error;
    }
};

export const update = async (code: string, data: UpdateIntegrationClientInput, actorEmail: string): Promise<IntegrationClientSaveResult> => {
    try {
        const result = await prisma.$transaction(async (tx) => {
            // Saves of one client run one after another; a document header FK check (KEY SHARE) is not blocked.
            const [locked] = await tx.$queryRaw<Array<{ id: string; scopes: string[] }>>`
                SELECT id, scopes FROM integration_clients WHERE code = ${code} FOR NO KEY UPDATE
            `;
            if (!locked) throw new NotFoundError(NOT_FOUND);
            const scopes = data.scopes !== undefined ? [...new Set(data.scopes)] : locked.scopes;
            const outlets = await applyStockOutlets(tx, locked.id, scopes, data.stock_outlet_codes, actorEmail);
            const row = await tx.integrationClient.update({
                where: { id: locked.id },
                data: {
                    ...(data.name !== undefined ? { name: data.name.trim() } : {}),
                    ...(data.domain !== undefined ? { domain: blankToNull(data.domain) } : {}),
                    ...(data.description !== undefined ? { description: blankToNull(data.description) } : {}),
                    ...(data.scopes !== undefined ? { scopes } : {}),
                    updated_by: actorEmail,
                },
                include: CLIENT_INCLUDE,
            });
            return { client: await toClientDetailDTO(tx, row), outlets };
        });
        // Setelah commit: registry generasi lama tidak dibaca lagi (spec §6.2).
        await bumpIntegrationAuthGeneration();
        return result;
    } catch (error) {
        if (isPrismaNotFoundError(error)) throw new NotFoundError(NOT_FOUND);
        if (isPrismaUniqueErrorOn(error, "outlet_id")) throw new ConflictError("Outlet sudah dipakai client lain", "STOCK_LOCATION_ALREADY_ASSIGNED");
        throw error;
    }
};

// Outlet picker: outlets not in trash with the client that holds each one (null = free), ordered by code then id.
export const stockLocationOptions = async (
    query: QueryIntegrationStockLocationOptionDTO,
): Promise<PaginatedResponse<ResponseIntegrationStockLocationOptionDTO, QueryIntegrationStockLocationOptionDTO>> => {
    const { skip, take } = GetPagination(query.page, query.take);
    const where: Prisma.OutletWhereInput = {
        deleted_at: null,
        ...(query.search ? {
            OR: [
                { code: { contains: query.search, mode: "insensitive" } },
                { name: { contains: query.search, mode: "insensitive" } },
            ],
        } : {}),
    };
    const [rows, total] = await Promise.all([
        prisma.outlet.findMany({
            where,
            select: {
                ...OUTLET_SELECT,
                integration_stock_locations: { where: { removed_at: null }, select: { client: { select: { code: true } } } },
            },
            orderBy: [{ code: "asc" }, { id: "asc" }],
            skip,
            take,
        }),
        prisma.outlet.count({ where }),
    ]);
    const items = rows.map((row) => ({
        code: row.code, name: row.name,
        assigned_client_code: row.integration_stock_locations[0]?.client.code ?? null,
    }));
    return { items, total, page: query.page, take, query };
};

export type StockLocationPreflightRow = {
    outlet_code: string; client_code: string; last_document_at: Date; last_document_id: string;
};

// Deploy of plan 2 (flow.md): per outlet with documents, every client that posted there, latest first. Read only.
export const stockLocationPreflight = async (): Promise<StockLocationPreflightRow[]> => {
    const rows = await prisma.$queryRaw<StockLocationPreflightRow[]>`
        SELECT DISTINCT ON (d.outlet_id, d.client_id)
               o.code AS outlet_code, c.code AS client_code,
               d.created_at AS last_document_at, d.id AS last_document_id
        FROM integration_stock_documents d
        JOIN outlets o ON o.id = d.outlet_id
        JOIN integration_clients c ON c.id = d.client_id
        ORDER BY d.outlet_id, d.client_id, d.created_at DESC, d.id DESC
    `;
    return rows.sort((left, right) =>
        left.outlet_code.localeCompare(right.outlet_code)
        || right.last_document_at.getTime() - left.last_document_at.getTime()
        || right.last_document_id.localeCompare(left.last_document_id));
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

const SSO_SECRET_NOT_FOUND = "SSO secret tidak ditemukan";

// N3, service part: the shared schema allows http://localhost; production does not.
const assertSsoUrlsForEnvironment = (data: RequestIntegrationSsoSettingsDTO): void => {
    if (!env.isProduction) return;
    const fields = [
        ["sso_redirect_uris", data.sso_redirect_uris],
        ["sso_backchannel_logout_uri", data.sso_backchannel_logout_uri ? [data.sso_backchannel_logout_uri] : []],
        ["sso_launch_url", data.sso_launch_url ? [data.sso_launch_url] : []],
    ] as const;
    const issues = fields
        .filter(([, urls]) => urls.some((url) => !url.startsWith("https://")))
        .map(([field]) => ({ code: "custom", path: [field], message: "URL harus https" }));
    if (issues.length > 0) throw new ValidationError("Validasi gagal", issues);
};

export const updateSso = async (code: string, data: RequestIntegrationSsoSettingsDTO, actorEmail: string): Promise<ResponseIntegrationClientDetailDTO> => {
    assertSsoUrlsForEnvironment(data);
    try {
        const row = await prisma.$transaction(async (tx) => {
            const current = await tx.integrationClient.findUnique({ where: { code }, select: { sso_access_permission: true } });
            if (!current) throw new NotFoundError(NOT_FOUND);
            if (data.sso_enabled && current.sso_access_permission === null) {
                // BR23: a code that is an ERP key prefix cannot name an app. Only a save that turns SSO on binds the key and is checked (BR6).
                if (isReservedSsoClientCode(code)) {
                    throw new ValidationError("Validasi gagal", [
                        { code: "custom", path: ["sso_enabled"], message: `Kode client ${code} dipakai modul ERP. Buat client dengan kode lain untuk SSO.` },
                    ]);
                }
                // BR6: the server sets sso:<code>:access once. The guard keeps a key set by a parallel save, and it runs first
                // so the CHECK (sso_enabled needs an access key) holds for the update below.
                await tx.integrationClient.updateMany({
                    where: { code, sso_access_permission: null },
                    data: { sso_access_permission: ssoAccessKeyOf(code) },
                });
            }
            return tx.integrationClient.update({
                where: { code },
                data: {
                    sso_enabled: data.sso_enabled,
                    sso_redirect_uris: data.sso_redirect_uris,
                    sso_backchannel_logout_uri: blankToNull(data.sso_backchannel_logout_uri) ?? null,
                    sso_launch_url: blankToNull(data.sso_launch_url) ?? null,
                    updated_by: actorEmail,
                },
                include: CLIENT_INCLUDE,
            });
        });
        return await toClientDetailDTO(prisma, row);
    } catch (error) {
        if (isPrismaNotFoundError(error)) throw new NotFoundError(NOT_FOUND);
        throw error;
    }
};

const insertSsoSecretWithinCap = async (code: string, data: RequestIntegrationSsoSecretDTO, actorEmail: string): Promise<ResponseIntegrationSsoSecretCreatedDTO> => {
    const generated = generateSsoSecret();
    const row = await prisma.$transaction(async (tx) => {
        // Row lock on the client serializes parallel creates (D14, no check-then-act race on the cap).
        const locked = await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM integration_clients WHERE code = ${code} FOR UPDATE`;
        const client = locked[0];
        if (!client) throw new NotFoundError(NOT_FOUND);
        const active = await tx.integrationSsoSecret.count({ where: { client_id: client.id, revoked_at: null } });
        if (active >= MAX_ACTIVE_INTEGRATION_SSO_SECRETS) {
            throw new ConflictError(`Maksimal ${MAX_ACTIVE_INTEGRATION_SSO_SECRETS} SSO secret aktif per client; revoke secret lama terlebih dahulu`);
        }
        return tx.integrationSsoSecret.create({
            data: { client_id: client.id, secret_prefix: generated.prefix, secret_hash: generated.hash, label: data.label.trim(), created_by: actorEmail },
        });
    });
    return { ...toSsoSecretDTO(row), client_id: code, client_secret: generated.clientSecret };
};

export const createSsoSecret = async (code: string, data: RequestIntegrationSsoSecretDTO, actorEmail: string): Promise<ResponseIntegrationSsoSecretCreatedDTO> => {
    for (let attempt = 1; ; attempt++) {
        try {
            return await insertSsoSecretWithinCap(code, data, actorEmail);
        } catch (error) {
            // A random prefix collision (36^8) is very rare; retry with a new secret.
            if (isPrismaUniqueError(error) && attempt < KEY_PREFIX_ATTEMPTS) continue;
            throw error;
        }
    }
};

export const revokeSsoSecret = async (code: string, prefix: string, actorEmail: string): Promise<ResponseIntegrationClientDetailDTO> => {
    const secret = await prisma.integrationSsoSecret.findFirst({ where: { secret_prefix: prefix, client: { code } }, select: { id: true } });
    if (!secret) throw new NotFoundError(SSO_SECRET_NOT_FOUND);
    // The where guard makes a second revoke a no-op: the first revoked_at and revoked_by stay.
    await prisma.integrationSsoSecret.updateMany({
        where: { id: secret.id, revoked_at: null },
        data: { revoked_at: new Date(), revoked_by: actorEmail },
    });
    return detail(code);
};
