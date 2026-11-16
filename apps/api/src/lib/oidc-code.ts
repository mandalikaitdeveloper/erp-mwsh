import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";

// Authorization code of the OIDC provider (plan N1). Written by the self-service authorize step,
// read once by the token endpoint. The code is never stored: Redis holds only the SHA-256 of it.
export const AUTH_CODE_TTL_SEC = 60;

export const AuthCodePayloadSchema = z.object({
    client_code: z.string(),
    account_id: z.string(),
    // ERP session family (fid claim of the access token); the SsoSession row binds to it.
    fid: z.string(),
    redirect_uri: z.string(),
    code_challenge: z.string(),
    nonce: z.string(),
    is_system: z.boolean(),
});
export type AuthCodePayload = z.infer<typeof AuthCodePayloadSchema>;

export const newAuthCode = (): string => randomBytes(32).toString("base64url");

export const authCodeKey = (code: string): string => `oidc:code:${createHash("sha256").update(code).digest("hex")}`;
