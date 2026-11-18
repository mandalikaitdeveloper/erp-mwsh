import winston from "winston";
import { env } from "../config/env.js";

// `customer` covers customer_ref of stock documents: a personal identifier of the POS customer (S03).
// `id_token` covers id_token_hint (a signed token of the user); `code_verifier` is the PKCE secret (S03).
const SENSITIVE_KEY = /^(password|token|secret|key|api_key|authorization|cookie|auth|credential|hash|customer|id_token|code_verifier)/i;

export function serializeLogValue(obj: unknown, depth = 0): unknown {
    if (depth > 5 || typeof obj !== "object" || obj === null) return obj;
    if (obj instanceof Date) return obj.toISOString();
    if (Array.isArray(obj)) return obj.map((v) => serializeLogValue(v, depth + 1));
    return Object.fromEntries(
        Object.entries(obj as Record<string, unknown>).map(([k, v]) => [
            k, SENSITIVE_KEY.test(k) ? "[REDACTED]" : serializeLogValue(v, depth + 1),
        ]),
    );
}

const LEVEL_SYM = Symbol.for("level");
const MSG_SYM = Symbol.for("message");

const redactFormat = winston.format((info) => {
    const { message, level, timestamp, ...meta } = info;
    const res = {
        ...(serializeLogValue(meta) as Record<string, unknown>),
        message,
        level,
        timestamp,
    };
    // winston console transport reads these via Symbol keys at runtime.
    // The symbol-keyed access needs a wider index type but avoids `any`.
    const wide = res as Record<string | symbol, unknown>;
    wide[LEVEL_SYM] = (info as Record<string | symbol, unknown>)[LEVEL_SYM];
    wide[MSG_SYM] = (info as Record<string | symbol, unknown>)[MSG_SYM];
    return res;
})();

const LEVEL_COLORS: Record<string, string> = {
    error: "\x1b[31m", // red
    warn:  "\x1b[33m", // yellow
    info:  "\x1b[32m", // green
    http:  "\x1b[35m", // magenta
    debug: "\x1b[34m", // blue
};
const RESET = "\x1b[0m";

const devFormat = winston.format.combine(
    redactFormat,
    winston.format.timestamp(),
    winston.format.printf(({ timestamp, level, message, ...meta }) => {
        const color = LEVEL_COLORS[level] ?? "";
        const coloredLevel = color ? `${color}${level}${RESET}` : level;
        return `${String(timestamp)} [${coloredLevel}]: ${String(message)} ${
            Object.keys(meta).length ? JSON.stringify(meta, null, 2) : ""
        }`;
    }),
);

const prodFormat = winston.format.combine(redactFormat, winston.format.timestamp(), winston.format.json());

const testFormat = winston.format.combine(
    redactFormat,
    winston.format.printf(({ level, message }) => `[${level}]: ${message}`)
);

export const logger = winston.createLogger({
    level: env.LOG_LEVEL,
    format: env.NODE_ENV === "test" ? testFormat : env.NODE_ENV === "production" ? prodFormat : devFormat,
    transports: [
        env.NODE_ENV === "production"
            ? new winston.transports.File({ filename: "logs/app.log" })
            : new winston.transports.Console(),
    ],
});
