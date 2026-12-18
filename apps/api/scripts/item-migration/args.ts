export type MigrationArgs = {
    apply: boolean;
    confirmDb: string | null;
    mappingPath: string | null;
    reportPath: string | null;
};

/** A refused command line. The message is safe to print: it never holds a database URL. */
export class ArgsError extends Error {
    constructor(message: string) {
        super(message);
        this.name = "ArgsError";
    }
}

const VALUE_FLAGS = new Set(["--confirm-db", "--mapping", "--report"]);

/**
 * Reads `item:migrate -- [--apply --confirm-db <name>] [--mapping <csv>] [--report <path>]` (flow.md §2).
 * Without `--apply` the run is a dry run. `--apply` needs `--confirm-db`; the equality with the
 * database name is checked by `assertConfirmDb`, before the script connects.
 */
export function parseArgs(argv: readonly string[]): MigrationArgs {
    const args: MigrationArgs = { apply: false, confirmDb: null, mappingPath: null, reportPath: null };
    for (let index = 0; index < argv.length; index += 1) {
        const flag = argv[index]!;
        if (flag === "--apply") {
            args.apply = true;
        } else if (VALUE_FLAGS.has(flag)) {
            const value = argv[index + 1];
            if (value === undefined || value.startsWith("--")) throw new ArgsError(`Flag ${flag} butuh satu nilai`);
            index += 1;
            if (flag === "--confirm-db") args.confirmDb = value;
            else if (flag === "--mapping") args.mappingPath = value;
            else args.reportPath = value;
        } else {
            throw new ArgsError(`Flag tidak dikenal: ${flag}`);
        }
    }
    if (args.apply && args.confirmDb === null) throw new ArgsError("--apply butuh --confirm-db <nama database>");
    if (!args.apply && args.confirmDb !== null) throw new ArgsError("--confirm-db hanya dipakai bersama --apply");
    return args;
}

/** The database name of a connection URL (the path without its leading slash). */
export function databaseNameOf(databaseUrl: string): string {
    return decodeURIComponent(new URL(databaseUrl).pathname.replace(/^\//, ""));
}

/** `Database: <host>:<port>/<name>` for the operator before the first query. It never holds the user or the password (review finding 4). */
export function describeDatabase(databaseUrl: string): string {
    let url: URL;
    try {
        url = new URL(databaseUrl);
    } catch {
        return "Database: (DATABASE_URL tidak valid)";
    }
    return `Database: ${url.hostname}:${url.port || "5432"}/${databaseNameOf(databaseUrl)}`;
}

/** AB1 guard: `--apply` runs only when `--confirm-db` equals the database name of `DATABASE_URL`. */
export function assertConfirmDb(args: MigrationArgs, databaseUrl: string): void {
    if (!args.apply) return;
    const actual = databaseNameOf(databaseUrl);
    if (args.confirmDb !== actual) {
        throw new ArgsError(`--confirm-db "${args.confirmDb}" tidak sama dengan database di DATABASE_URL ("${actual}")`);
    }
}
