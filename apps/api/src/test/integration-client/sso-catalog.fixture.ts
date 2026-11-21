import prisma from "../../config/prisma.js";
import { ssoAccessKeyOf } from "@erp/shared/rbac/satellite";
import type { SsoCatalogManifestDTO, SsoCatalogManifestItemDTO } from "@erp/shared/integration/client/catalog/catalog.schema";
import { cleanupIntegrationClients } from "../integration/integration.fixture.js";
import { cleanupRbacFixtures, createRoleFixture } from "../fixtures/rbac.js";

// Client codes start with "it_" so the shared integration fixture cleanup finds them.
export const CATALOG_CLIENT_PREFIX = "it_cat";
export const CATALOG_ROLE_PREFIX = "itcat";

export type CatalogClientFixture = { id: string; code: string; accessKey: string };

/** A client with an access key and an empty catalog, written straight to the table (no HTTP). */
export async function createCatalogClient(suffix: string, patch: { sso_access_permission?: string | null } = {}): Promise<CatalogClientFixture> {
    const code = `${CATALOG_CLIENT_PREFIX}_${suffix}`;
    const accessKey = ssoAccessKeyOf(code);
    const client = await prisma.integrationClient.create({
        data: {
            code, name: `Catalog ${suffix}`, scopes: [], created_by: "fixture@test.local",
            sso_access_permission: patch.sso_access_permission === undefined ? accessKey : patch.sso_access_permission,
        },
        select: { id: true },
    });
    return { id: client.id, code, accessKey };
}

export const item = (code: string, tail: string, patch: Partial<SsoCatalogManifestItemDTO> = {}): SsoCatalogManifestItemDTO => ({
    key: `${code}:${tail}`, description: `Izin ${tail}`, group: "Umum", level: "view", depends_on: [], ...patch,
});

export const manifestOf = (code: string, permissions: SsoCatalogManifestItemDTO[]): SsoCatalogManifestDTO => ({ format: 1, app: code, permissions });

/** A Jabatan that holds the given keys; the cleanup removes it with the prefix. */
export async function createRoleHolding(key: string, permissions: string[]): Promise<string> {
    return (await createRoleFixture(CATALOG_ROLE_PREFIX, key, { permissions })).roleId;
}

export async function seedCatalog(clientId: string, rows: Array<{ key: string; retired?: boolean } & Partial<SsoCatalogManifestItemDTO>>): Promise<void> {
    await prisma.integrationSsoPermission.createMany({
        data: rows.map((row) => ({
            client_id: clientId, key: row.key, description: row.description ?? "Izin", group_label: row.group ?? "Umum",
            level: row.level ?? "view", depends_on: row.depends_on ?? [], retired_at: row.retired ? new Date() : null,
        })),
    });
}

export const catalogKeys = async (code: string): Promise<string[]> =>
    (await prisma.integrationSsoPermission.findMany({ where: { client: { code } }, select: { key: true }, orderBy: { key: "asc" } })).map((row) => row.key);

export async function cleanupCatalogFixtures(): Promise<void> {
    // Restrict FKs: the catalog rows go before their clients (the shared fixture cleanup does not know them).
    await prisma.integrationSsoPermission.deleteMany({ where: { client: { code: { startsWith: CATALOG_CLIENT_PREFIX } } } });
    await cleanupIntegrationClients();
    await cleanupRbacFixtures(CATALOG_ROLE_PREFIX);
}
