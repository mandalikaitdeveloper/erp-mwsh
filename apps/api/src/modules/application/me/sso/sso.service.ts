import { Prisma } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { redisClient } from "../../../../config/redis.js";
import { ForbiddenError, ServiceUnavailableError, TooManyRequestsError, UnauthorizedError, ValidationError } from "../../../../lib/errors.js";
import { logActivityFor } from "../../../../lib/activity-logger.js";
import { logger } from "../../../../lib/logger.js";
import { countWithinWindow } from "../../../../lib/rate-counter.js";
import { AUTH_CODE_TTL_SEC, authCodeKey, newAuthCode, type AuthCodePayload } from "../../../../lib/oidc-code.js";
import {
    RequestSsoAuthorizeSchema,
    type RequestSsoAuthorizeDTO, type ResponseSsoAppDTO, type ResponseSsoAuthorizeDTO,
} from "./sso.schema.js";

// The caller is the token's account. Status, Jabatan, and the app key come from the database (BR3, BR6, BR7),
// never from the token claims. `fid` is the ERP session family of the access token.
export type SsoActor = { id: string; fid?: string };

const ACCOUNT_SELECT = {
    email: true,
    status: true,
    role: { select: { permissions: true, position: { select: { is_system: true } } } },
} satisfies Prisma.AccountSelect;
type AccountRow = Prisma.AccountGetPayload<{ select: typeof ACCOUNT_SELECT }>;

const invalidRequest = (message: string, details?: unknown) => new ValidationError(message, details, 422, "SSO_INVALID_REQUEST");

const mayOpen = (account: AccountRow, accessPermission: string | null): boolean =>
    account.role.position.is_system || (accessPermission !== null && account.role.permissions.includes(accessPermission));

// BR8: one row for each refused satellite login. The client code and the reason are fixed values, not user text.
const logRefusal = (account: AccountRow, clientCode: string, reason: string, ip: string): Promise<void> =>
    logActivityFor(account.email, "LOGIN", `SSO ditolak: ${clientCode}, alasan ${reason}, ip ${ip}`);

// Per-account limit on the authorize step. A normal login needs one call; the cap stops a script from probing clients.
// It also counts in the test environment, unlike the global limiter, so the 429 is testable.
export const LIST_APPS_MAX = 100;
export const AUTHORIZE_RATE_MAX = 20;
export const AUTHORIZE_RATE_WINDOW_SEC = 60;

export async function assertAuthorizeRateLimit(accountId: string): Promise<void> {
    const { count } = await countWithinWindow(`ratelimit:sso-authorize:${accountId}`, AUTHORIZE_RATE_WINDOW_SEC);
    if (count > AUTHORIZE_RATE_MAX) throw new TooManyRequestsError("Terlalu banyak permintaan login aplikasi. Coba lagi nanti.");
}

// The audit text is for the controller: it writes the BR8 row of an issued code. A refusal throws, so the service
// writes the refusal rows itself.
export type SsoAuthorizeResult = ResponseSsoAuthorizeDTO & { audit: string };

export async function authorize(actor: SsoActor, input: RequestSsoAuthorizeDTO, ip: string): Promise<SsoAuthorizeResult> {
    // The route validates too. This check keeps BR1 true for any caller of the service (AB3).
    const parsed = RequestSsoAuthorizeSchema.safeParse(input);
    if (!parsed.success) throw invalidRequest("Permintaan SSO tidak valid", parsed.error.issues);
    const request = parsed.data;

    const client = await prisma.integrationClient.findUnique({
        where: { code: request.client_id },
        select: { code: true, status: true, sso_enabled: true, sso_access_permission: true, sso_redirect_uris: true },
    });
    if (!client) throw invalidRequest("Aplikasi tidak dikenal");

    const account = await prisma.account.findUnique({ where: { id: actor.id }, select: ACCOUNT_SELECT });
    if (!account) throw new UnauthorizedError("Invalid or expired access token");
    if (account.status !== "ACTIVE") {
        await logRefusal(account, client.code, "account_not_active", ip);
        throw new UnauthorizedError("Akun tidak aktif");
    }

    if (client.status !== "ACTIVE" || !client.sso_enabled) {
        await logRefusal(account, client.code, "client_inactive", ip);
        throw new ForbiddenError("Aplikasi tidak aktif untuk SSO", "SSO_CLIENT_INACTIVE");
    }

    // BR2: exact string match, no normalization.
    if (!client.sso_redirect_uris.includes(request.redirect_uri)) throw invalidRequest("redirect_uri tidak terdaftar");

    // BR17: the reuse of the ERP session lasts as long as its refresh family is live. A token from before SSO has no fid.
    if (!actor.fid) throw new UnauthorizedError("Sesi perlu diperbarui");
    const family = await prisma.refreshToken.findFirst({
        where: { family_id: actor.fid, account_id: actor.id, revoked_at: null, expires_at: { gt: new Date() } },
        select: { id: true },
    });
    if (!family) throw new UnauthorizedError("Sesi ERP sudah berakhir");

    if (!mayOpen(account, client.sso_access_permission)) {
        await logRefusal(account, client.code, "no_access", ip);
        throw new ForbiddenError("Anda tidak punya akses ke aplikasi ini", "SSO_ACCESS_DENIED");
    }

    const isSystem = account.role.position.is_system;
    const code = newAuthCode();
    const payload: AuthCodePayload = {
        client_code: client.code,
        account_id: actor.id,
        fid: actor.fid,
        redirect_uri: request.redirect_uri,
        code_challenge: request.code_challenge,
        nonce: request.nonce,
        is_system: isSystem,
    };
    try {
        await redisClient.set(authCodeKey(code), JSON.stringify(payload), "EX", AUTH_CODE_TTL_SEC);
    } catch (error) {
        logger.error("SSO authorization code could not be stored", { error, client: client.code });
        throw new ServiceUnavailableError("SSO sedang tidak tersedia", "SSO_UNAVAILABLE");
    }

    const redirectTo = new URL(request.redirect_uri);
    redirectTo.searchParams.set("code", code);
    redirectTo.searchParams.set("state", request.state);
    return { redirect_to: redirectTo.toString(), audit: `SSO kode diterbitkan: ${client.code}, is_system ${isSystem}, ip ${ip}` };
}

// BR12: only the apps that BR6 and BR7 allow, so the sidebar never offers a login that authorize would refuse.
export async function listApps(accountId: string): Promise<ResponseSsoAppDTO[]> {
    const account = await prisma.account.findUnique({ where: { id: accountId }, select: ACCOUNT_SELECT });
    if (!account || account.status !== "ACTIVE") return [];
    const clients = await prisma.integrationClient.findMany({
        where: { status: "ACTIVE", sso_enabled: true, sso_launch_url: { not: null } },
        select: { code: true, name: true, sso_launch_url: true, sso_access_permission: true },
        orderBy: { code: "asc" },
        // D10 (b3-F1): a menu of a few apps; the cap keeps one request bounded however many clients exist.
        take: LIST_APPS_MAX,
    });
    return clients.flatMap((client) =>
        client.sso_launch_url !== null && mayOpen(account, client.sso_access_permission)
            ? [{ code: client.code, name: client.name, sso_launch_url: client.sso_launch_url }]
            : [],
    );
}
