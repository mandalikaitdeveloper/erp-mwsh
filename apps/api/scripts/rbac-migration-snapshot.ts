/**
 * RBAC migration dump check (#109, spec §4 and §10). Read-only.
 *
 *   bun scripts/rbac-migration-snapshot.ts --url <local DATABASE_URL> > before.json
 *   bun scripts/rbac-migration-snapshot.ts --compare before.json after.json
 *
 * The snapshot works on the old shape (positions.division_id) and on the new
 * shape (roles). Snapshots hold e-mail addresses: keep them outside the repo and
 * delete them after the check.
 */
import { Client } from "pg";

export type AccountAccess = { account_id: string; email: string; is_system: boolean; permissions: string[] };
export type SnapshotDifference = { account_id: string; reason: string };

const POSITION_MANAGE = "system:position:manage";
const ROLE_MANAGE = "system:role:manage";
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

const OLD_SHAPE_SQL = `
    SELECT a.id AS account_id, a.email, p.is_system, COALESCE(p.permissions, '{}') AS permissions
    FROM accounts a JOIN positions p ON p.id = a.position_id
    ORDER BY a.id`;

const NEW_SHAPE_SQL = `
    SELECT a.id AS account_id, a.email, pos.is_system, COALESCE(r.permissions, '{}') AS permissions
    FROM accounts a JOIN roles r ON r.id = a.role_id JOIN positions pos ON pos.id = r.position_id
    ORDER BY a.id`;

const sortedUnique = (values: readonly string[]): string[] => [...new Set(values)].sort();

/** True when the URL host is a loopback name. `URL.hostname` keeps the IPv6 brackets. */
export const isLocalDatabaseUrl = (url: string): boolean => LOCAL_HOSTS.has(new URL(url).hostname);

/** Keys an account must hold after the migration (step 8 adds system:role:manage). */
export function expectedPermissions(permissions: readonly string[]): string[] {
    const set = new Set(permissions);
    if (set.has(POSITION_MANAGE)) set.add(ROLE_MANAGE);
    return [...set].sort();
}

export function compareSnapshots(before: readonly AccountAccess[], after: readonly AccountAccess[]): SnapshotDifference[] {
    const differences: SnapshotDifference[] = [];
    const remaining = new Map(after.map((account) => [account.account_id, account]));
    for (const old of [...before].sort((a, b) => a.account_id.localeCompare(b.account_id))) {
        const next = remaining.get(old.account_id);
        if (!next) {
            differences.push({ account_id: old.account_id, reason: "missing after migration" });
            continue;
        }
        remaining.delete(old.account_id);
        if (next.email !== old.email) {
            differences.push({ account_id: old.account_id, reason: `email ${old.email} -> ${next.email}` });
        }
        if (next.is_system !== old.is_system) {
            differences.push({ account_id: old.account_id, reason: `is_system ${old.is_system} -> ${next.is_system}` });
            continue;
        }
        // A system account bypasses every key check; its list is not used (migration step 7 empties it).
        if (old.is_system) continue;
        const expected = expectedPermissions(old.permissions);
        const actual = sortedUnique(next.permissions);
        if (expected.join("\n") !== actual.join("\n")) {
            differences.push({
                account_id: old.account_id,
                reason: `permissions expected [${expected.join(", ")}] got [${actual.join(", ")}]`,
            });
        }
    }
    for (const extra of [...remaining.values()].sort((a, b) => a.account_id.localeCompare(b.account_id))) {
        differences.push({ account_id: extra.account_id, reason: "not present before migration" });
    }
    return differences;
}

export function parseSnapshot(value: unknown, label: string): AccountAccess[] {
    if (!Array.isArray(value)) throw new Error(`${label}: expected a JSON array`);
    return value.map((item: unknown, index): AccountAccess => {
        if (typeof item !== "object" || item === null) throw new Error(`${label}[${index}]: expected an object`);
        const { account_id, email, is_system, permissions } = item as Record<string, unknown>;
        if (
            typeof account_id !== "string" ||
            typeof email !== "string" ||
            typeof is_system !== "boolean" ||
            !Array.isArray(permissions) ||
            !permissions.every((key): key is string => typeof key === "string")
        ) {
            throw new Error(`${label}[${index}]: invalid account row`);
        }
        return { account_id, email, is_system, permissions };
    });
}

async function detectShape(client: Client): Promise<"old" | "new"> {
    const { rows } = await client.query<{ old_shape: boolean; new_shape: boolean }>(`
        SELECT
          EXISTS (SELECT 1 FROM information_schema.columns
                  WHERE table_schema = current_schema() AND table_name = 'positions' AND column_name = 'division_id') AS old_shape,
          EXISTS (SELECT 1 FROM information_schema.tables
                  WHERE table_schema = current_schema() AND table_name = 'roles') AS new_shape`);
    const shape = rows[0];
    if (shape?.old_shape && !shape.new_shape) return "old";
    if (shape?.new_shape && !shape.old_shape) return "new";
    throw new Error("Unknown RBAC schema shape: expected positions.division_id (old) or roles (new)");
}

async function takeSnapshot(client: Client): Promise<AccountAccess[]> {
    const shape = await detectShape(client);
    const { rows } = await client.query<AccountAccess>(shape === "old" ? OLD_SHAPE_SQL : NEW_SHAPE_SQL);
    return rows.map((account) => ({ ...account, permissions: sortedUnique(account.permissions) }));
}

async function main(args: string[]): Promise<number> {
    const compareAt = args.indexOf("--compare");
    if (compareAt >= 0) {
        const beforePath = args[compareAt + 1];
        const afterPath = args[compareAt + 2];
        if (!beforePath || !afterPath) {
            console.error("Usage: --compare <before.json> <after.json>");
            return 2;
        }
        const before = parseSnapshot(await Bun.file(beforePath).json(), "before");
        const after = parseSnapshot(await Bun.file(afterPath).json(), "after");
        const differences = compareSnapshots(before, after);
        console.log(JSON.stringify({ accounts_before: before.length, accounts_after: after.length, differences }, null, 2));
        return differences.length === 0 ? 0 : 1;
    }

    const urlAt = args.indexOf("--url");
    const url = urlAt >= 0 ? args[urlAt + 1] : undefined;
    if (!url) {
        console.error("Usage: --url <local DATABASE_URL> | --compare <before.json> <after.json>");
        return 2;
    }
    if (!isLocalDatabaseUrl(url)) {
        console.error("Refused: the snapshot runs only against a local restore of the dump");
        return 2;
    }
    const client = new Client({ connectionString: url.replace(/\?.*$/, "") });
    await client.connect();
    try {
        console.log(JSON.stringify(await takeSnapshot(client), null, 2));
    } finally {
        await client.end();
    }
    return 0;
}

if (import.meta.main) process.exit(await main(Bun.argv.slice(2)));
