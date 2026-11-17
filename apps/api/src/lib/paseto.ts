import { createSecretKey } from "node:crypto";
import { randomBytes } from "node:crypto";
import { V3 } from "paseto";
import { env } from "../config/env.js";

export type AccessClaims = {
    sub: string;
    role: string;
    perms: string[];
    is_system: boolean;
    email: string;
    // ERP session family (RefreshToken.family_id); binds an SSO session to this login. Missing on tokens issued before SSO.
    fid?: string;
    // Act-as session (ADR 0007): the real actor. `sub`, `role`, and `email` then name the target.
    act?: { sub: string; email: string; sid: string };
    type: "access";
};
export type RefreshClaims = {
    sub: string;
    jti: string;
    fid: string;
    type: "refresh";
};

function getKey() {
    return createSecretKey(Buffer.from(env.PASETO_LOCAL_KEY, "hex"));
}

function makeExp(ttlSeconds: number): string {
    return new Date(Date.now() + ttlSeconds * 1000).toISOString();
}

/** `expiresAt` replaces the default TTL: an act-as token ends with its session (BR9). */
export async function encryptAccess(
    claims: Omit<AccessClaims, "type">,
    options: { expiresAt?: Date } = {},
): Promise<string> {
    const exp = options.expiresAt ? options.expiresAt.toISOString() : makeExp(env.ACCESS_TOKEN_TTL_SEC);
    return V3.encrypt({ ...claims, type: "access", exp }, getKey());
}

export async function encryptRefresh(
    claims: Omit<RefreshClaims, "type">,
): Promise<string> {
    return V3.encrypt(
        { ...claims, type: "refresh", exp: makeExp(env.REFRESH_TOKEN_TTL_SEC) },
        getKey(),
    );
}

export async function decryptAccess(token: string): Promise<AccessClaims> {
    const payload = (await V3.decrypt(token, getKey())) as AccessClaims;
    if (payload.type !== "access") throw new Error("Not an access token");
    return payload;
}

export async function decryptRefresh(token: string): Promise<RefreshClaims> {
    const payload = (await V3.decrypt(token, getKey())) as RefreshClaims;
    if (payload.type !== "refresh") throw new Error("Not a refresh token");
    return payload;
}

export function newJti(): string {
    return randomBytes(32).toString("hex");
}

export function newFamilyId(): string {
    return randomBytes(16).toString("hex");
}
