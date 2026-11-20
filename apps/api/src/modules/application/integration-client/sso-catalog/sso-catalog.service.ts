import prisma from "../../../../config/prisma.js";
import { ConflictError, NotFoundError, ValidationError } from "../../../../lib/errors.js";
import { RBAC_GRANT, takeLock } from "../../../../lib/rbac/locks.js";
import { MAX_SSO_CATALOG_KEYS, checkSsoCatalogManifest } from "./sso-catalog.schema.js";
import type { Prisma } from "@prisma/client";
import type {
    RequestSsoCatalogApplyDTO, ResponseSsoCatalogApplyDTO, ResponseSsoCatalogDTO, ResponseSsoCatalogPreviewDTO,
    SsoCatalogLevelDTO, SsoCatalogManifestDTO,
} from "./sso-catalog.schema.js";

const NOT_FOUND = "Client SSO tidak ditemukan";

/** BR25, S22: the most rows one client stores (active keys plus retired keys that a Jabatan still holds). */
export const MAX_STORED_SSO_CATALOG_ROWS = 1000;
/** BR25: the most held retired keys that a refusal lists by name; the rest is a count. */
const MAX_LISTED_HELD_KEYS = 50;

type CatalogFields = { description: string; group: string; level: SsoCatalogLevelDTO; depends_on: string[] };
type CatalogEntry = CatalogFields & { key: string };
type StoredEntry = CatalogEntry & { retired: boolean };

type Diff = {
    added: CatalogEntry[];
    retired: CatalogEntry[];
    removed: CatalogEntry[];
    revived: CatalogEntry[];
    changed: Array<{ key: string; old: CatalogFields; new: CatalogFields }>;
    /** Listed keys that write: revived (new values too) and changed. */
    updates: CatalogEntry[];
    /** Stored keys that the file lacks and a Jabatan holds: they stay as retired rows (BR25). */
    heldAbsent: string[];
};

const sameFields = (a: CatalogFields, b: CatalogFields): boolean =>
    a.description === b.description && a.group === b.group && a.level === b.level
    && a.depends_on.length === b.depends_on.length && [...a.depends_on].sort().every((key, index) => key === [...b.depends_on].sort()[index]);

const fieldsOf = ({ description, group, level, depends_on }: CatalogFields): CatalogFields => ({ description, group, level, depends_on });

const isUnchanged = (diff: Diff): boolean =>
    diff.added.length + diff.retired.length + diff.removed.length + diff.revived.length + diff.changed.length === 0;

// Gate of the client: the catalog exists only for a client with an access key (A-1).
const clientOf = async (db: Prisma.TransactionClient | typeof prisma, code: string) => {
    const client = await db.integrationClient.findUnique({ where: { code }, select: { id: true, sso_access_permission: true, sso_catalog_version: true } });
    if (!client || client.sso_access_permission === null) throw new NotFoundError(NOT_FOUND);
    return client;
};

const catalogTooLarge = (details: Array<{ key: string | null; path: string[]; message: string }>): ValidationError =>
    new ValidationError("Katalog tersimpan terlalu besar", details);

// BR25, S22: a hard take of cap + 1 and a fixed order. A catalog above the cap is refused, never cut, so no diff runs on a cut list.
const rowsOf = async (db: Prisma.TransactionClient | typeof prisma, clientId: string) => {
    const rows = await db.integrationSsoPermission.findMany({ where: { client_id: clientId }, orderBy: { key: "asc" }, take: MAX_STORED_SSO_CATALOG_ROWS + 1 });
    if (rows.length > MAX_STORED_SSO_CATALOG_ROWS) {
        throw catalogTooLarge([{ key: null, path: ["permissions"], message: `Katalog tersimpan melebihi batas ${MAX_STORED_SSO_CATALOG_ROWS} baris` }]);
    }
    return rows;
};

const storedOf = async (db: Prisma.TransactionClient | typeof prisma, clientId: string): Promise<StoredEntry[]> => {
    const rows = await rowsOf(db, clientId);
    return rows.map((row) => ({
        key: row.key, description: row.description, group: row.group_label, level: row.level as SsoCatalogLevelDTO,
        depends_on: row.depends_on, retired: row.retired_at !== null,
    }));
};

// BR24, BR25: every reason in one 422. The shape was parsed by the route; the count is checked again here (BR25).
function assertManifest(manifest: SsoCatalogManifestDTO, code: string): void {
    const issues = checkSsoCatalogManifest(manifest, code);
    if (manifest.permissions.length > MAX_SSO_CATALOG_KEYS) {
        issues.push({ key: null, path: ["permissions"], message: `Maksimal ${MAX_SSO_CATALOG_KEYS} key` });
    }
    if (issues.length > 0) throw new ValidationError("Manifest katalog tidak valid", issues);
}

