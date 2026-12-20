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
