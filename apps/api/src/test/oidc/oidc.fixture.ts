import { setSystemTime } from "bun:test";
import { createHash, randomUUID } from "node:crypto";
import { generateKeyPair, SignJWT } from "jose";
import { env } from "../../config/env.js";
import { oidcSigning } from "../../lib/oidc-signing.js";
import prisma from "../../config/prisma.js";
import { redisClient } from "../../config/redis.js";
import { AUTH_CODE_TTL_SEC, authCodeKey, newAuthCode, type AuthCodePayload } from "../../lib/oidc-code.js";
import { generateSsoSecret } from "../../lib/integration-key.js";
import { ssoAccessKeyOf } from "@erp/shared/rbac/satellite";
import { cleanupRbacFixtures, createAccountFixture, createRoleFixture } from "../fixtures/rbac.js";

export const OIDC_CLIENT_PREFIX = "it_oidc";
export const REDIRECT_URI = "https://drp.example.test/callback";
export const VERIFIER = "v".repeat(64);
export const CHALLENGE = createHash("sha256").update(VERIFIER).digest("base64url");
export const FID = "oidcfam0123456789abcdef012345678";

// A client code is `it_oidc_<suffix>`; its access key is `sso:<code>:access` and its catalog keys start with `<code>:` (BR6, BR22).
export const oidcCode = (suffix: string): string => `${OIDC_CLIENT_PREFIX}_${suffix}`;
export const oidcAccessKey = (suffix: string): string => ssoAccessKeyOf(oidcCode(suffix));
export const oidcKey = (suffix: string, tail: string): string => `${oidcCode(suffix)}:${tail}`;

export type OidcClientFixture = {
    code: string; clientSecret: string; secretPrefix: string; clientId: string; logoutUri: string | null;
    accessKey: string; key: (tail: string) => string;
};

/** Active catalog rows of a client, one per key tail (`order:read` → `<code>:order:read`). */
export async function addCatalogKeys(client: Pick<OidcClientFixture, "clientId" | "key">, tails: string[], retired = false): Promise<void> {
    await prisma.integrationSsoPermission.createMany({
        data: tails.map((tail) => ({
            client_id: client.clientId, key: client.key(tail), description: `Izin ${tail}`, group_label: "Umum", level: "view", retired_at: retired ? new Date() : null,
        })),
    });
}

/** `catalog` lists the key tails that the client gets as active catalog rows. */
export async function createOidcClient(suffix: string, patch: Record<string, unknown> = {}, catalog: string[] = []): Promise<OidcClientFixture> {
    const code = oidcCode(suffix);
    const client = await prisma.integrationClient.create({
        data: {
            code, name: `App ${suffix}`, scopes: [], created_by: "fixture@test.local", sso_enabled: true,
            sso_access_permission: ssoAccessKeyOf(code), sso_redirect_uris: [REDIRECT_URI],
            sso_backchannel_logout_uri: `https://${suffix}.example.test/logout`, sso_launch_url: `https://${suffix}.example.test/`,
            ...patch,
        },
    });
    const secret = generateSsoSecret();
    await prisma.integrationSsoSecret.create({
        data: { client_id: client.id, secret_prefix: secret.prefix, secret_hash: secret.hash, label: "fixture", created_by: "fixture@test.local" },
    });
    const fixture: OidcClientFixture = {
        code, clientSecret: secret.clientSecret, secretPrefix: secret.prefix, clientId: client.id, logoutUri: client.sso_backchannel_logout_uri,
        accessKey: client.sso_access_permission ?? ssoAccessKeyOf(code), key: (tail) => `${code}:${tail}`,
    };
    await addCatalogKeys(fixture, catalog);
    return fixture;
}

export type OidcAccountFixture = { id: string; email: string };

export async function createOidcAccount(
    prefix: string, key: string, isSystem = false, permissions: string[] = [oidcAccessKey("drp")],
): Promise<OidcAccountFixture> {
    const role = await createRoleFixture(prefix, key, { permissions, isSystem });
    const id = await createAccountFixture(prefix, key, role.roleId);
    await prisma.refreshToken.create({ data: { jti: randomUUID(), family_id: FID, account_id: id, expires_at: new Date(Date.now() + 3_600_000) } });
    return { id, email: `${prefix}-${key}@test.local` };
}

