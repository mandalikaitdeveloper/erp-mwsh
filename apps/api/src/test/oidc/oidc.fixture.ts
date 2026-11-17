import { createHash, randomUUID } from "node:crypto";
import prisma from "../../config/prisma.js";
import { redisClient } from "../../config/redis.js";
import { AUTH_CODE_TTL_SEC, authCodeKey, newAuthCode, type AuthCodePayload } from "../../lib/oidc-code.js";
import { generateSsoSecret } from "../../lib/integration-key.js";
import { cleanupRbacFixtures, createAccountFixture, createRoleFixture } from "../fixtures/rbac.js";

export const OIDC_CLIENT_PREFIX = "it_oidc";
export const REDIRECT_URI = "https://drp.example.test/callback";
export const VERIFIER = "v".repeat(64);
export const CHALLENGE = createHash("sha256").update(VERIFIER).digest("base64url");
export const FID = "oidcfam0123456789abcdef012345678";

export type OidcClientFixture = { code: string; clientSecret: string; secretPrefix: string; clientId: string; logoutUri: string | null };

export async function createOidcClient(suffix: string, patch: Record<string, unknown> = {}): Promise<OidcClientFixture> {
    const code = `${OIDC_CLIENT_PREFIX}_${suffix}`;
    const client = await prisma.integrationClient.create({
        data: {
            code, name: `App ${suffix}`, scopes: [], created_by: "fixture@test.local", sso_enabled: true,
            sso_access_permission: "sso:drp:access", sso_redirect_uris: [REDIRECT_URI],
            sso_backchannel_logout_uri: `https://${suffix}.example.test/logout`, sso_launch_url: `https://${suffix}.example.test/`,
            ...patch,
        },
    });
    const secret = generateSsoSecret();
    await prisma.integrationSsoSecret.create({
        data: { client_id: client.id, secret_prefix: secret.prefix, secret_hash: secret.hash, label: "fixture", created_by: "fixture@test.local" },
    });
    return { code, clientSecret: secret.clientSecret, secretPrefix: secret.prefix, clientId: client.id, logoutUri: client.sso_backchannel_logout_uri };
}

export type OidcAccountFixture = { id: string; email: string };

export async function createOidcAccount(
    prefix: string, key: string, isSystem = false, permissions: string[] = ["sso:drp:access"],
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
    await prisma.integrationClient.deleteMany({ where: { code: { startsWith: OIDC_CLIENT_PREFIX } } });
    await cleanupRbacFixtures(prefix);
}
