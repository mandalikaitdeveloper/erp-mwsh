import { cleanEnv, str, port, url, num, bool, makeValidator } from "envalid";

// A whole number of at least 1, for retention windows that must never purge fresh data.
const positiveInt = makeValidator<number>((input) => {
    const value = Number(input);
    if (!Number.isInteger(value) || value < 1) throw new Error("must be a whole number of at least 1");
    return value;
});

// po-number-format BR7: empty (no fragrance prefix, BR8) or 3 uppercase letters other than the
// general prefixes POI and POL. Another value stops the API start (AC14).
const fragrancePoPrefix = makeValidator<string>((input) => {
    if (input === "") return input;
    if (!/^[A-Z]{3}$/.test(input) || input === "POI" || input === "POL") {
        throw new Error("must be empty or 3 uppercase letters other than POI and POL");
    }
    return input;
});

const _env = cleanEnv(process.env, {
    NODE_ENV: str({ choices: ["development", "test", "production"], default: "development" }),
    APP_NAME: str({ default: "Flamboyan" }),
    BASE_URL: url({ default: "http://localhost" }),
    PORT: port({ default: 3000 }),
    HOSTNAME: str({ default: "localhost" }),
    COOKIE_DOMAIN: str({ default: "" }),

    // Database
    DATABASE_URL: url(),

    // Log
    LOG_LEVEL: str({
        choices: ["error", "warn", "info", "http", "verbose", "debug", "silly"],
        default: "info",
    }),

    // Redis
    REDIS_HOST: str({ default: "127.0.0.1" }),
    REDIS_PORT: port({ default: 6379 }),
    REDIS_PASSWORD: str({ default: "" }),
    REDIS_DB: num({ default: 0 }),

    // Auth
    PASETO_LOCAL_KEY: str(),
    ACCESS_TOKEN_TTL_SEC: num({ default: 900 }),
    REFRESH_TOKEN_TTL_SEC: num({ default: 2592000 }),
    REFRESH_COOKIE_NAME: str({ default: "REFRESH-TOKEN" }),
    // Days a refresh token row stays after its expires_at before the cleanup job deletes it (#341).
    REFRESH_TOKEN_RETENTION_DAYS: positiveInt({ default: 30 }),

    // CORS
    CORS_ORIGINS: str({ default: "http://localhost:3001,http://localhost:3002" }),
    CORS_METHODS: str({ default: "GET,POST,PUT,DELETE,PATCH" }),
    CORS_ALLOWED_HEADERS: str({ default: "Content-Type,Authorization" }),
    CORS_EXPOSED_HEADERS: str({ default: "Content-Length" }),
    CORS_MAX_AGE: num({ default: 86400 }),

    // S3
    S3_BUCKET: str({ default: "erp-flamboyan" }),
    S3_REGION: str({ default: "auto" }),
    S3_ACCESS_KEY_ID: str({ default: "" }),
    S3_SECRET_ACCESS_KEY: str({ default: "" }),
    S3_ENDPOINT: str({ default: "" }),
    S3_PUBLIC_URL: url({ default: "https://cdn.example.com" }),
    S3_PRESIGNED_TTL_SEC: num({ default: 3600 }),
    // Days a deleted stock document attachment keeps its S3 object before the purge job removes it (#136).
    STOCK_ATTACHMENT_RETENTION_DAYS: positiveInt({ default: 30 }),

    // Postman
    POSTMAN_API_KEY: str({ default: "" }),
    POSTMAN_COLLECTION_UID: str({ default: "" }),

    GOOGLE_SERVICE_ACCOUNT_EMAIL: str({ default: "" }),
    GOOGLE_PRIVATE_KEY: str({ default: "" }),

    // RM
    RM_SHEET_SYNC_ENABLED: bool({ default: false }),
    GOOGLE_RM_SHEET_ID: str({ default: "" }),
    GOOGLE_RM_TAB_NAME: str({ default: "RM" }),

    // FG sheet sync
    FG_SHEET_SYNC_ENABLED: bool({ default: false }),
    GOOGLE_FG_SHEET_ID: str({ default: "" }),
    GOOGLE_FG_TAB_NAME: str({ default: "FG" }),

    // Supplier sheet sync
    SUPPLIER_SHEET_SYNC_ENABLED: bool({ default: false }),
    GOOGLE_SUPPLIER_SHEET_ID: str({ default: "" }),
    GOOGLE_SUPPLIER_TAB_NAME: str({ default: "SUPPLIERS" }),

    // Supplier fragrance sheet sync
    SUPPLIER_FRAGRANCE_SHEET_SYNC_ENABLED: bool({ default: false }),
    GOOGLE_SUPPLIER_FRAGRANCE_SHEET_ID: str({ default: "" }),
    GOOGLE_SUPPLIER_FRAGRANCE_TAB_NAME: str({ default: "FRAGRANCE" }),

    // Outlet Sales/BARDAT JSON storage. Must be an absolute path on a persistent
    // volume outside the deployment tree. Empty disables the feature (dev default);
    // production operations reject with a clear storage configuration error.
    OUTLET_JSON_STORAGE_DIR: str({ default: "" }),

    // Purchase: false makes PO submit publish the PO without the approval step (wo-single-approval BR3).
    PURCHASE_PO_APPROVAL_ENABLED: bool({ default: true }),

    // Purchase: rollout gate for runtime PO approval policy writes (PUT /purchase/po/settings/approval-policy).
    // Default off: reads and submissions stay operational. Turn it on only after every API instance and the web client use revisions.
    PURCHASE_PO_APPROVAL_POLICY_WRITES_ENABLED: bool({ default: false }),

    // Purchase: how long a draft create waits for another create with the same idempotency key
    // (po-draft-idempotency S22). The test preload lowers it, so the timeout path costs 2 s, not 30 s.
    PO_DRAFT_LOCK_TIMEOUT_MS: num({ default: 30000 }),

    // Purchase: the number prefix of a FRAGRANCE PO, for example FOM (po-number-format BR2, BR7). Empty: the
    // deployment has no fragrance prefix, so a FRAGRANCE PO gets no number (BR8). It is a deployment value; the
    // ERP stores no organization name.
    PURCHASE_FRAGRANCE_PO_PREFIX: fragrancePoPrefix({ default: "" }),

    // Tracking: how long a parallel arrival waits for the lock of the first request before it answers
    // 409 ARRIVAL_IN_PROGRESS (RW-SF3). The test preload lowers it, so the wait path costs 0.8 s, not 10 s.
    TRACKING_ARRIVAL_LOCK_WAIT_MS: num({ default: 10000 }),

    // Integration API (server-to-server): batas request per client per menit.
    INTEGRATION_RATE_LIMIT_PER_MIN: num({ default: 600 }),

    // OIDC provider (SSO for satellite apps, ADR 0006). The issuer and the authorize page URL have no default
    // in production. OIDC_SIGNING_KEYS is a private EC P-256 JWK set ({"keys":[...]}) with a `kid` per key;
    // the first key signs, the others only verify during a rotation. Only NODE_ENV=test may leave it empty.
    OIDC_ISSUER: str({ devDefault: "http://localhost:3000/api/oidc", default: "" }),
    OIDC_AUTHORIZE_URL: str({ devDefault: "http://localhost:3001/me/sso/authorize", default: "" }),
    OIDC_SIGNING_KEYS: str({ default: "" }),
    // Token endpoint: requests per authenticated client per minute.
    OIDC_TOKEN_RATE_LIMIT_PER_MIN: num({ default: 120 }),
    // End-session endpoint (RP-Initiated Logout): requests per client IP per minute.
    OIDC_LOGOUT_RATE_LIMIT_PER_MIN: num({ default: 60 }),
    // S21 exception (code review be r1 b5-F3): hosts of back-channel logout URIs that may resolve to private
    // addresses (10/8, 172.16/12, 192.168/16, 100.64/10, fc00::/7). Comma list of host names; empty by default.
    OIDC_BACKCHANNEL_ALLOWED_HOSTS: str({ default: "" }),
});