// D09: one query for the absent keys that any Jabatan holds, never a query per key.
async function heldKeysOf(db: Prisma.TransactionClient | typeof prisma, absentKeys: string[]): Promise<Set<string>> {
    if (absentKeys.length === 0) return new Set();
    const rows = await db.$queryRaw<Array<{ key: string }>>`
        SELECT DISTINCT k AS key FROM roles r, unnest(r.permissions) AS k WHERE r.permissions && ${absentKeys}::text[] AND k = ANY(${absentKeys}::text[])`;
    return new Set(rows.map((row) => row.key));
}

// BR26: the same diff for the preview and the apply. A listed key is added, revived, changed, or equal;
// a stored key that the file lacks is retired when a Jabatan holds it, else removed (a retired one stays retired while held).
async function diffOf(db: Prisma.TransactionClient | typeof prisma, stored: StoredEntry[], manifest: SsoCatalogManifestDTO): Promise<Diff> {
    const listed = new Map<string, CatalogEntry>(manifest.permissions.map((permission) => [permission.key, {
        key: permission.key, description: permission.description, group: permission.group, level: permission.level, depends_on: permission.depends_on ?? [],
    }]));
    const storedByKey = new Map(stored.map((entry) => [entry.key, entry]));
    const diff: Diff = { added: [], retired: [], removed: [], revived: [], changed: [], updates: [], heldAbsent: [] };

    for (const entry of listed.values()) {
        const current = storedByKey.get(entry.key);
        if (!current) diff.added.push(entry);
        else if (current.retired) { diff.revived.push(entry); diff.updates.push(entry); }
        else if (!sameFields(current, entry)) {
            diff.changed.push({ key: entry.key, old: fieldsOf(current), new: fieldsOf(entry) });
            diff.updates.push(entry);
        }
    }

    const absent = stored.filter((entry) => !listed.has(entry.key));
    const held = await heldKeysOf(db, absent.map((entry) => entry.key));
    for (const entry of absent) {
        const view: CatalogEntry = { key: entry.key, description: entry.description, group: entry.group, level: entry.level, depends_on: entry.depends_on };
        if (!held.has(entry.key)) diff.removed.push(view);
        else {
            diff.heldAbsent.push(entry.key);
            if (!entry.retired) diff.retired.push(view);
        }
    }
    return diff;
}

// BR25, AC56: the rows after the change are the listed keys plus the absent keys that a Jabatan holds. Over the cap → 422, nothing written.
function assertStoredCatalogCap(diff: Diff, manifest: SsoCatalogManifestDTO): void {
    const rowCount = manifest.permissions.length + diff.heldAbsent.length;
    if (rowCount <= MAX_STORED_SSO_CATALOG_ROWS) return;
    const listed = diff.heldAbsent.slice(0, MAX_LISTED_HELD_KEYS);
    const details: Array<{ key: string | null; path: string[]; message: string }> = [{
        key: null, path: ["permissions"],
        message: `Katalog tersimpan maksimal ${MAX_STORED_SSO_CATALOG_ROWS} baris; hasil file ini ${rowCount} baris. Kurangi key baru atau lepas key lama dari Jabatan`,
    }];
    for (const key of listed) details.push({ key, path: ["permissions"], message: "Key lama masih dipegang Jabatan dan tetap tersimpan" });
    if (diff.heldAbsent.length > listed.length) {
        details.push({ key: null, path: ["permissions"], message: `${listed.length} dari ${diff.heldAbsent.length} key lama yang dipegang Jabatan disebut di sini` });
    }
    throw catalogTooLarge(details);
}

export async function getSsoCatalog(code: string): Promise<ResponseSsoCatalogDTO> {
    const client = await prisma.integrationClient.findUnique({ where: { code }, select: { id: true, sso_access_permission: true, sso_catalog_version: true, sso_catalog_updated_at: true } });
    if (!client || client.sso_access_permission === null) throw new NotFoundError(NOT_FOUND);
    const rows = await rowsOf(prisma, client.id);
    return {
        catalog_version: client.sso_catalog_version,
        catalog_updated_at: client.sso_catalog_updated_at,
        permissions: rows.map((row) => ({
            key: row.key, description: row.description, group: row.group_label, level: row.level as SsoCatalogLevelDTO,
            depends_on: row.depends_on, retired_at: row.retired_at,
        })),
    };
}

