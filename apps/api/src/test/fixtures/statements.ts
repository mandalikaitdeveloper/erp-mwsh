import { spyOn } from "bun:test";
import { Client } from "pg";

/** The number of SQL statements that one call sends to Postgres. Compare it for few and many rows to find an N+1 (T09). */
export const statementsOf = async (run: () => Promise<unknown>): Promise<number> => {
    const query = spyOn(Client.prototype, "query");
    try {
        await run();
        return query.mock.calls.length;
    } finally {
        query.mockRestore();
    }
};

/** The SQL text of every statement that `run` sends to Postgres, in order (D09, as T15.17 of the sampling-standard plan). */
export const traceStatements = async <T>(run: () => Promise<T>): Promise<{ result: T; statements: string[] }> => {
    const spy = spyOn(Client.prototype, "query");
    spy.mockClear();
    try {
        const result = await run();
        const statements = spy.mock.calls.map(([query]) => {
            if (typeof query === "string") return query;
            const config: unknown = query;
            return typeof config === "object" && config !== null && "text" in config && typeof config.text === "string" ? config.text : "";
        });
        return { result, statements };
    } finally {
        spy.mockRestore();
    }
};
