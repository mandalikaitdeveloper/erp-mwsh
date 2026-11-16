import { exportJWK, generateKeyPair, importJWK, SignJWT, type JWK, type JWTPayload, type CryptoKey } from "jose";
import { env } from "../config/env.js";

// ES256 signing for ID tokens and logout tokens (ADR 0006). The first key of OIDC_SIGNING_KEYS signs;
// every key is published in the JWKS, so a satellite app still verifies tokens during a key rotation.

const ALG = "ES256";

export type PublicJwks = { keys: JWK[] };

export type SignOptions = {
    issuer: string;
    audience: string;
    // A jose duration such as "5m", or a number of seconds from now (jose alone reads a number as an absolute time).
    expiresIn: string | number;
    jti?: string;
};

export type SigningKeys = {
    kid: string;
    publicJwks: () => PublicJwks;
    sign: (claims: JWTPayload, options: SignOptions) => Promise<string>;
};

const isPrivateEcP256 = (jwk: JWK): boolean => jwk.kty === "EC" && jwk.crv === "P-256";

const toPublicJwk = (jwk: JWK, kid: string): JWK => {
    if (!jwk.x || !jwk.y) throw new Error(`OIDC_SIGNING_KEYS: key "${kid}" has no public coordinates`);
    // Rebuild from the public members only, so no private member can reach the JWKS.
    return { kty: "EC", crv: "P-256", x: jwk.x, y: jwk.y, kid, alg: ALG, use: "sig" };
};

const parseKeySet = (raw: string): JWK[] => {
    let parsed: unknown;
    try {
        parsed = JSON.parse(raw);
    } catch {
        throw new Error("OIDC_SIGNING_KEYS must be a JSON JWK set");
    }
    const keys = (parsed as { keys?: unknown } | null)?.keys;
    if (!Array.isArray(keys)) throw new Error("OIDC_SIGNING_KEYS must be a JSON JWK set with a keys array");
    if (keys.length === 0) throw new Error("OIDC_SIGNING_KEYS needs at least one key");
    return keys as JWK[];
};

export const loadSigningKeys = async (raw: string): Promise<SigningKeys> => {
    const jwks = parseKeySet(raw);
    const kids = new Set<string>();
    const publicKeys: JWK[] = [];
    let signer: CryptoKey | undefined;
    let signerKid = "";

    for (const jwk of jwks) {
        if (!jwk.kid) throw new Error("OIDC_SIGNING_KEYS: every key needs a kid");
        if (kids.has(jwk.kid)) throw new Error(`OIDC_SIGNING_KEYS: duplicate kid "${jwk.kid}"`);
        kids.add(jwk.kid);
        if (!isPrivateEcP256(jwk)) throw new Error(`OIDC_SIGNING_KEYS: key "${jwk.kid}" must be an EC P-256 key`);
        if (!jwk.d) throw new Error(`OIDC_SIGNING_KEYS: key "${jwk.kid}" must be a private key`);
        const key = (await importJWK(jwk, ALG)) as CryptoKey;
        if (!signer) {
            signer = key;
            signerKid = jwk.kid;
        }
        publicKeys.push(toPublicJwk(jwk, jwk.kid));
    }
    if (!signer) throw new Error("OIDC_SIGNING_KEYS needs at least one key");
    const signingKey = signer;
    const kid = signerKid;

    return {
        kid,
        publicJwks: () => ({ keys: publicKeys.map((key) => ({ ...key })) }),
        sign: (claims, { issuer, audience, expiresIn, jti }) => {
            const jwt = new SignJWT(claims)
                .setProtectedHeader({ alg: ALG, kid })
                .setIssuer(issuer)
                .setAudience(audience)
                .setIssuedAt()
                .setExpirationTime(typeof expiresIn === "number" ? Math.floor(Date.now() / 1000) + expiresIn : expiresIn);
            if (jti) jwt.setJti(jti);
            return jwt.sign(signingKey);
        },
    };
};

// NODE_ENV=test may leave OIDC_SIGNING_KEYS empty (CI): the key is then a throwaway one made at start.
// Any other environment has already failed in config/env.ts without a key set.
const rawKeys = async (): Promise<string> => {
    if (env.OIDC_SIGNING_KEYS) return env.OIDC_SIGNING_KEYS;
    const { privateKey } = await generateKeyPair(ALG, { extractable: true });
    return JSON.stringify({ keys: [{ ...(await exportJWK(privateKey)), kid: "test-ephemeral" }] });
};

// Top-level await: a bad key set stops the API and the worker at import time.
export const oidcSigning: SigningKeys = await loadSigningKeys(await rawKeys());
