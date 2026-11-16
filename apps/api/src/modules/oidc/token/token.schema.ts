import { z } from "zod";

// Internal schema: the form body of the token endpoint (RFC 6749 §4.1.3, RFC 7636 §4.5). It is not an ERP wire contract.
export const TokenRequestSchema = z.object({
    grant_type: z.literal("authorization_code"),
    code: z.string().min(1).max(256),
    redirect_uri: z.string().min(1).max(500),
    code_verifier: z.string().regex(/^[A-Za-z0-9._~-]{43,128}$/),
});
export type TokenRequestDTO = z.input<typeof TokenRequestSchema>;

export type TokenResponse = {
    access_token: string;
    id_token: string;
    token_type: "Bearer";
    expires_in: number;
};

// The response plus the audit text for the controller: only a controller writes the activity row (R002).
export type TokenResult = { response: TokenResponse; audit: { email: string; description: string } };