/**
 * The diff against the stored catalog, with no lock and no write. The version, the rows, and the held keys are read on one
 * RepeatableRead snapshot (security F1, D12), so the returned version always matches the rows of the diff (BR28).
 */
export async function previewSsoCatalog(code: string, manifest: SsoCatalogManifestDTO): Promise<ResponseSsoCatalogPreviewDTO> {
    assertManifest(manifest, code);
    return prisma.$transaction(async (tx) => {
        const client = await clientOf(tx, code);
        const diff = await diffOf(tx, await storedOf(tx, client.id), manifest);
        assertStoredCatalogCap(diff, manifest);
        return {
            catalog_version: client.sso_catalog_version,
            unchanged: isUnchanged(diff),
            added: diff.added, retired: diff.retired, removed: diff.removed, revived: diff.revived, changed: diff.changed,
        };
    }, { isolationLevel: "RepeatableRead" });
}

// One statement for every revived and changed key (D09): the values come from a JSON array, depends_on as a JSON array of keys.
async function updateEntries(tx: Prisma.TransactionClient, clientId: string, entries: CatalogEntry[]): Promise<void> {
    if (entries.length === 0) return;
    const payload = JSON.stringify(entries.map((entry) => ({ key: entry.key, description: entry.description, group_label: entry.group, level: entry.level, depends_on: entry.depends_on })));
    await tx.$executeRaw`
        UPDATE integration_sso_permissions AS p
        SET description = x.description, group_label = x.group_label, level = x.level,
            depends_on = ARRAY(SELECT jsonb_array_elements_text(x.depends_on)), retired_at = NULL, updated_at = NOW() AT TIME ZONE 'UTC'
        FROM jsonb_to_recordset(${payload}::jsonb) AS x(key text, description text, group_label text, level text, depends_on jsonb)
        WHERE p.client_id = ${clientId} AND p.key = x.key`;
}

/**
 * Replace the catalog in one transaction (N1, BR26, BR28, D14): RBAC_GRANT first, as the Jabatan save does, then the
 * client row lock and the version check. An equal file writes nothing. The activity log row is the caller's job.
 */
export async function applySsoCatalog(code: string, request: RequestSsoCatalogApplyDTO): Promise<ResponseSsoCatalogApplyDTO> {
    assertManifest(request.manifest, code);
    return prisma.$transaction(async (tx) => {
        await takeLock(tx, RBAC_GRANT);
        const locked = await tx.$queryRaw<Array<{ id: string; sso_access_permission: string | null; sso_catalog_version: number }>>`
            SELECT id, sso_access_permission, sso_catalog_version FROM integration_clients WHERE code = ${code} FOR UPDATE`;
        const client = locked[0];
        if (!client || client.sso_access_permission === null) throw new NotFoundError(NOT_FOUND);
        if (client.sso_catalog_version !== request.catalog_version) {
            throw new ConflictError("Katalog sudah berubah sejak pratinjau. Pratinjau ulang file ini.");
        }

        const diff = await diffOf(tx, await storedOf(tx, client.id), request.manifest);
        assertStoredCatalogCap(diff, request.manifest);
        const counts = { added: diff.added.length, retired: diff.retired.length, removed: diff.removed.length, revived: diff.revived.length, changed: diff.changed.length };
        if (isUnchanged(diff)) return { catalog_version: client.sso_catalog_version, unchanged: true, ...counts };

        if (diff.added.length > 0) {
            await tx.integrationSsoPermission.createMany({
                data: diff.added.map((entry) => ({
                    client_id: client.id, key: entry.key, description: entry.description, group_label: entry.group, level: entry.level, depends_on: entry.depends_on,
                })),
            });
        }
        await updateEntries(tx, client.id, diff.updates);
        if (diff.retired.length > 0) {
            await tx.integrationSsoPermission.updateMany({
                where: { client_id: client.id, key: { in: diff.retired.map((entry) => entry.key) } },
                data: { retired_at: new Date() },
            });
        }
        if (diff.removed.length > 0) {
            await tx.integrationSsoPermission.deleteMany({ where: { client_id: client.id, key: { in: diff.removed.map((entry) => entry.key) } } });
        }
        const updated = await tx.integrationClient.update({
            where: { id: client.id },
            data: { sso_catalog_version: { increment: 1 }, sso_catalog_updated_at: new Date() },
            select: { sso_catalog_version: true },
        });
        return { catalog_version: updated.sso_catalog_version, unchanged: false, ...counts };
    });
}
