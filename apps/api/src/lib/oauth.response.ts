// JSON responses of the OIDC provider (discovery, JWKS, token). They use the OAuth and OIDC formats, not the ERP
// envelope of api.response.ts, because satellite apps read them with standard OIDC libraries.
// Headers go in here, not through c.header(): a raw Response does not carry the headers of the context.
export function oidcJson(body: unknown, status: 200 | 400 | 401 | 429 | 503, headers: Record<string, string> = {}): Response {
    return new Response(JSON.stringify(body), {
        status,
        headers: { "Content-Type": "application/json; charset=UTF-8", ...headers },
    });
}

export const NO_STORE_HEADERS = { "Cache-Control": "no-store", Pragma: "no-cache" } as const;
