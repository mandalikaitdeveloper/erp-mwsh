import type { Prisma } from "@prisma/client";
import prisma from "../../config/prisma.js";

// A deterministic interleave on the real database (T07, N10): the code under test runs on its own transaction, and a hook
// runs on ANOTHER connection right before or right after one named statement of that transaction. The hook commits before the
// statement that follows it starts, so a "write between two statements" is reproduced without a sleep and without a mock of
// Prisma: every statement still runs on the real Postgres.

type Hook = { when: "before" | "after"; match: RegExp; run: () => Promise<void> };

/** The text of a tagged-template query, with the values as `?`. */
const sqlText = (strings: readonly string[]): string => strings.join("?").replace(/\s+/g, " ");

/**
 * Wraps a transaction client. A raw query whose text matches `match` runs `run` once, before or after the query itself.
 * `$queryRaw` and `$executeRaw` are the only wrapped methods; the model delegates stay the real ones.
 */
export function interleaveRaw(tx: Prisma.TransactionClient, hooks: readonly Hook[]): Prisma.TransactionClient {
    const pending = [...hooks];
    const wrapRaw = (name: "$queryRaw" | "$executeRaw") => async (strings: TemplateStringsArray, ...values: unknown[]) => {
        // A `Prisma.sql` argument is not a template array: it has no text to match and passes through.
        const text = Array.isArray(strings) ? sqlText(strings) : "";
        const take = (when: Hook["when"]) => pending.findIndex((hook) => hook.when === when && hook.match.test(text));
        const before = take("before");
        if (before >= 0) await pending.splice(before, 1)[0]!.run();
        const call = tx[name] as (strings: TemplateStringsArray, ...values: unknown[]) => Promise<unknown>;
        const result = await call.call(tx, strings, ...values);
        const after = take("after");
        if (after >= 0) await pending.splice(after, 1)[0]!.run();
        return result;
    };
    return new Proxy(tx, {
        get(target, property) {
            if (property === "$queryRaw") return wrapRaw("$queryRaw");
            if (property === "$executeRaw") return wrapRaw("$executeRaw");
            const value = Reflect.get(target, property, target) as unknown;
            return typeof value === "function" ? (value as (...args: unknown[]) => unknown).bind(target) : value;
        },
    });
}

/**
 * Runs `work` in a transaction of its own with the wrapped client. The services that open their own transaction export a
 * `...WithClient` function for this: the test passes the wrapped client, the route passes the real one.
 */
export const inInterleavedTransaction = <T>(hooks: readonly Hook[], work: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> =>
    prisma.$transaction((tx) => work(interleaveRaw(tx, hooks)), { timeout: 60_000, maxWait: 10_000 });

export const after = (match: RegExp, run: () => Promise<void>): Hook => ({ when: "after", match, run });
export const before = (match: RegExp, run: () => Promise<void>): Hook => ({ when: "before", match, run });