// Writes what the authorize step writes, so a token test does not depend on the me/sso service.
export async function issueCode(clientCode: string, accountId: string, patch: Partial<AuthCodePayload> = {}): Promise<string> {
    const code = newAuthCode();
    const payload: AuthCodePayload = {
        client_code: clientCode, account_id: accountId, fid: FID, redirect_uri: REDIRECT_URI,
        code_challenge: CHALLENGE, nonce: "nonce-1", is_system: false, ...patch,
    };
    await redisClient.set(authCodeKey(code), JSON.stringify(payload), "EX", AUTH_CODE_TTL_SEC);
    return code;
}

export const basicAuth = (clientId: string, clientSecret: string): string =>
    `Basic ${Buffer.from(`${encodeURIComponent(clientId)}:${encodeURIComponent(clientSecret)}`).toString("base64")}`;

export async function cleanupOidc(prefix: string): Promise<void> {
    await prisma.ssoSession.deleteMany({ where: { client: { code: { startsWith: OIDC_CLIENT_PREFIX } } } });
    await prisma.integrationSsoSecret.deleteMany({ where: { client: { code: { startsWith: OIDC_CLIENT_PREFIX } } } });
    await prisma.integrationSsoPermission.deleteMany({ where: { client: { code: { startsWith: OIDC_CLIENT_PREFIX } } } });
    await prisma.integrationClient.deleteMany({ where: { code: { startsWith: OIDC_CLIENT_PREFIX } } });
    await cleanupRbacFixtures(prefix);
}

export type HintClaims = { sub: string; sid: string; aud: string };
export type HintOptions = { ageSec?: number; expiresIn?: number; issuer?: string };

// An ID token of ERP as DRP sends it back as id_token_hint. The signer sets iat to now, so a test that needs an older
// token moves the clock for the signing step only (exp is then relative to the old iat, so a 1 h old token is expired).
export async function signIdTokenHint(claims: HintClaims, { ageSec = 0, expiresIn = 300, issuer = env.OIDC_ISSUER }: HintOptions = {}): Promise<string> {
    setSystemTime(new Date(Date.now() - ageSec * 1000));
    try {
        const { aud, ...rest } = claims;
        return await oidcSigning.sign({ ...rest, nonce: "n", email: "x@test.local" }, { issuer, audience: aud, expiresIn });
    } finally {
        setSystemTime();
    }
}

const nowSec = (): number => Math.floor(Date.now() / 1000);

/** A token with the right kid and claims, signed by a key that is not in the JWKS. */
export async function signHintWithOtherKey(claims: HintClaims): Promise<string> {
    const { privateKey } = await generateKeyPair("ES256");
    return new SignJWT({ sub: claims.sub, sid: claims.sid })
        .setProtectedHeader({ alg: "ES256", kid: oidcSigning.kid })
        .setIssuer(env.OIDC_ISSUER).setAudience(claims.aud).setIssuedAt().setExpirationTime("5m")
        .sign(privateKey);
}

/** An HS256 token: the algorithm is not ES256. */
export const signHintWithHmac = (claims: HintClaims): Promise<string> =>
    new SignJWT({ sub: claims.sub, sid: claims.sid })
        .setProtectedHeader({ alg: "HS256", kid: oidcSigning.kid })
        .setIssuer(env.OIDC_ISSUER).setAudience(claims.aud).setIssuedAt().setExpirationTime("5m")
        .sign(new TextEncoder().encode("k".repeat(32)));

/** An unsigned token (alg none). */
export const unsignedHint = (claims: HintClaims): string => {
    const part = (value: object): string => Buffer.from(JSON.stringify(value)).toString("base64url");
    const iat = nowSec();
    return `${part({ alg: "none", kid: oidcSigning.kid })}.${part({ iss: env.OIDC_ISSUER, aud: claims.aud, sub: claims.sub, sid: claims.sid, iat, exp: iat + 300 })}.`;
};

/** Any claims signed by ERP, for a token that is not an ID token (a logout token) or an ID token with a claim missing. */
export async function signRawHint(claims: Record<string, unknown>, aud: string, jti?: string): Promise<string> {
    return oidcSigning.sign(claims, { issuer: env.OIDC_ISSUER, audience: aud, expiresIn: 300, ...(jti ? { jti } : {}) });
}
