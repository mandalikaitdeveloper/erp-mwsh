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

export function assertAllowedDatabase(databaseUrl: string, allowed: readonly string[] = DEFAULT_ALLOWED_DATABASES): void {
    const name = databaseNameOf(databaseUrl);
    if (!allowed.includes(name)) {
        throw new GateRefusal(`Database "${name}" tidak ada di daftar clone (${allowed.join(", ")})`);
    }
}

export function assertAllowedApi(apiBaseUrl: string, allowedHosts: readonly string[] = DEFAULT_ALLOWED_API_HOSTS): void {
    const host = parseUrl(apiBaseUrl, "--api").hostname;
    if (!allowedHosts.includes(host)) {
        throw new GateRefusal(`Host API "${host}" tidak ada di daftar clone (${allowedHosts.join(", ")})`);
    }
}
