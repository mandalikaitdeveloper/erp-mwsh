import { describe, expect, test } from "bun:test";
import { ArgsError, assertConfirmDb, databaseNameOf, parseArgs } from "../../../../scripts/item-migration/args.js";

describe("parseArgs", () => {
    test("no flag is a dry run without mapping or report", () => {
        expect(parseArgs([])).toEqual({ apply: false, confirmDb: null, mappingPath: null, reportPath: null });
    });

    test("reads mapping, report, and apply with its confirmation", () => {
        const args = parseArgs(["--apply", "--confirm-db", "flamboyan", "--mapping", "/tmp/map.csv", "--report", "/tmp/r.json"]);

        expect(args).toEqual({ apply: true, confirmDb: "flamboyan", mappingPath: "/tmp/map.csv", reportPath: "/tmp/r.json" });
    });

    test("AB1 guard: --apply without --confirm-db is refused", () => {
        expect(() => parseArgs(["--apply"])).toThrow(ArgsError);
        expect(() => parseArgs(["--apply"])).toThrow(/--confirm-db/);
    });

    test("--confirm-db without --apply is refused", () => {
        expect(() => parseArgs(["--confirm-db", "flamboyan"])).toThrow(/--apply/);
    });

    test("refuses an unknown flag and a flag without its value", () => {
        expect(() => parseArgs(["--force"])).toThrow(/--force/);
        expect(() => parseArgs(["--mapping"])).toThrow(/--mapping/);
        expect(() => parseArgs(["--mapping", "--apply"])).toThrow(/--mapping/);
    });
});

describe("assertConfirmDb", () => {
    const url = "postgresql://user:secret@localhost:5432/flamboyan?schema=public";

    test("reads the database name of DATABASE_URL", () => {
        expect(databaseNameOf(url)).toBe("flamboyan");
    });

    test("a dry run needs no confirmation", () => {
        expect(() => assertConfirmDb({ apply: false, confirmDb: null, mappingPath: null, reportPath: null }, url)).not.toThrow();
    });

    test("--apply with the name of another database is refused and the message never holds the URL", () => {
        const args = { apply: true, confirmDb: "flamboyan_staging", mappingPath: null, reportPath: null };

        expect(() => assertConfirmDb(args, url)).toThrow(ArgsError);
        try {
            assertConfirmDb(args, url);
        } catch (error) {
            expect((error as Error).message).not.toContain("secret");
        }
    });

    test("--apply with the exact database name passes", () => {
        expect(() => assertConfirmDb({ apply: true, confirmDb: "flamboyan", mappingPath: null, reportPath: null }, url)).not.toThrow();
    });
});
