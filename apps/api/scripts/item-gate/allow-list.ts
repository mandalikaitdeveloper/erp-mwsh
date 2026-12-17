/**
 * Clone allow list of the release gate tool (AB6, flow.md §4). The tool reads only the two clone databases and calls
 * only an API on this machine. A refusal message names the database or the host, never a password or a full URL.
 */
export const DEFAULT_ALLOWED_DATABASES: readonly string[] = ["flamboyan_s12_gate_a", "flamboyan_s12_gate_b"];
export const DEFAULT_ALLOWED_API_HOSTS: readonly string[] = ["localhost", "127.0.0.1"];

export class GateRefusal extends Error {
    constructor(message: string) {
        super(message);
        this.name = "GateRefusal";
    }
}

function parseUrl(value: string, what: string): URL {
    try {
        return new URL(value);
    } catch {
        throw new GateRefusal(`${what} bukan URL yang sah`);
    }
}

/** The database name of a connection URL (the path without its leading slash). */
export function databaseNameOf(databaseUrl: string): string {
    return decodeURIComponent(parseUrl(databaseUrl, "--db").pathname.replace(/^\//, ""));
}

/** Hosts of `--db`: the clone databases run on this machine (S21). */
export const DEFAULT_ALLOWED_DATABASE_HOSTS: readonly string[] = ["localhost", "127.0.0.1"];

export function assertAllowedDatabase(
    databaseUrl: string,
    allowed: readonly string[] = DEFAULT_ALLOWED_DATABASES,
    allowedHosts: readonly string[] = DEFAULT_ALLOWED_DATABASE_HOSTS,
): void {
    const url = parseUrl(databaseUrl, "--db");
    const name = databaseNameOf(databaseUrl);
    if (!allowed.includes(name)) {
        throw new GateRefusal(`Database "${name}" tidak ada di daftar clone (${allowed.join(", ")})`);
    }
    if (!allowedHosts.includes(url.hostname)) {
        throw new GateRefusal(`Host database "${url.hostname}" tidak ada di daftar clone (${allowedHosts.join(", ")})`);
    }
}

/**
 * API ports of the two clone builds: 3101 is side A (`main` build) and 3102 is side B (`staging` build). The forecast
 * runs write into the database of the build behind the port, so any other port is refused (S21).
 */
export const DEFAULT_ALLOWED_API_PORTS: readonly number[] = [3101, 3102];

export function assertAllowedApi(
    apiBaseUrl: string,
    allowedHosts: readonly string[] = DEFAULT_ALLOWED_API_HOSTS,
    allowedPorts: readonly number[] = DEFAULT_ALLOWED_API_PORTS,
): void {
    const url = parseUrl(apiBaseUrl, "--api");
    if (!allowedHosts.includes(url.hostname)) {
        throw new GateRefusal(`Host API "${url.hostname}" tidak ada di daftar clone (${allowedHosts.join(", ")})`);
    }
    // An empty port is the scheme default (80 or 443): never a clone port.
    if (url.port === "" || !allowedPorts.includes(Number(url.port))) {
        throw new GateRefusal(`Port API "${url.port === "" ? "(default)" : url.port}" tidak ada di daftar clone (${allowedPorts.join(", ")})`);
    }
}

/** Side A is the `main` build on port 3101 and database _a. Side B is the `staging` build on port 3102 and database _b. */
const SIDE_BINDING = {
    A: { database: "flamboyan_s12_gate_a", port: 3101 },
    B: { database: "flamboyan_s12_gate_b", port: 3102 },
} as const;

/**
 * Binds `--side` to its own database and API port (S21). Run after `assertAllowedDatabase` and `assertAllowedApi`,
 * before any connection or request: a forecast run of one build must never write into the database of the other side.
 */
export function assertSideBinding(side: "A" | "B", databaseUrl: string, apiBaseUrl: string): void {
    const expected = SIDE_BINDING[side];
    const name = databaseNameOf(databaseUrl);
    const port = Number(parseUrl(apiBaseUrl, "--api").port);
    if (name !== expected.database || port !== expected.port) {
        throw new GateRefusal(
            `Sisi ${side} hanya boleh memakai database "${expected.database}" dan port API ${expected.port}; diterima database "${name}" dan port ${port || "(default)"}`,
        );
    }
}
