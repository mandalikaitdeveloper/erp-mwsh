export type GateSide = "A" | "B";

export type ExportArgs = {
    side: GateSide;
    databaseUrl: string;
    apiBaseUrl: string;
    tokenPath: string;
    outPath: string;
};

/** A refused command line. The message is safe to print: it never holds a database URL or a token. */
export class ArgsError extends Error {
    constructor(message: string) {
        super(message);
        this.name = "ArgsError";
    }
}

const FLAGS = { "--side": "side", "--db": "databaseUrl", "--api": "apiBaseUrl", "--token": "tokenPath", "--out": "outPath" } as const;

/**
 * Reads `item:gate -- export --side A|B --db <url> --api <base url> --token <file> --out <json>` (flow.md §4).
 * The first element is the command word (`export`).
 */
export function parseExportArgs(argv: readonly string[]): ExportArgs {
    if (argv[0] !== "export") throw new ArgsError("Perintah harus `export`");
    const values: Partial<Record<(typeof FLAGS)[keyof typeof FLAGS], string>> = {};
    for (let index = 1; index < argv.length; index += 1) {
        const flag = argv[index]!;
        const key = (FLAGS as Record<string, (typeof FLAGS)[keyof typeof FLAGS] | undefined>)[flag];
        if (key === undefined) throw new ArgsError(`Flag tidak dikenal: ${flag}`);
        const value = argv[index + 1];
        if (value === undefined || value.startsWith("--")) throw new ArgsError(`Flag ${flag} butuh satu nilai`);
        values[key] = value;
        index += 1;
    }
    for (const [flag, key] of Object.entries(FLAGS)) {
        if (values[key] === undefined) throw new ArgsError(`Flag ${flag} wajib`);
    }
    if (values.side !== "A" && values.side !== "B") throw new ArgsError("--side harus A atau B");
    return {
        side: values.side, databaseUrl: values.databaseUrl!, apiBaseUrl: values.apiBaseUrl!, tokenPath: values.tokenPath!, outPath: values.outPath!,
    };
}
