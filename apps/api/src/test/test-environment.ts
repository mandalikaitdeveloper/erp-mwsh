type TestEnvironment = {
    nodeEnv?: string;
    databaseUrl?: string;
    redisDb?: string;
    developmentDatabaseUrl?: string;
    developmentRedisDb?: string;
};

export function assertTestEnvironment(target: TestEnvironment, databaseOnly = false): void {
    if (target.nodeEnv !== "test") throw new Error("Destructive tests require NODE_ENV=test");
    let database: URL;
    try { database = new URL(target.databaseUrl ?? ""); } catch {
        throw new Error("Destructive tests require a valid test database");
    }
    if (!/^postgres(?:ql)?:$/.test(database.protocol) || !/_test(?:$|_)/.test(database.pathname)) {
        throw new Error("Destructive tests require a database named with _test");
    }
    if (target.developmentDatabaseUrl) {
        const development = new URL(target.developmentDatabaseUrl);
        if (database.hostname === development.hostname &&
            (database.port || "5432") === (development.port || "5432") &&
            database.pathname === development.pathname) {
            throw new Error("Destructive tests cannot target the development database");
        }
    }
    if (databaseOnly) return;
    const redisDb = Number(target.redisDb);
    if (target.redisDb === undefined || !Number.isInteger(redisDb) || redisDb < 0 ||
        (target.developmentRedisDb !== undefined && redisDb === Number(target.developmentRedisDb))) {
        throw new Error("Destructive tests require an isolated Redis database");
    }
}

export function developmentTargets(development?: string): Pick<TestEnvironment, "developmentDatabaseUrl" | "developmentRedisDb"> {
    const value = (key: string): string | undefined => {
        const raw = development?.match(new RegExp(`^\\s*${key}\\s*=\\s*(.*)$`, "m"))?.[1]?.trim();
        return raw?.replace(/^(["'])(.*)\1$/, "$2");
    };
    return {
        developmentDatabaseUrl: value("DATABASE_URL"),
        developmentRedisDb: development === undefined ? undefined : value("REDIS_DB") ?? "0",
    };
}

export async function assertCurrentTestEnvironment(databaseOnly = false): Promise<void> {
    const developmentFile = Bun.file(new URL("../../.env", import.meta.url));
    const development = await developmentFile.exists() ? await developmentFile.text() : undefined;
    assertTestEnvironment({
        nodeEnv: process.env.NODE_ENV, databaseUrl: process.env.DATABASE_URL,
        redisDb: process.env.REDIS_DB ?? "0",
        ...developmentTargets(development),
    }, databaseOnly);
}
