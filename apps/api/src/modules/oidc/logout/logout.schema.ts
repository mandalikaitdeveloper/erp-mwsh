import { z } from "zod";

// Internal schema: the query of the end-session endpoint (OpenID Connect RP-Initiated Logout 1.0 §2). It is not an ERP wire contract.
// An ID token is about 600 bytes. The limits match the 2000 character query limit of the global sanitizer and stop
// an oversized value before it reaches the verifier.
export const LogoutQuerySchema = z.object({
    id_token_hint: z.string().min(1).max(2000),
    post_logout_redirect_uri: z.string().max(2000).optional(),
    state: z.string().max(512).optional(),
});
export type LogoutQueryDTO = z.input<typeof LogoutQuerySchema>;

// The claims of the hint that BR20 reads. The signature, the algorithm, and the kid are checked before this parse.
export const HintClaimsSchema = z.object({
    iss: z.string(),
    aud: z.string().min(1).max(100),
    sub: z.string().min(1).max(64),
    sid: z.string().min(1).max(64),
    iat: z.number().finite(),
    // F5: ERP puts a nonce in every ID token and an `events` claim in every logout token. A token of another type
    // that ERP signed with the same key is not a hint.
    nonce: z.string().min(1).max(512),
    events: z.never().optional(),
});
export type HintClaimsDTO = z.input<typeof HintClaimsSchema>;