if (_env.ACCESS_TOKEN_TTL_SEC <= 0 || _env.REFRESH_TOKEN_TTL_SEC <= 0) {
    throw new Error("ACCESS_TOKEN_TTL_SEC and REFRESH_TOKEN_TTL_SEC must be positive");
}

if (_env.OIDC_TOKEN_RATE_LIMIT_PER_MIN <= 0) {
    throw new Error("OIDC_TOKEN_RATE_LIMIT_PER_MIN must be positive");
}

if (_env.OIDC_LOGOUT_RATE_LIMIT_PER_MIN <= 0) {
    throw new Error("OIDC_LOGOUT_RATE_LIMIT_PER_MIN must be positive");
}

if (_env.INTEGRATION_RATE_LIMIT_PER_MIN <= 0) {
    throw new Error("INTEGRATION_RATE_LIMIT_PER_MIN must be positive");
}

for (const name of ["OIDC_ISSUER", "OIDC_AUTHORIZE_URL"] as const) {
    if (!_env[name]) throw new Error(`${name} is required`);
    const parsed = new URL(_env[name]);
    if (_env.NODE_ENV === "production" && parsed.protocol !== "https:") throw new Error(`${name} must use https in production`);
}

if (!_env.OIDC_SIGNING_KEYS && _env.NODE_ENV !== "test") {
    throw new Error("OIDC_SIGNING_KEYS is required (a private EC P-256 JWK set with a kid per key)");
}

if (!/^[0-9a-fA-F]{64}$/.test(_env.PASETO_LOCAL_KEY)) {
    throw new Error("PASETO_LOCAL_KEY must be exactly 32 bytes encoded as 64 hexadecimal characters");
}

const split = (s: string) =>
    s
        .split(",")
        .map((v) => v.trim())
        .filter(Boolean);

export const corsConfig = {
    origins: split(_env.CORS_ORIGINS),
    methods: split(_env.CORS_METHODS),
    allowedHeaders: split(_env.CORS_ALLOWED_HEADERS),
    exposedHeaders: split(_env.CORS_EXPOSED_HEADERS),
    maxAge: _env.CORS_MAX_AGE,
};

export const env = {
    ..._env,
    isDevelopment: _env.NODE_ENV === "development",
    isProduction: _env.NODE_ENV === "production",
    isTest: _env.NODE_ENV === "test",
};
